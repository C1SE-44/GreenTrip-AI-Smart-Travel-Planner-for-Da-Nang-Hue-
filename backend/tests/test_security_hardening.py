from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.main import app
from app.rate_limit import rate_limiter


def test_production_rejects_default_or_short_jwt_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(_env_file=None)

    monkeypatch.setenv("JWT_SECRET_KEY", "change-me")
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(_env_file=None)

    monkeypatch.setenv("JWT_SECRET_KEY", "too-short-secret")
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(_env_file=None)


def test_production_accepts_strong_jwt_secret_and_dev_allows_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", "a-very-strong-production-secret-key-32chars!")
    monkeypatch.setenv("DATABASE_URL", "postgresql://test.invalid/greentrip")
    monkeypatch.setenv("FRONTEND_URL", "https://example.com")
    monkeypatch.setenv("PUBLIC_API_URL", "https://example.com/api")
    prod_settings = Settings(_env_file=None)
    assert prod_settings.APP_ENV == "production"

    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    dev_settings = Settings(_env_file=None)
    assert dev_settings.APP_ENV == "development"


def test_login_rate_limit_blocks_excess_requests_and_isolates_ip() -> None:
    # Starlette 0.38 (pinned by FastAPI 0.115) has no TestClient(client=...).
    # Set the ASGI peer address, not a spoofable forwarding header.
    class PeerAddressApp:
        def __init__(self, host):
            self.host = host

        async def __call__(self, scope, receive, send):
            if scope["type"] == "http":
                scope = {**scope, "client": (self.host, 50000)}
            await app(scope, receive, send)

    client_a = TestClient(PeerAddressApp("203.0.113.10"))
    client_b = TestClient(PeerAddressApp("203.0.113.99"))
    with patch("app.auth.router.authenticate_user", return_value=None):
        for _ in range(10):
            resp = client_a.post(
                "/auth/login",
                json={"email": "user@example.com", "password": "wrong-password"},
            )
            assert resp.status_code == 401

        blocked = client_a.post(
            "/auth/login",
            headers={"X-Forwarded-For": "203.0.113.99", "X-Real-IP": "203.0.113.99"},
            json={"email": "user@example.com", "password": "wrong-password"},
        )
        assert blocked.status_code == 429
        assert int(blocked.headers["Retry-After"]) >= 1

        # A different client IP should remain unaffected.
        other_ip = client_b.post(
            "/auth/login",
            json={"email": "user@example.com", "password": "wrong-password"},
        )
        assert other_ip.status_code == 401


def test_rate_limit_can_be_disabled_via_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()
    try:
        client = TestClient(app)
        with patch("app.auth.router.authenticate_user", return_value=None):
            for _ in range(12):
                resp = client.post(
                    "/auth/login",
                    json={"email": "user@example.com", "password": "wrong-password"},
                    headers={"X-Forwarded-For": "198.51.100.5"},
                )
                assert resp.status_code == 401
    finally:
        get_settings.cache_clear()
        rate_limiter.reset()


def test_copilot_chat_rate_limit_returns_429_after_20_requests() -> None:
    client = TestClient(app)
    payload = {
        "message": "Gợi ý quán chay",
        "trip_context": {
            "destination": "Đà Nẵng",
            "days_count": 2,
            "current_day": 1,
        },
    }
    fake_reply = {
        "reply_text": "Ok",
        "intent": "qa",
        "suggested_pois": [],
        "action_type": "none",
    }
    with patch("app.trips.router.get_connection", return_value=object()), patch(
        "app.trips.router.process_copilot_chat", return_value=fake_reply
    ):
        for _ in range(20):
            resp = client.post(
                "/trips/copilot/chat",
                json=payload,
                headers={"X-Forwarded-For": "198.51.100.77"},
            )
            assert resp.status_code == 200

        blocked = client.post(
            "/trips/copilot/chat",
            json=payload,
            headers={"X-Forwarded-For": "198.51.100.77"},
        )
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers


def test_check_email_and_verify_email_enforce_rate_limits() -> None:
    client = TestClient(app)

    class _FakeCursor:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def execute(self, *_args):
            return None

        def fetchone(self):
            return None

    class _FakeConn:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def cursor(self):
            return _FakeCursor()

    with patch("app.auth.router.get_connection", return_value=_FakeConn()):
        for _ in range(20):
            resp = client.post("/auth/check-email", json={"email": "probe@example.com"})
            assert resp.status_code == 200
        blocked_check = client.post("/auth/check-email", json={"email": "probe@example.com"})
        assert blocked_check.status_code == 429
        assert "Retry-After" in blocked_check.headers

    with patch("app.auth.router.verify_email_token", return_value=None):
        for _ in range(10):
            resp = client.post("/auth/verify-email", json={"token": "invalid-token"})
            assert resp.status_code == 400
        blocked_verify = client.post("/auth/verify-email", json={"token": "invalid-token"})
        assert blocked_verify.status_code == 429
        assert "Retry-After" in blocked_verify.headers
