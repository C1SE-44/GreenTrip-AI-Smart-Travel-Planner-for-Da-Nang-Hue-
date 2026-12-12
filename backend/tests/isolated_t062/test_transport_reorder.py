"""T062: real itinerary/transport repositories on temporary SQLite; no environment/network."""
import ast
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
from pathlib import Path
import sqlite3
import sys
import threading
import types

import pytest
from pydantic import ValidationError

if not any(a.startswith("--confcutdir=") and "isolated_t062" in a for a in sys.argv):
    pytest.skip("Run separately with --confcutdir=tests/isolated_t062.", allow_module_level=True)

path = Path(__file__).resolve().parents[1] / "isolated_c62b/test_apply_recovery.py"
tree = ast.parse(path.read_text(encoding="utf-8"))
tree.body = [n for n in tree.body if not (isinstance(n, ast.If) and "pytest.skip(" in ast.unparse(n))]
helpers = types.ModuleType("_t062_helpers")
helpers.__file__ = str(path)
sys.modules[helpers.__name__] = helpers
exec(compile(tree, str(path), "exec"), helpers.__dict__)
qa = helpers.qa
repository = helpers.repository
from fastapi import HTTPException
from app.itineraries import repository as transport
from app.trips.schemas import TripItinerarySyncRequest
sys.modules["app.auth.dependencies"].get_optional_user_id = helpers.forbidden
from app.itineraries import router as transport_router, routing_service
from app.itineraries.schemas import UpdateSegmentTransportRequest


@pytest.fixture(autouse=True)
def transport_database(qa, monkeypatch):
    monkeypatch.setattr(transport, "get_connection", repository.get_connection)
    monkeypatch.setattr(routing_service._DEDUP_CACHE, "_get_redis_client", lambda: None)


def plan():
    return repository.get_itinerary("trip-A", "A").model_dump(mode="json", exclude={"updated_at"})


def save(data, user="A", expected=None):
    return repository.save_itinerary(TripItinerarySyncRequest.model_validate(data), user, expected_updated_at=expected)


def modes(day=1):
    return json.loads(transport.get_transport_day_state("trip-A", day, "A")["modes"] or "{}")


def select(values, day=1):
    state = transport.get_transport_day_state("trip-A", day, "A")
    assert transport.save_itinerary_day_custom_segment_modes("trip-A", day, values, user_id="A", expected_state=state)


def order(data, ids, day=0):
    existing = {stop["stop_id"]: stop for d in data["days"] for stop in d["stops"]}
    data["days"][day]["stops"] = []
    for index, sid in enumerate(ids):
        stop = deepcopy(existing.get(sid, {"stop_id":sid,"title":sid,"stop_type":"custom","source":"manual"}))
        stop.update(sequence=index, start_time=None, end_time=None)
        data["days"][day]["stops"].append(stop)
    return data


@pytest.mark.parametrize("ids,expected", [
    (["visited","skipped","future"], {"0":"walking","1":"bicycle"}),
    (["future","visited","skipped"], {"1":"walking"}),
    (["visited","new","skipped","future"], {"2":"bicycle"}),
    (["visited","future"], {}),
    (["future","skipped","visited"], {}),
    (["skipped","future"], {"0":"bicycle"}),
    ([], {}), (["visited"], {}),
])
def test_saved_modes_follow_directed_legs_not_indexes(qa, ids, expected):
    select({0:"walking",1:"bicycle"})
    data = order(plan(), ids)
    save(data)
    assert modes() == expected
    loaded = plan()
    assert [s["stop_id"] for s in loaded["days"][0]["stops"]] == ids
    save(loaded)  # A second save/reload must retain the remapped modes too.
    assert modes() == expected


def test_latest_explicit_g42_selection_wins_and_invalidates_stale_itinerary(qa):
    data = plan()
    before = transport.get_transport_day_state("trip-A",1,"A")["version"]
    select({0:"taxi_car"})
    with pytest.raises(HTTPException) as error:
        save(data, expected=str(before))
    assert error.value.status_code == 409
    assert modes() == {"0":"taxi_car"}
    current = transport.get_transport_day_state("trip-A",1,"A")["version"]
    save(data, expected=str(current))
    assert modes() == {"0":"taxi_car"}


def test_multi_day_move_does_not_transfer_modes_between_days(qa):
    data = plan()
    data["days_count"] = 2
    data["days"].append({"day_id":"day-B","day_number":2,"date":"2035-01-02","stops":[]})
    order(data, ["visited","skipped"])
    order(data, ["other","future"], 1)
    save(data)
    select({0:"walking"})
    select({0:"taxi_car"}, 2)
    unchanged = plan()
    save(unchanged)
    assert modes(1) == {"0":"walking"}
    assert modes(2) == {"0":"taxi_car"}
    moved = plan()
    order(moved,["visited"])
    order(moved,["other","skipped","future"],1)
    save(moved)
    assert modes(1) == modes(2) == {}


@pytest.mark.parametrize("change", ["day_id","swap_days","drop_day"])
def test_day_scope_cannot_leak_modes(qa, change):
    data = plan()
    data["days_count"] = 2
    data["days"].append({"day_id":"day-B","day_number":2,"date":"2035-01-02","stops":[]})
    save(data)
    select({0:"walking"})
    data = plan()
    if change == "day_id":
        data["days"][0]["day_id"] = "replacement-day"
    elif change == "swap_days":
        data["days"][0]["day_number"],data["days"][1]["day_number"] = 2,1
        data["days"][0]["date"],data["days"][1]["date"] = "2035-01-02","2035-01-01"
    else:
        data["days_count"] = 1
        data["days"] = data["days"][:1]
    save(data)
    assert modes(1) == ({"0":"walking"} if change == "drop_day" else {})
    if change == "drop_day":
        with pytest.raises(transport.TransportStateConflict):
            transport.get_transport_day_state("trip-A",2,"A")


@pytest.mark.parametrize("field,value", [("title","New hotel"),("address","Other street"),
    ("latitude",16.0),("poi_id","different-hotel"),("stop_id","new-id")])
def test_reused_lodging_or_stop_identity_drops_only_affected_leg(qa, field, value):
    select({0:"taxi_car",1:"bicycle"})
    data = plan()
    data["days"][0]["stops"][0][field] = value
    if field == "poi_id":
        with sqlite3.connect(qa.trip_path) as db:
            db.execute("UPDATE itinerary_stops SET poi_id='old-hotel' WHERE stop_id='visited'")
    save(data)
    assert modes() == {"1":"bicycle"}


@pytest.mark.parametrize("mutation", ["duplicate","missing","blank"])
def test_invalid_stop_ids_rejected_without_changing_modes(qa, mutation):
    select({0:"walking"})
    data = plan()
    if mutation == "duplicate":
        data["days"][0]["stops"][1]["stop_id"] = "visited"
    elif mutation == "missing":
        del data["days"][0]["stops"][1]["stop_id"]
    else:
        data["days"][0]["stops"][1]["stop_id"] = ""
    with pytest.raises(ValidationError):
        save(data)
    assert modes() == {"0":"walking"}


def test_foreign_owner_cannot_change_modes_or_itinerary(qa):
    select({0:"walking"})
    before = plan()
    with pytest.raises(HTTPException) as error:
        save(order(deepcopy(before),["future","visited","skipped"]),user="B")
    assert error.value.status_code == 404
    assert plan() == before
    assert modes() == {"0":"walking"}


def test_two_concurrent_itinerary_saves_keep_winner_modes_and_reject_stale_revision(qa):
    select({0:"walking",1:"bicycle"})
    expected = str(transport.get_transport_day_state("trip-A",1,"A")["version"])
    before = plan()
    barrier = threading.Barrier(2)
    def writer(ids, wanted_modes):
        data = order(deepcopy(before),ids)
        barrier.wait(timeout=3)
        try:
            save(data,expected=expected)
            return wanted_modes
        except HTTPException as error:
            return error.status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = [future.result(timeout=8) for future in [
            pool.submit(writer,["future","visited","skipped"],{"1":"walking"}),
            pool.submit(writer,["visited","new","skipped","future"],{"2":"bicycle"})]]
    assert results.count(409) == 1
    assert modes() == next(result for result in results if isinstance(result,dict))


def test_atomic_rollback_when_stop_insert_fails_after_remap(qa, monkeypatch):
    select({0:"walking",1:"bicycle"})
    before = plan()
    original = helpers.pg.SQLiteCursorWrapper.execute
    def fail(cursor, sql, params=None):
        if "INSERT INTO public.itinerary_stops" in sql:
            raise sqlite3.OperationalError("injected write failure")
        return original(cursor, sql, params)
    monkeypatch.setattr(helpers.pg.SQLiteCursorWrapper,"execute",fail)
    with pytest.raises(HTTPException) as error:
        save(order(deepcopy(before),["future","visited","skipped"]))
    assert error.value.status_code == 503
    assert plan() == before
    assert modes() == {"0":"walking","1":"bicycle"}


@pytest.mark.parametrize("raw", ['broken', '[]', '{"0":"spaceship","1":"bicycle","100":"walking"}'])
def test_invalid_legacy_mode_data_uses_default_without_guessing(qa, raw):
    with sqlite3.connect(qa.trip_path) as db:
        db.execute("UPDATE itinerary_days SET custom_segment_modes=?",(raw,))
    save(plan())
    assert modes() == ({"1":"bicycle"} if "spaceship" in raw else {})


def test_g42_inflight_transport_result_cannot_overwrite_reordered_itinerary(qa):
    select({0:"walking"})
    stale = transport.get_transport_day_state("trip-A",1,"A")
    save(order(plan(),["future","visited","skipped"]))
    with pytest.raises(transport.TransportStateConflict):
        transport.save_itinerary_day_custom_segment_modes("trip-A",1,{0:"taxi_car"},user_id="A",expected_state=stale)
    assert modes() == {"1":"walking"}


@pytest.mark.parametrize("failure,code", [("timeout",504),("exception",502),("malformed",502)])
def test_g42_route_failure_does_not_change_remapped_modes(qa, monkeypatch, failure, code):
    select({0:"walking"})
    save(order(plan(),["future","visited","skipped"]))
    before = transport.get_transport_day_state("trip-A",1,"A")
    def fail(**kwargs):
        if failure == "timeout": raise TimeoutError("controlled timeout")
        if failure == "exception": raise RuntimeError("controlled provider error")
        return {}
    monkeypatch.setattr(transport_router,"get_itinerary_day_route",fail)
    with pytest.raises(HTTPException) as error:
        transport_router.update_segment_transport("trip-A",1,UpdateSegmentTransportRequest(segment_index=1,selected_mode="taxi_car"),"A")
    assert error.value.status_code == code
    assert transport.get_transport_day_state("trip-A",1,"A") == before


def test_g42_success_select_save_reorder_reload_routing_uses_correct_leg(qa, monkeypatch):
    data = plan()
    # Use catalogue-backed IDs while preserving these existing stops.
    with sqlite3.connect(qa.trip_path) as db:
        db.execute("UPDATE itinerary_stops SET poi_id=stop_id")
    monkeypatch.setattr(transport,"get_poi_by_id",lambda sid: {
        "name":sid,"latitude":16.0 + {"visited":0,"skipped":.001,"future":.002}[sid],"longitude":108.0})
    monkeypatch.setattr(routing_service, "get_settings", lambda: type("S", (), {"GOOGLE_ROUTES_API_KEY": "test-key"})())
    monkeypatch.setattr(routing_service, "call_google_compute_routes", lambda payload, *_a, **_kw: {
        "routes": [{
            "distanceMeters": 2000,
            "duration": "300s",
            "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@"},
            "legs": [
                {"distanceMeters": 1000, "duration": "150s", "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"}}
                for _ in range(len(payload.get("intermediates", [])) + 1)
            ],
        }]
    })
    routing_service._DEDUP_CACHE.reset()
    try:
        result = transport_router.update_segment_transport("trip-A",1,UpdateSegmentTransportRequest(segment_index=0,selected_mode="walking"),"A")
        assert result.segments[0].selected_mode == "walking"
        save(order(plan(),["future","visited","skipped"]))
        assert modes() == {"1":"walking"}
        result = transport_router.get_itinerary_day_route("trip-A",1)
        assert [s.poi_id for s in result.stops] == ["future","visited","skipped"]
        assert result.segments[1].selected_mode == "walking"
    finally:
        routing_service._DEDUP_CACHE.reset()


@pytest.mark.parametrize("kind", ["duplicate","missing","whitespace","duplicate_sequence"])
def test_ambiguous_legacy_stop_identity_does_not_transfer_mode(qa, kind):
    class Cursor:
        def execute(self, sql, args=None): self.sql = sql
        def fetchone(self): return (1,)
        def fetchall(self):
            if "FROM public.itinerary_days" in self.sql:
                return [("day-A",1,'{"0":"walking"}')]
            ids = ["visited", "visited" if kind=="duplicate" else None if kind=="missing" else " " if kind=="whitespace" else "skipped"]
            return [(sid,None,None,None,"custom",sid,None,None,0 if kind=="duplicate_sequence" else i) for i,sid in enumerate(ids)]
    assert repository._transport_modes_before_replace(object(),Cursor(),"trip-A") == {}


def test_legacy_pg_schema_without_transport_column_keeps_existing_save_contract(qa):
    class Cursor:
        def execute(self, sql, args=None):
            assert "information_schema.columns" in sql
        def fetchone(self): return None
    assert repository._transport_modes_before_replace(object(),Cursor(),"trip-A") is None
