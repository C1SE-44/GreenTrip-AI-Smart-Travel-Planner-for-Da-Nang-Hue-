"""Google login must not unlock existing accounts; isolated SQLite and Google mock."""
import sqlite3
from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.auth import router, service
from app.auth.schemas import GoogleLoginRequest
from app.config import Settings
from app.db import postgres
from app.itineraries import repository
from app.main import app


@pytest.fixture
def qa(tmp_path, monkeypatch):
    path = tmp_path / "g44.sqlite"
    settings = Settings(_env_file=None, APP_ENV="test", DATABASE_URL="", TEST_DATABASE_PATH=str(path),
                        JWT_SECRET_KEY="g44-isolated-jwt-secret-not-for-live-use-2026")
    monkeypatch.setattr(postgres, "get_settings", lambda: settings)
    monkeypatch.setattr(service, "get_settings", lambda: settings)
    monkeypatch.setattr(repository, "get_settings", lambda: settings)
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
        conn.cursor().execute("INSERT INTO users (user_id,full_name,email,role,status) VALUES ('g44-user','Original Name','qa@example.invalid','USER','ACTIVE')")
        conn.commit()
    repository.ensure_itinerary_tables()
    identity = {"email": "qa@example.invalid", "full_name": "Google Name", "google_id": "verified-subject"}
    monkeypatch.setattr(router, "verify_google_token", lambda _credential: identity.copy())
    mint = Mock(wraps=service.create_access_token)
    monkeypatch.setattr(router, "create_access_token", mint)
    with TestClient(app) as client:
        yield client, path, identity, mint


def users(qa):
    with sqlite3.connect(qa[1]) as conn:
        return conn.execute("SELECT * FROM users ORDER BY user_id").fetchall()


def set_status(qa, status):
    with sqlite3.connect(qa[1]) as conn:
        conn.execute("UPDATE users SET status=? WHERE user_id='g44-user'", (status,))


def login(qa):
    return qa[0].post("/auth/google", json={"credential": "mock-verified-google-token"})


@pytest.mark.parametrize("account_status", ["LOCKED", "DISABLED", "INACTIVE"])
@pytest.mark.parametrize("entry", ["api", "legacy-handler"])
def test_non_active_account_is_not_reactivated_or_issued_jwt(qa, account_status, entry):
    old_jwt = service.create_access_token("g44-user")
    old_auth = {"Authorization": f"Bearer {old_jwt}"}
    assert qa[0].get("/auth/me", headers=old_auth).status_code == 200
    set_status(qa, account_status)
    before = users(qa)
    if entry == "api":
        response = login(qa)
        assert response.status_code == 403
        assert "access_token" not in response.json()
        assert "otp_session_token" not in response.json()
        assert "set-cookie" not in response.headers
    else:
        # There is one registered Google endpoint; also exercise its legacy callable directly.
        with pytest.raises(HTTPException) as error:
            router.google_login(GoogleLoginRequest(credential="mock-verified-google-token"))
        assert error.value.status_code == 403
    qa[3].assert_not_called()
    assert users(qa) == before
    assert qa[0].get("/auth/me", headers=old_auth).status_code == 403
    assert qa[0].get("/my-trips", headers=old_auth).status_code == 403
    assert users(qa) == before


@pytest.mark.parametrize("subject", ["verified-subject", "different-verified-subject"])
def test_active_account_matches_normalized_email_without_mutating_existing_row(qa, subject):
    qa[2].update(email="  QA@EXAMPLE.INVALID  ", google_id=subject)
    before = users(qa)
    response = login(qa)
    assert response.status_code == 200, response.text
    assert response.json()["user"]["user_id"] == "g44-user"
    assert service.decode_access_token(response.json()["access_token"]) == "g44-user"
    assert users(qa) == before
    qa[3].assert_called_once_with("g44-user")


def test_valid_new_google_account_is_provisioned_active_and_reused(qa):
    qa[2].update(email="new@example.invalid", google_id="new-verified-subject")
    first = login(qa)
    assert first.status_code == 200, first.text
    user = first.json()["user"]
    assert user["status"] == "ACTIVE"
    assert user["user_id"] != "g44-user"
    assert service.decode_access_token(first.json()["access_token"]) == user["user_id"]
    before = users(qa)
    assert len(before) == 2
    second = login(qa)
    assert second.status_code == 200
    assert second.json()["user"]["user_id"] == user["user_id"]
    assert users(qa) == before
    assert qa[0].get("/auth/me", headers={"Authorization": f"Bearer {second.json()['access_token']}"}).status_code == 200


def test_changing_verified_subject_does_not_bypass_locked_email_match(qa):
    set_status(qa, "LOCKED")
    before = users(qa)
    qa[2].update(email="QA@example.invalid", google_id="another-verified-subject")
    assert login(qa).status_code == 403
    qa[3].assert_not_called()
    assert users(qa) == before
