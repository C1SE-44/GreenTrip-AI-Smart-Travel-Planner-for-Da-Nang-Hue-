"""P0.2 backend integration tests: Budget Persistence (0 vs null clearing, categoryBudgets, bounds)."""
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
def budget_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "p0_budget_main.sqlite"
    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="",
        TEST_DATABASE_PATH=str(db_path),
    )
    monkeypatch.setattr(postgres, "_SQLITE_DB_PATH", db_path)
    monkeypatch.setattr(postgres, "get_settings", lambda: settings)
    monkeypatch.setattr(repository, "get_settings", lambda: settings)
    monkeypatch.setattr(store, "PATH", tmp_path / "p0_budget_assistant.sqlite")
    workspaces.initialize_store()
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
    repository.ensure_itinerary_tables()
    with postgres.get_connection() as conn:
        conn.cursor().execute(
            "INSERT INTO users (user_id, full_name, email, status, role) VALUES (%s, %s, %s, 'ACTIVE', 'USER')",
            ("budget-owner", "budget-owner", "budget-owner@example.invalid"),
        )
        conn.commit()
    headers = {"Authorization": f"Bearer {create_access_token('budget-owner')}"}
    with TestClient(app) as client:
        yield client, headers


def _create_trip(client: TestClient, headers: dict, trip_id: str) -> str:
    start_iso = (vietnam_today() + timedelta(days=10)).isoformat()
    res = client.post(
        "/my-trips",
        headers=headers,
        json={
            "trip_id": trip_id,
            "title": "Chuyến đi Ngân sách",
            "destination": "Đà Nẵng",
            "start_date": start_iso,
            "days_count": 2,
            "days": [
                {"day_id": f"{trip_id}-d1", "day_number": 1, "date": start_iso, "stops": []},
                {"day_id": f"{trip_id}-d2", "day_number": 2, "date": None, "stops": []},
            ],
        },
    )
    assert res.status_code == 201, res.text
    return res.json()["updated_at"]


def test_budget_roundtrip_zero_null_clearing_and_category_budgets(budget_env) -> None:
    client, headers = budget_env
    trip_id = "trip_budget_p02"
    updated_at = _create_trip(client, headers, trip_id)

    # 1. Save categoryBudgets + positive totalBudget
    res1 = client.patch(
        f"/my-trips/{trip_id}",
        headers=headers,
        json={
            "expected_updated_at": updated_at,
            "metadata": {
                "totalBudget": 6_500_000,
                "budgetInputAmount": 6_500_000,
                "budgetScope": "TOTAL_GROUP",
                "categoryBudgets": {"dining": "$$", "lodging": "$$$", "activities": "$"},
                "budgetTier": "dining:$$;lodging:$$$;activities:$",
            },
        },
    )
    assert res1.status_code == 200, res1.text
    meta1 = res1.json()["metadata"]
    assert meta1["totalBudget"] == 6_500_000
    assert meta1["categoryBudgets"] == {"dining": "$$", "lodging": "$$$", "activities": "$"}

    # 2. Save explicit 0 VND budget (must persist as 0, not null)
    res2 = client.patch(
        f"/my-trips/{trip_id}",
        headers=headers,
        json={
            "expected_updated_at": res1.json()["updated_at"],
            "metadata": {
                "totalBudget": 0,
                "budgetInputAmount": 0,
                "budgetScope": "TOTAL_GROUP",
                "categoryBudgets": {"dining": "$", "lodging": "$$$", "activities": "$"},
                "budgetTier": "dining:$;lodging:$$$;activities:$",
            },
        },
    )
    assert res2.status_code == 200, res2.text
    meta2 = client.get(f"/my-trips/{trip_id}", headers=headers).json()["metadata"]
    assert meta2["totalBudget"] == 0
    assert meta2["budgetInputAmount"] == 0
    assert meta2["categoryBudgets"]["lodging"] == "$$$"

    # 3. Clear totalBudget explicitly with null (merged_meta must overwrite previous 0 -> null)
    res3 = client.patch(
        f"/my-trips/{trip_id}",
        headers=headers,
        json={
            "expected_updated_at": res2.json()["updated_at"],
            "metadata": {
                "totalBudget": None,
                "budgetInputAmount": None,
                "budgetScope": None,
                "categoryBudgets": {"dining": "$", "lodging": "$$$", "activities": "$"},
                "budgetTier": "dining:$;lodging:$$$;activities:$",
            },
        },
    )
    assert res3.status_code == 200, res3.text
    listed = next(item for item in client.get("/my-trips", headers=headers).json() if item["trip_id"] == trip_id)
    assert listed["metadata"]["totalBudget"] is None
    assert listed["metadata"]["categoryBudgets"] == {"dining": "$", "lodging": "$$$", "activities": "$"}


def test_budget_metadata_validation_rejects_invalid_values(budget_env) -> None:
    client, headers = budget_env
    trip_id = "trip_budget_invalid"
    updated_at = _create_trip(client, headers, trip_id)

    # B-10 explicit boundary checks: reject invalid inputs
    for bad_meta in [
        {"totalBudget": -1},
        {"totalBudget": 12.5},
        {"totalBudget": True},
        {"totalBudget": 1_000_000_001},
        {"budgetScope": "INVALID_SCOPE"},
        {"categoryBudgets": {"dining": "luxury"}},
        {"categoryBudgets": {"unknown_group": "$"}},
    ]:
        res = client.patch(
            f"/my-trips/{trip_id}",
            headers=headers,
            json={"metadata": bad_meta},
        )
        assert res.status_code == 422, f"Expected 422 for {bad_meta}, got {res.status_code}: {res.text}"

    # B-10 explicit boundary accepts: 0, 1, 999_999_999, 1_000_000_000, None (clear)
    for valid_val in [0, 1, 999_999_999, 1_000_000_000, None]:
        res = client.patch(
            f"/my-trips/{trip_id}",
            headers=headers,
            json={"expected_updated_at": updated_at, "metadata": {"totalBudget": valid_val}},
        )
        assert res.status_code == 200, f"Expected 200 for {valid_val}, got {res.text}"
        assert res.json()["metadata"]["totalBudget"] == valid_val
        updated_at = res.json()["updated_at"]


def test_budget_per_person_partial_merge_and_concurrent_409(budget_env) -> None:
    client, headers = budget_env
    trip_id = "trip_budget_b08_b11"
    updated_at = _create_trip(client, headers, trip_id)

    # B-08 + B-09: Set PER_PERSON and full categoryBudgets
    res_init = client.patch(
        f"/my-trips/{trip_id}",
        headers=headers,
        json={
            "expected_updated_at": updated_at,
            "metadata": {
                "totalBudget": 6_000_000,
                "budgetInputAmount": 3_000_000,
                "budgetScope": "PER_PERSON",
                "categoryBudgets": {"dining": "$", "lodging": "$$", "activities": "$$$"},
                "budgetTier": "dining:$;lodging:$$;activities:$$$",
            },
        },
    )
    assert res_init.status_code == 200, res_init.text

    # B-09: Partial update changing only categoryBudgets must preserve totalBudget, budgetInputAmount & PER_PERSON
    res_partial = client.patch(
        f"/my-trips/{trip_id}",
        headers=headers,
        json={
            "expected_updated_at": res_init.json()["updated_at"],
            "metadata": {
                "categoryBudgets": {"dining": "$$$", "lodging": "$$", "activities": "$$$"},
                "budgetTier": "dining:$$$;lodging:$$;activities:$$$",
            },
        },
    )
    assert res_partial.status_code == 200, res_partial.text
    meta = client.get(f"/my-trips/{trip_id}", headers=headers).json()["metadata"]
    assert meta["totalBudget"] == 6_000_000
    assert meta["budgetInputAmount"] == 3_000_000
    assert meta["budgetScope"] == "PER_PERSON"
    assert meta["categoryBudgets"] == {"dining": "$$$", "lodging": "$$", "activities": "$$$"}

    # B-11: Simulate Tab A & Tab B reading the same snapshot; Tab A saves 3M, Tab B stale save 4M gets 409
    shared_updated_at = res_partial.json()["updated_at"]
    tab_a = client.patch(
        f"/my-trips/{trip_id}",
        headers=headers,
        json={"expected_updated_at": shared_updated_at, "metadata": {"totalBudget": 3_000_000}},
    )
    assert tab_a.status_code == 200, tab_a.text

    tab_b = client.patch(
        f"/my-trips/{trip_id}",
        headers=headers,
        json={"expected_updated_at": shared_updated_at, "metadata": {"totalBudget": 4_000_000}},
    )
    assert tab_b.status_code == 409
    assert client.get(f"/my-trips/{trip_id}", headers=headers).json()["metadata"]["totalBudget"] == 3_000_000
