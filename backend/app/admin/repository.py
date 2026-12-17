from __future__ import annotations

import json
from typing import Any, Literal
import uuid

from app.admin.schemas import (
    AdminAuditLogItem,
    AdminOverviewResponse,
    AdminPoiCreateRequest,
    AdminPoiItem,
    AdminUserItem,
)
from app.db import postgres
from app.db.postgres import get_connection


class AdminUserActionForbidden(Exception):
    """Raised when an admin attempts to lock or delete themselves or another admin."""


def _parse_changes_json(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            loaded = json.loads(raw)
            return loaded if isinstance(loaded, dict) else {}
        except Exception:
            return {}
    return {}


def _format_timestamp(raw: Any) -> str:
    if hasattr(raw, "isoformat"):
        return str(raw.isoformat())
    return str(raw or "")


def _normalize_city_display(raw_city: str | None) -> str:
    lowered = (raw_city or "").strip().lower()
    if "hue" in lowered or "huế" in lowered:
        return "Huế"
    if "da nang" in lowered or "đà nẵng" in lowered or "danang" in lowered:
        return "Đà Nẵng"
    return raw_city or "Đà Nẵng"


def _extract_opening_hours_display(raw: Any) -> str | None:
    if raw is None:
        return None
    if isinstance(raw, dict):
        for key in ("display", "summary", "text", "raw", "daily", "monday", "mon"):
            val = raw.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
        for val in raw.values():
            if isinstance(val, str) and val.strip():
                return val.strip()
        return None
    if isinstance(raw, str):
        stripped = raw.strip()
        if not stripped or stripped == "{}":
            return None
        if stripped.startswith("{"):
            try:
                loaded = json.loads(stripped)
                if isinstance(loaded, dict):
                    return _extract_opening_hours_display(loaded)
            except Exception:
                return stripped
        return stripped
    return None


def _build_poi_item(row: tuple[Any, ...]) -> AdminPoiItem:
    return AdminPoiItem(
        poi_id=str(row[0]),
        name=str(row[1]),
        city=_normalize_city_display(row[2]),
        category=str(row[3]),
        address=str(row[4]) if row[4] is not None else None,
        estimated_cost=float(row[5]) if row[5] is not None else None,
        green_score=float(row[6]) if row[6] is not None else None,
        is_active=bool(row[7]) if row[7] is not None else True,
        image_url=str(row[8]) if row[8] else None,
        description=str(row[9]) if len(row) > 9 and row[9] is not None else None,
        average_visit_minutes=int(row[10]) if len(row) > 10 and row[10] is not None else None,
        opening_hours=_extract_opening_hours_display(row[11]) if len(row) > 11 else None,
        phone_number=str(row[12]) if len(row) > 12 and row[12] is not None else None,
        website_url=str(row[13]) if len(row) > 13 and row[13] is not None else None,
        is_local_business=bool(row[14]) if len(row) > 14 and row[14] is not None else None,
    )


def fetch_admin_overview() -> AdminOverviewResponse:
    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    COUNT(*),
                    SUM(CASE WHEN is_active IS NULL OR is_active = TRUE THEN 1 ELSE 0 END),
                    SUM(CASE WHEN is_active = FALSE THEN 1 ELSE 0 END)
                FROM public.pois
                """
            )
            poi_counts = cursor.fetchone() or (0, 0, 0)

            cursor.execute(
                """
                SELECT
                    COUNT(*),
                    SUM(CASE WHEN UPPER(role) = 'ADMIN' THEN 1 ELSE 0 END)
                FROM public.users
                """
            )
            user_counts = cursor.fetchone() or (0, 0)

            total_itineraries = 0
            try:
                cursor.execute("SELECT COUNT(*) FROM public.itineraries")
                row = cursor.fetchone()
                total_itineraries = int(row[0] or 0) if row else 0
            except Exception:
                # SQLite offline environment may not have bootstrapped itineraries yet
                total_itineraries = 0

            audit_logs: list[AdminAuditLogItem] = []
            cursor.execute(
                """
                SELECT
                    l.audit_id::text,
                    l.admin_user_id::text,
                    u.email,
                    l.action,
                    l.target_table,
                    l.target_id,
                    l.changes_json,
                    l.created_at,
                    p.name
                FROM public.admin_audit_logs l
                LEFT JOIN public.users u ON u.user_id = l.admin_user_id
                LEFT JOIN public.pois p ON l.target_table = 'pois' AND p.poi_id::text = l.target_id
                ORDER BY l.created_at DESC
                LIMIT 10
                """
            )
            for r in cursor.fetchall():
                changes = _parse_changes_json(r[6])
                resolved_name = str(r[8]) if len(r) > 8 and r[8] else None
                if not resolved_name and isinstance(changes.get("name"), str):
                    resolved_name = str(changes["name"])
                audit_logs.append(
                    AdminAuditLogItem(
                        audit_id=str(r[0]),
                        admin_user_id=str(r[1]),
                        admin_email=str(r[2]) if r[2] else None,
                        action=str(r[3]),
                        target_table=str(r[4]),
                        target_id=str(r[5]),
                        target_name=resolved_name,
                        changes_json=changes,
                        created_at=_format_timestamp(r[7]),
                    )
                )

    return AdminOverviewResponse(
        total_pois=int(poi_counts[0] or 0),
        active_pois=int(poi_counts[1] or 0),
        inactive_pois=int(poi_counts[2] or 0),
        total_users=int(user_counts[0] or 0),
        admin_users=int(user_counts[1] or 0),
        total_itineraries=total_itineraries,
        recent_audit_logs=audit_logs,
    )


def list_admin_pois(
    *,
    q: str | None = None,
    city: str | None = None,
    status_filter: Literal["all", "active", "inactive"] = "all",
    page: int = 1,
    limit: int = 15,
) -> tuple[list[AdminPoiItem], int]:
    where_clauses: list[str] = []
    params: list[Any] = []

    if q and q.strip():
        like = f"%{q.strip()}%"
        where_clauses.append("(p.name ILIKE %s OR COALESCE(p.address, '') ILIKE %s)")
        params.extend([like, like])

    if city and city.strip() and city.strip().casefold() != "all":
        city_lower = city.strip().casefold()
        if "hue" in city_lower or "huế" in city_lower:
            where_clauses.append("(ci.name ILIKE %s OR ci.name ILIKE %s)")
            params.extend(["%Hue%", "%Huế%"])
        elif "da nang" in city_lower or "đà nẵng" in city_lower:
            where_clauses.append("(ci.name ILIKE %s OR ci.name ILIKE %s)")
            params.extend(["%Da Nang%", "%Đà Nẵng%"])

    if status_filter == "active":
        where_clauses.append("(p.is_active IS NULL OR p.is_active = TRUE)")
    elif status_filter == "inactive":
        where_clauses.append("p.is_active = FALSE")

    where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
    offset = (page - 1) * limit

    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT COUNT(*)
                FROM public.pois p
                LEFT JOIN public.cities ci ON ci.city_id = p.city_id
                {where_sql}
                """,
                tuple(params),
            )
            total = int((cursor.fetchone() or (0,))[0] or 0)

            cursor.execute(
                f"""
                SELECT
                    p.poi_id::text,
                    p.name,
                    COALESCE(ci.name, 'Da Nang'),
                    COALESCE(c.name, 'Khác'),
                    p.address,
                    p.estimated_cost::float,
                    p.green_score,
                    COALESCE(p.is_active, TRUE),
                    p.image_url,
                    p.description,
                    p.average_visit_minutes,
                    p.opening_hours,
                    p.phone_number,
                    p.website_url,
                    p.is_local_business
                FROM public.pois p
                LEFT JOIN public.cities ci ON ci.city_id = p.city_id
                LEFT JOIN public.poi_categories c ON c.category_id = p.category_id
                {where_sql}
                ORDER BY p.name ASC, p.poi_id ASC
                LIMIT %s OFFSET %s
                """,
                tuple(params + [limit, offset]),
            )
            rows = cursor.fetchall()

    items = [_build_poi_item(row) for row in rows]
    return items, total


def update_poi_with_audit(
    *,
    poi_id: str,
    admin_user_id: str,
    updates: dict[str, Any],
) -> tuple[AdminPoiItem, str] | None:
    with get_connection() as connection:
        with connection.cursor() as cursor:
            is_sqlite = isinstance(connection, postgres.SQLiteConnectionWrapper)
            if is_sqlite:
                cursor.execute("BEGIN IMMEDIATE")
            # Lock only the POI, not the nullable sides of the display joins.
            lock_sql = "" if is_sqlite else " FOR UPDATE OF p"
            cursor.execute(
                """
                SELECT
                    p.poi_id::text,
                    p.name,
                    COALESCE(ci.name, 'Da Nang'),
                    COALESCE(c.name, 'Khác'),
                    p.address,
                    p.estimated_cost::float,
                    p.green_score,
                    COALESCE(p.is_active, TRUE),
                    p.image_url,
                    p.description,
                    p.average_visit_minutes,
                    p.opening_hours,
                    p.phone_number,
                    p.website_url,
                    p.is_local_business
                FROM public.pois p
                LEFT JOIN public.cities ci ON ci.city_id = p.city_id
                LEFT JOIN public.poi_categories c ON c.category_id = p.category_id
                WHERE p.poi_id = %s
                """ + lock_sql,
                (poi_id,),
            )
            before = cursor.fetchone()
            if not before:
                return None

            set_clauses: list[str] = []
            set_params: list[Any] = []
            diff_changes: dict[str, dict[str, Any]] = {}

            if "name" in updates and updates["name"] is not None:
                new_name = str(updates["name"]).strip()
                old_name = str(before[1]) if before[1] is not None else ""
                if new_name and new_name != old_name:
                    set_clauses.append("name = %s")
                    set_params.append(new_name)
                    diff_changes["name"] = {"before": old_name, "after": new_name}

            if "address" in updates and updates["address"] is not None:
                new_address = str(updates["address"]).strip()
                old_address = str(before[4]) if before[4] is not None else ""
                if new_address != old_address:
                    set_clauses.append("address = %s")
                    set_params.append(new_address or None)
                    diff_changes["address"] = {"before": old_address, "after": new_address}

            if "description" in updates and updates["description"] is not None:
                new_desc = str(updates["description"]).strip()
                old_desc = str(before[9]) if len(before) > 9 and before[9] is not None else ""
                if new_desc != old_desc:
                    set_clauses.append("description = %s")
                    set_params.append(new_desc or None)
                    diff_changes["description"] = {"before": old_desc[:80], "after": new_desc[:80]}

            if "image_url" in updates and updates["image_url"] is not None:
                new_image = str(updates["image_url"]).strip()
                old_image = str(before[8]) if before[8] is not None else ""
                if new_image != old_image:
                    set_clauses.append("image_url = %s")
                    set_params.append(new_image or None)
                    diff_changes["image_url"] = {"before": old_image, "after": new_image}

            if "average_visit_minutes" in updates and updates["average_visit_minutes"] is not None:
                new_mins = int(updates["average_visit_minutes"])
                old_mins = int(before[10]) if len(before) > 10 and before[10] is not None else None
                if new_mins != old_mins:
                    set_clauses.append("average_visit_minutes = %s")
                    set_params.append(new_mins)
                    diff_changes["average_visit_minutes"] = {"before": old_mins, "after": new_mins}

            if "opening_hours" in updates and updates["opening_hours"] is not None:
                new_hours = str(updates["opening_hours"]).strip()
                old_hours_raw = before[11] if len(before) > 11 else None
                old_hours_display = _extract_opening_hours_display(old_hours_raw) or ""
                if new_hours != old_hours_display:
                    if isinstance(old_hours_raw, dict):
                        updated_hours_obj = {**old_hours_raw, "display": new_hours}
                        set_clauses.append("opening_hours = %s")
                        set_params.append(json.dumps(updated_hours_obj, ensure_ascii=False))
                    else:
                        set_clauses.append("opening_hours = %s")
                        set_params.append(json.dumps({"display": new_hours}, ensure_ascii=False) if new_hours else None)
                    diff_changes["opening_hours"] = {"before": old_hours_display, "after": new_hours}

            if "phone_number" in updates and updates["phone_number"] is not None:
                new_phone = str(updates["phone_number"]).strip()
                old_phone = str(before[12]) if len(before) > 12 and before[12] is not None else ""
                if new_phone != old_phone:
                    set_clauses.append("phone_number = %s")
                    set_params.append(new_phone or None)
                    diff_changes["phone_number"] = {"before": old_phone, "after": new_phone}

            if "website_url" in updates and updates["website_url"] is not None:
                new_web = str(updates["website_url"]).strip()
                old_web = str(before[13]) if len(before) > 13 and before[13] is not None else ""
                if new_web != old_web:
                    set_clauses.append("website_url = %s")
                    set_params.append(new_web or None)
                    diff_changes["website_url"] = {"before": old_web, "after": new_web}

            if "is_local_business" in updates and updates["is_local_business"] is not None:
                new_local = bool(updates["is_local_business"])
                old_local = bool(before[14]) if len(before) > 14 and before[14] is not None else False
                if new_local != old_local:
                    set_clauses.append("is_local_business = %s")
                    set_params.append(new_local)
                    diff_changes["is_local_business"] = {"before": old_local, "after": new_local}

            if "is_active" in updates and updates["is_active"] is not None:
                new_active = bool(updates["is_active"])
                old_active = bool(before[7]) if before[7] is not None else True
                set_clauses.append("is_active = %s")
                set_params.append(new_active)
                diff_changes["is_active"] = {"before": old_active, "after": new_active}

            if "estimated_cost" in updates and updates["estimated_cost"] is not None:
                new_cost = float(updates["estimated_cost"])
                old_cost = float(before[5]) if before[5] is not None else None
                if old_cost is None or abs(new_cost - old_cost) > 1e-6:
                    set_clauses.append("estimated_cost = %s")
                    set_params.append(new_cost)
                    diff_changes["estimated_cost"] = {"before": old_cost, "after": new_cost}

            if "green_score" in updates and updates["green_score"] is not None:
                new_green = float(updates["green_score"])
                old_green = float(before[6]) if before[6] is not None else None
                if old_green is None or abs(new_green - old_green) > 1e-6:
                    set_clauses.append("green_score = %s")
                    set_params.append(new_green)
                    diff_changes["green_score"] = {"before": old_green, "after": new_green}

            if not set_clauses:
                return _build_poi_item(before), str(uuid.uuid4())

            cursor.execute(
                f"UPDATE public.pois SET {', '.join(set_clauses)} WHERE poi_id = %s",
                tuple(set_params + [poi_id]),
            )

            audit_action = "UPDATE_POI"
            if list(diff_changes.keys()) == ["is_active"]:
                audit_action = "ARCHIVE_POI" if diff_changes["is_active"]["after"] is False else "RESTORE_POI"

            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs (
                    audit_id, admin_user_id, action, target_table, target_id, changes_json
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    audit_id,
                    admin_user_id,
                    audit_action,
                    "pois",
                    poi_id,
                    json.dumps(diff_changes, ensure_ascii=False),
                ),
            )
            cursor.execute(
                """
                SELECT
                    p.poi_id::text,
                    p.name,
                    COALESCE(ci.name, 'Da Nang'),
                    COALESCE(c.name, 'Khác'),
                    p.address,
                    p.estimated_cost::float,
                    p.green_score,
                    COALESCE(p.is_active, TRUE),
                    p.image_url,
                    p.description,
                    p.average_visit_minutes,
                    p.opening_hours,
                    p.phone_number,
                    p.website_url,
                    p.is_local_business
                FROM public.pois p
                LEFT JOIN public.cities ci ON ci.city_id = p.city_id
                LEFT JOIN public.poi_categories c ON c.category_id = p.category_id
                WHERE p.poi_id = %s
                """,
                (poi_id,),
            )
            after = cursor.fetchone() or before
            # Capture this update's response while its row lock is still held.
            connection.commit()

    return _build_poi_item(after), audit_id


def create_poi_with_audit(
    *,
    admin_user_id: str,
    payload: AdminPoiCreateRequest,
) -> tuple[AdminPoiItem, str]:
    is_sqlite = bool(getattr(postgres, "USE_SQLITE_FALLBACK", False))
    city_lower = payload.city.strip().lower()
    is_hue = "hu" in city_lower and "đà" not in city_lower and "da " not in city_lower
    city_name_en = "Hue" if is_hue else "Da Nang"
    city_code = "HUE" if is_hue else "DANANG"
    default_lat, default_lng = (16.4637, 107.5909) if is_hue else (16.0544, 108.2022)
    lat = float(payload.latitude) if payload.latitude is not None else default_lat
    lng = float(payload.longitude) if payload.longitude is not None else default_lng
    poi_id = str(uuid.uuid4())
    clean_name = payload.name.strip()
    clean_address = (payload.address or "").strip() or None
    clean_desc = (payload.description or "").strip() or None
    clean_image = (payload.image_url or "").strip() or None
    clean_phone = (payload.phone_number or "").strip() or None
    clean_web = (payload.website_url or "").strip() or None
    clean_hours = (payload.opening_hours or "").strip()
    hours_json = json.dumps({"display": clean_hours}, ensure_ascii=False) if clean_hours else None

    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT city_id::text FROM public.cities WHERE LOWER(code) = %s OR LOWER(name) = %s LIMIT 1",
                (city_code.lower(), city_name_en.lower()),
            )
            city_row = cursor.fetchone()
            if city_row:
                city_id = str(city_row[0])
            else:
                city_id = str(uuid.uuid4())
                cursor.execute(
                    "INSERT INTO public.cities (city_id, name, code) VALUES (%s, %s, %s)",
                    (city_id, city_name_en, city_code),
                )

            cat_clean = payload.category.strip()
            cursor.execute(
                "SELECT category_id::text, name FROM public.poi_categories WHERE LOWER(name) = LOWER(%s) LIMIT 1",
                (cat_clean,),
            )
            cat_row = cursor.fetchone()
            if not cat_row:
                cursor.execute("SELECT category_id::text, name FROM public.poi_categories LIMIT 1")
                cat_row = cursor.fetchone()
            if cat_row:
                category_id = str(cat_row[0])
                category_name = str(cat_row[1])
            else:
                category_id = str(uuid.uuid4())
                category_name = cat_clean
                cursor.execute(
                    "INSERT INTO public.poi_categories (category_id, name) VALUES (%s, %s)",
                    (category_id, category_name),
                )

            if is_sqlite:
                cursor.execute(
                    """
                    INSERT INTO public.pois (
                        poi_id, city_id, category_id, name, description, address,
                        estimated_cost, average_visit_minutes, is_local_business,
                        green_score, is_active, image_url, phone_number, website_url,
                        opening_hours, latitude, longitude
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        poi_id, city_id, category_id, clean_name, clean_desc, clean_address,
                        float(payload.estimated_cost), int(payload.average_visit_minutes),
                        bool(payload.is_local_business), float(payload.green_score),
                        bool(payload.is_active), clean_image, clean_phone, clean_web,
                        hours_json, lat, lng,
                    ),
                )
            else:
                cursor.execute(
                    """
                    INSERT INTO public.pois (
                        poi_id, city_id, category_id, name, description, address,
                        geom, estimated_cost, average_visit_minutes, is_local_business,
                        status, green_score, is_active, image_url, phone_number, website_url,
                        opening_hours
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s,
                        ST_SetSRID(ST_MakePoint(%s, %s), 4326),
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                    )
                    """,
                    (
                        poi_id, city_id, category_id, clean_name, clean_desc, clean_address,
                        lng, lat,
                        float(payload.estimated_cost), int(payload.average_visit_minutes),
                        bool(payload.is_local_business), "ACTIVE", float(payload.green_score),
                        bool(payload.is_active), clean_image, clean_phone, clean_web,
                        hours_json,
                    ),
                )

            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs (
                    audit_id, admin_user_id, action, target_table, target_id, changes_json
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    audit_id,
                    admin_user_id,
                    "CREATE_POI",
                    "pois",
                    poi_id,
                    json.dumps(
                        {
                            "name": {"before": None, "after": clean_name},
                            "city": city_name_en,
                            "category": category_name,
                        },
                        ensure_ascii=False,
                    ),
                ),
            )
            connection.commit()

    created_item = AdminPoiItem(
        poi_id=poi_id,
        name=clean_name,
        city=_normalize_city_display(city_name_en),
        category=category_name,
        address=clean_address,
        description=clean_desc,
        estimated_cost=float(payload.estimated_cost),
        green_score=float(payload.green_score),
        average_visit_minutes=int(payload.average_visit_minutes),
        opening_hours=clean_hours or None,
        phone_number=clean_phone,
        website_url=clean_web,
        is_local_business=bool(payload.is_local_business),
        is_active=bool(payload.is_active),
        image_url=clean_image,
    )
    return created_item, audit_id


def _safe_cleanup_table(cursor: Any, sql: str, params: tuple[Any, ...]) -> None:
    """Best-effort cleanup for optional child tables across Postgres and SQLite."""
    use_savepoint = not getattr(postgres, "USE_SQLITE_FALLBACK", False)
    if use_savepoint:
        cursor.execute("SAVEPOINT admin_cleanup_sp")
    try:
        cursor.execute(sql, params)
        if use_savepoint:
            cursor.execute("RELEASE SAVEPOINT admin_cleanup_sp")
    except Exception:
        if use_savepoint:
            cursor.execute("ROLLBACK TO SAVEPOINT admin_cleanup_sp")
            cursor.execute("RELEASE SAVEPOINT admin_cleanup_sp")


def delete_poi_with_audit(*, poi_id: str, admin_user_id: str) -> tuple[str, str] | None:
    """Delete a POI and record a DELETE_POI audit log atomically."""
    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT poi_id::text, name FROM public.pois WHERE poi_id = %s",
                (poi_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None
            poi_name = str(row[1])

            _safe_cleanup_table(cursor, "DELETE FROM public.saved_places WHERE poi_id = %s", (poi_id,))
            _safe_cleanup_table(cursor, "DELETE FROM public.community_green_reviews WHERE poi_id = %s", (poi_id,))
            _safe_cleanup_table(cursor, "UPDATE public.itinerary_stops SET poi_id = NULL WHERE poi_id = %s", (poi_id,))

            cursor.execute("DELETE FROM public.pois WHERE poi_id = %s", (poi_id,))

            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs (
                    audit_id, admin_user_id, action, target_table, target_id, changes_json
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    audit_id,
                    admin_user_id,
                    "DELETE_POI",
                    "pois",
                    poi_id,
                    json.dumps({"name": {"before": poi_name, "after": None}}, ensure_ascii=False),
                ),
            )
            connection.commit()
    return poi_name, audit_id


def _build_user_item(row: tuple[Any, ...]) -> AdminUserItem:
    raw_status = str(row[4] or "ACTIVE").strip().upper()
    normalized_status = (
        "LOCKED"
        if raw_status in {"LOCKED", "INACTIVE", "DISABLED", "SUSPENDED"}
        else raw_status
    )
    return AdminUserItem(
        user_id=str(row[0]),
        full_name=str(row[1] or ""),
        email=str(row[2] or ""),
        role=str(row[3] or "USER").upper(),
        status=normalized_status,
        created_at=_format_timestamp(row[5]),
    )


def list_admin_users(
    *,
    q: str | None = None,
    status_filter: Literal["all", "ACTIVE", "LOCKED"] = "all",
    page: int = 1,
    limit: int = 20,
) -> tuple[list[AdminUserItem], int]:
    where_clauses: list[str] = ["1 = 1"]
    params: list[Any] = []

    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        where_clauses.append("(LOWER(full_name) LIKE %s OR LOWER(email) LIKE %s)")
        params.extend([like, like])

    if status_filter == "ACTIVE":
        where_clauses.append("UPPER(COALESCE(status, 'ACTIVE')) = 'ACTIVE'")
    elif status_filter == "LOCKED":
        where_clauses.append("UPPER(COALESCE(status, 'ACTIVE')) != 'ACTIVE'")

    where_sql = " AND ".join(where_clauses)
    offset = (page - 1) * limit

    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                f"SELECT COUNT(*) FROM public.users WHERE {where_sql}",
                tuple(params),
            )
            total_row = cursor.fetchone()
            total = int(total_row[0] or 0) if total_row else 0

            cursor.execute(
                f"""
                SELECT
                    user_id::text,
                    full_name,
                    email,
                    COALESCE(role, 'USER'),
                    COALESCE(status, 'ACTIVE'),
                    created_at
                FROM public.users
                WHERE {where_sql}
                ORDER BY CASE WHEN UPPER(COALESCE(role, 'USER')) = 'ADMIN' THEN 0 ELSE 1 END, created_at DESC
                LIMIT %s OFFSET %s
                """,
                tuple(params + [limit, offset]),
            )
            rows = cursor.fetchall() or []

    return [_build_user_item(row) for row in rows], total


def update_user_status_with_audit(
    *,
    target_user_id: str,
    admin_user_id: str,
    new_status: Literal["ACTIVE", "LOCKED"],
) -> tuple[AdminUserItem, str] | None:
    if str(target_user_id) == str(admin_user_id):
        raise AdminUserActionForbidden("Không thể tự khóa tài khoản quản trị viên của chính bạn.")

    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id::text, full_name, email, COALESCE(role, 'USER'), COALESCE(status, 'ACTIVE'), created_at
                FROM public.users
                WHERE user_id = %s
                """,
                (target_user_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None

            target_role = str(row[3] or "USER").upper()
            old_status = str(row[4] or "ACTIVE").upper()
            if target_role == "ADMIN":
                raise AdminUserActionForbidden("Không thể khóa tài khoản có quyền quản trị viên.")

            use_savepoint = not getattr(postgres, "USE_SQLITE_FALLBACK", False)
            if use_savepoint:
                cursor.execute("SAVEPOINT admin_user_status_sp")
            try:
                cursor.execute(
                    "UPDATE public.users SET status = %s WHERE user_id = %s",
                    (new_status, target_user_id),
                )
                if use_savepoint:
                    cursor.execute("RELEASE SAVEPOINT admin_user_status_sp")
            except Exception:
                if use_savepoint and new_status == "LOCKED":
                    cursor.execute("ROLLBACK TO SAVEPOINT admin_user_status_sp")
                    cursor.execute(
                        "UPDATE public.users SET status = %s WHERE user_id = %s",
                        ("INACTIVE", target_user_id),
                    )
                else:
                    raise

            audit_id = str(uuid.uuid4())
            audit_action = "LOCK_USER" if new_status == "LOCKED" else "UNLOCK_USER"
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs (
                    audit_id, admin_user_id, action, target_table, target_id, changes_json
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    audit_id,
                    admin_user_id,
                    audit_action,
                    "users",
                    target_user_id,
                    json.dumps({"email": str(row[2] or ""), "status": {"before": old_status, "after": new_status}}, ensure_ascii=False),
                ),
            )
            connection.commit()

            updated = _build_user_item((row[0], row[1], row[2], row[3], new_status, row[5]))
    return updated, audit_id


def delete_user_with_audit(
    *,
    target_user_id: str,
    admin_user_id: str,
) -> tuple[str, str] | None:
    if str(target_user_id) == str(admin_user_id):
        raise AdminUserActionForbidden("Không thể tự xóa tài khoản quản trị viên của chính bạn.")

    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT user_id::text, full_name, email, COALESCE(role, 'USER')
                FROM public.users
                WHERE user_id = %s
                """,
                (target_user_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None

            target_email = str(row[2] or "")
            target_role = str(row[3] or "USER").upper()
            if target_role == "ADMIN":
                raise AdminUserActionForbidden("Không thể xóa tài khoản có quyền quản trị viên.")

            _safe_cleanup_table(cursor, "DELETE FROM public.saved_places WHERE user_id = %s", (target_user_id,))
            _safe_cleanup_table(cursor, "DELETE FROM public.saved_collections WHERE user_id = %s", (target_user_id,))
            _safe_cleanup_table(cursor, "DELETE FROM public.itineraries WHERE user_id = %s", (target_user_id,))
            _safe_cleanup_table(cursor, "DELETE FROM public.password_reset_tokens WHERE user_id = %s", (target_user_id,))
            _safe_cleanup_table(cursor, "DELETE FROM public.user_preferences WHERE user_id = %s", (target_user_id,))

            cursor.execute("DELETE FROM public.users WHERE user_id = %s", (target_user_id,))

            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs (
                    audit_id, admin_user_id, action, target_table, target_id, changes_json
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    audit_id,
                    admin_user_id,
                    "DELETE_USER",
                    "users",
                    target_user_id,
                    json.dumps({"email": {"before": target_email, "after": None}}, ensure_ascii=False),
                ),
            )
            connection.commit()

    return target_email, audit_id
