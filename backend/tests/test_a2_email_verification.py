"""T007: real JWTs and disposable SQLite; no email or external service calls."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier

import jwt
import pytest

from app.auth import router, service
from test_a1_auth_security import qa, snapshot, sql


def token(qa, **changes):
    user_id, email = sql(qa, "SELECT user_id,email FROM users WHERE user_id='a'")[0]
    expiry = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    sql(qa, "INSERT INTO email_otps(email,otp_code,purpose,expires_at) VALUES (?,?,?,?)", (email, "123456", "EMAIL_VERIFICATION", expiry))
    challenge_id = sql(qa, "SELECT id FROM email_otps WHERE email=? ORDER BY id DESC LIMIT 1", (email,))[0][0]
    claims = {"sub": email, "uid": user_id,
              "jti": str(challenge_id),
              "type": "email_verification", "exp": datetime.now(timezone.utc) + timedelta(hours=1)}
    claims.update(changes)
    return jwt.encode(claims, qa[3].JWT_SECRET_KEY, algorithm="HS256")


@pytest.mark.parametrize("status", ["LOCKED", "DISABLED", "INACTIVE", "SUSPENDED"])
def test_blocked_status_cannot_be_reactivated_or_resent(qa, status):
    credential = token(qa)
    sql(qa, "UPDATE users SET status=? WHERE user_id='a'", (status,))
    before = snapshot(qa)
    for endpoint, payload in [("verify-email", {"token": credential}),
                              ("resend-verification", {"email": "a@example.invalid"})]:
        response = qa[0].post("/auth/" + endpoint, json=payload)
        assert response.status_code == 403
        assert "access_token" not in response.json()
        assert snapshot(qa) == before
    assert qa[2] == []


@pytest.mark.parametrize("status", ["ACTIVE", "PENDING"])
def test_verification_consumes_token_once_without_elevating_role(qa, status):
    sql(qa, "UPDATE users SET status=? WHERE user_id='a'", (status,))
    credential = token(qa)
    other = sql(qa, "SELECT * FROM users WHERE user_id='b'")
    response = qa[0].post("/auth/verify-email", json={"token": credential})
    assert response.status_code == 200
    assert "access_token" not in response.json()
    assert sql(qa, "SELECT status,role FROM users WHERE user_id='a'") == [("ACTIVE", "USER")]
    after = snapshot(qa)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 400
    assert snapshot(qa) == after
    assert sql(qa, "SELECT * FROM users WHERE user_id='b'") == other


@pytest.mark.parametrize("case", ["expired", "wrong-purpose", "wrong-user", "wrong-email", "missing-binding", "missing-exp", "invalid-signature", "malformed-sub"])
def test_invalid_token_does_not_mutate_accounts(qa, case):
    changes = {}
    if case == "expired": changes["exp"] = datetime.now(timezone.utc) - timedelta(seconds=1)
    if case == "wrong-purpose": changes["type"] = "access"
    if case == "wrong-user": changes["uid"] = "b"
    if case == "wrong-email": changes["sub"] = "b@example.invalid"
    if case == "malformed-sub": changes["sub"] = ["a@example.invalid"]
    credential = token(qa, **changes)
    if case in ("missing-binding", "missing-exp"):
        claims = jwt.decode(credential, qa[3].JWT_SECRET_KEY, algorithms=["HS256"])
        claims.pop("uid" if case == "missing-binding" else "exp")
        credential = jwt.encode(claims, qa[3].JWT_SECRET_KEY, algorithm="HS256")
    if case == "invalid-signature":
        credential = credential.rsplit(".", 1)[0] + ".invalid"
    before = snapshot(qa)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 400
    assert snapshot(qa) == before


def test_old_token_cannot_activate_replacement_account_with_same_email(qa):
    credential = token(qa)
    sql(qa, "DELETE FROM users WHERE user_id='a'")
    sql(qa, "INSERT INTO users(user_id,full_name,email,status) VALUES ('replacement','Replacement','a@example.invalid','PENDING')")
    before = snapshot(qa)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 400
    assert snapshot(qa) == before


def test_pending_resend_invalidates_previous_token_and_new_link_works_once(qa):
    sql(qa, "UPDATE users SET status='PENDING' WHERE user_id='a'")
    old = token(qa)
    response = qa[0].post("/auth/resend-verification", json={"email": " A@EXAMPLE.INVALID "})
    assert response.status_code == 200
    assert len(qa[2]) == 1
    new = qa[2][0][2]
    assert new != old
    assert qa[0].post("/auth/verify-email", json={"token": old}).status_code == 400
    assert qa[0].post("/auth/verify-email", json={"token": new}).status_code == 200
    assert qa[0].post("/auth/verify-email", json={"token": new}).status_code == 400


def test_current_signup_provisions_active_and_issues_bound_link(qa):
    response = qa[0].post("/auth/signup", json={"full_name": "New QA", "email": "new@example.invalid", "password": "NewPassword123!"})
    assert response.status_code == 201
    user = response.json()["user"]
    assert user["status"] == "ACTIVE" and user["role"] == "USER"
    credential = qa[2][0][2]
    claims = jwt.decode(credential, qa[3].JWT_SECRET_KEY, algorithms=["HS256"])
    assert claims["uid"] == user["user_id"] and claims["sub"] == user["email"]
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 200
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 400


def test_concurrent_verification_cannot_consume_twice(qa):
    sql(qa, "UPDATE users SET status='PENDING' WHERE user_id='a'")
    credential = token(qa)
    start = Barrier(2)
    def verify(_):
        start.wait(timeout=5)
        return qa[0].post("/auth/verify-email", json={"token": credential}).status_code
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(verify, range(2))) == [200, 400]


def test_active_resend_keeps_existing_idempotent_response_without_mail(qa):
    before = snapshot(qa)
    assert qa[0].post("/auth/resend-verification", json={"email": "a@example.invalid"}).status_code == 200
    assert snapshot(qa) == before
    assert qa[2] == []


def test_used_link_stays_used_after_profile_timestamp_is_restored(qa):
    old_timestamp = sql(qa, "SELECT updated_at FROM users WHERE user_id='a'")[0][0]
    credential = token(qa)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 200
    sql(qa, "UPDATE users SET full_name='Edited', updated_at=? WHERE user_id='a'", (old_timestamp,))
    before = snapshot(qa)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 400
    assert snapshot(qa) == before


def test_email_challenge_cannot_be_used_as_login_otp(qa):
    token(qa)
    before = snapshot(qa)
    payload = {"email": "a@example.invalid", "otp_code": "123456",
               "otp_session_token": service.create_otp_session_token("a@example.invalid", "a")}
    assert qa[0].post("/auth/verify-otp", json=payload).status_code == 400
    assert snapshot(qa) == before


@pytest.mark.parametrize("case", ["expired-record", "wrong-purpose", "wrong-email", "missing-record"])
def test_persisted_challenge_must_match_and_remain_valid(qa, case):
    credential = token(qa)
    if case == "expired-record":
        sql(qa, "UPDATE email_otps SET expires_at=?", ((datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat(),))
    if case == "wrong-purpose": sql(qa, "UPDATE email_otps SET purpose='GOOGLE_2FA'")
    if case == "wrong-email": sql(qa, "UPDATE email_otps SET email='b@example.invalid'")
    if case == "missing-record": sql(qa, "DELETE FROM email_otps")
    before = snapshot(qa)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 400
    assert snapshot(qa) == before


def test_resend_token_creation_failure_rolls_back_challenge_and_sends_nothing(qa, monkeypatch):
    sql(qa, "UPDATE users SET status='PENDING' WHERE user_id='a'")
    before = snapshot(qa)
    def unavailable(*_args, **_kwargs):
        raise service.AuthServiceUnavailable()
    monkeypatch.setattr(router, "create_verification_token", unavailable)
    assert qa[0].post("/auth/resend-verification", json={"email": "a@example.invalid"}).status_code == 500
    assert snapshot(qa) == before
    assert qa[2] == []


def test_verification_commit_failure_does_not_consume_link(qa, monkeypatch):
    credential = token(qa)
    before = snapshot(qa)
    original = router.get_connection
    def failed_connection():
        connection = original()
        def fail():
            raise RuntimeError("injected commit failure")
        connection.commit = fail
        return connection
    monkeypatch.setattr(router, "get_connection", failed_connection)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 500
    assert snapshot(qa) == before
    monkeypatch.setattr(router, "get_connection", original)
    assert qa[0].post("/auth/verify-email", json={"token": credential}).status_code == 200
