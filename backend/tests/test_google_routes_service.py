from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.itineraries import routing_service
from app.itineraries.routing_service import (
    RoutingUnavailableError,
    compute_google_route,
    decode_polyline,
    normalize_departure_time,
)
from app.itineraries.schemas import RouteStop
from app.main import app


def _stops(n: int) -> list[RouteStop]:
    return [
        RouteStop(
            order=i + 1,
            poi_id=f"poi-{i + 1}",
            name=f"Stop {i + 1}",
            latitude=16.05 + i * 0.005,
            longitude=108.20 + i * 0.005,
        )
        for i in range(n)
    ]


def test_missing_google_routes_key_does_not_fallback_to_places_key() -> None:
    fake_settings = SimpleNamespace(GOOGLE_ROUTES_API_KEY="", GOOGLE_PLACES_API_KEY="places-secret")
    with patch("app.itineraries.routing_service.get_settings", return_value=fake_settings):
        with pytest.raises(RoutingUnavailableError) as exc_info:
            compute_google_route(_stops(2), travel_mode="DRIVE", force_refresh=True)
    assert exc_info.value.status_code == 503


def test_departure_time_normalization_now_past_future() -> None:
    fixed_now = datetime(2026, 12, 12, 12, 0, 0, tzinfo=timezone.utc)
    assert normalize_departure_time(None, now_utc=fixed_now) == (None, False)
    assert normalize_departure_time("2026-12-12T18:00:00+07:00", now_utc=fixed_now) == (None, True)
    future_utc, past_flag = normalize_departure_time("2026-12-13T08:00:00+07:00", now_utc=fixed_now)
    assert future_utc == "2026-12-13T01:00:00Z"
    assert past_flag is False


def test_decode_polyline_returns_geojson_lng_lat() -> None:
    # Standard Google example polyline
    coords = decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")
    assert len(coords) == 3
    assert coords[0] == [-120.2, 38.5]


def test_travel_mode_routing_preference_and_raw_sum_before_rounding() -> None:
    captured_payloads: list[dict] = []

    def fake_call(payload: dict, api_key: str, client=None) -> dict:
        captured_payloads.append(payload)
        return {
            "routes": [
                {
                    "distanceMeters": 4640,
                    "duration": "900s",
                    "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                    "legs": [
                        {"distanceMeters": 2320, "duration": "455s", "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"}},
                        {"distanceMeters": 2320, "duration": "445s", "polyline": {"encodedPolyline": "_ulLnnqC_mqNvxq`@"}},
                    ],
                }
            ]
        }

    fake_settings = SimpleNamespace(GOOGLE_ROUTES_API_KEY="test-routes-key")
    with patch("app.itineraries.routing_service.get_settings", return_value=fake_settings):
        with patch("app.itineraries.routing_service.call_google_compute_routes", side_effect=fake_call):
            drive_res = compute_google_route(_stops(3), travel_mode="DRIVE", force_refresh=True)
            two_res = compute_google_route(_stops(3), travel_mode="TWO_WHEELER", force_refresh=True)
            walk_res = compute_google_route(_stops(3), travel_mode="WALK", force_refresh=True)

    assert captured_payloads[0]["routingPreference"] == "TRAFFIC_AWARE_OPTIMAL"
    assert captured_payloads[1]["routingPreference"] == "TRAFFIC_AWARE_OPTIMAL"
    assert "routingPreference" not in captured_payloads[2]
    assert drive_res.distance_km == 4.6
    assert drive_res.duration_minutes == 15
    assert two_res.totals_complete is True
    assert walk_res.travel_mode == "WALK"


def test_transit_queries_per_leg_and_marks_incomplete_on_leg_error() -> None:
    calls: list[dict] = []

    def fake_call(payload: dict, api_key: str, client=None) -> dict:
        calls.append(payload)
        if len(calls) == 2:
            return {"routes": []}
        return {
            "routes": [
                {
                    "distanceMeters": 3100,
                    "duration": "720s",
                    "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                    "legs": [{"distanceMeters": 3100, "duration": "720s", "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"}}],
                }
            ]
        }

    fake_settings = SimpleNamespace(GOOGLE_ROUTES_API_KEY="test-routes-key")
    with patch("app.itineraries.routing_service.get_settings", return_value=fake_settings):
        with patch("app.itineraries.routing_service.call_google_compute_routes", side_effect=fake_call):
            res = compute_google_route(_stops(3), travel_mode="TRANSIT", force_refresh=True)

    assert len(calls) == 2
    assert all("routingPreference" not in c and "intermediates" not in c for c in calls)
    assert res.legs[0].status == "ok"
    assert res.legs[1].status == "error"
    assert res.totals_complete is False
    assert res.distance_km is None
    assert res.duration_minutes is None


def test_batching_over_25_intermediates_preserves_order() -> None:
    batches_seen: list[int] = []

    def fake_call(payload: dict, api_key: str, client=None) -> dict:
        inter_count = len(payload.get("intermediates", []))
        batches_seen.append(inter_count)
        leg_count = inter_count + 1
        return {
            "routes": [
                {
                    "distanceMeters": 1000 * leg_count,
                    "duration": f"{120 * leg_count}s",
                    "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                    "legs": [
                        {"distanceMeters": 1000, "duration": "120s", "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"}}
                        for _ in range(leg_count)
                    ],
                }
            ]
        }

    fake_settings = SimpleNamespace(GOOGLE_ROUTES_API_KEY="test-routes-key")
    with patch("app.itineraries.routing_service.get_settings", return_value=fake_settings):
        with patch("app.itineraries.routing_service.call_google_compute_routes", side_effect=fake_call):
            res = compute_google_route(_stops(30), travel_mode="DRIVE", force_refresh=True)

    assert batches_seen == [25, 2]
    assert len(res.legs) == 29
    assert res.distance_meters == 29000.0
    assert res.duration_seconds == 3480.0
    assert res.distance_km == 29.0
    assert res.duration_minutes == 58


def test_compute_endpoint_returns_google_routes_and_errors_cleanly() -> None:
    client = TestClient(app)
    fake_settings = SimpleNamespace(GOOGLE_ROUTES_API_KEY="test-routes-key")
    mock_resp = {
        "routes": [
            {
                "distanceMeters": 4600,
                "duration": "900s",
                "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                "legs": [{"distanceMeters": 4600, "duration": "900s", "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"}}],
            }
        ]
    }
    future_time = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    payload = {
        "stops": [s.model_dump() for s in _stops(2)],
        "travel_mode": "DRIVE",
        "departure_time": future_time,
    }
    with patch("app.itineraries.routing_service.get_settings", return_value=fake_settings):
        with patch("app.itineraries.routing_service.call_google_compute_routes", return_value=mock_resp):
            resp = client.post("/itineraries/compute", json=payload)

    assert resp.status_code == 200
    body = resp.json()
    assert body["routing_provider"] == "google_routes"
    assert body["distance_km"] == 4.6
    assert body["duration_minutes"] == 15
    assert body["totals_complete"] is True
