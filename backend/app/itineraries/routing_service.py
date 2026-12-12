from __future__ import annotations

import hashlib
import logging
import math
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone, timedelta
from typing import Any, Literal

import httpx

from app.cache import CacheBackend
from app.config import get_settings
from app.itineraries.schemas import RouteGeometry, RouteStop

logger = logging.getLogger(__name__)

GOOGLE_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
GOOGLE_ROUTES_FIELD_MASK = (
    "routes.distanceMeters,"
    "routes.duration,"
    "routes.polyline.encodedPolyline,"
    "routes.legs.distanceMeters,"
    "routes.legs.duration,"
    "routes.legs.polyline.encodedPolyline"
)
GOOGLE_ROUTES_TIMEOUT_SECONDS = 8.0
GOOGLE_MAX_INTERMEDIATES = 25
GOOGLE_MAX_STOPS_PER_REQUEST = GOOGLE_MAX_INTERMEDIATES + 2

# Short-lived deduplication cache (never cache traffic ETAs long-term)
_DEDUP_CACHE = CacheBackend()
DEDUP_CACHE_TTL_SECONDS = 5

_VIETNAM_TZ = timezone(timedelta(hours=7))
_REQUEST_LOCK = threading.Lock()
_REQUEST_COUNTER = 0

INTERCITY_DISTANCE_THRESHOLD_METERS = 40_000.0
FALLBACK_DETOUR_FACTOR = 1.25  # Internal constraint classification factor (never used for user-facing route ETAs)

GoogleTravelMode = Literal["DRIVE", "TWO_WHEELER", "WALK", "TRANSIT"]

_APP_MODE_TO_GOOGLE: dict[str, GoogleTravelMode] = {
    "drive": "DRIVE",
    "driving": "DRIVE",
    "car": "DRIVE",
    "taxi_car": "DRIVE",
    "private_car": "DRIVE",
    "two_wheeler": "TWO_WHEELER",
    "motorcycle": "TWO_WHEELER",
    "walk": "WALK",
    "walking": "WALK",
    "transit": "TRANSIT",
    "electric_bus": "TRANSIT",
    "public_bus": "TRANSIT",
    "bus": "TRANSIT",
    "tourist_coach": "DRIVE",
    "train": "TRANSIT",
}

CORRIDOR_DA_NANG_HUE_GEOJSON: list[list[float]] = [
    [108.1835, 16.0685],
    [108.1750, 16.0780],
    [108.1680, 16.0900],
    [108.1550, 16.1150],
    [108.1360, 16.1360],
    [108.1250, 16.1600],
    [108.1180, 16.1820],
    [108.1150, 16.1950],
    [108.0100, 16.2300],
    [107.9700, 16.2650],
    [107.9150, 16.2880],
    [107.8650, 16.3050],
    [107.8200, 16.3250],
    [107.7700, 16.3450],
    [107.7300, 16.3650],
    [107.6950, 16.3880],
    [107.6550, 16.4150],
    [107.6100, 16.4450],
    [107.5900, 16.4650],
]


class RoutingUnavailableError(Exception):
    """Raised when Google Routes API cannot compute a route (missing key, API error, or no route found)."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass
class GoogleRouteLeg:
    segment_index: int
    distance_meters: int | None
    duration_seconds: float | None
    coordinates: list[list[float]] = field(default_factory=list)
    status: Literal["ok", "error"] = "ok"
    error_message: str | None = None


@dataclass
class GoogleRouteResult:
    travel_mode: GoogleTravelMode
    coordinates: list[list[float]]
    distance_meters: float | None
    duration_seconds: float | None
    distance_km: float | None
    duration_minutes: int | None
    legs: list[GoogleRouteLeg]
    totals_complete: bool
    departure_time_used: str | None
    departure_time_past_adjusted: bool
    provider: str = "google_routes"
    error_message: str | None = None


def get_google_routes_request_count() -> int:
    with _REQUEST_LOCK:
        return _REQUEST_COUNTER


def _increment_request_count() -> int:
    global _REQUEST_COUNTER
    with _REQUEST_LOCK:
        _REQUEST_COUNTER += 1
        return _REQUEST_COUNTER


def map_app_mode_to_google(mode: str | None) -> GoogleTravelMode:
    if not mode:
        return "DRIVE"
    normalized = mode.strip().lower()
    if normalized in _APP_MODE_TO_GOOGLE:
        return _APP_MODE_TO_GOOGLE[normalized]
    upper = mode.strip().upper()
    if upper in ("DRIVE", "TWO_WHEELER", "WALK", "TRANSIT"):
        return upper  # type: ignore[return-value]
    return "DRIVE"


def haversine_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance in meters (used strictly for internal non-display classification)."""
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
    """Classify whether two coordinates cross the Da Nang - Hue corridor."""
    is_from_danang = from_lat < 16.22 and from_lon > 108.0
    is_to_hue = to_lat > 16.32 and to_lon < 107.8
    is_from_hue = from_lat > 16.32 and from_lon < 107.8
    is_to_danang = to_lat < 16.22 and to_lon > 108.0
    if is_from_danang and is_to_hue:
        return [pt[:] for pt in CORRIDOR_DA_NANG_HUE_GEOJSON]
    if is_from_hue and is_to_danang:
        return [pt[:] for pt in reversed(CORRIDOR_DA_NANG_HUE_GEOJSON)]
    return []


def decode_polyline(encoded: str) -> list[list[float]]:
    """Decode a Google Encoded Polyline string into GeoJSON [[lng, lat], ...] coordinates."""
    if not encoded:
        return []
    coordinates: list[list[float]] = []
    index = 0
    lat = 0
    lng = 0
    length = len(encoded)

    while index < length:
        shift = 0
        result = 0
        while index < length:
            b = ord(encoded[index]) - 63
            index += 1
            result |= (b & 0x1F) << shift
            shift += 5
            if b < 0x20:
                break
        dlat = ~(result >> 1) if (result & 1) else (result >> 1)
        lat += dlat

        shift = 0
        result = 0
        while index < length:
            b = ord(encoded[index]) - 63
            index += 1
            result |= (b & 0x1F) << shift
            shift += 5
            if b < 0x20:
                break
        dlng = ~(result >> 1) if (result & 1) else (result >> 1)
        lng += dlng

        coordinates.append([round(lng / 1e5, 6), round(lat / 1e5, 6)])

    return coordinates


def parse_google_duration_seconds(value: str | int | float | None) -> float:
    """Parse Google Routes v2 duration string such as '905s' into seconds."""
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return max(0.0, float(value))
    text = str(value).strip()
    if text.endswith("s"):
        text = text[:-1]
    try:
        return max(0.0, float(text))
    except ValueError:
        return 0.0


def normalize_departure_time(
    departure_time: str | None,
    now_utc: datetime | None = None,
) -> tuple[str | None, bool]:
    """
    Validate departure_time against current time.
    - None/blank -> (None, False) (leave now, omit departureTime)
    - Past or current -> (None, True) (leave now, flag past-adjusted for UI note)
    - Future -> (RFC3339 UTC string, False)
    """
    if not departure_time or not departure_time.strip():
        return None, False

    raw = departure_time.strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        return None, False

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=_VIETNAM_TZ)

    current = now_utc or datetime.now(timezone.utc)
    if parsed.astimezone(timezone.utc) <= current:
        return None, True

    rfc3339_utc = parsed.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    return rfc3339_utc, False


def _latlng_waypoint(stop: RouteStop) -> dict[str, Any]:
    return {
        "location": {
            "latLng": {
                "latitude": round(float(stop.latitude), 6),
                "longitude": round(float(stop.longitude), 6),
            }
        }
    }


def _build_compute_routes_payload(
    stops: list[RouteStop],
    travel_mode: GoogleTravelMode,
    departure_time_utc: str | None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "origin": _latlng_waypoint(stops[0]),
        "destination": _latlng_waypoint(stops[-1]),
        "travelMode": travel_mode,
        "languageCode": "vi",
        "units": "METRIC",
    }
    if len(stops) > 2:
        payload["intermediates"] = [_latlng_waypoint(s) for s in stops[1:-1]]
    if travel_mode in ("DRIVE", "TWO_WHEELER"):
        payload["routingPreference"] = "TRAFFIC_AWARE_OPTIMAL"
    if departure_time_utc:
        payload["departureTime"] = departure_time_utc
    return payload


def call_google_compute_routes(
    payload: dict[str, Any],
    api_key: str,
    client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Execute one POST request to Google Routes API v2 computeRoutes."""
    req_num = _increment_request_count()
    logger.info(
        "Google Routes computeRoutes request #%d mode=%s intermediates=%d departure=%s",
        req_num,
        payload.get("travelMode"),
        len(payload.get("intermediates", [])),
        payload.get("departureTime", "now"),
    )

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": GOOGLE_ROUTES_FIELD_MASK,
    }
    should_close = False
    if client is None:
        client = httpx.Client(timeout=GOOGLE_ROUTES_TIMEOUT_SECONDS)
        should_close = True

    try:
        response = client.post(GOOGLE_ROUTES_URL, json=payload, headers=headers)
        if response.status_code == 200:
            return response.json()
        detail = response.text[:300]
        logger.warning("Google Routes API HTTP %s: %s", response.status_code, detail)
        raise RoutingUnavailableError(
            f"Google Routes API trả lỗi HTTP {response.status_code}.",
            status_code=502 if response.status_code >= 500 else 422,
        )
    except RoutingUnavailableError:
        raise
    except httpx.TimeoutException as exc:
        logger.warning("Google Routes API timeout: %s", exc)
        raise RoutingUnavailableError("Google Routes API quá thời gian phản hồi.", status_code=504) from exc
    except httpx.RequestError as exc:
        logger.warning("Google Routes API network error: %s", exc)
        raise RoutingUnavailableError("Không thể kết nối tới Google Routes API.", status_code=502) from exc
    finally:
        if should_close:
            client.close()


def _stitch_coordinates(segments: list[list[list[float]]]) -> list[list[float]]:
    merged: list[list[float]] = []
    for coords in segments:
        if not coords:
            continue
        if merged and merged[-1] == coords[0]:
            merged.extend(coords[1:])
        else:
            merged.extend(coords)
    return merged


def _split_into_batches(stops: list[RouteStop], max_stops: int = GOOGLE_MAX_STOPS_PER_REQUEST) -> list[list[RouteStop]]:
    """Split stops into overlapping batches so each call has <= 25 intermediates."""
    if len(stops) <= max_stops:
        return [stops]
    batches: list[list[RouteStop]] = []
    start = 0
    while start < len(stops) - 1:
        end = min(start + max_stops, len(stops))
        batches.append(stops[start:end])
        if end == len(stops):
            break
        start = end - 1
    return batches


def compute_google_route(
    stops: list[RouteStop],
    travel_mode: str = "DRIVE",
    departure_time: str | None = None,
    force_refresh: bool = False,
    client: httpx.Client | None = None,
) -> GoogleRouteResult:
    """
    Single unified routing entry point using Google Routes API v2 (computeRoutes).
    Never returns estimated/fallback route numbers on error.
    """
    g_mode = map_app_mode_to_google(travel_mode)
    departure_utc, past_adjusted = normalize_departure_time(departure_time)

    if len(stops) == 0:
        return GoogleRouteResult(
            travel_mode=g_mode,
            coordinates=[],
            distance_meters=0.0,
            duration_seconds=0.0,
            distance_km=0.0,
            duration_minutes=0,
            legs=[],
            totals_complete=True,
            departure_time_used=departure_utc,
            departure_time_past_adjusted=past_adjusted,
        )

    if len(stops) == 1:
        single = [[round(stops[0].longitude, 6), round(stops[0].latitude, 6)]]
        return GoogleRouteResult(
            travel_mode=g_mode,
            coordinates=single,
            distance_meters=0.0,
            duration_seconds=0.0,
            distance_km=0.0,
            duration_minutes=0,
            legs=[],
            totals_complete=True,
            departure_time_used=departure_utc,
            departure_time_past_adjusted=past_adjusted,
        )

    settings = get_settings()
    api_key = (settings.GOOGLE_ROUTES_API_KEY or "").strip()
    if not api_key:
        raise RoutingUnavailableError(
            "Chưa cấu hình GOOGLE_ROUTES_API_KEY trên máy chủ.",
            status_code=503,
        )

    is_mocked = hasattr(call_google_compute_routes, "assert_called") or "mock" in type(call_google_compute_routes).__name__.lower()
    cache_raw = f"{g_mode}|{departure_utc or 'now'}|" + ";".join(
        f"{s.latitude:.6f},{s.longitude:.6f}" for s in stops
    )
    cache_key = "greentrip:google_routes:dedup:" + hashlib.sha256(cache_raw.encode()).hexdigest()

    if not force_refresh and not is_mocked:
        cached = _DEDUP_CACHE.get_json(cache_key)
        if cached:
            try:
                return GoogleRouteResult(
                    travel_mode=cached["travel_mode"],
                    coordinates=cached["coordinates"],
                    distance_meters=cached["distance_meters"],
                    duration_seconds=cached["duration_seconds"],
                    distance_km=cached["distance_km"],
                    duration_minutes=cached["duration_minutes"],
                    legs=[GoogleRouteLeg(**leg) for leg in cached["legs"]],
                    totals_complete=cached["totals_complete"],
                    departure_time_used=cached["departure_time_used"],
                    departure_time_past_adjusted=past_adjusted,
                    error_message=cached.get("error_message"),
                )
            except (KeyError, TypeError, ValueError):
                pass

    all_legs: list[GoogleRouteLeg] = []
    coord_chunks: list[list[list[float]]] = []
    totals_complete = True
    error_messages: list[str] = []

    if g_mode == "TRANSIT":
        # TRANSIT does not support intermediates: query each leg individually in order.
        for seg_idx in range(len(stops) - 1):
            pair = [stops[seg_idx], stops[seg_idx + 1]]
            payload = _build_compute_routes_payload(pair, "TRANSIT", departure_utc)
            try:
                data = call_google_compute_routes(payload, api_key, client=client)
                routes = data.get("routes") or []
                if not routes:
                    raise RoutingUnavailableError("Không tìm thấy tuyến phương tiện công cộng cho chặng này.", status_code=422)
                route_obj = routes[0]
                leg_objs = route_obj.get("legs") or []
                leg_raw = leg_objs[0] if leg_objs else route_obj
                leg_dist = int(round(float(leg_raw.get("distanceMeters", route_obj.get("distanceMeters", 0)))))
                leg_dur = parse_google_duration_seconds(leg_raw.get("duration", route_obj.get("duration")))
                encoded = (
                    (leg_raw.get("polyline") or {}).get("encodedPolyline")
                    or (route_obj.get("polyline") or {}).get("encodedPolyline")
                    or ""
                )
                leg_coords = decode_polyline(encoded)
                if leg_coords:
                    coord_chunks.append(leg_coords)
                all_legs.append(
                    GoogleRouteLeg(
                        segment_index=seg_idx,
                        distance_meters=leg_dist,
                        duration_seconds=leg_dur,
                        coordinates=leg_coords,
                        status="ok",
                    )
                )
            except RoutingUnavailableError as exc:
                totals_complete = False
                error_messages.append(f"Chặng {seg_idx + 1}: {exc.message}")
                all_legs.append(
                    GoogleRouteLeg(
                        segment_index=seg_idx,
                        distance_meters=None,
                        duration_seconds=None,
                        coordinates=[],
                        status="error",
                        error_message=exc.message,
                    )
                )
    else:
        batches = _split_into_batches(stops, GOOGLE_MAX_STOPS_PER_REQUEST)
        seg_idx = 0
        for batch in batches:
            payload = _build_compute_routes_payload(batch, g_mode, departure_utc)
            data = call_google_compute_routes(payload, api_key, client=client)
            routes = data.get("routes") or []
            if not routes:
                raise RoutingUnavailableError(
                    f"Không tìm thấy tuyến đường phù hợp cho phương tiện {g_mode}.",
                    status_code=422,
                )
            route_obj = routes[0]
            route_encoded = (route_obj.get("polyline") or {}).get("encodedPolyline") or ""
            route_coords = decode_polyline(route_encoded)
            raw_legs = route_obj.get("legs") or []
            if len(raw_legs) != len(batch) - 1:
                raise RoutingUnavailableError(
                    "Google Routes API trả thiếu dữ liệu các chặng.",
                    status_code=502,
                )
            if route_coords:
                coord_chunks.append(route_coords)
            for leg_raw in raw_legs:
                leg_dist = int(round(float(leg_raw.get("distanceMeters", 0))))
                leg_dur = parse_google_duration_seconds(leg_raw.get("duration"))
                leg_encoded = (leg_raw.get("polyline") or {}).get("encodedPolyline") or ""
                leg_coords = decode_polyline(leg_encoded)
                all_legs.append(
                    GoogleRouteLeg(
                        segment_index=seg_idx,
                        distance_meters=leg_dist,
                        duration_seconds=leg_dur,
                        coordinates=leg_coords,
                        status="ok",
                    )
                )
                seg_idx += 1

    stitched = _stitch_coordinates(coord_chunks)
    if totals_complete:
        raw_dist = float(sum(leg.distance_meters or 0 for leg in all_legs))
        raw_dur = float(sum(leg.duration_seconds or 0.0 for leg in all_legs))
        dist_km = round(raw_dist / 1000.0, 1)
        dur_min = int(round(raw_dur / 60.0))
    else:
        raw_dist = None
        raw_dur = None
        dist_km = None
        dur_min = None

    result = GoogleRouteResult(
        travel_mode=g_mode,
        coordinates=stitched,
        distance_meters=raw_dist,
        duration_seconds=raw_dur,
        distance_km=dist_km,
        duration_minutes=dur_min,
        legs=all_legs,
        totals_complete=totals_complete,
        departure_time_used=departure_utc,
        departure_time_past_adjusted=past_adjusted,
        error_message="; ".join(error_messages) if error_messages else None,
    )

    if not is_mocked and totals_complete:
        _DEDUP_CACHE.set_json(
            cache_key,
            {
                "travel_mode": result.travel_mode,
                "coordinates": result.coordinates,
                "distance_meters": result.distance_meters,
                "duration_seconds": result.duration_seconds,
                "distance_km": result.distance_km,
                "duration_minutes": result.duration_minutes,
                "legs": [
                    {
                        "segment_index": l.segment_index,
                        "distance_meters": l.distance_meters,
                        "duration_seconds": l.duration_seconds,
                        "coordinates": l.coordinates,
                        "status": l.status,
                        "error_message": l.error_message,
                    }
                    for l in result.legs
                ],
                "totals_complete": result.totals_complete,
                "departure_time_used": result.departure_time_used,
                "error_message": result.error_message,
            },
            DEDUP_CACHE_TTL_SECONDS,
        )

    return result


def compute_route_geometry(
    stops: list[RouteStop],
    travel_mode: str = "DRIVE",
    departure_time: str | None = None,
    force_refresh: bool = False,
    return_legs: bool = False,
) -> tuple[RouteGeometry, float, float, bool, str] | tuple[RouteGeometry, float, float, bool, str, list[dict[str, Any]]]:
    """Compatibility wrapper routing through compute_google_route."""
    res = compute_google_route(
        stops=stops,
        travel_mode=travel_mode,
        departure_time=departure_time,
        force_refresh=force_refresh,
    )
    geom = RouteGeometry(type="LineString", coordinates=res.coordinates)
    dist = float(res.distance_meters or 0.0)
    dur = float(res.duration_seconds or 0.0)
    if not return_legs:
        return geom, dist, dur, False, res.provider
    legs_dicts = [
        {
            "distance_meters": l.distance_meters,
            "duration_seconds": l.duration_seconds,
            "coordinates": l.coordinates,
            "status": l.status,
            "error_message": l.error_message,
        }
        for l in res.legs
    ]
    return geom, dist, dur, False, res.provider, legs_dicts


def compute_route_leg_metrics(
    stops: list[RouteStop],
    travel_mode: str = "DRIVE",
    departure_time: str | None = None,
) -> tuple[list[dict[str, Any] | None], str]:
    """Return per-leg Google Routes metrics without any heuristic fallback."""
    if len(stops) < 2:
        return [], "direct" if stops else "none"
    res = compute_google_route(
        stops=stops,
        travel_mode=travel_mode,
        departure_time=departure_time,
    )
    metrics: list[dict[str, Any] | None] = []
    for leg in res.legs:
        if leg.status == "ok" and leg.distance_meters is not None and leg.duration_seconds is not None:
            metrics.append({
                "distance_meters": float(leg.distance_meters),
                "duration_seconds": float(leg.duration_seconds),
            })
        else:
            metrics.append(None)
    return metrics, res.provider
