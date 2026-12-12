from types import SimpleNamespace
from unittest.mock import patch
import pytest

from app.itineraries.schemas import RouteStop
from app.itineraries.routing_service import (
    RoutingUnavailableError,
    compute_google_route,
    compute_route_geometry,
    get_corridor_between_points,
    haversine_distance_meters,
    CORRIDOR_DA_NANG_HUE_GEOJSON,
)

_FAKE_SETTINGS = SimpleNamespace(GOOGLE_ROUTES_API_KEY="test-routes-key")


def test_corridor_classification_danang_hue_bidirectional():
    dn_lat, dn_lon = 16.0611, 108.2270
    hue_lat, hue_lon = 16.4637, 107.5809
    forward = get_corridor_between_points(dn_lat, dn_lon, hue_lat, hue_lon)
    reverse = get_corridor_between_points(hue_lat, hue_lon, dn_lat, dn_lon)
    assert len(forward) == len(CORRIDOR_DA_NANG_HUE_GEOJSON)
    assert forward == list(reversed(reverse))


def test_haversine_distance_reasonable_intra_city():
    d = haversine_distance_meters(16.0611, 108.2270, 16.0678, 108.2208)
    assert 500 <= d <= 2000


def test_google_routes_returns_real_geometry_and_metrics():
    stop1 = RouteStop(order=1, poi_id="s1", name="Cầu Rồng", latitude=16.0611, longitude=108.2270)
    stop2 = RouteStop(order=2, poi_id="s2", name="Chợ Hàn", latitude=16.0678, longitude=108.2208)
    mock_resp = {
        "routes": [
            {
                "distanceMeters": 1450,
                "duration": "240s",
                "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                "legs": [
                    {"distanceMeters": 1450, "duration": "240s", "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"}}
                ],
            }
        ]
    }
    with patch("app.itineraries.routing_service.get_settings", return_value=_FAKE_SETTINGS):
        with patch("app.itineraries.routing_service.call_google_compute_routes", return_value=mock_resp):
            geom, dist, dur, is_fallback, prov = compute_route_geometry([stop1, stop2])
    assert is_fallback is False
    assert prov == "google_routes"
    assert dist == 1450.0
    assert dur == 240.0
    assert len(geom.coordinates) >= 2


def test_google_routes_raises_on_no_route_instead_of_fake_fallback():
    stop1 = RouteStop(order=1, poi_id="s1", name="A", latitude=16.0611, longitude=108.2270)
    stop2 = RouteStop(order=2, poi_id="s2", name="B", latitude=16.0678, longitude=108.2208)
    with patch("app.itineraries.routing_service.get_settings", return_value=_FAKE_SETTINGS):
        with patch("app.itineraries.routing_service.call_google_compute_routes", return_value={"routes": []}):
            with pytest.raises(RoutingUnavailableError):
                compute_google_route([stop1, stop2], travel_mode="DRIVE", force_refresh=True)
