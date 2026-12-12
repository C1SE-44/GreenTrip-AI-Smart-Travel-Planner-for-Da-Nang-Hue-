"""G4.2 API/repository checks: disposable SQLite, real auth, controlled routing."""
import json
import sqlite3
from typing import get_args

import pytest
from fastapi.testclient import TestClient

from app.auth.service import create_access_token
from app.config import Settings
from app.db import postgres
from app.itineraries import repository, router, routing_service
from app.itineraries.schemas import UpdateSegmentTransportRequest
from app.itineraries.transport_service import TransportModeId
from app.main import app


@pytest.fixture
def qa(tmp_path, monkeypatch):
    db = tmp_path / "g42.sqlite3"
    settings = Settings(APP_ENV="test", DATABASE_URL="", TEST_DATABASE_PATH=str(db), GOOGLE_ROUTES_API_KEY="test-routes-key", _env_file=None)
    monkeypatch.setattr(postgres, "get_settings", lambda: settings)
    monkeypatch.setattr(repository, "get_settings", lambda: settings)
    monkeypatch.setattr(routing_service, "get_settings", lambda: settings)
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
    repository.ensure_itinerary_tables()
    with postgres.get_connection() as conn:
        cursor = conn.cursor()
        for user in ("g42-a", "g42-b"):
            cursor.execute("INSERT INTO users (user_id, full_name, email, status, role) VALUES (%s,%s,%s,'ACTIVE','USER')",
                           (user, user, user + "@example.invalid"))
        cursor.execute("INSERT INTO itineraries (itinerary_id,trip_id,user_id,title,destination,total_days,days_count,status) "
                       "VALUES ('g42-trip','g42-trip','g42-a','QA','Đà Nẵng',1,1,'DRAFT')")
        repository._insert_itinerary_day(cursor, conn, "g42-day", "g42-trip", 1)
        for i in range(3):
            repository._insert_itinerary_stop(cursor, conn, f"g42-s{i}", "g42-day", f"g42-p{i}", i + 1)
        cursor.execute("UPDATE itinerary_days SET custom_segment_modes = %s", (json.dumps({"0": "walking", "1": "bicycle"}),))
        conn.commit()
    repository.ensure_itinerary_tables()  # Finish legacy alias normalization before snapshots.
    pois = {f"g42-p{i}": {"name": f"QA {i}", "latitude": 16.06 + i * .01, "longitude": 108.22 + i * .01} for i in range(3)}
    monkeypatch.setattr(repository, "get_poi_by_id", lambda poi_id: pois.get(poi_id))
    # Never call live Google Routes API in unit tests.
    def _mock_google_routes(payload, *_args, **_kwargs):
        leg_count = len(payload.get("intermediates", [])) + 1
        return {
            "routes": [
                {
                    "distanceMeters": 1600 * leg_count,
                    "duration": f"{300 * leg_count}s",
                    "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@"},
                    "legs": [
                        {
                            "distanceMeters": 1600,
                            "duration": "300s",
                            "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                        }
                        for _ in range(leg_count)
                    ],
                }
            ]
        }
    monkeypatch.setattr(routing_service, "call_google_compute_routes", _mock_google_routes)
    routing_service._DEDUP_CACHE.reset()
    headers = {"Authorization": f"Bearer {create_access_token('g42-a')}"}
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, headers, db, pois
    routing_service._DEDUP_CACHE.reset()


def post(qa, **payload):
    client, headers, *_ = qa
    return client.post("/itineraries/g42-trip/days/1/segment-transport", headers=headers,
                       json={"segment_index": 0, "selected_mode": "taxi_car", **payload})


def snapshot(qa):
    with sqlite3.connect(qa[2]) as conn:
        return tuple(tuple(conn.execute(f"SELECT * FROM {table} ORDER BY 1").fetchall())
                     for table in ("itineraries", "itinerary_days", "itinerary_stops"))


def modes(qa):
    with sqlite3.connect(qa[2]) as conn:
        return json.loads(conn.execute("SELECT custom_segment_modes FROM itinerary_days").fetchone()[0])


@pytest.mark.parametrize("mode", get_args(TransportModeId))
def test_schema_reuses_existing_mode_contract(mode):
    assert UpdateSegmentTransportRequest(segment_index=0, selected_mode=mode).selected_mode == mode


@pytest.mark.parametrize("index", [0, 1])
def test_valid_first_and_last_segment_compute_before_commit(qa, monkeypatch, index):
    previous = modes(qa)
    before_version = repository.get_transport_day_state("g42-trip", 1, "g42-a")["version"]
    compute = router.get_itinerary_day_route
    def checked_compute(*args, **kwargs):
        assert modes(qa) == previous
        return compute(*args, **kwargs)
    monkeypatch.setattr(router, "get_itinerary_day_route", checked_compute)
    response = post(qa, segment_index=index)
    assert response.status_code == 200, response.text
    assert response.json()["segments"][index]["selected_mode"] == "taxi_car"
    assert modes(qa)[str(index)] == "taxi_car"
    assert modes(qa)[str(1-index)] == previous[str(1-index)]
    assert repository.get_transport_day_state("g42-trip", 1, "g42-a")["version"] != before_version


@pytest.mark.parametrize("payload", [{"selected_mode": "spaceship"}, {"selected_mode": ""}, {"segment_index": -1}, {"segment_index": 2}, {"segment_index": 99}])
def test_invalid_request_does_not_route_or_write(qa, monkeypatch, payload):
    before = snapshot(qa)
    monkeypatch.setattr(router, "get_itinerary_day_route", lambda **_kw: pytest.fail("invalid request must not compute"))
    assert post(qa, **payload).status_code == 422
    assert snapshot(qa) == before


@pytest.mark.parametrize("count", [0, 1])
def test_zero_or_one_stop_has_no_segment(qa, monkeypatch, count):
    with sqlite3.connect(qa[2]) as conn:
        conn.execute("DELETE FROM itinerary_stops WHERE sequence_no > ?", (count,))
    before = snapshot(qa)
    monkeypatch.setattr(router, "get_itinerary_day_route", lambda **_kw: pytest.fail("no segment must not compute"))
    assert post(qa).status_code == 422
    assert snapshot(qa) == before


@pytest.mark.parametrize("coordinates", [(None, 108.22), (16.06, None), (float('nan'), 108.22), (91, 108.22)])
def test_missing_or_invalid_coordinates_preserve_previous_modes(qa, coordinates):
    qa[3]["g42-p1"].update(latitude=coordinates[0], longitude=coordinates[1])
    before = snapshot(qa)
    assert post(qa).status_code == 422
    assert snapshot(qa) == before


@pytest.mark.parametrize("error,code", [(TimeoutError("timeout"), 504), (RuntimeError("routing failed"), 502)])
def test_computation_failure_preserves_all_rows(qa, monkeypatch, error, code):
    before = snapshot(qa)
    def fail(**_kwargs):
        raise error
    monkeypatch.setattr(router, "get_itinerary_day_route", fail)
    assert post(qa).status_code == code
    assert snapshot(qa) == before


@pytest.mark.parametrize("geometry", [[], [[108, 16], [float('inf'), 16]], [[108, 16], [300, 16]]])
def test_invalid_computed_geometry_never_persists(qa, monkeypatch, geometry):
    before = snapshot(qa)
    compute = router.get_itinerary_day_route
    def malformed(**kwargs):
        result = compute(**kwargs)
        result.route.coordinates = geometry
        return result
    monkeypatch.setattr(router, "get_itinerary_day_route", malformed)
    assert post(qa).status_code == 502
    assert snapshot(qa) == before


@pytest.mark.parametrize("provider", ["timeout", "exception", "bad-response"])
def test_provider_failure_never_writes_fake_modes(qa, monkeypatch, provider):
    before = snapshot(qa)
    def fail_google(*_args, **_kwargs):
        if provider == "timeout": raise routing_service.RoutingUnavailableError("timeout", status_code=504)
        if provider == "exception": raise routing_service.RoutingUnavailableError("down", status_code=502)
        return {"routes": []}
    monkeypatch.setattr(routing_service, "call_google_compute_routes", fail_google)
    routing_service._DEDUP_CACHE.reset()
    response = post(qa)
    assert response.status_code in (422, 502, 504)
    assert snapshot(qa) == before


def test_malformed_provider_response_without_usable_fallback_never_writes(qa, monkeypatch):
    monkeypatch.setattr(routing_service, "call_google_compute_routes", lambda *_a, **_kw: {
        "routes": [{"distanceMeters": 100, "duration": "10s", "legs": []}]})
    routing_service._DEDUP_CACHE.reset()
    before = snapshot(qa)
    assert post(qa).status_code == 502
    assert snapshot(qa) == before


def test_unavailable_mode_for_segment_is_not_fake_success(qa):
    before = snapshot(qa)
    assert post(qa, selected_mode="train").status_code == 422
    assert snapshot(qa) == before


def test_missing_day_is_404_without_write(qa):
    before = snapshot(qa)
    response = qa[0].post("/itineraries/g42-trip/days/2/segment-transport", headers=qa[1],
                          json={"segment_index": 0, "selected_mode": "taxi_car"})
    assert response.status_code == 404
    assert snapshot(qa) == before


def test_commit_failure_rolls_back_written_mode(qa, monkeypatch):
    before = snapshot(qa)
    compute = router.get_itinerary_day_route
    def fail_after_compute(**kwargs):
        result = compute(**kwargs)
        def fail_commit(_self): raise RuntimeError("injected commit failure")
        monkeypatch.setattr(postgres.SQLiteConnectionWrapper, "commit", fail_commit)
        return result
    monkeypatch.setattr(router, "get_itinerary_day_route", fail_after_compute)
    assert post(qa).status_code == 500
    assert snapshot(qa) == before


@pytest.mark.parametrize("actor,code", [(None, 401), ("g42-b", 403)])
def test_ownership_denial_does_not_compute_or_write(qa, monkeypatch, actor, code):
    before = snapshot(qa)
    monkeypatch.setattr(router, "get_itinerary_day_route", lambda **_kw: pytest.fail("foreign caller must not compute"))
    headers = {} if actor is None else {"Authorization": f"Bearer {create_access_token(actor)}"}
    response = qa[0].post("/itineraries/g42-trip/days/1/segment-transport", headers=headers,
                          json={"segment_index": 0, "selected_mode": "taxi_car"})
    assert response.status_code == code
    assert snapshot(qa) == before


@pytest.mark.parametrize("change", ["stops", "mode", "version", "owner", "delete"])
def test_concurrent_change_is_rechecked_before_commit(qa, monkeypatch, change):
    compute = router.get_itinerary_day_route
    after_concurrent = []
    def changed(**kwargs):
        result = compute(**kwargs)
        # This separate connection can commit during routing: no route-long lock.
        with sqlite3.connect(qa[2], timeout=.1) as conn:
            if change == "stops": conn.execute("UPDATE itinerary_stops SET poi_id='other-poi' WHERE stop_id='g42-s1'")
            if change == "mode": conn.execute("UPDATE itinerary_days SET custom_segment_modes='{}'")
            if change == "version": conn.execute("UPDATE itineraries SET updated_at='2035-01-01'")
            if change == "owner": conn.execute("UPDATE itineraries SET user_id='g42-b'")
            if change == "delete": conn.execute("DELETE FROM itinerary_days")
        after_concurrent.append(snapshot(qa))
        return result
    monkeypatch.setattr(router, "get_itinerary_day_route", changed)
    assert post(qa).status_code == (403 if change == "owner" else 409)
    assert snapshot(qa) == after_concurrent[0]
