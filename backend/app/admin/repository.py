from __future__ import annotations

import json
from typing import Any, Literal
import uuid
from uuid import UUID

from app.admin.schemas import (
    AdminAuditLogItem,
    AdminLookupOption,
    AdminOverviewResponse,
    AdminPoiDetail,
    AdminPoiItem,
    AdminUserItem,
)
from app.db import postgres
from app.db.postgres import get_connection


class AdminPoiReferenceError(ValueError):
    """Raised when a destination points to an unknown city or category."""


class AdminUserDeletionForbidden(ValueError):
    """Raised when an administrator tries to delete a protected account."""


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


def _database_uuid(connection: Any, value: Any) -> Any:
    if isinstance(connection, postgres.SQLiteConnectionWrapper):
        return str(value) if value is not None else None
    try:
        return UUID(str(value)) if value is not None else None
    except (ValueError, TypeError):
        return value


def _audit_json_value(connection: Any, value: dict[str, Any]) -> Any:
    if isinstance(connection, postgres.SQLiteConnectionWrapper):
        return json.dumps(value, ensure_ascii=False, default=str)
    from psycopg.types.json import Jsonb

    return Jsonb(value)


def _normalize_city_display(raw_city: str | None) -> str:
    lowered = (raw_city or "").strip().lower()
    if "hue" in lowered or "huế" in lowered:
        return "Huế"
    if "da nang" in lowered or "đà nẵng" in lowered or "danang" in lowered:
        return "Đà Nẵng"
    return raw_city or "Đà Nẵng"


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
                    l.created_at
                FROM public.admin_audit_logs l
                LEFT JOIN public.users u ON u.user_id = l.admin_user_id
                ORDER BY l.created_at DESC
                LIMIT 10
                """
            )
            for r in cursor.fetchall():
                audit_logs.append(
                    AdminAuditLogItem(
                        audit_id=str(r[0]),
                        admin_user_id=str(r[1]),
                        admin_email=str(r[2]) if r[2] else None,
                        action=str(r[3]),
                        target_table=str(r[4]),
                        target_id=str(r[5]),
                        changes_json=_parse_changes_json(r[6]),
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
                    p.image_url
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

    items = [
        AdminPoiItem(
            poi_id=str(row[0]),
            name=str(row[1]),
            city=_normalize_city_display(row[2]),
            category=str(row[3]),
            address=str(row[4]) if row[4] is not None else None,
            estimated_cost=float(row[5]) if row[5] is not None else None,
            green_score=float(row[6]) if row[6] is not None else None,
            is_active=bool(row[7]) if row[7] is not None else True,
            image_url=str(row[8]) if row[8] else None,
        )
        for row in rows
    ]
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
                    p.image_url
                FROM public.pois p
                LEFT JOIN public.cities ci ON ci.city_id = p.city_id
                LEFT JOIN public.poi_categories c ON c.category_id = p.category_id
                WHERE p.poi_id = %s
                """ + lock_sql,
                (_database_uuid(connection, poi_id),),
            )
            before = cursor.fetchone()
            if not before:
                return None

            set_clauses: list[str] = []
            set_params: list[Any] = []
            diff_changes: dict[str, dict[str, Any]] = {}

            if "is_active" in updates and updates["is_active"] is not None:
                new_active = bool(updates["is_active"])
                old_active = bool(before[7]) if before[7] is not None else True
                set_clauses.append("is_active = %s")
                set_params.append(new_active)
                diff_changes["is_active"] = {"before": old_active, "after": new_active}

            if "estimated_cost" in updates and updates["estimated_cost"] is not None:
                new_cost = float(updates["estimated_cost"])
                old_cost = float(before[5]) if before[5] is not None else None
                set_clauses.append("estimated_cost = %s")
                set_params.append(new_cost)
                diff_changes["estimated_cost"] = {"before": old_cost, "after": new_cost}

            if "green_score" in updates and updates["green_score"] is not None:
                new_green = float(updates["green_score"])
                old_green = float(before[6]) if before[6] is not None else None
                set_clauses.append("green_score = %s")
                set_params.append(new_green)
                diff_changes["green_score"] = {"before": old_green, "after": new_green}

            if not set_clauses:
                return None

            cursor.execute(
                f"UPDATE public.pois SET {', '.join(set_clauses)} WHERE poi_id = %s",
                tuple(set_params + [_database_uuid(connection, poi_id)]),
            )

            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs (
                    audit_id, admin_user_id, action, target_table, target_id, changes_json
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    _database_uuid(connection, audit_id),
                    _database_uuid(connection, admin_user_id),
                    "UPDATE_POI",
                    "pois",
                    poi_id,
                    _audit_json_value(connection, diff_changes),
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
                    p.image_url
                FROM public.pois p
                LEFT JOIN public.cities ci ON ci.city_id = p.city_id
                LEFT JOIN public.poi_categories c ON c.category_id = p.category_id
                WHERE p.poi_id = %s
                """,
                (_database_uuid(connection, poi_id),),
            )
            after = cursor.fetchone() or before
            # Capture this update's response while its row lock is still held.
            connection.commit()

    poi_item = AdminPoiItem(
        poi_id=str(after[0]),
        name=str(after[1]),
        city=_normalize_city_display(after[2]),
        category=str(after[3]),
        address=str(after[4]) if after[4] is not None else None,
        estimated_cost=float(after[5]) if after[5] is not None else None,
        green_score=float(after[6]) if after[6] is not None else None,
        is_active=bool(after[7]) if after[7] is not None else True,
        image_url=str(after[8]) if after[8] else None,
    )
    return poi_item, audit_id


def list_admin_users(*, q: str | None, page: int, limit: int) -> tuple[list[AdminUserItem], int]:
    where_sql = ""
    params: list[Any] = []
    if q and q.strip():
        where_sql = "WHERE full_name ILIKE %s OR email ILIKE %s"
        like = f"%{q.strip()}%"
        params.extend((like, like))
    offset = (page - 1) * limit
    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM public.users {where_sql}", tuple(params))
            total = int((cursor.fetchone() or (0,))[0] or 0)
            cursor.execute(
                f"""
                SELECT user_id::text, full_name, email, role, status, created_at
                FROM public.users {where_sql}
                ORDER BY created_at DESC, email ASC
                LIMIT %s OFFSET %s
                """,
                tuple(params + [limit, offset]),
            )
            rows = cursor.fetchall()
    items = [
        AdminUserItem(
            user_id=str(row[0]),
            full_name=str(row[1] or ""),
            email=str(row[2]),
            role=str(row[3] or "USER"),
            status=str(row[4] or "ACTIVE"),
            created_at=_format_timestamp(row[5]),
        )
        for row in rows
    ]
    return items, total


def delete_admin_user_with_audit(
    *, target_user_id: str, admin_user_id: str
) -> tuple[bool, str | None]:
    """Permanently delete a regular account and record the action atomically."""
    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT email, role, avatar_path
                FROM public.users
                WHERE user_id = %s
                FOR UPDATE
                """,
                (_database_uuid(connection, target_user_id),),
            )
            row = cursor.fetchone()
            if row is None:
                return False, None

            email = str(row[0])
            role = str(row[1] or "USER").strip().upper()
            avatar_path = str(row[2]) if row[2] else None
            if target_user_id == admin_user_id or role == "ADMIN":
                raise AdminUserDeletionForbidden(
                    "Không thể xóa tài khoản Admin hoặc tài khoản đang đăng nhập."
                )

            cursor.execute("DELETE FROM public.email_otps WHERE email = %s", (email,))
            cursor.execute(
                "DELETE FROM public.users WHERE user_id = %s",
                (_database_uuid(connection, target_user_id),),
            )

            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs (
                    audit_id, admin_user_id, action, target_table, target_id, changes_json
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    _database_uuid(connection, audit_id),
                    _database_uuid(connection, admin_user_id),
                    "DELETE_USER",
                    "users",
                    target_user_id,
                    _audit_json_value(connection, {"deleted": True}),
                ),
            )
        connection.commit()
    return True, avatar_path


def get_admin_poi_options() -> tuple[list[AdminLookupOption], list[AdminLookupOption]]:
    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT city_id::text, name FROM public.cities ORDER BY name ASC")
            cities = [AdminLookupOption(id=str(row[0]), name=str(row[1])) for row in cursor.fetchall()]
            cursor.execute("SELECT category_id::text, name FROM public.poi_categories ORDER BY name ASC")
            categories = [AdminLookupOption(id=str(row[0]), name=str(row[1])) for row in cursor.fetchall()]
    return cities, categories


def _poi_detail_row(
    cursor: Any, poi_id: str, *, connection: Any, is_sqlite: bool, lock: bool = False
) -> Any:
    latitude = "p.latitude" if is_sqlite else "ST_Y(p.geom::geometry)"
    longitude = "p.longitude" if is_sqlite else "ST_X(p.geom::geometry)"
    lock_sql = "" if is_sqlite or not lock else " FOR UPDATE OF p"
    cursor.execute(
        f"""
        SELECT p.poi_id::text, p.name, p.city_id::text, p.category_id::text,
               COALESCE(ci.name, 'Da Nang'), COALESCE(c.name, 'Khác'),
               p.address, p.description, p.estimated_cost::float, p.green_score,
               COALESCE(p.is_active, TRUE), p.image_url, {latitude}, {longitude},
               p.average_visit_minutes
        FROM public.pois p
        LEFT JOIN public.cities ci ON ci.city_id = p.city_id
        LEFT JOIN public.poi_categories c ON c.category_id = p.category_id
        WHERE p.poi_id = %s
        """ + lock_sql,
        (_database_uuid(connection, poi_id),),
    )
    return cursor.fetchone()


def _to_poi_detail(row: Any) -> AdminPoiDetail:
    return AdminPoiDetail(
        poi_id=str(row[0]),
        name=str(row[1]),
        city_id=str(row[2]) if row[2] is not None else None,
        category_id=str(row[3]) if row[3] is not None else None,
        city=_normalize_city_display(row[4]),
        category=str(row[5]),
        address=str(row[6]) if row[6] is not None else None,
        description=str(row[7]) if row[7] is not None else None,
        estimated_cost=float(row[8]) if row[8] is not None else None,
        green_score=float(row[9]) if row[9] is not None else None,
        is_active=bool(row[10]) if row[10] is not None else True,
        image_url=str(row[11]) if row[11] else None,
        latitude=float(row[12]) if row[12] is not None else None,
        longitude=float(row[13]) if row[13] is not None else None,
        average_visit_minutes=int(row[14]),
    )


def get_admin_poi_detail(poi_id: str) -> AdminPoiDetail | None:
    with get_connection() as connection:
        with connection.cursor() as cursor:
            row = _poi_detail_row(
                cursor,
                poi_id,
                connection=connection,
                is_sqlite=isinstance(connection, postgres.SQLiteConnectionWrapper),
            )
    return _to_poi_detail(row) if row else None


def _ensure_poi_references(connection: Any, cursor: Any, updates: dict[str, Any]) -> None:
    for field, table, key in (
        ("city_id", "cities", "city_id"),
        ("category_id", "poi_categories", "category_id"),
    ):
        value = updates.get(field)
        if value is None:
            continue
        cursor.execute(
            f"SELECT 1 FROM public.{table} WHERE {key} = %s",
            (_database_uuid(connection, value),),
        )
        if not cursor.fetchone():
            raise AdminPoiReferenceError(f"Không tìm thấy dữ liệu tham chiếu {field}.")


def create_poi_with_audit(
    *, poi_id: str, admin_user_id: str, values: dict[str, Any]
) -> tuple[AdminPoiDetail, str]:
    with get_connection() as connection:
        with connection.cursor() as cursor:
            is_sqlite = isinstance(connection, postgres.SQLiteConnectionWrapper)
            if is_sqlite:
                cursor.execute("BEGIN IMMEDIATE")
            _ensure_poi_references(connection, cursor, values)
            fields = ["poi_id", "name", "city_id", "category_id", "address", "description",
                      "estimated_cost", "average_visit_minutes", "green_score", "image_url", "is_active"]
            params = [_database_uuid(connection, poi_id), values["name"],
                      _database_uuid(connection, values["city_id"]), _database_uuid(connection, values["category_id"]),
                      values.get("address"), values.get("description"), values.get("estimated_cost"),
                      values["average_visit_minutes"], values.get("green_score"), values.get("image_url"),
                      values.get("is_active", True)]
            if is_sqlite:
                fields.extend(("latitude", "longitude"))
                params.extend((values.get("latitude"), values.get("longitude")))
                placeholders = ", ".join(["%s"] * len(fields))
                cursor.execute(
                    f"INSERT INTO public.pois ({', '.join(fields)}) VALUES ({placeholders})",
                    tuple(params),
                )
            else:
                fields.append("geom")
                if values.get("latitude") is None:
                    placeholders = ", ".join(["%s"] * (len(fields) - 1) + ["NULL"])
                else:
                    params.extend((values["longitude"], values["latitude"]))
                    placeholders = ", ".join(
                        ["%s"] * (len(fields) - 1)
                        + ["ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography"]
                    )
                cursor.execute(
                    f"INSERT INTO public.pois ({', '.join(fields)}) VALUES ({placeholders})",
                    tuple(params),
                )
            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs
                    (audit_id, admin_user_id, action, target_table, target_id, changes_json)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (_database_uuid(connection, audit_id), _database_uuid(connection, admin_user_id), "CREATE_POI", "pois", str(poi_id),
                 _audit_json_value(connection, values)),
            )
            row = _poi_detail_row(cursor, poi_id, connection=connection, is_sqlite=is_sqlite)
            connection.commit()
    return _to_poi_detail(row), audit_id


def update_admin_poi_with_audit(
    *, poi_id: str, admin_user_id: str, updates: dict[str, Any], action: str = "UPDATE_POI"
) -> tuple[AdminPoiDetail, str] | None:
    allowed_fields = {
        "name", "city_id", "category_id", "address", "description", "estimated_cost",
        "average_visit_minutes", "green_score", "image_url", "is_active", "latitude", "longitude",
    }
    updates = {key: value for key, value in updates.items() if key in allowed_fields}
    with get_connection() as connection:
        with connection.cursor() as cursor:
            is_sqlite = isinstance(connection, postgres.SQLiteConnectionWrapper)
            if is_sqlite:
                cursor.execute("BEGIN IMMEDIATE")
            before = _poi_detail_row(cursor, poi_id, connection=connection, is_sqlite=is_sqlite, lock=True)
            if not before:
                return None
            _ensure_poi_references(connection, cursor, updates)
            set_clauses: list[str] = []
            params: list[Any] = []
            for field in ("name", "city_id", "category_id", "address", "description",
                          "estimated_cost", "average_visit_minutes", "green_score", "image_url", "is_active"):
                if field in updates:
                    set_clauses.append(f"{field} = %s")
                    params.append(
                        _database_uuid(connection, updates[field])
                        if field in {"city_id", "category_id"}
                        else updates[field]
                    )
            if "latitude" in updates and "longitude" in updates:
                if is_sqlite:
                    set_clauses.extend(("latitude = %s", "longitude = %s"))
                    params.extend((updates["latitude"], updates["longitude"]))
                elif updates["latitude"] is None:
                    set_clauses.append("geom = NULL")
                else:
                    set_clauses.append("geom = ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography")
                    params.extend((updates["longitude"], updates["latitude"]))
            if not set_clauses:
                return _to_poi_detail(before), ""
            cursor.execute(
                f"UPDATE public.pois SET {', '.join(set_clauses)} WHERE poi_id = %s",
                tuple(params + [_database_uuid(connection, poi_id)]),
            )
            after = _poi_detail_row(cursor, poi_id, connection=connection, is_sqlite=is_sqlite)
            after_detail = _to_poi_detail(after)
            before_detail = _to_poi_detail(before)
            changes = {
                key: {"before": getattr(before_detail, key), "after": getattr(after_detail, key)}
                for key in updates
                if getattr(before_detail, key) != getattr(after_detail, key)
            }
            audit_id = str(uuid.uuid4())
            cursor.execute(
                """
                INSERT INTO public.admin_audit_logs
                    (audit_id, admin_user_id, action, target_table, target_id, changes_json)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (_database_uuid(connection, audit_id), _database_uuid(connection, admin_user_id), action, "pois", poi_id,
                 _audit_json_value(connection, changes)),
            )
            connection.commit()
    return after_detail, audit_id
