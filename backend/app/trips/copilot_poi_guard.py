"""Final guard: an AI Copilot response may never carry unverifiable POI references (T079)."""

from __future__ import annotations

import logging
from typing import Any

from app.trips.poi_validation import (
    check_poi_reference,
    city_groups,
    lookup_pois,
    normalize_uuid,
)
from app.trips.schemas import CopilotChatResponse, TripContextPayload

logger = logging.getLogger(__name__)

_REJECT_NOTICE = (
    "Đề xuất chỉnh sửa lịch trình đã bị từ chối vì chứa địa điểm không xác minh được trong danh mục "
    "(không tồn tại, đã ngừng hoạt động hoặc ngoài phạm vi chuyến đi). Lịch trình hiện tại được giữ nguyên."
)


def _stops(state: list[dict[str, Any]] | None):
    for day in state or []:
        if isinstance(day, dict):
            for stop in day.get("stops") or []:
                if isinstance(stop, dict):
                    yield stop


def _known_poi_ids(trip_context: TripContextPayload) -> set[str]:
    return {
        str(stop["poi_id"]).strip().lower()
        for stop in _stops(trip_context.current_itinerary_state)
        if stop.get("poi_id")
    }


def sanitize_copilot_poi_references(
    response: CopilotChatResponse,
    trip_context: TripContextPayload,
    connection: Any,
) -> CopilotChatResponse:
    """Drop unverifiable suggested POIs and reject mutations that introduce unverifiable POIs.

    Stops already present in the user's itinerary keep working (they are not new references),
    and stops without ``poi_id`` (custom/transit/rest) are never rejected. Internal ``stop_id`` is
    irrelevant here: only ``poi_id`` is a catalog reference.
    """
    existing = _known_poi_ids(trip_context)
    new_stop_refs = [
        str(stop["poi_id"]).strip()
        for stop in _stops(response.updated_itinerary_state)
        if stop.get("poi_id") and str(stop["poi_id"]).strip().lower() not in existing
    ]
    suggested_refs = [p.id for p in (response.suggested_pois or [])]
    to_verify = [normalize_uuid(i) for i in [*new_stop_refs, *suggested_refs]]
    to_verify = [i for i in to_verify if i]
    if not new_stop_refs and not suggested_refs:
        return response

    catalog: dict = {}
    catalog_ok = True
    if to_verify:
        try:
            with connection.cursor() as cursor:
                catalog = lookup_pois(cursor, to_verify)
        except Exception:  # fail closed: never assume a POI is valid when the catalog is unreachable
            logger.exception("Copilot POI catalog check failed; treating references as unverified.")
            catalog_ok = False

    scope = city_groups(trip_context.destination)
    # Multi-city: a mutation may also name other cities explicitly via the existing outline.
    for stop in _stops(trip_context.current_itinerary_state):
        scope |= city_groups(stop.get("city"))
    for day in trip_context.current_itinerary_state or []:
        if isinstance(day, dict):
            scope |= city_groups(day.get("focus_city"))

    def reason(ref: Any) -> str | None:
        if not catalog_ok:
            return "không thể xác minh danh mục địa điểm"
        return check_poi_reference(ref, catalog, scope, require_catalog=True)

    kept = [p for p in (response.suggested_pois or []) if reason(p.id) is None]
    dropped = len(response.suggested_pois or []) - len(kept)
    if dropped:
        response.suggested_pois = kept
        response.recommended_poi_ids = [p.id for p in kept]

    invalid_stops = [ref for ref in new_stop_refs if reason(ref) is not None]
    rejected = bool(invalid_stops)
    if rejected:
        response.updated_itinerary_state = None
        response.updated_days_count = None
        response.updated_destination = None
        response.mutation_summary = []
        if response.action_type in {"mutate_itinerary", "add_stop", "replace_stop"}:
            response.action_type = "none"
        response.reply_text = f"{response.reply_text}\n\n⚠️ {_REJECT_NOTICE}"
        response.fact_check_warning = _REJECT_NOTICE
    elif dropped and not response.fact_check_warning:
        response.fact_check_warning = (
            f"Đã loại {dropped} gợi ý địa điểm không xác minh được trong danh mục."
        )
    return response
