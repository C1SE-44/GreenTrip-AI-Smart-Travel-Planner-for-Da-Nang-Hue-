"""Existing transport workspace API round-trip on two isolated SQLite stores."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.assistant import store, workspaces
from app.auth.service import create_access_token
from app.config import Settings
from app.db import postgres
from app.itineraries import repository
from app.main import app


@pytest.fixture
def qa(tmp_path, monkeypatch):
    settings = Settings(_env_file=None, APP_ENV="test", DATABASE_URL="", TEST_DATABASE_PATH=str(tmp_path / "main.sqlite"))
    monkeypatch.setattr(postgres, "get_settings", lambda: settings)
    monkeypatch.setattr(repository, "get_settings", lambda: settings)
    monkeypatch.setattr(store, "PATH", tmp_path / "assistant.sqlite")
    workspaces.initialize_store()
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
    repository.ensure_itinerary_tables()
    with postgres.get_connection() as conn:
        for user in ("g43-a", "g43-b"):
            conn.cursor().execute("INSERT INTO users (user_id, full_name, email, status, role) VALUES (%s,%s,%s,'ACTIVE','USER')",
                                  (user, user, user + "@example.invalid"))
        for trip in ("g43-trip-A", "g43-trip-B"):
            conn.cursor().execute("INSERT INTO itineraries (trip_id,itinerary_id,user_id,title,destination,days_count,total_days,status) "
                                  "VALUES (%s,%s,'g43-a','QA','Đà Nẵng',1,1,'DRAFT')", (trip, trip))
        conn.commit()
    with TestClient(app) as client:
        yield client, {user: {"Authorization": f"Bearer {create_access_token(user)}"} for user in ("g43-a", "g43-b")}, tmp_path


def payload(trip_id, mode="CAR"):
    return {"id": trip_id, "title": "QA", "destination": "Đà Nẵng", "daysCount": 1, "peopleCount": 2,
            "transportPlan": {"version": 1, "confirmedAlternatives": [{"alternativeId": "confirmed", "itineraryFingerprint": "a" * 64,
                "selections": [{"legId": "leg-1", "mode": mode, "selectedAt": "2030-01-01T00:00:00Z"}]}]}}


@pytest.mark.parametrize("new_mode", ["CAR", "MOTORCYCLE", "BUS", "WALKING"])
def test_save_reload_switch_trip_and_reopen_workspace_store(qa, new_mode):
    client, auth, _ = qa
    for trip_id, mode in (("g43-trip-A", new_mode), ("g43-trip-B", "TRAIN")):
        response = client.put(f"/trip-workspaces/{trip_id}", headers=auth["g43-a"], json={"data": payload(trip_id, mode)})
        assert response.status_code == 200, response.text
        assert response.json()["workspaceRevision"] == 1
    # Each request opens a new SQLite connection; no in-memory workspace is reused.
    for trip_id, mode in (("g43-trip-A", new_mode), ("g43-trip-B", "TRAIN"), ("g43-trip-A", new_mode)):
        response = client.get(f"/trip-workspaces/{trip_id}", headers=auth["g43-a"])
        assert response.status_code == 200
        assert response.json()["transportPlan"] == payload(trip_id, mode)["transportPlan"]
    with workspaces.connection() as db:
        assert db.execute("SELECT COUNT(*) FROM trip_workspaces").fetchone()[0] == 2


def test_workspace_owner_revision_and_invalid_mode_do_not_overwrite_saved_selection(qa):
    client, auth, _ = qa
    trip_id = "g43-trip-A"
    assert client.put(f"/trip-workspaces/{trip_id}", headers=auth["g43-a"], json={"data": payload(trip_id)}).status_code == 200
    before = client.get(f"/trip-workspaces/{trip_id}", headers=auth["g43-a"]).json()
    assert client.get(f"/trip-workspaces/{trip_id}", headers=auth["g43-b"]).status_code == 403
    assert client.put(f"/trip-workspaces/{trip_id}", headers=auth["g43-b"], json={"data": payload(trip_id, "TRAIN"), "expected_revision": 1}).status_code == 403
    assert client.put(f"/trip-workspaces/{trip_id}", headers=auth["g43-a"], json={"data": payload(trip_id, "TRAIN")}).status_code == 409
    assert client.put(f"/trip-workspaces/{trip_id}", headers=auth["g43-a"], json={"data": payload(trip_id, "spaceship"), "expected_revision": 1}).status_code == 422
    assert client.get(f"/trip-workspaces/{trip_id}", headers=auth["g43-a"]).json() == before
