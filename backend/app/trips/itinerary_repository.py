from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import json
import logging
import time
import threading
from typing import Any, get_args
import uuid

from fastapi import HTTPException

from app.db.postgres import SQLiteConnectionWrapper, get_connection
from app.itineraries.transport_service import TransportModeId
from app.trips.poi_validation import check_poi_reference, city_groups, lookup_pois, normalize_uuid
from app.trips.schedule_validation import validate_schedule_changes, validate_start_date_change
from app.trips.schemas import (
    ItineraryDay,
    ItineraryStop,
    MyTripSummaryResponse,
    TripItineraryResponse,
    TripItinerarySyncRequest,
)


_UUID_TARGET_TABLES = {
    ("users", "user_id"),
    ("pois", "poi_id"),
}

logger = logging.getLogger(__name__)


def _resolve_existing_uuid(cursor: Any, table: str, id_column: str, raw_value: str | None) -> str | None:
    """Validate UUID syntax and verify existence in the parent table before setting a strict FK column."""
    if not raw_value or (table, id_column) not in _UUID_TARGET_TABLES:
        return None
    try:
        parsed = str(uuid.UUID(str(raw_value).strip()))
    except (ValueError, TypeError, AttributeError):
        return None
    cursor.execute(f"SELECT 1 FROM public.{table} WHERE {id_column} = %s", (parsed,))
    return parsed if cursor.fetchone() else None


def _validate_new_poi_references(cursor: Any, payload: TripItinerarySyncRequest, *, has_existing: bool) -> None:
    """Reject newly added POI stops whose catalog reference is missing, inactive or out of scope.

    Stops already stored in this trip are exempt so editing unrelated parts keeps working even if a
    POI was deactivated later. Custom/rest stops and stops without ``poi_id`` are never checked.
    Legacy non-UUID ids are only rejected for assistant-sourced stops.
    """
    existing_ids: set[str] = set()
    if has_existing:
        cursor.execute(
            "SELECT poi_id FROM public.itinerary_stops WHERE day_id IN "
            "(SELECT day_id FROM public.itinerary_days WHERE trip_id = %s)",
            (payload.trip_id,),
        )
        existing_ids = {str(row[0]).strip().lower() for row in cursor.fetchall() if row[0]}

    candidates: list[tuple[Any, str]] = []
    scope_text: list[str] = [payload.destination or ""]
    for day in payload.days:
        scope_text.append(day.title or "")
        for stop in day.stops:
            ref = (stop.poi_id or "").strip()
            if stop.stop_type == "poi" and ref and ref.lower() not in existing_ids:
                candidates.append((stop, ref))
            else:
                scope_text.append(stop.city or "")
    if not candidates:
        return

    uuid_refs = [normalize_uuid(ref) for _, ref in candidates]
    catalog = lookup_pois(cursor, [r for r in uuid_refs if r])
    allowed: set[str] = set()
    for text in scope_text:
        allowed |= city_groups(text)

    problems: list[str] = []
    for stop, ref in candidates:
        require = stop.source == "assistant"
        reason = check_poi_reference(ref, catalog, allowed, require_catalog=require)
        if reason:
            problems.append(f"«{stop.title}» ({reason})")
    if problems:
        raise HTTPException(
            status_code=422,
            detail="Lịch trình chứa địa điểm không hợp lệ nên chưa được lưu: " + "; ".join(problems[:5]),
        )


def _ensure_local_tables(connection: Any, cursor: Any) -> None:
    # PostgreSQL schema is managed by backend/migrations; only bootstrap the SQLite fallback.
    if not isinstance(connection, SQLiteConnectionWrapper):
        return
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS public.itineraries (
            trip_id TEXT PRIMARY KEY,
            user_id TEXT,
            owner_user_id TEXT,
            title TEXT NOT NULL,
            destination TEXT NOT NULL,
            start_date DATE,
            days_count INTEGER NOT NULL CHECK (days_count BETWEEN 1 AND 31),
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS public.itinerary_days (
            day_id TEXT PRIMARY KEY,
            trip_id TEXT NOT NULL REFERENCES public.itineraries(trip_id) ON DELETE CASCADE,
            day_number INTEGER NOT NULL CHECK (day_number BETWEEN 1 AND 31),
            date DATE,
            title TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            UNIQUE (trip_id, day_number)
        )
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS public.itinerary_stops (
            stop_id TEXT PRIMARY KEY,
            day_id TEXT NOT NULL REFERENCES public.itinerary_days(day_id) ON DELETE CASCADE,
            poi_id TEXT,
            poi_uuid TEXT,
            title TEXT NOT NULL,
            city TEXT,
            address TEXT,
            category TEXT,
            stop_type TEXT NOT NULL DEFAULT 'poi' CHECK (stop_type IN ('poi', 'rest', 'custom')),
            source TEXT NOT NULL DEFAULT 'idea' CHECK (source IN ('idea', 'manual', 'assistant')),
            sequence INTEGER NOT NULL CHECK (sequence >= 0),
            duration_minutes INTEGER CHECK (duration_minutes BETWEEN 1 AND 1440),
            start_time TEXT,
            end_time TEXT,
            comment TEXT,
            latitude DOUBLE PRECISION CHECK (latitude BETWEEN -90 AND 90),
            longitude DOUBLE PRECISION CHECK (longitude BETWEEN -180 AND 180),
            UNIQUE (day_id, sequence)
        )
        """
    )
    cursor.execute("PRAGMA table_info(itinerary_stops)")
    stop_columns = {row[1] for row in cursor.fetchall()}
    for col, col_type in [
        ("stop_id", "TEXT"),
        ("day_id", "TEXT"),
        ("poi_uuid", "TEXT"),
        ("itinerary_stop_id", "TEXT"),
        ("itinerary_day_id", "TEXT"),
        ("title", "TEXT DEFAULT ''"),
        ("city", "TEXT"),
        ("address", "TEXT"),
        ("category", "TEXT"),
        ("stop_type", "TEXT DEFAULT 'poi'"),
        ("source", "TEXT DEFAULT 'idea'"),
        ("sequence", "INTEGER DEFAULT 0"),
        ("sequence_no", "INTEGER DEFAULT 0"),
        ("time_slot", "TEXT"),
        ("notes", "TEXT"),
        ("duration_minutes", "INTEGER"),
        ("start_time", "TEXT"),
        ("end_time", "TEXT"),
        ("comment", "TEXT"),
        ("latitude", "REAL"),
        ("longitude", "REAL"),
        ("transport_mode", "TEXT"),
    ]:
        if col not in stop_columns:
            cursor.execute(f"ALTER TABLE itinerary_stops ADD COLUMN {col} {col_type}")
    if "itinerary_stop_id" in stop_columns:
        cursor.execute("UPDATE itinerary_stops SET stop_id = itinerary_stop_id WHERE stop_id IS NULL")
    if "itinerary_day_id" in stop_columns:
        cursor.execute("UPDATE itinerary_stops SET day_id = itinerary_day_id WHERE day_id IS NULL")
    if "sequence_no" in stop_columns:
        cursor.execute("UPDATE itinerary_stops SET sequence = sequence_no WHERE sequence IS NULL OR sequence = 0")
    if "notes" in stop_columns:
        cursor.execute("UPDATE itinerary_stops SET comment = notes WHERE comment IS NULL")

    cursor.execute("PRAGMA table_info(itineraries)")
    itin_columns = {row[1] for row in cursor.fetchall()}
    for col, col_type in [
        ("trip_id", "TEXT"),
        ("itinerary_id", "TEXT"),
        ("start_date", "DATE"),
        ("days_count", "INTEGER"),
        ("total_days", "smallint"),
        ("owner_user_id", "TEXT"),
        ("status", "TEXT DEFAULT 'DRAFT'"),
        ("created_at", "TIMESTAMP"),
    ]:
        if col not in itin_columns:
            cursor.execute(f"ALTER TABLE itineraries ADD COLUMN {col} {col_type}")
    if "itinerary_id" in itin_columns:
        cursor.execute("UPDATE itineraries SET trip_id = itinerary_id WHERE trip_id IS NULL")
        if "total_days" in itin_columns:
            cursor.execute("UPDATE itineraries SET days_count = total_days WHERE days_count IS NULL")
    cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_itineraries_trip_id ON itineraries(trip_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_itineraries_user_id ON itineraries(user_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_itineraries_owner_user_id ON itineraries(owner_user_id)")

    cursor.execute("PRAGMA table_info(itinerary_days)")
    day_columns = {row[1] for row in cursor.fetchall()}
    for col, col_type in [
        ("day_id", "TEXT"),
        ("trip_id", "TEXT"),
        ("itinerary_day_id", "TEXT"),
        ("itinerary_id", "TEXT"),
        ("date", "DATE"),
        ("title", "TEXT DEFAULT ''"),
        ("note", "TEXT NOT NULL DEFAULT ''"),
        ("theme", "TEXT"),
        ("focus_city", "TEXT"),
        ("custom_segment_modes", "TEXT"),
    ]:
        if col not in day_columns:
            cursor.execute(f"ALTER TABLE itinerary_days ADD COLUMN {col} {col_type}")
    if "itinerary_day_id" in day_columns:
        cursor.execute("UPDATE itinerary_days SET day_id = itinerary_day_id WHERE day_id IS NULL")
    if "itinerary_id" in day_columns:
        cursor.execute("UPDATE itinerary_days SET trip_id = itinerary_id WHERE trip_id IS NULL")
    cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_itinerary_days_day_id ON itinerary_days(day_id)")
    cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_itinerary_days_trip_day ON itinerary_days(trip_id, day_number)")

    cursor.execute("PRAGMA table_info(itinerary_stops)")
    stop_columns = {row[1] for row in cursor.fetchall()}
    for col, col_type in [
        ("stop_id", "TEXT"),
        ("day_id", "TEXT"),
        ("poi_uuid", "TEXT"),
        ("itinerary_stop_id", "TEXT"),
        ("itinerary_day_id", "TEXT"),
        ("sequence_no", "INTEGER DEFAULT 0"),
        ("title", "TEXT DEFAULT ''"),
        ("city", "TEXT"),
        ("address", "TEXT"),
        ("category", "TEXT"),
        ("stop_type", "TEXT DEFAULT 'poi'"),
        ("source", "TEXT DEFAULT 'idea'"),
        ("sequence", "INTEGER DEFAULT 0"),
        ("duration_minutes", "INTEGER"),
        ("start_time", "TEXT"),
        ("end_time", "TEXT"),
        ("comment", "TEXT"),
        ("latitude", "REAL"),
        ("longitude", "REAL"),
        ("transport_mode", "TEXT"),
    ]:
        if col not in stop_columns:
            cursor.execute(f"ALTER TABLE itinerary_stops ADD COLUMN {col} {col_type}")

    cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_itinerary_stops_stop_id ON itinerary_stops(stop_id)")
    cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_itinerary_stops_day_seq ON itinerary_stops(day_id, sequence)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_itinerary_stops_poi_id ON itinerary_stops(poi_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_itinerary_stops_poi_uuid ON itinerary_stops(poi_uuid)")
    cursor.execute("PRAGMA table_info(itineraries)")
    existing_cols = {row[1] for row in cursor.fetchall()}
    if "metadata_json" not in existing_cols:
        cursor.execute("ALTER TABLE itineraries ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}'")


def is_sample_trip_id(trip_id: str) -> bool:
    return str(trip_id or "").strip().startswith("sample-")


_COLUMN_CACHE: dict[tuple, tuple[float, bool]] = {}
_COLUMN_CACHE_LOCK = threading.Lock()


def _postgres_column_exists(connection, cursor, table: str, column: str) -> bool:
    info = getattr(connection, 'info', None)
    identity = tuple(getattr(info, name, None) for name in ('host', 'port', 'dbname', 'user'))
    key = (*identity, table, column) if all(value is not None for value in identity) else None
    if key:
        with _COLUMN_CACHE_LOCK:
            cached = _COLUMN_CACHE.get(key)
        if cached and time.monotonic() < cached[0]:
            return cached[1]
    cursor.execute("SELECT 1 FROM information_schema.columns WHERE table_schema='public' "
                   "AND table_name=%s AND column_name=%s", (table, column))
    available = cursor.fetchone() is not None
    if key:
        with _COLUMN_CACHE_LOCK:
            if len(_COLUMN_CACHE) >= 64:
                _COLUMN_CACHE.clear()
            _COLUMN_CACHE[key] = (time.monotonic() + (60 if available else 5), available)
    return available


def _has_metadata_column(connection, cursor) -> bool:
    try:
        if isinstance(connection, SQLiteConnectionWrapper):
            cursor.execute("PRAGMA table_info(itineraries)")
            return any(row[1] == "metadata_json" for row in cursor.fetchall())
        return _postgres_column_exists(connection, cursor, 'itineraries', 'metadata_json')
    except Exception:
        return False


def _parse_metadata_json(raw: Any) -> dict[str, Any] | None:
    if raw is None or raw == "":
        return None
    if isinstance(raw, dict):
        return raw if raw else None
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except Exception:
            return None
        return parsed if isinstance(parsed, dict) and parsed else None
    return None


def _serialize_metadata_json(metadata: dict[str, Any] | None) -> str:
    if not metadata:
        return "{}"
    return json.dumps(metadata, ensure_ascii=False, separators=(",", ":"))


_STALE_CONFLICT_DETAIL = "Chuyến đi đã được cập nhật ở nơi khác. Vui lòng tải lại để tránh ghi đè dữ liệu mới."


def _parse_updated_at(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).replace(tzinfo=None) if value.tzinfo is not None else value
    raw = str(value).strip()
    if not raw:
        return None
    normalized = f"{raw[:-1]}+00:00" if raw.endswith("Z") else raw
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    return parsed.astimezone(timezone.utc).replace(tzinfo=None) if parsed.tzinfo is not None else parsed


def _updated_at_matches(actual: Any, expected: Any) -> bool:
    parsed_actual = _parse_updated_at(actual)
    parsed_expected = _parse_updated_at(expected)
    if parsed_actual is not None and parsed_expected is not None:
        return parsed_actual == parsed_expected
    return str(actual or "").strip() == str(expected or "").strip()


def _next_updated_at(previous_updated_at: Any, *, is_sqlite: bool) -> Any:
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    prev_dt = _parse_updated_at(previous_updated_at)
    if prev_dt is not None and now_utc <= prev_dt:
        now_utc = prev_dt + timedelta(microseconds=1)
    if is_sqlite:
        return now_utc.isoformat(sep=" ", timespec="microseconds")
    return now_utc.replace(tzinfo=timezone.utc)


def _begin_sqlite_immediate(connection: Any, cursor: Any) -> None:
    if not isinstance(connection, SQLiteConnectionWrapper):
        return
    raw_conn = getattr(connection, "_conn", None)
    if raw_conn is not None and not getattr(raw_conn, "in_transaction", False):
        cursor.execute("BEGIN IMMEDIATE")


def _safe_rollback(connection: Any) -> None:
    rollback = getattr(connection, "rollback", None)
    if callable(rollback):
        try:
            rollback()
        except Exception:
            pass


def save_validated_itinerary(
    payload: TripItinerarySyncRequest,
    user_id: str | None,
) -> TripItineraryResponse:
    if is_sample_trip_id(payload.trip_id):
        raise HTTPException(
            status_code=403,
            detail="Chuyến đi mẫu chỉ hỗ trợ xem; hãy nhân bản để lưu thành chuyến đi của bạn.",
        )
    if not user_id:
        raise HTTPException(
            status_code=401,
            detail="Bạn cần đăng nhập để lưu hoặc chỉnh sửa lịch trình.",
        )
    previous = get_itinerary(payload.trip_id, user_id, allow_missing=True)
    validate_schedule_changes(payload, previous)
    return save_itinerary(
        payload,
        user_id=user_id,
        allow_sample_write=False,
        expected_updated_at=payload.expected_updated_at,
    )


def _transport_modes_before_replace(connection, cursor, trip_id):
    # Older PostgreSQL schemas may not have migration 019 yet.
    if isinstance(connection, SQLiteConnectionWrapper):
        cursor.execute("PRAGMA table_info(itinerary_days)")
        available = any(row[1] == "custom_segment_modes" for row in cursor.fetchall())
    else:
        available = _postgres_column_exists(connection, cursor, 'itinerary_days', 'custom_segment_modes')
    if not available:
        return None
    cursor.execute("SELECT day_id,day_number,custom_segment_modes FROM public.itinerary_days WHERE trip_id=%s", (trip_id,))
    days = cursor.fetchall()
    result = {}
    for day_id, number, raw in days:
        try:
            modes = json.loads(raw) if isinstance(raw, str) else raw
        except (ValueError, TypeError):
            continue
        if not isinstance(modes, dict) or not modes:
            continue
        cursor.execute("SELECT stop_id,poi_id,latitude,longitude,stop_type,title,address,city,sequence "
                       "FROM public.itinerary_stops WHERE day_id=%s ORDER BY sequence,stop_id", (day_id,))
        stops = cursor.fetchall()
        ids = [row[0] for row in stops]
        sequences = [row[8] for row in stops]
        if (any(not sid or not str(sid).strip() for sid in ids) or len(ids) != len(set(ids))
                or len(sequences) != len(set(sequences)) or any(s is None for s in sequences)):
            continue  # Ambiguous legacy ordering cannot safely identify a directed leg.
        legs = {}
        for index, (start, end) in enumerate(zip(stops, stops[1:])):
            mode = modes.get(str(index))
            if mode in get_args(TransportModeId):
                legs[(_transport_endpoint(start), _transport_endpoint(end))] = mode
        result[(str(day_id), number)] = legs
    return result


def _transport_endpoint(row):
    # A reused stop ID with a changed POI/location (including lodging) is a new endpoint.
    return tuple(row[:5]) + (() if row[1] else tuple(row[5:8]))


def _remap_transport_modes(day, previous):
    legs = previous.get((day.day_id, day.day_number), {})
    stops = sorted(day.stops, key=lambda stop: stop.sequence)
    endpoints = [_transport_endpoint((s.stop_id, s.poi_id, s.latitude, s.longitude,
                                      s.stop_type, s.title, s.address, s.city)) for s in stops]
    return {str(index): legs[(start, end)] for index, (start, end) in enumerate(zip(endpoints, endpoints[1:]))
            if (start, end) in legs}


def _validate_row_id_scope(cursor: Any, payload: TripItinerarySyncRequest) -> None:
    # Day/stop primary keys are global; reject collisions before replacing any saved rows.
    checks = [
        ([day.day_id for day in payload.days],
         "SELECT 1 FROM public.itinerary_days WHERE day_id IN ({}) AND trip_id <> %s"),
        ([stop.stop_id for day in payload.days for stop in day.stops],
         "SELECT 1 FROM public.itinerary_stops s JOIN public.itinerary_days d ON s.day_id = d.day_id "
         "WHERE s.stop_id IN ({}) AND d.trip_id <> %s"),
    ]
    for identifiers, query in checks:
        for start in range(0, len(identifiers), 200):
            chunk = identifiers[start:start + 200]
            cursor.execute(query.format(", ".join(["%s"] * len(chunk))), (*chunk, payload.trip_id))
            if cursor.fetchone():
                raise HTTPException(status_code=422, detail="Mã ngày hoặc hoạt động đã được dùng trong chuyến khác. Hãy tạo mã riêng cho bản lịch mới.")


def save_itinerary(
    payload: TripItinerarySyncRequest,
    user_id: str | None,
    *,
    allow_sample_write: bool = True,
    expected_updated_at: str | datetime | None = None,
) -> TripItineraryResponse:
    is_sample = is_sample_trip_id(payload.trip_id)
    if is_sample and not allow_sample_write:
        raise HTTPException(
            status_code=403,
            detail="Chuyến đi mẫu chỉ hỗ trợ xem; hãy nhân bản để lưu thành chuyến đi của bạn.",
        )
    if not is_sample and not user_id:
        raise HTTPException(
            status_code=401,
            detail="Bạn cần đăng nhập để lưu hoặc chỉnh sửa lịch trình.",
        )
    effective_user_id = None if is_sample else user_id
    effective_expected = expected_updated_at if expected_updated_at is not None else payload.expected_updated_at
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                _ensure_local_tables(connection, cursor)
                has_metadata = _has_metadata_column(connection, cursor)
                is_sqlite = isinstance(connection, SQLiteConnectionWrapper)
                try:
                    _begin_sqlite_immediate(connection, cursor)
                    if has_metadata:
                        cursor.execute(
                            "SELECT user_id, updated_at, metadata_json FROM public.itineraries WHERE trip_id = %s FOR UPDATE",
                            (payload.trip_id,),
                        )
                    else:
                        cursor.execute(
                            "SELECT user_id, updated_at FROM public.itineraries WHERE trip_id = %s FOR UPDATE",
                            (payload.trip_id,),
                        )
                    existing = cursor.fetchone()
                    owner_id = existing[0] if existing else None
                    existing_updated_at = existing[1] if existing else None
                    existing_metadata = _parse_metadata_json(existing[2]) if (existing and has_metadata) else None
                    if not is_sample and existing is not None and (not owner_id or str(owner_id) != str(user_id)):
                        raise HTTPException(status_code=404, detail="Không tìm thấy lịch trình.")

                    if effective_expected is not None:
                        if effective_expected == "__missing__":
                            if existing is not None:
                                raise HTTPException(
                                    status_code=409,
                                    detail="Chuyến đi đã tồn tại hoặc đã được tạo ở nơi khác. Vui lòng tải lại.",
                                )
                        else:
                            if existing is None:
                                raise HTTPException(
                                    status_code=409,
                                    detail="Chuyến đi đã bị xóa hoặc thay đổi ở nơi khác. Vui lòng tải lại trước khi lưu.",
                                )
                            if not _updated_at_matches(existing_updated_at, effective_expected):
                                raise HTTPException(status_code=409, detail=_STALE_CONFLICT_DETAIL)

                    if not is_sample:
                        _validate_new_poi_references(cursor, payload, has_existing=existing is not None)

                    _validate_row_id_scope(cursor, payload)
                    previous_modes = _transport_modes_before_replace(connection, cursor, payload.trip_id)

                    effective_metadata = (
                        {**(existing_metadata or {}), **payload.metadata}
                        if payload.metadata is not None else existing_metadata
                    )
                    owner_user_uuid = _resolve_existing_uuid(cursor, "users", "user_id", effective_user_id)
                    next_updated_at = _next_updated_at(existing_updated_at, is_sqlite=is_sqlite)

                    if effective_expected == "__missing__":
                        conflict_clause = "ON CONFLICT (trip_id) DO NOTHING RETURNING trip_id"
                    else:
                        conflict_clause = """ON CONFLICT (trip_id) DO UPDATE SET
                            -- ponytail: keep original ownership so anonymous trips cannot be claimed by another user
                            user_id = CASE WHEN SUBSTR(itineraries.trip_id, 1, 7) = 'sample-' THEN NULL ELSE itineraries.user_id END,
                            owner_user_id = CASE WHEN SUBSTR(itineraries.trip_id, 1, 7) = 'sample-' THEN NULL ELSE COALESCE(itineraries.owner_user_id, EXCLUDED.owner_user_id) END,
                            title = EXCLUDED.title,
                            destination = EXCLUDED.destination,
                            start_date = EXCLUDED.start_date,
                            days_count = EXCLUDED.days_count,
                            itinerary_id = EXCLUDED.trip_id,
                            total_days = EXCLUDED.days_count,{metadata_update}
                            updated_at = EXCLUDED.updated_at"""

                    if has_metadata:
                        metadata_param = _serialize_metadata_json(effective_metadata)
                        metadata_sql_expr = "%s" if is_sqlite else "CAST(%s AS JSONB)"
                        resolved_conflict = conflict_clause.format(
                            metadata_update="\n                            metadata_json = EXCLUDED.metadata_json,"
                        )
                        cursor.execute(
                            f"""
                            INSERT INTO public.itineraries (
                                trip_id, user_id, owner_user_id, title, destination, start_date, days_count, updated_at, itinerary_id, total_days, metadata_json
                            )
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, {metadata_sql_expr})
                            {resolved_conflict}
                            """,
                            (
                                payload.trip_id,
                                effective_user_id,
                                owner_user_uuid,
                                payload.title,
                                payload.destination,
                                payload.start_date,
                                payload.days_count,
                                next_updated_at,
                                payload.trip_id,
                                payload.days_count,
                                metadata_param,
                            ),
                        )
                    else:
                        resolved_conflict = conflict_clause.format(metadata_update="")
                        cursor.execute(
                            f"""
                            INSERT INTO public.itineraries (
                                trip_id, user_id, owner_user_id, title, destination, start_date, days_count, updated_at, itinerary_id, total_days
                            )
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                            {resolved_conflict}
                            """,
                            (
                                payload.trip_id,
                                effective_user_id,
                                owner_user_uuid,
                                payload.title,
                                payload.destination,
                                payload.start_date,
                                payload.days_count,
                                next_updated_at,
                                payload.trip_id,
                                payload.days_count,
                            ),
                        )

                    if effective_expected == "__missing__" and cursor.fetchone() is None:
                        raise HTTPException(
                            status_code=409,
                            detail="Chuyến đi đã tồn tại hoặc đã được tạo ở nơi khác. Vui lòng tải lại.",
                        )

                    cursor.execute(
                        "DELETE FROM public.itinerary_stops WHERE day_id IN (SELECT day_id FROM public.itinerary_days WHERE trip_id = %s)",
                        (payload.trip_id,),
                    )
                    cursor.execute("DELETE FROM public.itinerary_days WHERE trip_id = %s", (payload.trip_id,))
                    for day in payload.days:
                        cursor.execute(
                            "INSERT INTO public.itinerary_days (day_id, trip_id, day_number, date, title, note, itinerary_id, itinerary_day_id) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                            (day.day_id, payload.trip_id, day.day_number, day.date, day.title, day.note, payload.trip_id, day.day_id),
                        )
                        if previous_modes is not None:
                            cursor.execute("UPDATE public.itinerary_days SET custom_segment_modes=%s WHERE day_id=%s AND trip_id=%s",
                                           (json.dumps(_remap_transport_modes(day, previous_modes)), day.day_id, payload.trip_id))
                        for stop in day.stops:
                            stop_poi_uuid = _resolve_existing_uuid(cursor, "pois", "poi_id", stop.poi_id)
                            cursor.execute(
                                """
                                INSERT INTO public.itinerary_stops (
                                    stop_id, day_id, poi_id, poi_uuid, title, city, address, category, stop_type, source,
                                    sequence, duration_minutes, start_time, end_time, comment, latitude, longitude,
                                    itinerary_stop_id, itinerary_day_id, sequence_no
                                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                                """,
                                (
                                    stop.stop_id, day.day_id, stop.poi_id, stop_poi_uuid, stop.title, stop.city, stop.address, stop.category,
                                    stop.stop_type, stop.source, stop.sequence, stop.duration_minutes,
                                    stop.start_time, stop.end_time, stop.comment, stop.latitude, stop.longitude,
                                    stop.stop_id, day.day_id, stop.sequence,
                                ),
                            )
                    cursor.execute("SELECT updated_at FROM public.itineraries WHERE trip_id = %s", (payload.trip_id,))
                    row = cursor.fetchone()
                    connection.commit()
                    dumped = payload.model_dump(exclude={"expected_updated_at"})
                    dumped["metadata"] = effective_metadata
                    return TripItineraryResponse(**dumped, updated_at=row[0] if row else next_updated_at)
                except Exception:
                    _safe_rollback(connection)
                    raise
    except HTTPException:
        raise
    except Exception as error:
        logger.exception("Không thể lưu lịch trình vào cơ sở dữ liệu.")
        raise HTTPException(status_code=503, detail="Chưa thể lưu lịch trình vào cơ sở dữ liệu.") from error


def get_itinerary(
    trip_id: str,
    user_id: str | None,
    *,
    allow_missing: bool = False,
) -> TripItineraryResponse | None:
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                _ensure_local_tables(connection, cursor)
                has_metadata = _has_metadata_column(connection, cursor)
                if has_metadata:
                    cursor.execute(
                        "SELECT trip_id, user_id, title, destination, start_date, days_count, updated_at, metadata_json FROM public.itineraries WHERE trip_id = %s",
                        (trip_id,),
                    )
                else:
                    cursor.execute(
                        "SELECT trip_id, user_id, title, destination, start_date, days_count, updated_at FROM public.itineraries WHERE trip_id = %s",
                        (trip_id,),
                    )
                trip = cursor.fetchone()
                is_sample = is_sample_trip_id(trip_id)
                if not trip:
                    return None
                if not is_sample and (not user_id or not trip[1] or str(trip[1]) != str(user_id)):
                    if allow_missing:
                        raise HTTPException(status_code=404, detail="Không tìm thấy lịch trình.")
                    return None
                cursor.execute(
                    "SELECT day_id, day_number, date, title, note FROM public.itinerary_days WHERE trip_id = %s ORDER BY day_number",
                    (trip_id,),
                )
                day_rows = cursor.fetchall()
                days: list[ItineraryDay] = []
                for day_row in day_rows:
                    cursor.execute(
                        """
                        SELECT stop_id, poi_id, title, city, address, category, stop_type, source, sequence,
                               duration_minutes, start_time, end_time, comment, latitude, longitude
                        FROM public.itinerary_stops WHERE day_id = %s ORDER BY sequence
                        """,
                        (day_row[0],),
                    )
                    stops = [
                        ItineraryStop(
                            stop_id=row[0],
                            poi_id=row[1],
                            title=row[2],
                            city=row[3],
                            address=row[4],
                            category=row[5],
                            stop_type=row[6],
                            source=row[7],
                            sequence=idx,
                            duration_minutes=row[9],
                            start_time=row[10],
                            end_time=row[11],
                            comment=row[12],
                            latitude=row[13],
                            longitude=row[14],
                        )
                        for idx, row in enumerate(cursor.fetchall())
                    ]
                    day_date = day_row[2].isoformat() if hasattr(day_row[2], "isoformat") else day_row[2]
                    days.append(ItineraryDay(day_id=day_row[0], day_number=day_row[1], date=day_date, title=day_row[3], note=day_row[4] or "", stops=stops))
                return TripItineraryResponse(
                    trip_id=trip[0],
                    title=trip[2],
                    destination=trip[3],
                    start_date=trip[4].isoformat() if hasattr(trip[4], "isoformat") else trip[4],
                    days_count=trip[5],
                    days=days,
                    metadata=_parse_metadata_json(trip[7]) if has_metadata else None,
                    updated_at=trip[6],
                )
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=503, detail="Chưa thể tải lịch trình từ cơ sở dữ liệu.") from error


def _fetch_days_and_stops(cursor, trip_id: str) -> list[ItineraryDay]:
    cursor.execute(
        "SELECT day_id, day_number, date, title, note FROM public.itinerary_days WHERE trip_id = %s ORDER BY day_number",
        (trip_id,),
    )
    day_rows = cursor.fetchall()
    days: list[ItineraryDay] = []
    for day_row in day_rows:
        cursor.execute(
            """
            SELECT stop_id, poi_id, title, city, address, category, stop_type, source, sequence,
                   duration_minutes, start_time, end_time, comment, latitude, longitude
            FROM public.itinerary_stops WHERE day_id = %s ORDER BY COALESCE(sequence, 0), stop_id
            """,
            (day_row[0],),
        )
        stops = [
            ItineraryStop(
                stop_id=row[0],
                poi_id=row[1],
                title=row[2] or row[1] or "Điểm dừng",
                city=row[3],
                address=row[4],
                category=row[5],
                stop_type=row[6] or "poi",
                source=row[7] or "idea",
                sequence=idx,
                duration_minutes=row[9],
                start_time=row[10],
                end_time=row[11],
                comment=row[12],
                latitude=row[13],
                longitude=row[14],
            )
            for idx, row in enumerate(cursor.fetchall())
        ]
        day_date = day_row[2].isoformat() if hasattr(day_row[2], "isoformat") else day_row[2]
        days.append(
            ItineraryDay(
                day_id=day_row[0],
                day_number=day_row[1],
                date=day_date,
                title=day_row[3] or "",
                note=day_row[4] or "" if len(day_row) > 4 else "",
                stops=stops,
            )
        )
    return days


def list_user_itineraries(user_id: str) -> list[MyTripSummaryResponse]:
    """Retrieve all saved itineraries for a specific authenticated user ordered by updated_at desc."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                _ensure_local_tables(connection, cursor)
                has_metadata = _has_metadata_column(connection, cursor)
                meta_col = ", i.metadata_json" if has_metadata else ""
                cursor.execute(
                    f"""
                    SELECT
                        i.trip_id,
                        i.title,
                        i.destination,
                        i.start_date,
                        i.days_count,
                        i.updated_at,
                        (
                            SELECT COUNT(*)
                            FROM public.itinerary_stops s
                            JOIN public.itinerary_days d ON s.day_id = d.day_id
                            WHERE d.trip_id = i.trip_id
                        ) as total_stops
                        {meta_col}
                    FROM public.itineraries i
                    WHERE i.user_id = %s
                    ORDER BY i.updated_at DESC
                    """,
                    (user_id,),
                )
                rows = cursor.fetchall()
                results: list[MyTripSummaryResponse] = []
                for row in rows:
                    start_date_val = row[3].isoformat() if hasattr(row[3], "isoformat") else row[3]
                    updated_at_val = row[5].isoformat() if hasattr(row[5], "isoformat") else row[5]
                    results.append(
                        MyTripSummaryResponse(
                            trip_id=row[0],
                            title=row[1],
                            destination=row[2] or "Đà Nẵng & Huế",
                            start_date=start_date_val,
                            days_count=row[4] or 1,
                            total_stops=row[6] or 0,
                            updated_at=updated_at_val,
                            metadata=_parse_metadata_json(row[7]) if has_metadata else None,
                        )
                    )
                return results
    except Exception as error:
        raise HTTPException(status_code=503, detail="Chưa thể tải danh sách chuyến đi từ cơ sở dữ liệu.") from error


def get_itinerary_with_ownership(trip_id: str, user_id: str) -> TripItineraryResponse:
    """Retrieve itinerary details while strictly enforcing owner permissions."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                _ensure_local_tables(connection, cursor)
                has_metadata = _has_metadata_column(connection, cursor)
                meta_col = ", metadata_json" if has_metadata else ""
                cursor.execute(
                    f"SELECT trip_id, user_id, title, destination, start_date, days_count, updated_at{meta_col} FROM public.itineraries WHERE trip_id = %s",
                    (trip_id,),
                )
                trip = cursor.fetchone()
                if not trip:
                    raise HTTPException(status_code=404, detail="Không tìm thấy chuyến đi.")
                owner_id = trip[1]
                if not owner_id or str(owner_id) != str(user_id):
                    raise HTTPException(status_code=403, detail="Bạn không có quyền truy cập chuyến đi này.")

                days = _fetch_days_and_stops(cursor, trip_id)
                return TripItineraryResponse(
                    trip_id=trip[0],
                    title=trip[2] or "",
                    destination=trip[3] or "Đà Nẵng & Huế",
                    start_date=trip[4].isoformat() if hasattr(trip[4], "isoformat") else trip[4],
                    days_count=len(days) if days else trip[5],
                    days=days,
                    metadata=_parse_metadata_json(trip[7]) if has_metadata else None,
                    updated_at=trip[6],
                )
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=503, detail="Chưa thể tải chi tiết lịch trình từ cơ sở dữ liệu.") from error


def _day_has_preserved_data(
    day_number: int,
    title: str | None,
    note: str | None,
    custom_modes: Any,
    stop_count: int,
) -> bool:
    if stop_count > 0:
        return True
    cleaned_title = title.strip() if isinstance(title, str) else ""
    if cleaned_title and cleaned_title != f"Ngày {day_number}":
        return True
    if isinstance(note, str) and note.strip():
        return True
    if isinstance(custom_modes, str) and custom_modes.strip() not in ("", "{}", "[]", "null"):
        return True
    return isinstance(custom_modes, dict) and bool(custom_modes)


def _reconcile_itinerary_days_count(
    cursor: Any,
    trip_id: str,
    target_days_count: int,
    effective_start: str | None,
) -> None:
    """Keep itinerary_days continuous 1..target_days_count without dropping user stops/notes."""
    cursor.execute(
        "SELECT day_id, day_number, title, note, custom_segment_modes FROM public.itinerary_days WHERE trip_id = %s ORDER BY day_number",
        (trip_id,),
    )
    existing_days = cursor.fetchall()
    cursor.execute(
        """
        SELECT d.day_id, COUNT(s.stop_id)
        FROM public.itinerary_days d
        LEFT JOIN public.itinerary_stops s ON s.day_id = d.day_id
        WHERE d.trip_id = %s
        GROUP BY d.day_id
        """,
        (trip_id,),
    )
    stop_counts = {row[0]: int(row[1] or 0) for row in cursor.fetchall()}

    trailing_days = [row for row in existing_days if int(row[1]) > target_days_count]
    for day_id, day_number, title, note, custom_modes in trailing_days:
        if _day_has_preserved_data(int(day_number), title, note, custom_modes, stop_counts.get(day_id, 0)):
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Không thể rút ngắn chuyến đi xuống {target_days_count} ngày vì "
                    f"Ngày {day_number} đang có hoạt động hoặc ghi chú. Vui lòng dời hoặc xóa trước."
                ),
            )
    if trailing_days:
        cursor.execute(
            "DELETE FROM public.itinerary_days WHERE trip_id = %s AND day_number > %s",
            (trip_id, target_days_count),
        )

    existing_numbers = {int(row[1]) for row in existing_days if int(row[1]) <= target_days_count}
    base_date = date.fromisoformat(effective_start) if effective_start else None
    for day_num in range(1, target_days_count + 1):
        if day_num in existing_numbers:
            continue
        day_id = f"day-{trip_id}-{day_num}-{uuid.uuid4().hex[:6]}"
        day_date = (base_date + timedelta(days=day_num - 1)).isoformat() if base_date else None
        cursor.execute(
            "INSERT INTO public.itinerary_days (day_id, trip_id, day_number, date, title, note, itinerary_id, itinerary_day_id) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
            (day_id, trip_id, day_num, day_date, "", "", trip_id, day_id),
        )


def update_itinerary_metadata(
    trip_id: str,
    user_id: str,
    title: str | None = None,
    start_date: str | None = None,
    clear_start_date: bool = False,
    days_count: int | None = None,
    destination: str | None = None,
    metadata: dict[str, Any] | None = None,
    expected_updated_at: str | datetime | None = None,
) -> TripItineraryResponse:
    """Update high-level metadata (title, start_date, days_count, destination, metadata_json) for a user's trip."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                _ensure_local_tables(connection, cursor)
                has_metadata = _has_metadata_column(connection, cursor)
                is_sqlite = isinstance(connection, SQLiteConnectionWrapper)
                meta_col = ", metadata_json" if has_metadata else ""
                try:
                    _begin_sqlite_immediate(connection, cursor)
                    cursor.execute(
                        f"SELECT trip_id, user_id, start_date, updated_at, days_count{meta_col} FROM public.itineraries WHERE trip_id = %s FOR UPDATE",
                        (trip_id,),
                    )
                    trip = cursor.fetchone()
                    if not trip:
                        raise HTTPException(status_code=404, detail="Không tìm thấy chuyến đi cần cập nhật.")
                    owner_id = trip[1]
                    existing_updated_at = trip[3]
                    prev_days_count = int(trip[4] or 1)
                    if not owner_id or str(owner_id) != str(user_id):
                        raise HTTPException(status_code=403, detail="Bạn không có quyền chỉnh sửa chuyến đi này.")

                    if expected_updated_at is not None:
                        if expected_updated_at == "__missing__" or not _updated_at_matches(
                            existing_updated_at, expected_updated_at
                        ):
                            raise HTTPException(status_code=409, detail=_STALE_CONFLICT_DETAIL)

                    prev_start = trip[2].isoformat() if hasattr(trip[2], "isoformat") else trip[2]
                    updates = []
                    params: list[Any] = []
                    if title is not None:
                        updates.append("title = %s")
                        params.append(title)
                    effective_start: str | None = prev_start
                    if clear_start_date:
                        effective_start = None
                        updates.append("start_date = NULL")
                    elif start_date is not None:
                        effective_start = validate_start_date_change(start_date, prev_start)
                        updates.append("start_date = %s")
                        params.append(effective_start)
                    if days_count is not None:
                        _reconcile_itinerary_days_count(cursor, trip_id, days_count, effective_start)
                        if days_count != prev_days_count:
                            updates.append("days_count = %s")
                            params.append(days_count)
                            updates.append("total_days = %s")
                            params.append(days_count)
                    if destination is not None:
                        updates.append("destination = %s")
                        params.append(destination)
                    if metadata is not None and has_metadata:
                        existing_meta = _parse_metadata_json(trip[5]) if len(trip) > 5 else None
                        merged_meta = {**(existing_meta or {}), **metadata}
                        updates.append("metadata_json = %s" if is_sqlite else "metadata_json = CAST(%s AS JSONB)")
                        params.append(_serialize_metadata_json(merged_meta))

                    if clear_start_date:
                        cursor.execute(
                            "UPDATE public.itinerary_days SET date = NULL WHERE trip_id = %s",
                            (trip_id,),
                        )
                    elif effective_start is not None and (start_date is not None or days_count is not None):
                        base_date = date.fromisoformat(effective_start)
                        cursor.execute(
                            "SELECT day_id, day_number FROM public.itinerary_days WHERE trip_id = %s ORDER BY day_number",
                            (trip_id,),
                        )
                        for day_id, day_number in cursor.fetchall():
                            day_date = (base_date + timedelta(days=int(day_number) - 1)).isoformat()
                            cursor.execute(
                                "UPDATE public.itinerary_days SET date = %s WHERE day_id = %s",
                                (day_date, day_id),
                            )

                    if updates or days_count is not None:
                        next_updated_at = _next_updated_at(existing_updated_at, is_sqlite=is_sqlite)
                        updates.append("updated_at = %s")
                        params.append(next_updated_at)
                        params.append(trip_id)
                        query = f"UPDATE public.itineraries SET {', '.join(updates)} WHERE trip_id = %s"
                        cursor.execute(query, tuple(params))
                        connection.commit()
                except Exception:
                    _safe_rollback(connection)
                    raise

        return get_itinerary_with_ownership(trip_id, user_id)
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=503, detail="Chưa thể cập nhật chuyến đi trong cơ sở dữ liệu.") from error


def delete_user_itinerary(trip_id: str, user_id: str) -> bool:
    """Permanently delete a trip and all its days and stops with ownership validation."""
    try:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                _ensure_local_tables(connection, cursor)
                try:
                    _begin_sqlite_immediate(connection, cursor)
                    cursor.execute(
                        "SELECT trip_id, user_id FROM public.itineraries WHERE trip_id = %s FOR UPDATE",
                        (trip_id,),
                    )
                    trip = cursor.fetchone()
                    if not trip:
                        raise HTTPException(status_code=404, detail="Không tìm thấy chuyến đi cần xóa.")
                    owner_id = trip[1]
                    if not owner_id or str(owner_id) != str(user_id):
                        raise HTTPException(status_code=403, detail="Bạn không có quyền xóa chuyến đi này.")

                    cursor.execute(
                        "DELETE FROM public.itinerary_stops WHERE day_id IN (SELECT day_id FROM public.itinerary_days WHERE trip_id = %s)",
                        (trip_id,),
                    )
                    cursor.execute("DELETE FROM public.itinerary_days WHERE trip_id = %s", (trip_id,))
                    cursor.execute("DELETE FROM public.itineraries WHERE trip_id = %s", (trip_id,))
                    connection.commit()
                    return True
                except Exception:
                    _safe_rollback(connection)
                    raise
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=503, detail="Chưa thể xóa chuyến đi khỏi cơ sở dữ liệu.") from error
