"""P0.1 backend integration tests: Date Persistence, Dates <-> Flex clearing, and days_count reconciliation."""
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
def p01_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "p01_main.sqlite"
    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="",
        TEST_DATABASE_PATH=str(db_path),
    )
    monkeypatch.setattr(postgres, "_SQLITE_DB_PATH", db_path)
    monkeypatch.setattr(postgres, "get_settings", lambda: settings)
    monkeypatch.setattr(repository, "get_settings", lambda: settings)
    monkeypatch.setattr(store, "PATH", tmp_path / "p01_assistant.sqlite")
    workspaces.initialize_store()
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
    repository.ensure_itinerary_tables()
    with postgres.get_connection() as conn:
        for user_id in ("p01-owner", "p01-other"):
            conn.cursor().execute(
                "INSERT INTO users (user_id, full_name, email, status, role) VALUES (%s, %s, %s, 'ACTIVE', 'USER')",
                (user_id, user_id, f"{user_id}@example.invalid"),
            )
        conn.commit()
    headers = {
        user_id: {"Authorization": f"Bearer {create_access_token(user_id)}"}
        for user_id in ("p01-owner", "p01-other")
    }
    with TestClient(app) as client:
        yield client, headers


def _build_trip_payload(trip_id: str, start_date: str | None, days_count: int = 3) -> dict:
    days = []
    for day_num in range(1, days_count + 1):
        stops = []
        if day_num == 1:
            stops.append(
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
            )
        days.append(
            {
                "day_id": f"day-{day_num}-{trip_id}",
                "day_number": day_num,
                "title": f"Ngày {day_num}",
                "stops": stops,
            }
        )
    return {
        "trip_id": trip_id,
        "title": "Chuyến đi Đà Nẵng - Huế P0.1",
        "destination": "Đà Nẵng & Huế",
        "start_date": start_date,
        "days_count": days_count,
        "days": days,
    }


def test_p01_golden_dates_to_flex_to_dates_roundtrip(p01_env) -> None:
    client, headers = p01_env
    owner = headers["p01-owner"]
    other = headers["p01-other"]
    trip_id = "trip_p01_golden"
    start_iso = (vietnam_today() + timedelta(days=18)).isoformat()
    res = client.post("/my-trips", headers=owner, json=_build_trip_payload(trip_id, start_iso, days_count=3))
    assert res.status_code == 201, res.text
    created = res.json()
    updated_at = created["updated_at"]

    # 1. Cross-user access blocked
    assert client.patch(f"/my-trips/{trip_id}", headers=other, json={"days_count": 4}).status_code == 403

    # 2. Stale expected_updated_at rejected with 409
    stale_res = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={"start_date": None, "expected_updated_at": "2020-01-01T00:00:00+00:00"},
    )
    assert stale_res.status_code == 409

    # 3. Dates -> Flex with explicit start_date: null and days_count 3 -> 4
    flex_res = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={
            "start_date": None,
            "days_count": 4,
            "metadata": {
                "dateMode": "flex",
                "flexibleDays": 4,
                "flexibleMonth": "2027-01",
                "hasExplicitWhen": True,
            },
            "expected_updated_at": updated_at,
        },
    )
    assert flex_res.status_code == 200, flex_res.text
    flex_body = flex_res.json()
    assert flex_body["start_date"] is None
    assert flex_body["days_count"] == 4
    assert len(flex_body["days"]) == 4
    assert all(day["date"] is None for day in flex_body["days"])
    assert len(flex_body["days"][0]["stops"]) == 1

    # Confirm via GET /my-trips and GET /my-trips/{trip_id}
    list_res = client.get("/my-trips", headers=owner)
    assert list_res.status_code == 200
    summary = next(item for item in list_res.json() if item["trip_id"] == trip_id)
    assert summary["start_date"] is None
    assert summary["days_count"] == 4
    assert summary["metadata"]["flexibleMonth"] == "2027-01"

    get_res = client.get(f"/my-trips/{trip_id}", headers=owner)
    assert get_res.status_code == 200
    assert get_res.json()["start_date"] is None
    assert get_res.json()["days_count"] == 4
    assert len(get_res.json()["days"]) == 4

    itin_res = client.get(f"/trips/{trip_id}/itinerary", headers=owner)
    assert itin_res.status_code == 200
    assert itin_res.json()["start_date"] is None
    assert itin_res.json()["days_count"] == 4
    assert len(itin_res.json()["days"]) == 4
    assert all(day["date"] is None for day in itin_res.json()["days"])
    updated_at = flex_body["updated_at"]

    # 3b. D-26: Increasing days_count 4 -> 5 appends empty day row cleanly (and 3 -> 5 on new trip verified below)
    grow_res = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={"days_count": 5, "expected_updated_at": updated_at},
    )
    assert grow_res.status_code == 200, grow_res.text
    assert grow_res.json()["days_count"] == 5
    assert [day["day_number"] for day in grow_res.json()["days"]] == [1, 2, 3, 4, 5]
    assert grow_res.json()["days"][4]["stops"] == []
    updated_at = grow_res.json()["updated_at"]

    # 4. D-25 + D-28: Flex -> Dates (including cross-year 2026-12-31 .. 2027-01-02) updates itinerary_days.date cleanly
    dates_res = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={
            "start_date": "2026-12-31",
            "days_count": 3,
            "metadata": {
                "dateMode": "dates",
                "flexibleDays": 3,
                "flexibleMonth": "2027-01",
                "hasExplicitWhen": True,
            },
            "expected_updated_at": updated_at,
        },
    )
    assert dates_res.status_code == 200, dates_res.text
    dates_body = dates_res.json()
    assert dates_body["start_date"] == "2026-12-31"
    assert dates_body["days_count"] == 3
    assert [day["day_number"] for day in dates_body["days"]] == [1, 2, 3]
    assert [day["date"] for day in dates_body["days"]] == ["2026-12-31", "2027-01-01", "2027-01-02"]
    assert len(dates_body["days"][0]["stops"]) == 1

    # Confirm D-26 exact 3 -> 5 growth creates 2 trailing empty day rows with consecutive cross-year dates
    grow_3_to_5 = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={"days_count": 5, "expected_updated_at": dates_body["updated_at"]},
    )
    assert grow_3_to_5.status_code == 200, grow_3_to_5.text
    assert [day["date"] for day in grow_3_to_5.json()["days"]] == [
        "2026-12-31",
        "2027-01-01",
        "2027-01-02",
        "2027-01-03",
        "2027-01-04",
    ]
    assert grow_3_to_5.json()["days"][3]["stops"] == []
    assert grow_3_to_5.json()["days"][4]["stops"] == []


def test_p01_blocks_shortening_days_with_stops_and_validates_inputs(p01_env) -> None:
    client, headers = p01_env
    owner = headers["p01-owner"]
    trip_id = "trip_p01_guard"
    start_iso = (vietnam_today() + timedelta(days=10)).isoformat()
    payload = _build_trip_payload(trip_id, start_iso, days_count=3)
    payload["days"][2]["stops"].append(
        {
            "stop_id": "stop-day3",
            "poi_id": "poi_ba_na",
            "title": "Bà Nà Hills",
            "city": "Đà Nẵng",
            "stop_type": "poi",
            "source": "idea",
            "sequence": 0,
            "duration_minutes": 90,
            "start_time": "09:00",
            "end_time": "10:30",
        }
    )
    res = client.post("/my-trips", headers=owner, json=payload)
    assert res.status_code == 201, res.text

    # Attempt to shorten 3 -> 2 while Day 3 has stops must fail with 409 and preserve Day 3
    shorten_res = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={"days_count": 2},
    )
    assert shorten_res.status_code == 409
    after_get = client.get(f"/my-trips/{trip_id}", headers=owner).json()
    assert after_get["days_count"] == 3
    assert len(after_get["days"][2]["stops"]) == 1

    # Validation checks: invalid ISO 2027-02-29, > 31 days, explicit days_count: null, flex with start_date
    for bad_payload in [
        {"start_date": "2027-02-29"},
        {"days_count": 32},
        {"days_count": None},
        {"start_date": start_iso, "metadata": {"dateMode": "flex"}},
    ]:
        bad_res = client.patch(f"/my-trips/{trip_id}", headers=owner, json=bad_payload)
        assert bad_res.status_code == 422, f"Expected 422 for {bad_payload}, got {bad_res.status_code}"

    # Leap day 2028-02-29 accepted
    leap_res = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={"start_date": "2028-02-29", "metadata": {"dateMode": "dates", "hasExplicitWhen": True}},
    )
    assert leap_res.status_code == 200, leap_res.text
    assert leap_res.json()["start_date"] == "2028-02-29"
    assert leap_res.json()["days"][0]["date"] == "2028-02-29"
    assert leap_res.json()["days"][1]["date"] == "2028-03-01"


def test_p01_rollback_on_mid_transaction_failure(p01_env, monkeypatch: pytest.MonkeyPatch) -> None:
    client, headers = p01_env
    owner = headers["p01-owner"]
    trip_id = "trip_p01_rollback"
    start_iso = (vietnam_today() + timedelta(days=12)).isoformat()
    assert client.post("/my-trips", headers=owner, json=_build_trip_payload(trip_id, start_iso, days_count=2)).status_code == 201

    from app.trips import itinerary_repository

    def _boom(*_args, **_kwargs):
        raise RuntimeError("simulated mid-transaction error")

    monkeypatch.setattr(itinerary_repository, "_serialize_metadata_json", _boom)
    fail_res = client.patch(
        f"/my-trips/{trip_id}",
        headers=owner,
        json={
            "start_date": None,
            "days_count": 4,
            "metadata": {"dateMode": "flex", "flexibleDays": 4, "hasExplicitWhen": True},
        },
    )
    assert fail_res.status_code == 503

    after = client.get(f"/my-trips/{trip_id}", headers=owner).json()
    assert after["start_date"] == start_iso
    assert after["days_count"] == 2
    assert len(after["days"]) == 2
