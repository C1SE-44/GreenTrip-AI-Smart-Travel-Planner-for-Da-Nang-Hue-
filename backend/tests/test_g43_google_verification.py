"""Real offline JWT signature checks; mocked Google certificate HTTP and account DB."""
import json
import time
from datetime import datetime, timezone
from unittest.mock import MagicMock

import jwt
import pytest
import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from google.auth import exceptions as google_errors
from google.oauth2 import id_token

from app.auth import router, service
from app.config import Settings
from app.main import app


@pytest.fixture(scope="module")
def key():
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public = private.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()
    return private, public


@pytest.fixture
def qa(monkeypatch, key):
    settings = Settings(_env_file=None, APP_ENV="test", GOOGLE_CLIENT_ID="g43-client",
                        JWT_SECRET_KEY="g43-disposable-secret-only-offline-tests-2026")
    monkeypatch.setattr(service, "get_settings", lambda: settings)
    response = MagicMock(status_code=200, headers={})
    response.content = json.dumps({"qa-key": key[1]}).encode()
    http = MagicMock(return_value=response)
    monkeypatch.setattr(requests.Session, "request", http)
    database = MagicMock()
    monkeypatch.setattr(router, "get_connection", database)
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, http, database, settings


def token(key, **changes):
    claims = {"sub": "google-qa", "email": "qa@example.invalid", "name": "QA",
              "iss": "https://accounts.google.com", "aud": "g43-client", "iat": int(time.time()) - 10,
              "exp": int(time.time()) + 120}
    claims.update(changes)
    return jwt.encode(claims, key[0], algorithm="RS256", headers={"kid": "qa-key"})


def post(qa, credential):
    return qa[0].post("/auth/google", json={"credential": credential})


def test_valid_signature_verification_and_login_with_bounded_transport(qa, key):
    now = datetime.now(timezone.utc)
    cursor = qa[2].return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
    cursor.fetchone.return_value = ("g43-user", "QA", "qa@example.invalid", None, "USER", "ACTIVE", now, now)
    response = post(qa, token(key))
    assert response.status_code == 200, response.text
    assert response.json()["access_token"]
    assert response.json()["user"]["status"] == "ACTIVE"
    assert qa[1].call_args.kwargs["timeout"] == (3, 5)
    assert qa[1].call_count == 1


@pytest.mark.parametrize("case", ["malformed", "expired", "audience", "issuer", "signature"])
def test_invalid_credentials_are_401_with_no_account_lookup(qa, key, case):
    credential = token(key)
    if case == "malformed": credential = "not-a-jwt"
    if case == "expired": credential = token(key, exp=int(time.time()) - 120)
    if case == "audience": credential = token(key, aud="another-client")
    if case == "issuer": credential = token(key, iss="https://example.invalid")
    if case == "signature":
        other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        credential = token((other, "unused"))
    response = post(qa, credential)
    assert response.status_code == 401, response.text
    assert "access_token" not in response.json()
    qa[2].assert_not_called()


@pytest.mark.parametrize("failure", [requests.exceptions.ConnectTimeout("sensitive timeout"),
                                      requests.exceptions.ReadTimeout("sensitive timeout"),
                                      requests.exceptions.ConnectionError("sensitive host")])
def test_transport_failures_are_503_and_never_authenticate(qa, key, failure):
    qa[1].side_effect = failure
    response = post(qa, token(key))
    assert response.status_code == 503, response.text
    if isinstance(failure, requests.exceptions.Timeout):
        assert "quá lâu" in response.json()["detail"]
    assert "sensitive" not in response.text
    assert qa[1].call_args.kwargs["timeout"] == (3, 5)
    qa[2].assert_not_called()


def test_google_certificate_service_503_is_not_invalid_token(qa, key):
    qa[1].return_value.status_code = 503
    assert post(qa, token(key)).status_code == 503
    qa[2].assert_not_called()


def test_malformed_google_certificate_response_is_not_invalid_token(qa, key):
    qa[1].return_value.content = b'not certificate JSON'
    assert post(qa, token(key)).status_code == 503
    qa[2].assert_not_called()


def test_unexpected_failure_is_safe_500_without_granting_access(qa, key, monkeypatch):
    monkeypatch.setattr(id_token, "verify_oauth2_token", MagicMock(side_effect=RuntimeError("secret diagnostic")))
    response = post(qa, token(key))
    assert response.status_code == 500
    assert "secret diagnostic" not in response.text
    qa[2].assert_not_called()


def test_missing_oauth_configuration_is_service_unavailable(qa, key):
    qa[3].GOOGLE_CLIENT_ID = ""
    assert post(qa, token(key)).status_code == 503
    qa[1].assert_not_called()
    qa[2].assert_not_called()


def test_wrapped_timeout_retains_timeout_classification(qa, key, monkeypatch):
    try:
        raise requests.exceptions.ReadTimeout("private")
    except requests.exceptions.ReadTimeout as cause:
        try:
            raise google_errors.TransportError("wrapped") from cause
        except google_errors.TransportError as error:
            wrapped = error
    monkeypatch.setattr(id_token, "verify_oauth2_token", MagicMock(side_effect=wrapped))
    assert "quá lâu" in post(qa, token(key)).json()["detail"]
    qa[2].assert_not_called()
