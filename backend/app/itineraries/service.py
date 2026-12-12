import logging
from app.itineraries.schemas import DayRouteResponse, RouteGeometry, RouteSegment, RouteStop
from app.itineraries import repository
from app.itineraries import routing_service
from app.itineraries.transport_service import PriorityProfile, evaluate_segment_transport_options

logger = logging.getLogger(__name__)


class ItineraryNotFoundError(Exception):
    """Raised when the specified itinerary does not exist."""


class DayNotFoundError(Exception):
    """Raised when the requested day number does not exist for the itinerary."""


class InvalidPoiCoordinatesError(Exception):
    """Raised when a POI has missing or out-of-range coordinates."""


def _google_mode_to_app_mode(travel_mode: str) -> str:
    upper = (travel_mode or "DRIVE").strip().upper()
    if upper == "TWO_WHEELER":
        return "motorcycle"
    if upper == "WALK":
        return "walking"
    if upper == "TRANSIT":
        return "electric_bus"
    return "taxi_car"


def build_day_segments(
    stops: list[RouteStop],
    profile: PriorityProfile = "balanced",
    custom_modes: dict[int, str] | None = None,
    legs: list[dict[str, object]] | None = None,
    travel_mode: str = "DRIVE",
) -> tuple[list[RouteSegment], float, float]:
    """Build segment-level metrics directly from Google Routes legs without heuristic overrides."""
    if len(stops) < 2:
        return [], 0.0, 0.0

    segments: list[RouteSegment] = []
    total_cost_vnd = 0.0
    total_carbon_kg = 0.0
    default_app_mode = _google_mode_to_app_mode(travel_mode)

    for i in range(len(stops) - 1):
        stop_a = stops[i]
        stop_b = stops[i + 1]

        h_dist = routing_service.haversine_distance_meters(
            stop_a.latitude, stop_a.longitude, stop_b.latitude, stop_b.longitude
        )
        has_corridor = bool(
            routing_service.get_corridor_between_points(
                stop_a.latitude, stop_a.longitude, stop_b.latitude, stop_b.longitude
            )
        )
        is_intercity = has_corridor or (h_dist >= routing_service.INTERCITY_DISTANCE_THRESHOLD_METERS)
        leg_info = legs[i] if legs and i < len(legs) else None

        if leg_info and leg_info.get("status") == "error":
            custom_mode = custom_modes.get(i) if custom_modes else None
            selected_mode = custom_mode or default_app_mode
            segments.append(
                RouteSegment(
                    segment_index=i,
                    from_stop=stop_a,
                    to_stop=stop_b,
                    distance_meters=None,
                    duration_seconds=None,
                    transit_duration_seconds=0.0,
                    transfer_duration_seconds=0.0,
                    is_intercity=is_intercity,
                    recommended_mode=selected_mode,
                    selected_mode=selected_mode,
                    coordinates=[],
                    status="error",
                    error_message=str(leg_info.get("error_message") or "Không tìm thấy tuyến đường cho chặng này."),
                    options=[],
                )
            )
            continue

        if leg_info is None or leg_info.get("distance_meters") is None or leg_info.get("duration_seconds") is None:
            raise routing_service.RoutingUnavailableError(
                "Thiếu dữ liệu chặng từ Google Routes API.",
                status_code=502,
            )

        seg_dist_m = float(leg_info["distance_meters"])  # type: ignore[arg-type]
        seg_dur_s = float(leg_info["duration_seconds"])  # type: ignore[arg-type]
        leg_coords = list(leg_info.get("coordinates") or [])  # type: ignore[arg-type]

        custom_mode = custom_modes.get(i) if custom_modes else None
        selected_mode = custom_mode or default_app_mode

        options = evaluate_segment_transport_options(
            distance_meters=seg_dist_m,
            is_intercity=is_intercity,
            profile=profile,
            user_preferred_mode=selected_mode,
        )
        selected_opt = next((opt for opt in options if opt.mode == selected_mode), options[0] if options else None)
        rec_opt = next((opt for opt in options if opt.recommendation_type == "best_match"), options[0] if options else None)
        rec_mode = rec_opt.mode if rec_opt else default_app_mode
        cost_vnd = selected_opt.estimated_cost_vnd if selected_opt else 0.0
        carbon_kg = selected_opt.carbon_kg if selected_opt else 0.0

        total_cost_vnd += cost_vnd
        total_carbon_kg += carbon_kg

        segments.append(
            RouteSegment(
                segment_index=i,
                from_stop=stop_a,
                to_stop=stop_b,
                distance_meters=seg_dist_m,
                duration_seconds=seg_dur_s,
                transit_duration_seconds=seg_dur_s,
                transfer_duration_seconds=0.0,
                is_intercity=is_intercity,
                recommended_mode=rec_mode,
                selected_mode=selected_mode,
                coordinates=leg_coords,  # type: ignore[arg-type]
                status="ok",
                options=options,
            )
        )

    return segments, round(total_cost_vnd, 0), round(total_carbon_kg, 3)


def get_itinerary_day_route(
    itinerary_id: str,
    day_number: int,
    profile: PriorityProfile = "balanced",
    custom_modes: dict[int, str] | None = None,
    travel_mode: str = "DRIVE",
    departure_time: str | None = None,
    force_refresh: bool = False,
) -> DayRouteResponse:
    """
    Retrieve ordered route geometry and sequential POI stops for a specific day of an itinerary.

    Steps:
    1. Verify itinerary existence.
    2. Verify day existence in the itinerary.
    3. Retrieve all assigned POI stops preserved in exact sequence order.
    4. Validate latitude and longitude coordinates for each POI.
    5. Compute GeoJSON route geometry (via OSRM or graceful fallback).
    6. Build segment transport options and calculate total cost and carbon.
    7. Return DayRouteResponse.
    """
    # 1. Retrieve the specified itinerary
    itinerary = repository.get_itinerary(itinerary_id)
    if not itinerary:
        raise ItineraryNotFoundError(f"Itinerary '{itinerary_id}' not found")

    # 2. Retrieve the requested day
    day = repository.get_itinerary_day(itinerary_id, day_number)
    if not day:
        raise DayNotFoundError(f"Day {day_number} not found for itinerary '{itinerary_id}'")

    # BUG-04: Restore persisted custom segment modes from DB if not explicitly passed in request
    merged_custom_modes: dict[int, str] = {}
    db_custom_raw = day.get("custom_segment_modes")
    if db_custom_raw:
        import json
        try:
            parsed = json.loads(db_custom_raw)
            if isinstance(parsed, dict):
                merged_custom_modes = {int(k): str(v) for k, v in parsed.items() if k.isdigit()}
        except Exception:
            merged_custom_modes = {}
    if custom_modes:
        merged_custom_modes.update(custom_modes)

    # 3. Retrieve stops in visiting sequence
    raw_stops = repository.get_itinerary_day_stops(day["itinerary_day_id"])
    ordered_route_stops: list[RouteStop] = []

    for index, stop_item in enumerate(raw_stops, start=1):
        poi_id = stop_item["poi_id"]
        poi_info = repository.get_poi_by_id(poi_id)

        if not poi_info:
            raise InvalidPoiCoordinatesError(
                f"POI '{poi_id}' not found in database or has no metadata"
            )

        lat = poi_info.get("latitude")
        lng = poi_info.get("longitude")

        # 4. Validate coordinates
        if lat is None or lng is None:
            raise InvalidPoiCoordinatesError(
                f"POI '{poi_info.get('name', poi_id)}' (ID: {poi_id}) is missing latitude/longitude coordinates"
            )

        try:
            lat_f = float(lat)
            lng_f = float(lng)
        except (ValueError, TypeError):
            raise InvalidPoiCoordinatesError(
                f"POI '{poi_info.get('name', poi_id)}' (ID: {poi_id}) has invalid non-numeric coordinates"
            )

        if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lng_f <= 180.0):
            raise InvalidPoiCoordinatesError(
                f"POI '{poi_info.get('name', poi_id)}' (ID: {poi_id}) has out-of-range coordinates: lat={lat_f}, lng={lng_f}"
            )

        ordered_route_stops.append(
            RouteStop(
                order=index,
                poi_id=str(poi_id),
                name=poi_info.get("name") or str(poi_id),
                latitude=lat_f,
                longitude=lng_f,
            )
        )

    # 5. Compute Google Routes v2 geometry with legs
    route_res = routing_service.compute_google_route(
        ordered_route_stops,
        travel_mode=travel_mode,
        departure_time=departure_time,
        force_refresh=force_refresh,
    )
    legs = [
        {
            "distance_meters": l.distance_meters,
            "duration_seconds": l.duration_seconds,
            "coordinates": l.coordinates,
            "status": l.status,
            "error_message": l.error_message,
        }
        for l in route_res.legs
    ]

    # 6. Build segments directly from Google Routes leg metrics
    segments, day_cost, day_carbon = build_day_segments(
        ordered_route_stops,
        profile=profile,
        custom_modes=merged_custom_modes,
        legs=legs,
        travel_mode=route_res.travel_mode,
    )

    return DayRouteResponse(
        itinerary_id=itinerary["itinerary_id"],
        day_number=day["day_number"],
        total_days=itinerary.get("total_days"),
        total_stops=len(ordered_route_stops),
        stops=ordered_route_stops,
        route=RouteGeometry(type="LineString", coordinates=route_res.coordinates),
        distance_meters=route_res.distance_meters,
        duration_seconds=route_res.duration_seconds,
        distance_km=route_res.distance_km,
        duration_minutes=route_res.duration_minutes,
        total_trip_duration_seconds=float(route_res.duration_seconds or 0.0),
        travel_mode=route_res.travel_mode,
        departure_time_used=route_res.departure_time_used,
        departure_time_past_adjusted=route_res.departure_time_past_adjusted,
        totals_complete=route_res.totals_complete,
        error_message=route_res.error_message,
        is_fallback=False,
        routing_provider=route_res.provider,
        segments=segments,
        day_total_cost_vnd=day_cost,
        day_total_carbon_kg=day_carbon,
        priority_profile=profile,
    )

