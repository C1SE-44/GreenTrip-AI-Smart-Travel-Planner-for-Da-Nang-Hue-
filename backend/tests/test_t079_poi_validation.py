from datetime import date, timedelta
from pathlib import Path
import sys

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient

from app.auth.service import create_access_token
from app.config import get_settings
from app.db import postgres
from app.main import app
from app.trips.copilot_poi_guard import sanitize_copilot_poi_references
from app.trips.schemas import CopilotChatResponse, CopilotSuggestedPoiItem, TripContextPayload

DN_CITY = "887a5372-9e6f-48a7-bf50-1e6ef9f2ebce"
HUE_CITY = "8b55ab4c-ba9b-4d33-b1ce-d15fb33f7f22"
POI_DN = "11111111-1111-4111-8111-111111111111"
POI_HUE = "22222222-2222-4222-8222-222222222222"
POI_INACTIVE = "33333333-3333-4333-8333-333333333333"
POI_FAKE = "99999999-9999-4999-8999-999999999999"
USER = "t079-user"


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("TEST_DATABASE_PATH", str(tmp_path / "t079.sqlite"))
    get_settings.cache_clear()
    with postgres.get_connection() as connection:
        postgres._ensure_sqlite_tables(connection._conn)
        conn = connection._conn
        conn.execute("DELETE FROM pois")
        conn.execute(
            "INSERT INTO users (user_id, full_name, email, role, status) VALUES (?, ?, ?, 'USER', 'ACTIVE')",
            (USER, USER, f"{USER}@example.invalid"),
        )
        for pid, city, active in ((POI_DN, DN_CITY, 1), (POI_HUE, HUE_CITY, 1), (POI_INACTIVE, DN_CITY, 0)):
            conn.execute(
                "INSERT INTO pois (poi_id, name, city_id, is_active) VALUES (?, ?, ?, ?)",
                (pid, f"POI {pid[:2]}", city, active),
            )
        connection.commit()
    yield
    get_settings.cache_clear()


def _headers():
    return {"Authorization": f"Bearer {create_access_token(USER)}"}


def _stop(stop_id, seq, poi_id=None, stop_type="poi", source="manual", title="Điểm dừng", city=None):
    return {
        "stop_id": stop_id,
        "poi_id": poi_id,
        "title": title,
        "city": city,
        "stop_type": stop_type,
        "source": source,
        "sequence": seq,
        "duration_minutes": 30,
        "start_time": None,
        "end_time": None,
    }


def _payload(trip_id, stops, destination="Đà Nẵng", days_titles=("Đà Nẵng",)):
    start = (date.today() + timedelta(days=10)).isoformat()
    days = []
    for i, title in enumerate(days_titles):
        days.append(
            {
                "day_id": f"{trip_id}-d{i + 1}",
                "day_number": i + 1,
                "date": (date.today() + timedelta(days=10 + i)).isoformat(),
                "title": title,
                "note": "",
                "stops": stops if i == 0 else [],
            }
        )
    return {
        "trip_id": trip_id,
        "title": "T079",
        "destination": destination,
        "start_date": start,
        "days_count": len(days),
        "days": days,
    }


def _stored_stop_count(trip_id):
    with postgres.get_connection() as connection:
        cur = connection._conn.execute(
            "SELECT COUNT(*) FROM itinerary_stops s JOIN itinerary_days d ON s.day_id = d.day_id WHERE d.trip_id = ?",
            (trip_id,),
        )
        return cur.fetchone()[0]


def _put(client, payload):
    return client.put(f"/trips/{payload['trip_id']}/itinerary", json=payload, headers=_headers())


# ---------- Save validation ----------

def test_save_rejects_fabricated_poi_and_writes_nothing():
    payload = _payload("t079-fake", [_stop("s1", 0, POI_FAKE, source="assistant", title="Bịa")])
    with TestClient(app) as client:
        res = _put(client, payload)
    assert res.status_code == 422
    assert "Bịa" in res.json()["detail"]
    assert _stored_stop_count("t079-fake") == 0


def test_save_rejects_non_uuid_assistant_poi():
    payload = _payload("t079-fake2", [_stop("s1", 0, "poi-fake-999", source="assistant")])
    with TestClient(app) as client:
        assert _put(client, payload).status_code == 422


def test_save_rejects_inactive_poi():
    payload = _payload("t079-inactive", [_stop("s1", 0, POI_INACTIVE)])
    with TestClient(app) as client:
        res = _put(client, payload)
    assert res.status_code == 422
    assert "ngừng hoạt động" in res.json()["detail"]
    assert _stored_stop_count("t079-inactive") == 0


def test_save_rejects_poi_outside_single_city_scope():
    payload = _payload("t079-wrongcity", [_stop("s1", 0, POI_HUE)], destination="Đà Nẵng")
    with TestClient(app) as client:
        res = _put(client, payload)
    assert res.status_code == 422
    assert "phạm vi" in res.json()["detail"]


def test_save_allows_multi_city_trip_and_valid_poi():
    stops = [_stop("s1", 0, POI_DN), _stop("s2", 1, POI_HUE, source="assistant")]
    payload = _payload("t079-multi", stops, destination="Đà Nẵng & Huế", days_titles=("Đà Nẵng", "Huế"))
    with TestClient(app) as client:
        res = _put(client, payload)
    assert res.status_code == 200, res.text
    assert _stored_stop_count("t079-multi") == 2


def test_save_allows_custom_rest_and_stop_internal_ids():
    stops = [
        _stop("stop-1-1", 0, None, stop_type="custom", title="Tàu hỏa"),
        _stop("stop-1-added-1", 1, None, stop_type="rest", title="Nghỉ"),
        _stop("s3", 2, "train-dn-hue-haivan", stop_type="custom", title="Transit tùy chỉnh"),
    ]
    with TestClient(app) as client:
        res = _put(client, _payload("t079-custom", stops))
    assert res.status_code == 200, res.text


def test_save_keeps_legacy_non_uuid_manual_stop():
    with TestClient(app) as client:
        res = _put(client, _payload("t079-legacy-id", [_stop("s1", 0, "poi-1")]))
    assert res.status_code == 200, res.text


def test_existing_stop_with_later_deactivated_poi_can_still_be_edited_but_new_one_cannot():
    trip = "t079-existing"
    with TestClient(app) as client:
        first = _payload(trip, [_stop("s1", 0, POI_DN)])
        assert _put(client, first).status_code == 200
        with postgres.get_connection() as connection:
            connection._conn.execute("UPDATE pois SET is_active = 0 WHERE poi_id = ?", (POI_DN,))
            connection.commit()
        saved = client.get(f"/trips/{trip}/itinerary", headers=_headers()).json()
        edit = _payload(trip, [_stop("s1", 0, POI_DN, title="Đổi tên")])
        edit["expected_updated_at"] = saved["updated_at"]
        res = _put(client, edit)
        assert res.status_code == 200, res.text
        again = client.get(f"/trips/{trip}/itinerary", headers=_headers()).json()
        add = _payload(trip, [_stop("s1", 0, POI_DN), _stop("s2", 1, POI_INACTIVE)])
        add["expected_updated_at"] = again["updated_at"]
        bad = _put(client, add)
        assert bad.status_code == 422
        # Old data untouched by the rejected save.
        assert _stored_stop_count(trip) == 1


# ---------- Copilot output guard ----------

def _suggested(poi_id, name="X", city="Đà Nẵng"):
    return CopilotSuggestedPoiItem(
        id=poi_id, name=name, category="c", city=city, image_url="u", green_score=80,
        rating=4.5, address="a", swap_reason="r",
    )


def _ctx(destination="Đà Nẵng", state=None):
    return TripContextPayload(destination=destination, current_itinerary_state=state or [])


def _guard(response, ctx):
    with postgres.get_connection() as connection:
        return sanitize_copilot_poi_references(response, ctx, connection)


def test_copilot_drops_fabricated_inactive_and_wrong_city_suggestions():
    resp = CopilotChatResponse(
        reply_text="ok", intent="x",
        suggested_pois=[_suggested(POI_DN), _suggested(POI_FAKE), _suggested(POI_INACTIVE), _suggested(POI_HUE),
                        _suggested("poi-fake")],
        recommended_poi_ids=[POI_DN, POI_FAKE],
    )
    out = _guard(resp, _ctx("Đà Nẵng"))
    assert [p.id for p in out.suggested_pois] == [POI_DN]
    assert out.recommended_poi_ids == [POI_DN]


def test_copilot_keeps_both_cities_for_multi_city_trip():
    resp = CopilotChatResponse(reply_text="ok", intent="x", suggested_pois=[_suggested(POI_DN), _suggested(POI_HUE)])
    out = _guard(resp, _ctx("Đà Nẵng & Huế"))
    assert {p.id for p in out.suggested_pois} == {POI_DN, POI_HUE}


@pytest.mark.parametrize("bad", [POI_FAKE, POI_INACTIVE, POI_HUE, "hue-lang-thuy-bieu"])
def test_copilot_rejects_proposal_with_invalid_poi_and_keeps_itinerary(bad):
    state = [{"day_number": 1, "stops": [{"stop_id": "stop-1-1", "poi_id": POI_DN, "title": "Cũ"},
                                          {"stop_id": "stop-1-added-1", "poi_id": bad, "title": "Mới"}]}]
    resp = CopilotChatResponse(
        reply_text="Đã thêm", intent="itinerary_mutation", action_type="mutate_itinerary",
        updated_itinerary_state=state, updated_days_count=3, mutation_summary=["x"],
    )
    out = _guard(resp, _ctx("Đà Nẵng", [{"day_number": 1, "stops": [{"stop_id": "a", "poi_id": POI_DN}]}]))
    assert out.updated_itinerary_state is None
    assert out.updated_days_count is None
    assert out.action_type == "none"
    assert "từ chối" in (out.fact_check_warning or "")


def test_copilot_accepts_valid_mutation_custom_stops_and_existing_deactivated_poi():
    state = [{"day_number": 1, "stops": [
        {"stop_id": "stop-1-1", "poi_id": POI_INACTIVE, "title": "Đã có từ trước"},
        {"stop_id": "stop-1-added-1", "poi_id": None, "title": "Tàu hỏa"},
        {"stop_id": "stop-1-added-2", "poi_id": POI_DN, "title": "Hợp lệ"},
    ]}]
    resp = CopilotChatResponse(reply_text="ok", intent="m", action_type="mutate_itinerary", updated_itinerary_state=state)
    ctx = _ctx("Đà Nẵng", [{"day_number": 1, "stops": [{"stop_id": "z", "poi_id": POI_INACTIVE}]}])
    out = _guard(resp, ctx)
    assert out.updated_itinerary_state == state
    assert out.action_type == "mutate_itinerary"


def test_copilot_fails_closed_when_catalog_unavailable():
    class Broken:
        def cursor(self):
            raise RuntimeError("db down")

    resp = CopilotChatResponse(
        reply_text="ok", intent="m", action_type="mutate_itinerary", suggested_pois=[_suggested(POI_DN)],
        updated_itinerary_state=[{"day_number": 1, "stops": [{"stop_id": "n", "poi_id": POI_DN}]}],
    )
    out = sanitize_copilot_poi_references(resp, _ctx("Đà Nẵng"), Broken())
    assert out.suggested_pois == []
    assert out.updated_itinerary_state is None
