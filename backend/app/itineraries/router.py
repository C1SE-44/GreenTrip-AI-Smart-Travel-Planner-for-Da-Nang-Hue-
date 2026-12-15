import math
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app.auth.dependencies import get_current_user_id, get_optional_user_id
from app.itineraries import repository
from app.itineraries.schemas import (
    ComputeRouteRequest,
    DayRouteResponse,
    RouteStop,
    UpdateSegmentTransportRequest,
)
from app.itineraries.service import (
    DayNotFoundError,
    InvalidPoiCoordinatesError,
    ItineraryNotFoundError,
    build_day_segments,
    get_itinerary_day_route,
)
from app.trips.itinerary_repository import is_sample_trip_id
from app.rate_limit import route_computation_limit

router = APIRouter(tags=["Itineraries"])


def _assert_itinerary_read_access(itinerary_id: str, user_id: str | None) -> None:
    if is_sample_trip_id(itinerary_id):
        return
    exists, owner_id = repository.get_itinerary_owner(itinerary_id)
    if not exists:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Itinerary '{itinerary_id}' not found.")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bạn cần đăng nhập để xem lịch trình này.",
        )
    if not owner_id or str(owner_id) != str(user_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền truy cập lịch trình này.",
        )


def _assert_itinerary_write_access(itinerary_id: str, user_id: str) -> None:
    if is_sample_trip_id(itinerary_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chuyến đi mẫu chỉ hỗ trợ xem; vui lòng lưu thành chuyến đi của bạn để đổi phương tiện.",
        )
    exists, owner_id = repository.get_itinerary_owner(itinerary_id)
    if not exists:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Itinerary '{itinerary_id}' not found.")
    if not owner_id or str(owner_id) != str(user_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền chỉnh sửa lịch trình này.",
        )


async def _limit_day_route(request: Request, itinerary_id: str,
                           user_id: str | None = Depends(get_optional_user_id)) -> None:
    await run_in_threadpool(_assert_itinerary_read_access, itinerary_id, user_id)
    await route_computation_limit(request)


async def _limit_segment_route(request: Request, itinerary_id: str,
                               user_id: str = Depends(get_current_user_id)) -> None:
    await run_in_threadpool(_assert_itinerary_write_access, itinerary_id, user_id)
    await route_computation_limit(request)


async def _limit_dynamic_route(request: Request,
                               user_id: str | None = Depends(get_optional_user_id)) -> None:
    await route_computation_limit(request)


@router.get(
    "/{itinerary_id}/days/{day_number}/route",
    dependencies=[Depends(_limit_day_route)],
    response_model=DayRouteResponse,
    status_code=status.HTTP_200_OK,
    summary="Lấy hình học tuyến đường, các điểm dừng và đề xuất phương tiện cho từng chặng",
    description=(
        "Trả về hình học tuyến đường GeoJSON (LineString [longitude, latitude]) cùng danh sách "
        "các điểm dừng, các chặng di chuyển (segments), so sánh đa tiêu chí các phương tiện (thời gian, chi phí, phát thải CO2, tính khả thi) và tổng chi phí / carbon cả ngày."
    ),
    responses={
        200: {
            "description": "Lấy tuyến đường thành công",
            "model": DayRouteResponse,
        },
        404: {
            "description": "Không tìm thấy lịch trình hoặc ngày yêu cầu",
            "content": {
                "application/json": {
                    "example": {"detail": "Itinerary '123' not found"}
                }
            },
        },
        422: {
            "description": "Dữ liệu không hợp lệ (số ngày <= 0 hoặc POI thiếu tọa độ)",
            "content": {
                "application/json": {
                    "example": {"detail": "POI 'Destination A' (poi_001) is missing latitude/longitude coordinates"}
                }
            },
        },
        500: {
            "description": "Lỗi máy chủ nội bộ hoặc lỗi truy vấn CSDL",
            "content": {
                "application/json": {
                    "example": {"detail": "Internal server error calculating route geometry"}
                }
            },
        },
    },
)
def get_day_route(
    itinerary_id: str = Path(..., description="Mã định danh lịch trình chuyến đi (ví dụ: 'sample-danang-hue-3d')"),
    day_number: int = Path(..., ge=1, description="Ngày thứ N trong lịch trình (bắt đầu từ 1)"),
    profile: Literal["balanced", "eco_priority", "budget_constrained", "fastest"] = Query(
        default="balanced", description="Hồ sơ trọng số ưu tiên: balanced, eco_priority, budget_constrained, fastest"
    ),
    user_id: str | None = Depends(get_optional_user_id),
) -> DayRouteResponse:
    if day_number < 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="day_number must be greater than or equal to 1",
        )

    profile_str = str(getattr(profile, "default", profile)) if not isinstance(profile, str) else profile
    if profile_str not in ("balanced", "eco_priority", "budget_constrained", "fastest"):
        profile_str = "balanced"

    try:
        _assert_itinerary_read_access(itinerary_id, user_id)
        return get_itinerary_day_route(
            itinerary_id=itinerary_id,
            day_number=day_number,
            profile=profile_str,
        )
    except HTTPException:
        raise
    except ItineraryNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except DayNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except InvalidPoiCoordinatesError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error calculating route geometry",
        ) from exc


@router.post(
    "/{itinerary_id}/days/{day_number}/segment-transport",
    dependencies=[Depends(_limit_segment_route)],
    response_model=DayRouteResponse,
    status_code=status.HTTP_200_OK,
    summary="Đổi phương tiện di chuyển cho một chặng cụ thể và tính toán lại tổng ngày",
)
def update_segment_transport(
    itinerary_id: str = Path(..., description="Mã định danh lịch trình"),
    day_number: int = Path(..., ge=1, description="Ngày thứ N"),
    payload: UpdateSegmentTransportRequest = ...,
    current_user_id: str = Depends(get_current_user_id),
) -> DayRouteResponse:
    try:
        _assert_itinerary_write_access(itinerary_id, current_user_id)
        if not repository.get_itinerary_day(itinerary_id, day_number):
            raise DayNotFoundError(f"Day {day_number} not found")
        before = repository.get_transport_day_state(itinerary_id, day_number, current_user_id)
        if payload.segment_index >= len(before["stops"]) - 1:
            raise HTTPException(status_code=422, detail="segment_index không thuộc chặng nào của ngày này.")
        try:
            result = get_itinerary_day_route(
                itinerary_id=itinerary_id,
                day_number=day_number,
                profile=payload.priority_profile,
                custom_modes={payload.segment_index: payload.selected_mode},
            )
            # Validate the entire response before committing, including provider geometry.
            result = DayRouteResponse.model_validate(result)
            metrics = [result.distance_meters, result.duration_seconds, result.total_trip_duration_seconds,
                       result.day_total_cost_vnd, result.day_total_carbon_kg]
            for segment in result.segments:
                metrics.extend([segment.distance_meters, segment.duration_seconds,
                                segment.transit_duration_seconds, segment.transfer_duration_seconds])
            if (len(result.route.coordinates) < 2
                or any(len(point) != 2 or not all(math.isfinite(v) for v in point)
                       or not (-180 <= point[0] <= 180 and -90 <= point[1] <= 90)
                       for point in result.route.coordinates)
                or any(not math.isfinite(v) or v < 0 for v in metrics)):
                raise ValueError("Invalid route geometry or metrics")
        except (InvalidPoiCoordinatesError, ItineraryNotFoundError, DayNotFoundError):
            raise
        except TimeoutError as exc:
            raise HTTPException(status_code=504, detail="Tính tuyến đường quá lâu; phương tiện chưa được thay đổi.") from exc
        except Exception as exc:
            raise HTTPException(status_code=502, detail="Không tính được tuyến đường hợp lệ; phương tiện chưa được thay đổi.") from exc
        if (result.itinerary_id != itinerary_id or result.day_number != day_number
            or result.total_stops != len(before["stops"])
            or [stop.poi_id for stop in result.stops] != [str(stop[1]) for stop in before["stops"]]
            or len(result.segments) != len(before["stops"]) - 1
            or [segment.segment_index for segment in result.segments] != list(range(len(result.segments)))):
            raise HTTPException(status_code=409, detail="Các chặng đã thay đổi khi tính tuyến đường. Vui lòng tải lại.")
        selected = result.segments[payload.segment_index]
        if (selected.selected_mode != payload.selected_mode
            or not any(option.mode == payload.selected_mode and option.is_feasible for option in selected.options)):
            raise HTTPException(status_code=422, detail="Phương tiện không khả dụng cho chặng này.")
        if not repository.save_itinerary_day_custom_segment_modes(
            itinerary_id, day_number, {payload.segment_index: payload.selected_mode},
            user_id=current_user_id, expected_state=before,
        ):
            raise RuntimeError("Transport selection was not saved")
        return result
    except HTTPException:
        raise
    except (ItineraryNotFoundError, DayNotFoundError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except InvalidPoiCoordinatesError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except repository.TransportOwnershipError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except repository.TransportStateConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Không lưu được phương tiện; vui lòng tải lại trước khi thử lại.",
        ) from exc



@router.post(
    "/compute",
    dependencies=[Depends(_limit_dynamic_route)],
    response_model=DayRouteResponse,
    status_code=status.HTTP_200_OK,
    summary="Tính toán hình học tuyến đường và phân tích phương tiện theo danh sách điểm dừng bất kỳ",
)
def compute_route(
    payload: ComputeRouteRequest,
    user_id: str | None = Depends(get_optional_user_id),
) -> DayRouteResponse:
    import json
    from app.itineraries import routing_service

    merged_custom_modes: dict[int, str] = {}
    if payload.itinerary_id and payload.day_number:
        can_read_saved_modes = is_sample_trip_id(payload.itinerary_id)
        if not can_read_saved_modes and user_id:
            exists, owner_id = repository.get_itinerary_owner(payload.itinerary_id)
            can_read_saved_modes = bool(exists and owner_id and str(owner_id) == str(user_id))
        if can_read_saved_modes:
            day = repository.get_itinerary_day(payload.itinerary_id, payload.day_number)
            db_custom_raw = day.get("custom_segment_modes") if day else None
            if db_custom_raw:
                try:
                    parsed = json.loads(db_custom_raw)
                    if isinstance(parsed, dict):
                        merged_custom_modes = {int(k): str(v) for k, v in parsed.items() if str(k).isdigit()}
                except Exception:
                    merged_custom_modes = {}

    route_res = routing_service.compute_route_geometry(
        payload.stops, return_legs=True
    )
    if len(route_res) == 6:
        route_geom, distance_m, duration_s, is_fallback, provider, legs = route_res
    else:
        route_geom, distance_m, duration_s, is_fallback, provider = route_res
        legs = []

    segments, day_cost, day_carbon = build_day_segments(
        payload.stops,
        profile=payload.priority_profile,
        custom_modes=merged_custom_modes or None,
        legs=legs,
    )
    total_trip_duration_s = sum(seg.duration_seconds for seg in segments) if segments else duration_s

    return DayRouteResponse(
        itinerary_id=payload.itinerary_id or "dynamic",
        day_number=payload.day_number or 1,
        total_days=1,
        total_stops=len(payload.stops),
        stops=payload.stops,
        route=route_geom,
        distance_meters=distance_m,
        duration_seconds=duration_s,
        total_trip_duration_seconds=round(total_trip_duration_s, 1),
        is_fallback=is_fallback,
        routing_provider=provider,
        segments=segments,
        day_total_cost_vnd=day_cost,
        day_total_carbon_kg=day_carbon,
        priority_profile=payload.priority_profile,
    )


class ScheduleIdeaPoi(BaseModel):
    id: str
    name: str
    category: str | None = None
    city: str | None = None
    lat: float | None = None
    lng: float | None = None
    duration_minutes: int = 90
    estimated_cost: float | None = None


class ScheduleIdeasDay(BaseModel):
    day_number: int
    day_id: str | None = None
    title: str | None = None
    date: str | None = None
    stops: list[dict] = []


class ScheduleIdeasRequest(BaseModel):
    pacing_level: Literal["Relaxed", "Balanced", "Fast"] = "Balanced"
    days: list[ScheduleIdeasDay]
    idea_pois: list[ScheduleIdeaPoi]
    destination: str | None = None


class ScheduleIdeasResponse(BaseModel):
    pacing_level: Literal["Relaxed", "Balanced", "Fast"]
    target_per_day: int
    days: list[ScheduleIdeasDay]
    added_poi_ids: list[str]
    overflow_poi_ids: list[str]


_PACING_DAILY_TARGETS: dict[str, int] = {
    "Relaxed": 2,
    "Balanced": 3,
    "Fast": 5,
}


def _minutes_from_hhmm(value: str | None, fallback: int) -> int:
    if not value or ":" not in value:
        return fallback
    try:
        hh, mm = value.split(":", 1)
        return int(hh) * 60 + int(mm)
    except ValueError:
        return fallback


def _hhmm_from_minutes(total: int) -> str:
    clamped = max(0, min(23 * 60 + 59, total))
    return f"{clamped // 60:02d}:{clamped % 60:02d}"


@router.post(
    "/schedule-ideas",
    response_model=ScheduleIdeasResponse,
    status_code=status.HTTP_200_OK,
    summary="Xếp các địa điểm từ Ý tưởng vào lịch trình theo 3 chế độ (Thong thả, Cân bằng, Dày đặc)",
)
def schedule_ideas_into_itinerary(
    payload: ScheduleIdeasRequest,
) -> ScheduleIdeasResponse:
    target_per_day = _PACING_DAILY_TARGETS.get(payload.pacing_level, 3)
    existing_poi_ids = {
        str(stop.get("poi_id"))
        for day in payload.days
        for stop in day.stops
        if stop.get("poi_id")
    }
    remaining = [poi for poi in payload.idea_pois if poi.id not in existing_poi_ids]
    added_ids: list[str] = []
    day_buckets: list[list[ScheduleIdeaPoi]] = [[] for _ in payload.days]
    day_counts = [
        sum(1 for stop in day.stops if stop.get("stop_type") != "rest")
        for day in payload.days
    ]
    day_cities = [
        {str(stop.get("city") or "").lower() for stop in day.stops if stop.get("city")}
        for day in payload.days
    ]

    while remaining:
        best_day_idx = -1
        best_score = float("inf")
        best_poi_idx = 0
        for d_idx in range(len(payload.days)):
            if day_counts[d_idx] >= target_per_day:
                continue
            cities = day_cities[d_idx]
            same_city_idx = next(
                (i for i, p in enumerate(remaining) if cities and (p.city or "").lower() in cities),
                -1,
            )
            score = day_counts[d_idx] - (0.4 if same_city_idx >= 0 else 0.0)
            if score < best_score:
                best_score = score
                best_day_idx = d_idx
                best_poi_idx = same_city_idx if same_city_idx >= 0 else 0
        if best_day_idx < 0:
            break
        picked = remaining.pop(best_poi_idx)
        day_buckets[best_day_idx].append(picked)
        day_counts[best_day_idx] += 1
        if picked.city:
            day_cities[best_day_idx].add(picked.city.lower())

    updated_days: list[ScheduleIdeasDay] = []
    for d_idx, day in enumerate(payload.days):
        stops = [dict(stop) for stop in day.stops]
        rest_windows = sorted(
            (
                _minutes_from_hhmm(stop.get("start_time"), 12 * 60),
                _minutes_from_hhmm(stop.get("end_time"), 13 * 60 + 30),
            )
            for stop in stops
            if stop.get("stop_type") == "rest" and stop.get("start_time") and stop.get("end_time")
        )
        end_times = [
            _minutes_from_hhmm(stop.get("end_time"), 0)
            for stop in stops
            if stop.get("stop_type") != "rest" and stop.get("end_time")
        ]
        cursor = (max(end_times) + 15) if end_times else (8 * 60 + 30)

        for poi in day_buckets[d_idx]:
            dur = max(30, min(240, poi.duration_minutes or 90))
            for rw_start, rw_end in rest_windows:
                if cursor < rw_end and cursor + dur > rw_start:
                    cursor = rw_end + 10
            start_min = min(cursor, 23 * 60 + 45 - dur)
            end_min = min(23 * 60 + 59, start_min + dur)
            cursor = end_min + 15
            stops.append(
                {
                    "stop_id": f"idea-{day.day_number}-{poi.id}",
                    "poi_id": poi.id,
                    "title": poi.name,
                    "category": poi.category,
                    "city": poi.city,
                    "latitude": poi.lat,
                    "longitude": poi.lng,
                    "start_time": _hhmm_from_minutes(start_min),
                    "end_time": _hhmm_from_minutes(end_min),
                    "duration_minutes": dur,
                    "estimated_cost": poi.estimated_cost,
                    "stop_type": "visit",
                    "source": "assistant",
                }
            )
            added_ids.append(poi.id)

        stops.sort(key=lambda item: _minutes_from_hhmm(item.get("start_time"), 24 * 60))
        for idx, stop in enumerate(stops):
            stop["sequence"] = idx
        updated_days.append(
            ScheduleIdeasDay(
                day_number=day.day_number,
                day_id=day.day_id,
                title=day.title,
                date=day.date,
                stops=stops,
            )
        )

    return ScheduleIdeasResponse(
        pacing_level=payload.pacing_level,
        target_per_day=target_per_day,
        days=updated_days,
        added_poi_ids=added_ids,
        overflow_poi_ids=[poi.id for poi in remaining],
    )


