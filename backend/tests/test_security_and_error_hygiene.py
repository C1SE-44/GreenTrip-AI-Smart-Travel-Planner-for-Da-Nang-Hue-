"""Tests for HTTP security headers, X-Request-ID propagation, and error hygiene."""

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import main


def test_health_includes_security_headers_and_request_id() -> None:
    with TestClient(main.app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "geolocation=(self)" in response.headers["permissions-policy"]
    assert len(response.headers.get("x-request-id", "")) >= 16


def test_request_id_propagates_safe_value_and_replaces_invalid_value() -> None:
    with TestClient(main.app) as client:
        safe = client.get("/health", headers={"X-Request-ID": "trace-abc_123.ok"})
        unsafe = client.get("/health", headers={"X-Request-ID": "bad id with spaces; DROP TABLE"})
        oversized = client.get("/health", headers={"X-Request-ID": "a" * 120})

    assert safe.headers["x-request-id"] == "trace-abc_123.ok"
    assert unsafe.headers["x-request-id"] != "bad id with spaces; DROP TABLE"
    assert len(unsafe.headers["x-request-id"]) == 32
    assert len(oversized.headers["x-request-id"]) == 32


def test_unhandled_exception_hides_stack_trace_and_secrets() -> None:
    target = FastAPI()
    main.configure_security_and_error_hygiene(target)

    @target.get("/boom")
    def boom() -> dict[str, str]:
        raise RuntimeError("Database secret_api_key_xyz987 failed on table users")

    with TestClient(target, raise_server_exceptions=False) as client:
        response = client.get("/boom", headers={"X-Request-ID": "req-500-check"})

    assert response.status_code == 500
    payload = response.json()
    assert payload["request_id"] == "req-500-check"
    assert "secret_api_key_xyz987" not in response.text
    assert "RuntimeError" not in response.text
    assert "Traceback" not in response.text
    assert response.headers["x-request-id"] == "req-500-check"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
