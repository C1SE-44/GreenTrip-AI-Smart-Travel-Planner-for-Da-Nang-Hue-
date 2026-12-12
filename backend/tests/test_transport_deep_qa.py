"""
Deep QA & Fault Injection Test Suite for Transport Mode Recommendation Engine.
Tests all 22 failure modes, abnormal inputs, edge boundaries, and multi-day scenarios.
"""

import math
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.config import Settings
from app.db import postgres
from app.itineraries import repository as itinerary_repository
from app.itineraries.schemas import RouteStop, ComputeRouteRequest, UpdateSegmentTransportRequest
from app.itineraries.transport_service import (
    evaluate_segment_transport_options,
    compute_estimated_cost_vnd,
    check_feasibility,
    WEIGHTS_BY_PROFILE,
    EMISSION_FACTORS_G_PER_PKM,
)
from app.itineraries.service import build_day_segments, get_itinerary_day_route, InvalidPoiCoordinatesError, ItineraryNotFoundError, DayNotFoundError
from app.tools.schemas import RecommendTransportModeInput
from app.tools.implementations import recommend_transport_mode

client = TestClient(app)


@pytest.fixture(autouse=True)
def _mock_google_routes_default(monkeypatch):
    from types import SimpleNamespace
    from app.itineraries import routing_service
    monkeypatch.setattr(routing_service, "get_settings", lambda: SimpleNamespace(GOOGLE_ROUTES_API_KEY="test-routes-key"))
    monkeypatch.setattr(
        routing_service,
        "call_google_compute_routes",
        lambda payload, *_a, **_kw: {
            "routes": [
                {
                    "distanceMeters": 3000 * (len(payload.get("intermediates", [])) + 1),
                    "duration": f"{360 * (len(payload.get('intermediates', [])) + 1)}s",
                    "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@"},
                    "legs": [
                        {
                            "distanceMeters": 3000,
                            "duration": "360s",
                            "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                        }
                        for _ in range(len(payload.get("intermediates", [])) + 1)
                    ],
                }
            ]
        },
    )


@pytest.fixture(autouse=True)
def seeded_itinerary_database(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    settings = Settings(APP_ENV="development", DATABASE_URL="", SQLITE_FALLBACK_ENABLED=True)
    monkeypatch.setattr(postgres, "_SQLITE_DB_PATH", tmp_path / "transport-deep-qa.sqlite3")
    monkeypatch.setattr(postgres, "get_settings", lambda: settings)
    monkeypatch.setattr(itinerary_repository, "get_settings", lambda: settings)
    itinerary_repository.seed_sample_itineraries()


# ------------------------------------------------------------------------------
# 1. Abnormal & Injected Distance/Coordinate Edge Cases
# ------------------------------------------------------------------------------

def test_negative_distance_sanitization():
    # Negative distance must be clamped safely to 0.0 without crashing
    opts = evaluate_segment_transport_options(
        distance_meters=-500.0,
        is_intercity=False,
    )
    for opt in opts:
        assert opt.distance_meters == 0.0
        assert opt.estimated_cost_vnd >= 0.0
        assert opt.carbon_g >= 0.0
        assert opt.duration_seconds >= 0


def test_nan_and_infinity_distance_sanitization():
    # NaN and Infinity must be clamped to 0.0
    opts_nan = evaluate_segment_transport_options(
        distance_meters=float("nan"),
        is_intercity=False,
    )
    assert opts_nan[0].distance_meters == 0.0

    opts_inf = evaluate_segment_transport_options(
        distance_meters=float("inf"),
        is_intercity=False,
    )
    assert opts_inf[0].distance_meters == 0.0


def test_zero_distance_co_located_stops():
    # Co-located stops (0 meters)
    opts = evaluate_segment_transport_options(
        distance_meters=0.0,
        is_intercity=False,
    )
    walking_opt = next(o for o in opts if o.mode == "walking")
    assert walking_opt.is_feasible is True
    assert walking_opt.estimated_cost_vnd == 0.0
    assert walking_opt.carbon_g == 0.0

    taxi_opt = next(o for o in opts if o.mode == "taxi_car")
    assert taxi_opt.is_feasible is False
    assert "quá ngắn" in taxi_opt.feasibility_note


def test_duplicate_consecutive_stops_in_itinerary():
    stops = [
        RouteStop(order=1, poi_id="p1", name="Cầu Rồng", latitude=16.0611, longitude=108.2270),
        RouteStop(order=2, poi_id="p1", name="Cầu Rồng (Duplicate)", latitude=16.0611, longitude=108.2270),
    ]
    segs, cost, carb = build_day_segments(stops, legs=[{"distance_meters": 0.0, "duration_seconds": 0.0, "coordinates": []}])
    assert len(segs) == 1
    assert segs[0].distance_meters == 0.0
    assert segs[0].recommended_mode in ("walking", "bicycle")


# ------------------------------------------------------------------------------
# 2. OSRM Fault Injections & Resilience
# ------------------------------------------------------------------------------

def test_google_routes_http_error_simulation():
    from app.itineraries.routing_service import RoutingUnavailableError
    with patch("app.itineraries.routing_service.get_settings", return_value=type("S", (), {"GOOGLE_ROUTES_API_KEY": "test-key"})()):
        with patch("app.itineraries.routing_service.call_google_compute_routes", side_effect=RoutingUnavailableError("server failure", status_code=502)):
            resp = client.get("/itineraries/sample-danang-hue-3d/days/1/route")
            assert resp.status_code == 502


def test_google_routes_empty_routes_simulation():
    with patch("app.itineraries.routing_service.get_settings", return_value=type("S", (), {"GOOGLE_ROUTES_API_KEY": "test-key"})()):
        with patch("app.itineraries.routing_service.call_google_compute_routes", return_value={"routes": []}):
            resp = client.get("/itineraries/sample-danang-hue-3d/days/1/route")
            assert resp.status_code == 422


def test_google_routes_timeout_simulation():
    from app.itineraries.routing_service import RoutingUnavailableError
    with patch("app.itineraries.routing_service.get_settings", return_value=type("S", (), {"GOOGLE_ROUTES_API_KEY": "test-key"})()):
        with patch("app.itineraries.routing_service.call_google_compute_routes", side_effect=RoutingUnavailableError("timeout", status_code=504)):
            resp = client.get("/itineraries/sample-danang-hue-3d/days/1/route")
            assert resp.status_code == 504


# ------------------------------------------------------------------------------
# 3. Profile Sensitivity & Mathematical Consistency
# ------------------------------------------------------------------------------

def test_weights_sum_to_one():
    for profile, weights in WEIGHTS_BY_PROFILE.items():
        total = sum(weights.values())
        assert abs(total - 1.0) < 1e-6
        for w in weights.values():
            assert w >= 0.0


def test_eco_priority_carbon_monotonicity():
    # On an urban segment, eco_priority must produce equal or less carbon than balanced
    dist = 4000.0
    opts_bal = evaluate_segment_transport_options(dist, False, "balanced")
    opts_eco = evaluate_segment_transport_options(dist, False, "eco_priority")

    best_bal = next(o for o in opts_bal if o.recommendation_type == "best_match")
    best_eco = next(o for o in opts_eco if o.recommendation_type == "best_match")

    assert best_eco.carbon_kg <= best_bal.carbon_kg


def test_budget_constrained_cost_monotonicity():
    # On an urban segment, budget_constrained must cost equal or less than balanced
    dist = 5000.0
    opts_bal = evaluate_segment_transport_options(dist, False, "balanced")
    opts_bud = evaluate_segment_transport_options(dist, False, "budget_constrained")

    best_bal = next(o for o in opts_bal if o.recommendation_type == "best_match")
    best_bud = next(o for o in opts_bud if o.recommendation_type == "best_match")

    assert best_bud.estimated_cost_vnd <= best_bal.estimated_cost_vnd


# ------------------------------------------------------------------------------
# 4. Multi-Day Itinerary Integrations
# ------------------------------------------------------------------------------

def test_multiday_itinerary_day1_danang():
    resp = client.get("/itineraries/sample-danang-hue-3d/days/1/route")
    assert resp.status_code == 200
    data = resp.json()
    assert data["day_number"] == 1
    assert data["total_stops"] == 3
    assert len(data["segments"]) == 2
    # Intra-city Da Nang should not recommend train
    for seg in data["segments"]:
        assert seg["is_intercity"] is False
        assert seg["recommended_mode"] != "train"


def test_multiday_itinerary_day2_intercity_danang_hue():
    resp = client.get("/itineraries/sample-danang-hue-3d/days/2/route")
    assert resp.status_code == 200
    data = resp.json()
    assert data["day_number"] == 2
    assert len(data["segments"]) >= 1


def test_multiday_itinerary_day3_single_stop():
    # Day 3 of sample-danang-hue-3d has 1 stop (beach rest), which must safely return 0 segments and 0 cost/carbon
    resp = client.get("/itineraries/sample-danang-hue-3d/days/3/route")
    assert resp.status_code == 200
    data = resp.json()
    assert data["day_number"] == 3
    assert data["total_stops"] == 1
    assert len(data["segments"]) == 0
    assert data["day_total_cost_vnd"] == 0.0
    assert data["day_total_carbon_kg"] == 0.0



# ------------------------------------------------------------------------------
# 5. Invalid Payloads & HTTP Error Handling
# ------------------------------------------------------------------------------

def test_nonexistent_itinerary_returns_404():
    resp = client.get("/itineraries/non_existent_itin_999/days/1/route")
    assert resp.status_code == 404
    assert "not found" in resp.json()["detail"].lower()


def test_nonexistent_day_returns_404():
    resp = client.get("/itineraries/sample-danang-hue-3d/days/99/route")
    assert resp.status_code == 404
    assert "not found" in resp.json()["detail"].lower()


def test_negative_day_returns_422():
    resp = client.get("/itineraries/sample-danang-hue-3d/days/-1/route")
    assert resp.status_code == 422


def test_compute_missing_stops_returns_422():
    resp = client.post("/itineraries/compute", json={})
    assert resp.status_code == 422


def test_compute_invalid_coordinates_returns_422():
    payload = {
        "stops": [
            {"order": 1, "poi_id": "p1", "name": "Invalid Lat", "latitude": 999.0, "longitude": 108.2270},
            {"order": 2, "poi_id": "p2", "name": "Valid", "latitude": 16.0678, "longitude": 108.2208},
        ]
    }
    resp = client.post("/itineraries/compute", json=payload)
    assert resp.status_code == 422


def test_segment_transport_invalid_segment_index():
    # Segment index 99 does not exist (day 1 only has 2 segments)
    payload = {"segment_index": 99, "selected_mode": "taxi_car", "priority_profile": "balanced"}
    resp = client.post("/itineraries/sample-danang-hue-3d/days/1/segment-transport", json=payload)
    assert resp.status_code == 401

    from app.auth.service import create_access_token
    from app.db.postgres import get_connection

    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO public.users (user_id, full_name, email, role, status) VALUES (%s, %s, %s, 'USER', 'ACTIVE')",
            ("deep-qa-owner", "Deep QA Owner", "deep-qa-owner@example.invalid"),
        )
        conn.commit()

    owner_token = create_access_token("deep-qa-owner")
    resp_sample = client.post(
        "/itineraries/sample-danang-hue-3d/days/1/segment-transport",
        headers={"Authorization": f"Bearer {owner_token}"},
        json=payload,
    )
    assert resp_sample.status_code == 403

    owned_id = "trip-deep-qa-owned-1"
    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO itineraries (trip_id, itinerary_id, user_id, title, destination, days_count, total_days) VALUES (%s, %s, %s, %s, %s, %s, %s)",
            (owned_id, owned_id, "deep-qa-owner", "Owned QA Trip", "Đà Nẵng", 1, 1),
        )
        cur.execute(
            "INSERT INTO itinerary_days (day_id, itinerary_day_id, trip_id, itinerary_id, day_number, title) VALUES (%s, %s, %s, %s, %s, %s)",
            (f"{owned_id}-d1", f"{owned_id}-d1", owned_id, owned_id, 1, "Ngày 1"),
        )
        cur.execute(
            "INSERT INTO itinerary_stops (stop_id, itinerary_stop_id, day_id, itinerary_day_id, poi_id, title, sequence, sequence_no, latitude, longitude) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (f"{owned_id}-s1", f"{owned_id}-s1", f"{owned_id}-d1", f"{owned_id}-d1", "poi_cau_rong", "Cầu Rồng", 0, 0, 16.061, 108.227),
        )
        cur.execute(
            "INSERT INTO itinerary_stops (stop_id, itinerary_stop_id, day_id, itinerary_day_id, poi_id, title, sequence, sequence_no, latitude, longitude) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (f"{owned_id}-s2", f"{owned_id}-s2", f"{owned_id}-d1", f"{owned_id}-d1", "poi_ngu_hanh_son", "Ngũ Hành Sơn", 1, 1, 16.003, 108.263),
        )
        conn.commit()

    resp_owned = client.post(
        f"/itineraries/{owned_id}/days/1/segment-transport",
        headers={"Authorization": f"Bearer {owner_token}"},
        json=payload,
    )
    # G4.2 rejects an index outside the owned day's existing segments.
    assert resp_owned.status_code == 422
    assert "segment_index" in resp_owned.json()["detail"]


# ------------------------------------------------------------------------------
# 6. Emission Factor Units & Cross-Module Consistency
# ------------------------------------------------------------------------------

def test_emission_factors_consistency():
    # Walking is 0 across all definitions
    assert EMISSION_FACTORS_G_PER_PKM["walking"] == 0.0

    # Driving/taxi is ~171 g/km
    assert EMISSION_FACTORS_G_PER_PKM["taxi_car"] == 171.0

    # Motorcycle is ~72 g/km
    assert EMISSION_FACTORS_G_PER_PKM["motorcycle"] == 72.0

    # Electric bus is ~25 g/km
    assert EMISSION_FACTORS_G_PER_PKM["electric_bus"] == 25.0

    # Train is ~35 g/km (more efficient than car/motorcycle)
    assert EMISSION_FACTORS_G_PER_PKM["train"] < EMISSION_FACTORS_G_PER_PKM["motorcycle"]
    assert EMISSION_FACTORS_G_PER_PKM["train"] < EMISSION_FACTORS_G_PER_PKM["taxi_car"]
