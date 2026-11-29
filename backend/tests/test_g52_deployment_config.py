"""Production configuration, real CORS middleware, and read-only readiness with fake PG."""
import hashlib
import json
from pathlib import Path
from unittest.mock import MagicMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest
import yaml

from app import main, readiness
from app.assistant import bootstrap, store
from app.config import Settings


def settings(**changes):
    return Settings(_env_file=None, **{
        "APP_ENV": "production", "JWT_SECRET_KEY": "g52-only-test-secret-at-least-32-characters",
        "DATABASE_URL": "postgresql://fake-qa-only/not-contacted",
        "FRONTEND_URL": "https://demo.example.invalid", "PUBLIC_API_URL": "https://demo.example.invalid/api",
        "CORS_ORIGINS": "", **changes,
    })


def test_development_keeps_local_origins_and_experimental_default_false():
    config = settings(APP_ENV="development", FRONTEND_URL="http://localhost:5173", PUBLIC_API_URL="", DATABASE_URL="")
    assert "http://localhost:5173" in config.cors_allowed_origins
    assert "http://127.0.0.1:3000" in config.cors_allowed_origins
    assert config.ENABLE_EXPERIMENTAL_IN_TRIP_COMMUNITY is False
    assert not config.experimental_in_trip_community_enabled


@pytest.mark.parametrize("changes", [
    {"FRONTEND_URL": ""}, {"PUBLIC_API_URL": ""}, {"DATABASE_URL": ""},
    {"FRONTEND_URL": "https://localhost"}, {"PUBLIC_API_URL": "http://127.0.0.1:8000"},
    {"FRONTEND_URL": "https://127.0.0.1"}, {"FRONTEND_URL": "https://[::1]"},
    {"FRONTEND_URL": "https://0.0.0.0"}, {"FRONTEND_URL": "https://user:password@example.invalid"},
    {"FRONTEND_URL": "https://demo.example.invalid?"}, {"FRONTEND_URL": "https://demo.example.invalid:0"},
    {"DATABASE_URL": "https://not-a-postgres-connection.invalid"},
    {"FRONTEND_URL": "https://demo.example.invalid/path"}, {"FRONTEND_URL": "https://bad host"},
    {"CORS_ORIGINS": "*"}, {"CORS_ORIGINS": "https://*.example.invalid"},
    {"CORS_ORIGINS": "http://localhost:5173"}, {"APP_ENV": "produciton"}, {"JWT_SECRET_KEY": "change-me"},
])
def test_unsafe_production_config_fails_fast(changes):
    with pytest.raises(ValidationError): settings(**changes)


def test_validation_error_does_not_echo_credentials():
    with pytest.raises(ValidationError) as error:
        settings(DATABASE_URL="postgresql://private:do-not-print@host/db", FRONTEND_URL="*")
    assert "do-not-print" not in str(error.value)


def test_development_cannot_enable_wildcard_credentials():
    with pytest.raises(ValidationError): settings(APP_ENV="development", FRONTEND_URL="*")


def test_cors_normalizes_equivalent_declared_origin_without_adding_hosts():
    config = settings(FRONTEND_URL="https://DEMO.example.invalid:443/", CORS_ORIGINS="https://demo.example.invalid")
    assert config.cors_allowed_origins == ["https://demo.example.invalid"]


@pytest.mark.parametrize("env", ["production", "staging"])
def test_real_cors_preflight_and_responses_only_allow_declared_origins(env):
    config = settings(APP_ENV=env, CORS_ORIGINS="https://review.example.invalid,https://review.example.invalid/")
    assert config.cors_allowed_origins == ["https://demo.example.invalid", "https://review.example.invalid"]
    target = FastAPI()
    main.configure_cors(target, config)
    @target.get("/probe")
    def probe(): return {"ok": True}
    with TestClient(target) as client:
        for origin in config.cors_allowed_origins:
            preflight = client.options("/probe", headers={"Origin": origin, "Access-Control-Request-Method": "POST",
                                                          "Access-Control-Request-Headers": "authorization,content-type"})
            assert preflight.status_code == 200
            assert preflight.headers["access-control-allow-origin"] == origin
            assert preflight.headers["access-control-allow-credentials"] == "true"
        for origin in ("http://localhost:5173", "https://foreign.example.invalid"):
            preflight = client.options("/probe", headers={"Origin": origin, "Access-Control-Request-Method": "POST"})
            assert preflight.status_code == 400
            assert "access-control-allow-origin" not in preflight.headers
            actual = client.get("/probe", headers={"Origin": origin})
            assert "access-control-allow-origin" not in actual.headers
        # CORS is a browser policy, not an authentication gate.
        assert client.get("/probe").status_code == 200


@pytest.fixture
def ready_env(tmp_path, monkeypatch):
    path = tmp_path / "sessions.db"
    monkeypatch.setattr(store, "PATH", path)
    bootstrap.initialize_private_stores(Settings(_env_file=None, APP_ENV="test", TEST_DATABASE_PATH=str(tmp_path / "main.sqlite")))
    config = settings()
    monkeypatch.setattr(main, "get_settings", lambda: config)
    pg = MagicMock()
    monkeypatch.setattr(readiness, "connect", pg)
    return path, config, pg


def test_readiness_probes_are_read_only_and_keep_liveness_separate(ready_env):
    path, _, pg = ready_env
    files = [path, path.with_name("sessions_trips.db")]
    before = [hashlib.sha256(p.read_bytes()).hexdigest() for p in files]
    client = TestClient(main.app)  # No lifespan: fixture already bootstrapped disposable storage.
    assert client.get("/health").status_code == 200
    response = client.get("/ready")
    assert response.status_code == 200
    assert response.headers['cache-control'] == 'no-store'
    assert response.json() == {"status": "ready", "checks": {"postgresql": True, "private_storage": True}}
    assert pg.call_args.kwargs["connect_timeout"] == 3
    assert "default_transaction_read_only=on" in pg.call_args.kwargs["options"]
    cursor = pg.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
    assert all(call.args[0].startswith("SELECT ") for call in cursor.execute.call_args_list)
    assert [hashlib.sha256(p.read_bytes()).hexdigest() for p in files] == before


def test_readiness_db_failure_is_sanitized_503_but_health_stays_200(ready_env):
    _, _, pg = ready_env
    pg.side_effect = RuntimeError("private-password-and-host")
    client = TestClient(main.app)
    response = client.get("/ready")
    assert response.status_code == 503
    assert response.json()["checks"]["postgresql"] is False
    assert "private-password" not in response.text
    assert client.get("/health").status_code == 200


def test_readiness_missing_private_file_does_not_create_it(ready_env):
    path, _, _ = ready_env
    workspace = path.with_name("sessions_trips.db")
    workspace.unlink()
    response = TestClient(main.app).get("/ready")
    assert response.status_code == 503
    assert response.json()["checks"]["private_storage"] is False
    assert not workspace.exists()


def test_readiness_schema_failure_is_503(ready_env):
    _, _, pg = ready_env
    cursor = pg.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
    cursor.execute.side_effect = RuntimeError("missing schema")
    assert TestClient(main.app).get("/ready").status_code == 503


def test_production_compose_storage_and_worker_contract():
    root = Path(__file__).resolve().parents[2]
    compose = yaml.safe_load((root / "docker-compose.prod.yml").read_text(encoding="utf-8"))
    backend = compose["services"]["backend"]
    assert backend["environment"]["APP_DATA_DIR"] == "/var/lib/greentrip"
    assert backend["environment"]["ASSISTANT_STORE_PATH"] == "/var/lib/greentrip/assistant_sessions.db"
    assert backend["environment"]["UVICORN_WORKERS"] == "1"
    assert backend["deploy"]["replicas"] == 1
    assert "private_data:/var/lib/greentrip" in backend["volumes"]
    assert "GREENTRIP_DATA_VOLUME:?" in compose["volumes"]["private_data"]["name"]
    assert "FRONTEND_URL:?" in backend["environment"]["FRONTEND_URL"]
    assert "PUBLIC_API_URL:?" in backend["environment"]["PUBLIC_API_URL"]
    docker = (root / "backend/Dockerfile.prod").read_text(encoding="utf-8")
    assert '"--workers", "1"' in docker
    assert "--uid 10001" in docker and "chown appuser:appgroup /var/lib/greentrip" in docker
    assert "/ready" in docker
    for key in ("VITE_API_URL", "VITE_API_BASE_URL"):
        assert compose["services"]["frontend"]["build"]["args"][key] == "/api"
