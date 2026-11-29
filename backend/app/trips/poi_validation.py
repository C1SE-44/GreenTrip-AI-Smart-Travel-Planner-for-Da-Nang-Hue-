"""Shared POI reference validation for Copilot output and itinerary persistence (T079).

A POI reference is only trusted when it resolves to an existing, active row of
``public.pois`` and (when both sides are recognisable) is compatible with the trip scope.
Anything that cannot be verified is treated as NOT valid (fail closed).
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from dataclasses import dataclass
from typing import Any, Iterable

# Scope groups: Hội An is served from Đà Nẵng, so both share one group. Huế is separate.
GROUP_DANANG = "danang"
GROUP_HUE = "hue"

_MAX_IN_PARAMS = 200


@dataclass(frozen=True)
class PoiRecord:
    poi_id: str
    active: bool
    city_name: str | None


def _fold(text: Any) -> str:
    raw = unicodedata.normalize("NFD", str(text or "").lower().replace("đ", "d"))
    return "".join(ch for ch in raw if unicodedata.category(ch) != "Mn")


def city_groups(text: Any) -> set[str]:
    """Return recognised scope groups mentioned in free text (destination, city name, title)."""
    folded = _fold(text)
    groups: set[str] = set()
    if re.search(r"\bda\s*nang\b|\bdanang\b|\bhoi\s*an\b|\bhoian\b|\bquang\s*nam\b", folded):
        groups.add(GROUP_DANANG)
    if re.search(r"\bhue\b|\bthua\s*thien\b", folded):
        groups.add(GROUP_HUE)
    return groups


def normalize_uuid(value: Any) -> str | None:
    try:
        return str(uuid.UUID(str(value).strip()))
    except (ValueError, TypeError, AttributeError):
        return None


def lookup_pois(cursor: Any, poi_ids: Iterable[str]) -> dict[str, PoiRecord]:
    """Load catalog rows for UUID-form ids. Raises on DB errors (caller must fail closed)."""
    ids = sorted({i for i in poi_ids if i})
    found: dict[str, PoiRecord] = {}
    for start in range(0, len(ids), _MAX_IN_PARAMS):
        chunk = ids[start : start + _MAX_IN_PARAMS]
        placeholders = ", ".join(["%s"] * len(chunk))
        cursor.execute(
            "SELECT CAST(p.poi_id AS TEXT), p.is_active, ci.name "
            "FROM public.pois p LEFT JOIN public.cities ci ON p.city_id = ci.city_id "
            f"WHERE CAST(p.poi_id AS TEXT) IN ({placeholders})",
            tuple(chunk),
        )
        for row in cursor.fetchall():
            active_raw = row[1]
            active = active_raw is not False and active_raw != 0
            found[str(row[0]).lower()] = PoiRecord(str(row[0]).lower(), active, row[2])
    return found


def check_poi_reference(
    raw_id: Any,
    catalog: dict[str, PoiRecord],
    allowed_groups: set[str],
    *,
    require_catalog: bool,
) -> str | None:
    """Return a Vietnamese rejection reason, or None when the reference is acceptable.

    ``require_catalog`` True: ids must be UUID-form and present in the catalog (Copilot output).
    False: only UUID-form ids are verified; legacy non-UUID ids are left alone (saved trips).
    """
    normalized = normalize_uuid(raw_id)
    if normalized is None:
        return "mã địa điểm không có trong danh mục" if require_catalog else None
    record = catalog.get(normalized)
    if record is None:
        return "địa điểm không tồn tại trong danh mục"
    if not record.active:
        return "địa điểm đã ngừng hoạt động"
    poi_groups = city_groups(record.city_name)
    if allowed_groups and poi_groups and not (poi_groups & allowed_groups):
        return "địa điểm nằm ngoài phạm vi thành phố của chuyến đi"
    return None
