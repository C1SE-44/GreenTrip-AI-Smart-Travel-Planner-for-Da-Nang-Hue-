"""P0.2 integration checks: authoritative metadata/ideas persistence and SQLite transport non-interference."""
from datetime import timedelta
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.assistant import store, workspaces
from app.auth.service import create_access_token
from app.config import Settings
from app.db import postgres
from app.itineraries import repository
from app.main import app
from app.trips.schedule_validation import vietnam_today


@pytest.fixture
def p02_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "p02_main.sqlite"
    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="",
        TEST_DATABASE_PATH=str(db_path),
    )
    monkeypatch.setattr(postgres, "_SQLITE_DB_PATH", db_path)
    monkeypatch.setattr(postgres, "get_settings", lambda: settings)
    monkeypatch.setattr(repository, "get_settings", lambda: settings)
    monkeypatch.setattr(store, "PATH", tmp_path / "p02_assistant.sqlite")
    workspaces.initialize_store()
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
    repository.ensure_itinerary_tables()
    with postgres.get_connection() as conn:
        for user_id in ("p02-owner", "p02-other"):
            conn.cursor().execute(
                "INSERT INTO users (user_id, full_name, email, status, role) VALUES (%s, %s, %s, 'ACTIVE', 'USER')",
                (user_id, user_id, f"{user_id}@example.invalid"),
            )
        conn.commit()
    headers = {
        user_id: {"Authorization": f"Bearer {create_access_token(user_id)}"}
        for user_id in ("p02-owner", "p02-other")
    }
    with TestClient(app) as client:
        yield client, headers


def _trip_payload(trip_id: str) -> dict:
    return {
        "trip_id": trip_id,
        "title": "Hành trình Đà Nẵng - Huế P0.2",
        "destination": "Đà Nẵng & Huế",
        "start_date": (vietnam_today() + timedelta(days=15)).isoformat(),
        "days_count": 2,
        "days": [
            {
                "day_id": f"day-1-{trip_id}",
                "day_number": 1,
                "title": "Ngày 1 tại Đà Nẵng",
                "stops": [
                    {
                        "stop_id": f"stop-1-{trip_id}",
                        "poi_id": "poi_cau_rong",
                        "title": "Cầu Rồng Đà Nẵng",
                        "city": "Đà Nẵng",
                        "address": "Nguyễn Văn Linh, Hải Châu",
                        "category": "canh-quan",
                        "stop_type": "poi",
                        "source": "idea",
                        "sequence": 0,
                        "duration_minutes": 60,
                        "start_time": "08:00",
                        "end_time": "09:00",
                        "latitude": 16.0611,
                        "longitude": 108.227,
                    }
                ],
            },
            {
                "day_id": f"day-2-{trip_id}",
                "day_number": 2,
                "title": "Ngày 2 tại Huế",
                "stops": [],
            },
        ],
        "metadata": {
            "peopleCount": 2,
            "ideas": ["poi-initial"],
            "pacingLevel": "Balanced",
        },
    }


def _transport_workspace_payload(trip_id: str, mode: str) -> dict:
    return {
        "id": trip_id,
        "title": "Hành trình Đà Nẵng - Huế P0.2",
        "destination": "Đà Nẵng & Huế",
        "daysCount": 2,
        "peopleCount": 2,
        "transportPlan": {
            "version": 1,
            "confirmedAlternatives": [
                {
                    "alternativeId": "confirmed",
                    "itineraryFingerprint": "a" * 64,
                    "selections": [
                        {
                            "legId": "leg-1",
                            "mode": mode,
                            "selectedAt": "2030-01-01T00:00:00Z",
                        }
                    ],
                }
            ],
        },
    }


def test_ideas_and_pacing_persist_across_reload_without_workspace_409(p02_env):
    client, headers = p02_env
    owner = headers["p02-owner"]
    trip_id = "trip-p02-sync-01"

    created = client.post("/my-trips", headers=owner, json=_trip_payload(trip_id))
    assert created.status_code == 201, created.text
    first_updated_at = created.json()["updated_at"]

    # Save transport plan into private SQLite workspace (revision 1).
    ws_save_1 = client.put(
        f"/trip-workspaces/{trip_id}",
        headers=owner,
        json={"data": _transport_workspace_payload(trip_id, "CAR")},
    )
    assert ws_save_1.status_code == 200, ws_save_1.text
    assert ws_save_1.json()["workspaceRevision"] == 1

    # Update ideas & pacingLevel in authoritative PostgreSQL/itineraries metadata.
    patched = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={
            "expected_updated_at": first_updated_at,
            "metadata": {
                "peopleCount": 2,
                "ideas": ["poi-initial", "poi-added-from-explore"],
                "pacingLevel": "Fast",
            },
        },
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["metadata"]["ideas"] == ["poi-initial", "poi-added-from-explore"]
    assert patched.json()["metadata"]["pacingLevel"] == "Fast"
    assert patched.json()["updated_at"] != first_updated_at

    # Reload via GET /my-trips and GET /my-trips/{trip_id} must retain updated ideas & pacing.
    listed = client.get("/my-trips", headers=owner)
    assert listed.status_code == 200
    summary = next(item for item in listed.json() if item["trip_id"] == trip_id)
    assert summary["metadata"]["ideas"] == ["poi-initial", "poi-added-from-explore"]
    assert summary["metadata"]["pacingLevel"] == "Fast"

    reloaded = client.get(f"/my-trips/{trip_id}", headers=owner)
    assert reloaded.status_code == 200
    assert reloaded.json()["metadata"]["ideas"] == ["poi-initial", "poi-added-from-explore"]

    # Transport workspace revision must remain untouched so subsequent transport save does not 409.
    ws_save_2 = client.put(
        f"/trip-workspaces/{trip_id}",
        headers=owner,
        json={"data": _transport_workspace_payload(trip_id, "TRAIN"), "expected_revision": 1},
    )
    assert ws_save_2.status_code == 200, ws_save_2.text
    assert ws_save_2.json()["workspaceRevision"] == 2

    # Export PDF still succeeds after metadata & workspace updates.
    exported = client.get(f"/my-trips/{trip_id}/export", headers=owner)
    assert exported.status_code == 200
    assert exported.headers["content-type"] == "application/pdf"
    assert exported.content.startswith(b"%PDF")


def test_patch_my_trip_concurrency_and_authorization(p02_env):
    client, headers = p02_env
    owner = headers["p02-owner"]
    other = headers["p02-other"]
    trip_id = "trip-p02-auth-01"

    created = client.post("/my-trips", headers=owner, json=_trip_payload(trip_id))
    assert created.status_code == 201
    stale_ts = created.json()["updated_at"]

    assert client.patch(f"/my-trips/{trip_id}", json={"metadata": {"ideas": ["x"]}}).status_code == 401
    assert client.patch(f"/my-trips/{trip_id}", headers=other, json={"metadata": {"ideas": ["x"]}}).status_code == 403
    assert client.patch("/my-trips/trip-does-not-exist", headers=owner, json={"metadata": {"ideas": ["x"]}}).status_code == 404

    fresh = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={"expected_updated_at": stale_ts, "metadata": {"ideas": ["poi-1"]}},
    )
    assert fresh.status_code == 200

    stale = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={"expected_updated_at": stale_ts, "metadata": {"ideas": ["poi-2"]}},
    )
    assert stale.status_code == 409
