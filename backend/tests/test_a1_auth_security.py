"""A1 security checks: disposable SQLite, real JWT/password checks, no real mail."""
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier

import jwt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import dependencies, router, service
from app.auth.password import hash_password, verify_password
from app.config import Settings
from app.db.postgres import SQLiteConnectionWrapper, _initialize_sqlite_tables_and_reference_data


@pytest.fixture
def qa(tmp_path, monkeypatch):
    path = tmp_path / "a1.sqlite"
    config = Settings(_env_file=None, APP_ENV="test", DATABASE_URL="", REDIS_URL="",
                      RATE_LIMIT_ENABLED=True, JWT_SECRET_KEY="a1-test-secret-never-for-live-environments-2026")
    monkeypatch.setattr(service, "get_settings", lambda: config)
    monkeypatch.setattr("app.rate_limit.get_settings", lambda: config)
    with sqlite3.connect(path) as db:
        _initialize_sqlite_tables_and_reference_data(db, import_pois=False)
        db.execute("INSERT INTO users (user_id,full_name,email,password_hash,role,status) VALUES (?,?,?,?,?,?)",
                   ("a", "User A", "a@example.invalid", hash_password("OldPassword123!"), "USER", "ACTIVE"))
        db.execute("INSERT INTO users (user_id,full_name,email,role,status) VALUES ('b','User B','b@example.invalid','USER','ACTIVE')")

    def connection():
        return SQLiteConnectionWrapper(sqlite3.connect(path, timeout=5))

    monkeypatch.setattr(router, "get_connection", connection)
    monkeypatch.setattr(dependencies, "get_connection", connection)
    deliveries = []
    monkeypatch.setattr(router, "_dispatch_otp_email", lambda *args: deliveries.append(args))
    monkeypatch.setattr(router, "_dispatch_verification_email", lambda *args: deliveries.append(args))
    app = FastAPI()
    app.include_router(router.router)
    with TestClient(app) as client:
        yield client, path, deliveries, config


def sql(qa, query, args=()):
    with sqlite3.connect(qa[1]) as db:
        return db.execute(query, args).fetchall()


def seed_otp(qa, code="123456", *, used=False, age=90, expiry=300, attempts=0, purpose="SIGNUP_OTP"):
    now = datetime.now(timezone.utc)
    sql(qa, "INSERT INTO email_otps(email,otp_code,purpose,expires_at,created_at,is_used,attempts) VALUES (?,?,?,?,?,?,?)",
        ("a@example.invalid", code, purpose, (now + timedelta(seconds=expiry)).isoformat(),
         (now - timedelta(seconds=age)).strftime("%Y-%m-%d %H:%M:%S.%f"), used, attempts))


def otp_payload(user="a", email="a@example.invalid", code="123456"):
    return {"email": email, "otp_code": code, "otp_session_token": service.create_otp_session_token(email, user)}


def auth():
    return {"Authorization": "Bearer " + service.create_access_token("a")}


def snapshot(qa):
    return sql(qa, "SELECT * FROM users ORDER BY user_id"), sql(qa, "SELECT * FROM email_otps ORDER BY id")


@pytest.mark.parametrize("status", ["LOCKED", "DISABLED", "INACTIVE", "SUSPENDED"])
@pytest.mark.parametrize("endpoint", ["verify-otp", "resend-otp"])
def test_t008_otp_cannot_reactivate_blocked_account(qa, status, endpoint):
    seed_otp(qa)
    sql(qa, "UPDATE users SET status=? WHERE user_id='a'", (status,))
    before = snapshot(qa)
    response = qa[0].post("/auth/" + endpoint, json=otp_payload())
    assert response.status_code == 403
    assert "access_token" not in response.json()
    assert snapshot(qa) == before


@pytest.mark.parametrize("endpoint", ["verify-otp", "resend-otp"])
def test_t008_session_subject_must_match_persisted_email(qa, endpoint):
    seed_otp(qa)
    before = snapshot(qa)
    response = qa[0].post("/auth/" + endpoint, json=otp_payload(user="b"))
    assert response.status_code == 400
    assert snapshot(qa) == before


def test_t008_consumed_newest_code_does_not_reveal_older_unused_code(qa):
    seed_otp(qa, age=120)
    seed_otp(qa, "654321", used=True, age=90)
    before = snapshot(qa)
    response = qa[0].post("/auth/verify-otp", json=otp_payload())
    assert response.status_code == 400
    assert snapshot(qa) == before


@pytest.mark.parametrize("case", ["expired", "used", "attempts", "wrong-session-email", "expired-session", "wrong-scope", "malformed-claims"])
def test_t008_invalid_otp_or_session_never_mints_token(qa, case):
    seed_otp(qa, used=case == "used", expiry=-1 if case == "expired" else 300,
             attempts=5 if case == "attempts" else 0)
    payload = otp_payload()
    if case == "wrong-session-email":
        payload["email"] = "b@example.invalid"
    elif case in ("expired-session", "wrong-scope", "malformed-claims"):
        claims = {"sub": "a", "email": "a@example.invalid", "scope": "otp_pending",
                  "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}
        if case == "expired-session": claims["exp"] = datetime.now(timezone.utc) - timedelta(seconds=1)
        if case == "wrong-scope": claims["scope"] = "other"
        if case == "malformed-claims": claims.pop("email")
        payload["otp_session_token"] = jwt.encode(claims, qa[3].JWT_SECRET_KEY, algorithm="HS256")
    before = snapshot(qa)
    response = qa[0].post("/auth/verify-otp", json=payload)
    assert response.status_code == 400
    assert "access_token" not in response.json()
    assert snapshot(qa) == before


def test_t008_wrong_attempts_persist_then_valid_code_is_locked_out(qa):
    seed_otp(qa)
    for expected in range(1, 6):
        assert qa[0].post("/auth/verify-otp", json=otp_payload(code="999999")).status_code == 400
        assert sql(qa, "SELECT attempts,is_used FROM email_otps") == [(expected, 0)]
    assert qa[0].post("/auth/verify-otp", json=otp_payload()).status_code == 400


@pytest.mark.parametrize("status", ["ACTIVE", "PENDING"])
def test_t008_valid_code_consumed_once_without_role_elevation(qa, status):
    seed_otp(qa)
    sql(qa, "UPDATE users SET status=? WHERE user_id='a'", (status,))
    first = qa[0].post("/auth/verify-otp", json=otp_payload())
    assert first.status_code == 200
    assert service.decode_access_token(first.json()["access_token"]) == "a"
    assert sql(qa, "SELECT status,role FROM users WHERE user_id='a'") == [("ACTIVE", "USER")]
    assert qa[0].post("/auth/verify-otp", json=otp_payload()).status_code == 400


def test_t009_concurrent_verification_only_one_token(qa):
    seed_otp(qa)
    barrier = Barrier(2)
    payload = otp_payload()
    def verify(_):
        barrier.wait(timeout=5)
        return qa[0].post("/auth/verify-otp", json=payload).status_code
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(verify, range(2))) == [200, 400]
    assert sql(qa, "SELECT is_used FROM email_otps") == [(1,)]


def test_t009_concurrent_wrong_attempts_do_not_exceed_five(qa):
    seed_otp(qa)
    barrier = Barrier(6)
    def verify(_):
        barrier.wait(timeout=5)
        return qa[0].post("/auth/verify-otp", json=otp_payload(code="999999")).status_code
    with ThreadPoolExecutor(6) as pool:
        assert list(pool.map(verify, range(6))) == [400] * 6
    assert sql(qa, "SELECT attempts,is_used FROM email_otps") == [(5, 0)]


def test_t008_pending_google_otp_does_not_activate_account(qa):
    seed_otp(qa, purpose="GOOGLE_2FA")
    sql(qa, "UPDATE users SET status='PENDING' WHERE user_id='a'")
    before = snapshot(qa)
    assert qa[0].post("/auth/verify-otp", json=otp_payload()).status_code == 403
    assert snapshot(qa) == before


def test_t009_concurrent_resend_only_one_delivery_and_old_code_invalidated(qa):
    seed_otp(qa)
    barrier = Barrier(2)
    payload = otp_payload()
    payload.pop("otp_code")
    def resend(_):
        barrier.wait(timeout=5)
        return qa[0].post("/auth/resend-otp", json=payload).status_code
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(resend, range(2))) == [200, 429]
    assert len(qa[2]) == 1
    assert sql(qa, "SELECT is_used FROM email_otps ORDER BY id") == [(1,), (0,)]


def test_t009_forwarded_header_cannot_reset_signup_limit(qa):
    # Invalid input still consumes the route dependency's existing 5/minute budget.
    responses = [qa[0].post("/auth/signup", json={}, headers={"X-Forwarded-For": f"198.51.100.{i}"}) for i in range(6)]
    assert [r.status_code for r in responses] == [422] * 5 + [429]
    assert int(responses[-1].headers["Retry-After"]) >= 1


@pytest.mark.parametrize("route,limit", [("verify-otp", 10), ("resend-otp", 5)])
def test_t009_otp_endpoint_limit_applies_without_valid_session(qa, route, limit):
    payload = otp_payload()
    payload["otp_session_token"] = "invalid"
    responses = [qa[0].post("/auth/" + route, json=payload) for _ in range(limit + 1)]
    assert [r.status_code for r in responses[:-1]] == [400] * limit
    assert responses[-1].status_code == 429


def test_t009_memory_limiter_is_atomic_and_expires_window(monkeypatch):
    from app.rate_limit import SlidingWindowRateLimiter
    limiter = SlidingWindowRateLimiter()
    monkeypatch.setattr(limiter, "_get_redis_client", lambda: None)
    clock = [100.0]
    monkeypatch.setattr("app.rate_limit.time.monotonic", lambda: clock[0])
    with ThreadPoolExecutor(8) as pool:
        outcomes = list(pool.map(lambda _: limiter.check("a1", "192.0.2.1", 5, 60)[0], range(20)))
    assert sum(outcomes) == 5
    clock[0] += 60
    assert limiter.check("a1", "192.0.2.1", 5, 60) == (True, 0)


def test_t009_concurrent_signup_one_user_and_no_privileged_role(qa):
    barrier = Barrier(2)
    payload = {"full_name": "QA", "email": "new@example.invalid", "password": "NewPassword123!", "role": "ADMIN"}
    def signup(_):
        barrier.wait(timeout=5)
        return qa[0].post("/auth/signup", json=payload).status_code
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(signup, range(2))) == [201, 409]
    assert sql(qa, "SELECT role FROM users WHERE email='new@example.invalid'") == [("USER",)]


@pytest.mark.parametrize("field,value", [("role", "ADMIN"), ("password_hash", "attacker"), ("status", "ACTIVE"), ("user_id", "b"), ("email", "b@example.invalid")])
def test_t011_profile_rejects_sensitive_fields_without_mutation(qa, field, value):
    before = snapshot(qa)
    response = qa[0].patch("/auth/me", headers=auth(), json={"full_name": "Changed", field: value})
    assert response.status_code == 422
    assert snapshot(qa) == before


def test_t011_valid_profile_change_only_updates_caller(qa):
    before = sql(qa, "SELECT * FROM users WHERE user_id='b'")
    response = qa[0].patch("/auth/me", headers=auth(), json={"full_name": " Edited ", "phone": "0901234567"})
    assert response.status_code == 200
    assert response.json()["full_name"] == "Edited"
    assert "password_hash" not in response.json()
    assert sql(qa, "SELECT role FROM users WHERE user_id='a'") == [("USER",)]
    assert sql(qa, "SELECT * FROM users WHERE user_id='b'") == before


@pytest.mark.parametrize("status,expected", [("LOCKED", 403), ("DISABLED", 403), ("GUEST", 401)])
def test_t011_t013_writes_require_authenticated_active_user(qa, status, expected):
    headers = auth() if status != "GUEST" else {}
    if status != "GUEST": sql(qa, "UPDATE users SET status=? WHERE user_id='a'", (status,))
    before = snapshot(qa)
    assert qa[0].patch("/auth/me", headers=headers, json={"full_name": "Forbidden"}).status_code == expected
    payload = {"current_password": "OldPassword123!", "new_password": "NewPassword456!", "confirm_password": "NewPassword456!"}
    assert qa[0].post("/auth/change-password", headers=headers, json=payload).status_code == expected
    assert snapshot(qa) == before


@pytest.mark.parametrize("case,code", [("wrong-current", 400), ("mismatch", 422), ("google-only", 409), ("valid", 204)])
def test_t013_password_change_checks_credentials_and_preserves_other_user(qa, case, code):
    if case == "google-only": sql(qa, "UPDATE users SET password_hash=NULL WHERE user_id='a'")
    before = snapshot(qa)
    payload = {"current_password": "OldPassword123!", "new_password": "NewPassword456!", "confirm_password": "NewPassword456!"}
    if case == "wrong-current": payload["current_password"] = "WrongPassword123!"
    if case == "mismatch": payload["confirm_password"] = "DifferentPassword456!"
    response = qa[0].post("/auth/change-password", headers=auth(), json=payload)
    assert response.status_code == code
    if case != "valid":
        assert snapshot(qa) == before
    else:
        stored = sql(qa, "SELECT password_hash FROM users WHERE user_id='a'")[0][0]
        assert stored != payload["new_password"] and verify_password(payload["new_password"], stored)
        assert not verify_password(payload["current_password"], stored)
        assert sql(qa, "SELECT * FROM users WHERE user_id='b'")[0] == before[0][1]
