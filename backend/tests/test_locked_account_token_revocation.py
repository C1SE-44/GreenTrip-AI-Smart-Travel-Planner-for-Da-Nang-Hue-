from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3
import sys

from fastapi.testclient import TestClient
import jwt
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.assistant import store, workspaces
from app.auth import dependencies as auth_dependencies
from app.auth.password import hash_password
from app.config import get_settings
from app.db import postgres
from app.main import app
from app.trips import itinerary_repository
from app.trips.schedule_validation import vietnam_today

USER_A = "10000000-0000-4000-8000-00000000000a"
USER_B = "10000000-0000-4000-8000-00000000000b"
PASSWORD = "RevocationTestPassword!123"


@pytest.fixture
def isolated_revocation_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    db_path = tmp_path / "t014_revocation.sqlite"
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("ALLOW_SQLITE_FALLBACK", "true")
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("SQLITE_DB_PATH", str(db_path))
    monkeypatch.setenv("TEST_DATABASE_PATH", str(db_path))
    monkeypatch.setenv("JWT_SECRET_KEY", "t014-revocation-test-jwt-secret-key-32-chars")
    monkeypatch.setenv("JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(postgres, "_SQLITE_DB_PATH", db_path)
    monkeypatch.setattr(store, "PATH", tmp_path / "t014_assistant.db")
    monkeypatch.setattr("app.itineraries.routing_service.call_google_compute_routes", lambda *args, **kwargs: {"routes": []})
    get_settings.cache_clear()

    store.initialize_store()
    workspaces.initialize_store()
    pw_hash = hash_password(PASSWORD)
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
        with conn.cursor() as cur:
            for uid, email in [(USER_A, "t014-a@example.invalid"), (USER_B, "t014-b@example.invalid")]:
                cur.execute(
                    "INSERT INTO users (user_id, full_name, email, password_hash, role, status) VALUES (%s, %s, %s, %s, 'USER', 'ACTIVE')",
                    (uid, f"User {uid[-1]}", email, pw_hash),
                )
        conn.commit()

    yield db_path
    get_settings.cache_clear()


def _trip_payload(trip_id: str, title: str = "T014 Private Trip") -> dict:
    start_date = (vietnam_today() + timedelta(days=6)).isoformat()
    return {
        "trip_id": trip_id,
        "title": title,
        "destination": "Đà Nẵng",
        "start_date": start_date,
        "days_count": 1,
        "days": [
            {
                "day_id": f"{trip_id}-d1",
                "day_number": 1,
                "date": start_date,
                "title": "Ngày 1",
                "note": "",
                "stops": [
                    {
                        "stop_id": f"{trip_id}-s1",
                        "poi_id": "poi_cau_rong",
                        "title": "Cầu Rồng",
                        "city": "Đà Nẵng",
                        "category": "checkin",
                        "sequence": 0,
                        "start_time": "09:00",
                        "end_time": "10:00",
                        "latitude": 16.061,
                        "longitude": 108.227,
                    },
                    {
                        "stop_id": f"{trip_id}-s2",
                        "poi_id": "poi_ngu_hanh_son",
                        "title": "Ngũ Hành Sơn",
                        "city": "Đà Nẵng",
                        "category": "canh-quan",
                        "sequence": 1,
                        "start_time": "14:00",
                        "end_time": "15:00",
                        "latitude": 16.003,
                        "longitude": 108.263,
                    },
                ],
            }
        ],
    }


def test_t014_locked_and_disabled_account_revokes_existing_jwt_and_allows_reactivation(
    isolated_revocation_env: Path,
) -> None:
    db_path = isolated_revocation_env
    trip_a = "t014-trip-a"
    trip_b = "t014-trip-b"
    sample_id = "sample-t014-public"

    itinerary_repository.save_itinerary(
        itinerary_repository.TripItinerarySyncRequest(**_trip_payload(sample_id, "Sample Public")),
        user_id=None,
        allow_sample_write=True,
    )

    with TestClient(app) as client:
        login_a = client.post("/auth/login", json={"email": "t014-a@example.invalid", "password": PASSWORD})
        login_b = client.post("/auth/login", json={"email": "t014-b@example.invalid", "password": PASSWORD})
        assert login_a.status_code == 200
        assert login_b.status_code == 200
        headers_a = {"Authorization": f"Bearer {login_a.json()['access_token']}"}
        headers_b = {"Authorization": f"Bearer {login_b.json()['access_token']}"}

        # 1. ACTIVE + valid JWT -> allowed across private routes
        assert client.post("/my-trips", json=_trip_payload(trip_a), headers=headers_a).status_code == 201
        assert client.post("/my-trips", json=_trip_payload(trip_b, "Trip B"), headers=headers_b).status_code == 201
        assert (
            client.put(
                f"/trip-workspaces/{trip_a}",
                headers=headers_a,
                json={"data": {"id": trip_a, "title": "Workspace A", "destination": "Đà Nẵng", "daysCount": 1}},
            ).status_code
            == 200
        )
        assert client.get("/auth/me", headers=headers_a).status_code == 200
        assert client.get(f"/my-trips/{trip_a}", headers=headers_a).status_code == 200

        # A/B isolation holds while both ACTIVE
        assert client.get(f"/my-trips/{trip_b}", headers=headers_a).status_code == 403
        assert client.get(f"/my-trips/{trip_a}", headers=headers_b).status_code == 403

        # 2. LOCKED + valid unexpired JWT -> ALL private endpoints reject immediately (403)
        for locked_status in ("LOCKED", "DISABLED"):
            with sqlite3.connect(db_path) as conn:
                conn.execute("UPDATE users SET status = ? WHERE user_id = ?", (locked_status, USER_A))
                conn.commit()

            assert client.post("/auth/login", json={"email": "t014-a@example.invalid", "password": PASSWORD}).status_code == 403
            assert client.get("/auth/me", headers=headers_a).status_code == 403
            assert client.patch("/auth/me", headers=headers_a, json={"full_name": "Should Fail"}).status_code == 403
            assert client.get("/my-trips", headers=headers_a).status_code == 403
            assert client.post("/my-trips", json=_trip_payload(trip_a, "Mutated"), headers=headers_a).status_code == 403
            assert client.get(f"/my-trips/{trip_a}", headers=headers_a).status_code == 403
            assert client.patch(f"/my-trips/{trip_a}", json={"title": "Mutated"}, headers=headers_a).status_code == 403
            assert client.delete(f"/my-trips/{trip_a}", headers=headers_a).status_code == 403
            assert client.get(f"/trips/{trip_a}/itinerary", headers=headers_a).status_code == 403
            assert client.put(f"/trips/{trip_a}/itinerary", json=_trip_payload(trip_a, "Mutated"), headers=headers_a).status_code == 403
            assert client.get(f"/itineraries/{trip_a}/days/1/route", headers=headers_a).status_code == 403
            assert (
                client.post(
                    f"/itineraries/{trip_a}/days/1/segment-transport",
                    headers=headers_a,
                    json={"segment_index": 0, "selected_mode": "taxi_car", "priority_profile": "balanced"},
                ).status_code
                == 403
            )
            assert client.get(f"/trip-workspaces/{trip_a}", headers=headers_a).status_code == 403
            assert client.get("/assistant/conversations?mode=discover", headers=headers_a).status_code == 403

            # Public endpoints stay accessible without token; User B stays unaffected
            assert client.get("/health").status_code == 200
            assert client.get(f"/trips/{sample_id}/itinerary").status_code == 200
            assert client.get(f"/my-trips/{trip_b}", headers=headers_b).status_code == 200
            assert client.get(f"/my-trips/{trip_a}", headers=headers_b).status_code == 403

        # 3. Unlock back to ACTIVE -> existing unexpired JWT works again, still isolated from B
        with sqlite3.connect(db_path) as conn:
            conn.execute("UPDATE users SET status = 'ACTIVE' WHERE user_id = ?", (USER_A,))
            conn.commit()

        res_me = client.get("/auth/me", headers=headers_a)
        assert res_me.status_code == 200
        assert res_me.json()["user_id"] == USER_A
        res_trip = client.get(f"/my-trips/{trip_a}", headers=headers_a)
        assert res_trip.status_code == 200
        assert res_trip.json()["title"] == "T014 Private Trip"
        assert client.get(f"/my-trips/{trip_b}", headers=headers_a).status_code == 403


def test_t014_forged_expired_deleted_user_and_db_error_fail_closed(
    isolated_revocation_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = isolated_revocation_env
    settings = get_settings()

    expired_token = jwt.encode(
        {
            "sub": USER_A,
            "type": "access",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    forged_token = jwt.encode(
        {
            "sub": USER_A,
            "type": "access",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
        },
        "wrong-signing-key-should-fail-verification",
        algorithm=settings.JWT_ALGORITHM,
    )

    with TestClient(app) as client:
        for bad_headers in [
            {},
            {"Authorization": f"Bearer {expired_token}"},
            {"Authorization": f"Bearer {forged_token}"},
        ]:
            assert client.get("/my-trips", headers=bad_headers).status_code == 401
            assert client.get("/auth/me", headers=bad_headers).status_code == 401

        login_a = client.post("/auth/login", json={"email": "t014-a@example.invalid", "password": PASSWORD})
        assert login_a.status_code == 200
        headers_a = {"Authorization": f"Bearer {login_a.json()['access_token']}"}

        # DB failure during status check must NOT grant access (503 fail-closed)
        def broken_db():
            raise RuntimeError("simulated DB outage")

        monkeypatch.setattr(auth_dependencies, "get_connection", broken_db)
        assert client.get("/my-trips", headers=headers_a).status_code == 503
        assert client.post("/my-trips", json=_trip_payload("t014-should-fail"), headers=headers_a).status_code == 503
        assert client.get("/itineraries/t014-any/days/1/route", headers=headers_a).status_code == 503
        monkeypatch.undo()

        # Deleted user row must also reject existing JWT (401)
        with sqlite3.connect(db_path) as conn:
            conn.execute("DELETE FROM users WHERE user_id = ?", (USER_A,))
            conn.commit()
        assert client.get("/my-trips", headers=headers_a).status_code == 401
