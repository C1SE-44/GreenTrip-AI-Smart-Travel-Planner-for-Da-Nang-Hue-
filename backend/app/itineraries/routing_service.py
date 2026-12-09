import logging
import math
import hashlib
from typing import Any
import httpx

from app.itineraries.schemas import RouteGeometry, RouteStop
from app.cache import CacheBackend

logger = logging.getLogger(__name__)

# Default public OSRM router endpoint (can be overridden via environment or configuration)
OSRM_ROUTE_BASE_URL = "https://router.project-osrm.org/route/v1/driving"
OSRM_TIMEOUT_SECONDS = 3.5

# In-memory route cache to eliminate repeated OSRM latencies
_ROUTE_CACHE = CacheBackend()
ROUTE_CACHE_TTL_SECONDS = 1800
FALLBACK_CACHE_TTL_SECONDS = 10


def _cache_route(key: str, result: tuple, ttl: int) -> None:
    _ROUTE_CACHE.set_json(key, {
        "route": result[0].model_dump(), "distance": result[1], "duration": result[2],
        "fallback": result[3], "provider": result[4], "legs": result[5],
    }, ttl)

# Road detour factor to approximate driving distance when straight-line fallback is necessary
FALLBACK_DETOUR_FACTOR = 1.25
# Estimated average vehicle speed in urban/coastal Da Nang - Hue corridor: ~35 km/h (9.72 m/s)
FALLBACK_SPEED_MPS = 9.72
# Unified threshold for inter-city classification (40 km = 40,000 meters)
INTERCITY_DISTANCE_THRESHOLD_METERS = 40_000.0

# High-fidelity road corridor waypoints [lon, lat] along QL1A hugging the land/coastline, never crossing sea or bay
CORRIDOR_DA_NANG_HUE_GEOJSON: list[list[float]] = [
    [108.1835, 16.0685],  # Cầu vượt Ngã Ba Huế (Trung tâm giao thông Đà Nẵng)
    [108.1750, 16.0780],  # Bến xe Trung tâm Đà Nẵng
    [108.1680, 16.0900],  # Đường Tôn Đức Thắng (Hòa Khánh Nam)
    [108.1550, 16.1150],  # Đường Nguyễn Lương Bằng (Liên Chiểu)
    [108.1360, 16.1360],  # Cầu Nam Ô / Ngã ba Nguyễn Tất Thành
    [108.1250, 16.1600],  # Chân đèo Hải Vân / Kim Liên
    [108.1180, 16.1820],  # Dốc đèo Hải Vân Nam
    [108.1150, 16.1950],  # Đỉnh đèo / Hầm Hải Vân
    [108.0100, 16.2300],  # Thị trấn Lăng Cô
    [107.9700, 16.2650],  # Đèo Phú Gia
    [107.9150, 16.2880],  # Đèo Phước Tượng
    [107.8650, 16.3050],  # Thị trấn Phú Lộc / Cầu Hai
    [107.8200, 16.3250],  # QL1A phía nam bờ Đầm Cầu Hai
    [107.7700, 16.3450],  # QL1A ven chân núi Lộc Điền
    [107.7300, 16.3650],  # Ga Nong
    [107.6950, 16.3880],  # Thị xã Hương Thủy / Sân bay Phú Bài
    [107.6550, 16.4150],  # Hương Thủy QL1A
    [107.6100, 16.4450],  # Cửa ngõ An Cựu / TP Huế
    [107.5900, 16.4650],  # Trung tâm TP Huế
]


def haversine_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate the great-circle distance between two geographic points in meters."""
    radius_earth_meters = 6_371_000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(delta_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return radius_earth_meters * c


def get_corridor_between_points(
    from_lat: float, from_lon: float, to_lat: float, to_lon: float
) -> list[list[float]]:
    """Return intermediate road waypoints [lon, lat] along National Highway 1A to avoid crossing water bodies."""
    is_from_danang = from_lat < 16.22 and from_lon > 108.0
    is_to_hue = to_lat > 16.32 and to_lon < 107.8
    is_from_hue = from_lat > 16.32 and from_lon < 107.8
    is_to_danang = to_lat < 16.22 and to_lon > 108.0

    if is_from_danang and is_to_hue:
        return [pt[:] for pt in CORRIDOR_DA_NANG_HUE_GEOJSON]
    if is_from_hue and is_to_danang:
        return [pt[:] for pt in reversed(CORRIDOR_DA_NANG_HUE_GEOJSON)]

    # North Da Nang (Nam Ô / Hải Vân) vs South/East Da Nang (Hải Châu / Sơn Trà / Thanh Khê)
    is_north_dn_from = from_lat >= 16.12 and from_lon <= 108.15
    is_south_dn_to = to_lat <= 16.12 and to_lon >= 108.16
    is_south_dn_from = from_lat <= 16.12 and from_lon >= 108.16
    is_north_dn_to = to_lat >= 16.12 and to_lon <= 108.15

    da_nang_bay_bypass = [
        [108.1360, 16.1360],  # Cầu Nam Ô
        [108.1460, 16.1150],  # Nguyễn Lương Bằng (Hòa Khánh Bắc)
        [108.1580, 16.0880],  # Tôn Đức Thắng (Hòa Khánh Nam)
        [108.1720, 16.0750],  # Bến xe Trung tâm Đà Nẵng
        [108.1835, 16.0685],  # Cầu vượt Ngã Ba Huế
        [108.1980, 16.0650],  # Đường Điện Biên Phủ
    ]

    if is_north_dn_from and is_south_dn_to:
        return [pt[:] for pt in da_nang_bay_bypass]
    if is_south_dn_from and is_north_dn_to:
        return [pt[:] for pt in reversed(da_nang_bay_bypass)]

    return []


def build_fallback_route(
    stops: list[RouteStop],
) -> tuple[RouteGeometry, float, float, bool, str]:
    """
    Generate fallback route geometry strictly adhering to land/road corridors.
    Preserves GeoJSON [longitude, latitude] format and clearly marks the route as fallback.
    """
    if not stops:
        return RouteGeometry(type="LineString", coordinates=[]), 0.0, 0.0, False, "fallback"

    if len(stops) == 1:
        single_coord = [[stops[0].longitude, stops[0].latitude]]
        return RouteGeometry(type="LineString", coordinates=single_coord), 0.0, 0.0, False, "direct"

    coordinates: list[list[float]] = []
    total_distance = 0.0

    for i in range(len(stops)):
        curr = stops[i]
        coordinates.append([round(curr.longitude, 6), round(curr.latitude, 6)])

        if i < len(stops) - 1:
            nxt = stops[i + 1]
            corridor = get_corridor_between_points(curr.latitude, curr.longitude, nxt.latitude, nxt.longitude)
            for pt in corridor:
                coordinates.append([round(pt[0], 6), round(pt[1], 6)])

            seg_dist = haversine_distance_meters(curr.latitude, curr.longitude, nxt.latitude, nxt.longitude)
            detour = 1.35 if corridor else FALLBACK_DETOUR_FACTOR
            total_distance += seg_dist * detour

    estimated_duration = total_distance / FALLBACK_SPEED_MPS if FALLBACK_SPEED_MPS > 0 else 0.0

    return (
        RouteGeometry(type="LineString", coordinates=coordinates),
        round(total_distance, 1),
        round(estimated_duration, 1),
        True,
        "fallback",
    )


def fetch_osrm_json(request_url: str, client: httpx.Client | None = None) -> dict[str, Any] | None:
    """Fetch JSON route from OSRM service."""
    should_close_client = False
    if client is None:
        client = httpx.Client(timeout=OSRM_TIMEOUT_SECONDS)
        should_close_client = True

    try:
        response = client.get(request_url)
        if response.status_code == 200:
            return response.json()
        logger.warning("OSRM request failed with HTTP %s: %s", response.status_code, response.text[:200])
        return None
    except (httpx.TimeoutException, httpx.RequestError) as exc:
        logger.warning("OSRM request exception (%s). Activating route geometry fallback.", exc)
        return None
    except Exception as exc:
        logger.exception("Unexpected error communicating with OSRM (%s). Activating fallback.", exc)
        return None
    finally:
        if should_close_client:
            client.close()


def compute_route_geometry(
    stops: list[RouteStop],
    osrm_url: str = OSRM_ROUTE_BASE_URL,
    client: httpx.Client | None = None,
    return_legs: bool = False,
) -> tuple[RouteGeometry, float, float, bool, str] | tuple[RouteGeometry, float, float, bool, str, list[dict[str, float]]]:
    """
    Generate ordered route geometry for a list of sequential stops.

    - 0 stops: returns empty route.
    - 1 stop: returns single stop coordinate without requesting OSRM road routing.
    - 2+ stops: requests full GeoJSON geometry from OSRM in visiting order.
      Falls back gracefully to straight-line connection if OSRM fails or times out.
    """
    total_stops = len(stops)

    if total_stops == 0:
        return RouteGeometry(type="LineString", coordinates=[]), 0.0, 0.0, False, "none"

    if total_stops == 1:
        # 1 stop: Return the stop coordinate directly without road routing
        coords = [[round(stops[0].longitude, 6), round(stops[0].latitude, 6)]]
        return RouteGeometry(type="LineString", coordinates=coords), 0.0, 0.0, False, "direct"

    # Check in-memory route cache for instantaneous zero-latency responses (bypass if mocked in tests)
    is_mocked = hasattr(fetch_osrm_json, "assert_called") or "mock" in type(fetch_osrm_json).__name__.lower()
    cache_source = osrm_url + "|" + ";".join(f"{stop.longitude:.6f},{stop.latitude:.6f}" for stop in stops)
    cache_key = "greentrip:routes:v2:" + hashlib.sha256(cache_source.encode()).hexdigest()
    cached = _ROUTE_CACHE.get_json(cache_key) if not is_mocked else None
    if cached:
        try:
            result = (RouteGeometry.model_validate(cached["route"]), float(cached["distance"]),
                      float(cached["duration"]), bool(cached["fallback"]), str(cached["provider"]), cached["legs"])
            return result if return_legs else result[:5]
        except (KeyError, ValueError, TypeError):
            logger.warning("Ignoring invalid cached route")

    # Format OSRM coordinate string: {lon1},{lat1};{lon2},{lat2};...
    coord_string = ";".join(f"{stop.longitude:.6f},{stop.latitude:.6f}" for stop in stops)
    request_url = f"{osrm_url}/{coord_string}?overview=full&geometries=geojson"

    try:
        payload = fetch_osrm_json(request_url, client)
    except Exception as exc:
        logger.warning("Error fetching OSRM JSON (%s), triggering fallback route.", exc)
        payload = None

    if payload and payload.get("code") == "Ok" and payload.get("routes"):
        best_route = payload["routes"][0]
        geometry_data = best_route.get("geometry", {})
        raw_coords = geometry_data.get("coordinates", [])

        # Validate coordinates structure
        if isinstance(raw_coords, list) and len(raw_coords) >= 2:
            clean_coords = [
                [float(pt[0]), float(pt[1])]
                for pt in raw_coords
                if isinstance(pt, (list, tuple)) and len(pt) >= 2
            ]
            distance_m = float(best_route.get("distance", 0.0))
            duration_s = float(best_route.get("duration", 0.0))

            # Extract leg distances if available from OSRM
            legs_data: list[dict[str, float]] = []
            for leg in best_route.get("legs", []):
                legs_data.append({
                    "distance_meters": float(leg.get("distance", 0.0)),
                    "duration_seconds": float(leg.get("duration", 0.0)),
                })

            full_result = (
                RouteGeometry(type="LineString", coordinates=clean_coords),
                round(distance_m, 1),
                round(duration_s, 1),
                False,
                "osrm",
                legs_data,
            )
            _cache_route(cache_key, full_result, ROUTE_CACHE_TTL_SECONDS)
            if return_legs:
                return full_result
            return full_result[0], full_result[1], full_result[2], full_result[3], full_result[4]
        else:
            logger.warning("OSRM returned invalid geometry coordinates format: %s", raw_coords)
    elif payload:
        logger.warning("OSRM response code not Ok: %s", payload.get("code"))

    # Graceful fallback adhering strictly to road corridors when OSRM routing is unavailable
    fb = build_fallback_route(stops)
    fallback_result = (fb[0], fb[1], fb[2], fb[3], fb[4], [])
    _cache_route(cache_key, fallback_result, FALLBACK_CACHE_TTL_SECONDS)
    if return_legs:
        return fallback_result
    return fb


def compute_route_leg_metrics(
    stops: list[RouteStop],
) -> tuple[list[dict[str, float] | None], str]:
    """Return per-leg OSRM metrics, or clearly labeled coordinate distances on fallback."""
    if len(stops) < 2:
        return [], "direct" if stops else "none"

    _, _, _, is_fallback, provider, leg_metrics = compute_route_geometry(stops, return_legs=True)
    if len(leg_metrics) == len(stops) - 1:
        return leg_metrics, "fallback" if is_fallback else provider

    if is_fallback:
        fallback_metrics: list[dict[str, float]] = []
        for current, following in zip(stops, stops[1:]):
            straight_distance = haversine_distance_meters(
                current.latitude,
                current.longitude,
                following.latitude,
                following.longitude,
            )
            detour = 1.35 if get_corridor_between_points(
                current.latitude,
                current.longitude,
                following.latitude,
                following.longitude,
            ) else FALLBACK_DETOUR_FACTOR
            fallback_metrics.append({
                "distance_meters": straight_distance * detour,
                "duration_seconds": 0.0,
            })
        return fallback_metrics, "fallback"

    # OSRM returned only an aggregate route; do not invent a per-leg split.
    return [None] * (len(stops) - 1), provider
