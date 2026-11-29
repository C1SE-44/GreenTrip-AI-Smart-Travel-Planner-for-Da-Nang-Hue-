import csv
import logging
from pathlib import Path
from typing import Any

from app.config import get_settings
from app.db.postgres import SQLiteConnectionWrapper, get_connection
from app.trips.itinerary_repository import _ensure_local_tables, _next_updated_at

logger = logging.getLogger(__name__)

_PROJECT_ROOT = Path(__file__).resolve().parents[3]
_CSV_PATH = _PROJECT_ROOT / "data" / "processed" / "pois.csv"

_CACHED_CSV_POIS: dict[str, dict[str, Any]] | None = None


def _load_csv_poi_lookup() -> dict[str, dict[str, Any]]:
    global _CACHED_CSV_POIS
    if _CACHED_CSV_POIS is not None:
        return _CACHED_CSV_POIS

    lookup: dict[str, dict[str, Any]] = {}
    if not _CSV_PATH.exists():
        logger.warning("POIs CSV not found at %s", _CSV_PATH)
        return lookup

    try:
        with open(_CSV_PATH, encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                osm_id = (row.get("osm_id") or "").strip()
                name = (row.get("name") or "").strip()
                lat_raw = row.get("latitude")
                lng_raw = row.get("longitude")

                try:
                    lat = float(lat_raw) if lat_raw else None
                except (ValueError, TypeError):
                    lat = None

                try:
                    lng = float(lng_raw) if lng_raw else None
                except (ValueError, TypeError):
                    lng = None

                poi_data = {
                    "poi_id": osm_id,
                    "name": name,
                    "latitude": lat,
                    "longitude": lng,
                    "city": row.get("city_name") or "",
                    "category": row.get("category_name") or "",
                }

                if osm_id:
                    lookup[osm_id] = poi_data
                if name:
                    lookup[name.lower()] = poi_data

        _CACHED_CSV_POIS = lookup
    except Exception as exc:
        logger.error("Error reading POIs CSV: %s", exc)

    return _CACHED_CSV_POIS or {}


def ensure_itinerary_tables():
    """Bootstrap SQLite fallback itinerary tables; PostgreSQL schema is managed by migrations."""
    try:
        with get_connection() as conn:
            if not isinstance(conn, SQLiteConnectionWrapper):
                return
            with conn.cursor() as cursor:
                _ensure_local_tables(conn, cursor)
            conn.commit()
    except Exception as exc:
        logger.warning("Could not bootstrap local SQLite itinerary tables: %s", exc)


def _is_postgres_conn(conn) -> bool:
    name = conn.__class__.__name__.lower()
    module = conn.__class__.__module__.lower()
    if "sqlite" in name or "sqlite" in module:
        return False
    return True


def _insert_itinerary(cursor, _conn, itinerary_id: str, title: str, destination: str, total_days: int, status: str = "PUBLISHED") -> None:
    cursor.execute(
        """
        INSERT INTO itineraries (itinerary_id, trip_id, user_id, title, destination, total_days, days_count, status)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (itinerary_id, itinerary_id, "demo-user", title, destination, total_days, total_days, status),
    )


def _insert_itinerary_day(cursor, _conn, itinerary_day_id: str, itinerary_id: str, day_number: int, theme: str = "", focus_city: str = "") -> None:
    cursor.execute(
        """
        INSERT INTO itinerary_days (itinerary_day_id, day_id, itinerary_id, trip_id, day_number, title, theme, focus_city)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (itinerary_day_id, itinerary_day_id, itinerary_id, itinerary_id, day_number, theme, theme, focus_city),
    )


def _insert_itinerary_stop(cursor, _conn, itinerary_stop_id: str, itinerary_day_id: str, poi_id: str, sequence_no: int, time_slot: str = "", notes: str = "") -> None:
    stop_title = notes or poi_id
    cursor.execute(
        """
        INSERT INTO itinerary_stops (
            itinerary_stop_id, stop_id, itinerary_day_id, day_id, poi_id, title,
            sequence_no, sequence, time_slot, start_time, notes, comment
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            itinerary_stop_id, itinerary_stop_id, itinerary_day_id, itinerary_day_id, poi_id, stop_title,
            sequence_no, sequence_no, time_slot, time_slot or None, notes, notes or None,
        ),
    )


def _check_itinerary_exists(cursor, _conn, itin_id: str) -> bool:
    cursor.execute("SELECT COALESCE(itinerary_id, trip_id) FROM itineraries WHERE itinerary_id = %s OR trip_id = %s", (itin_id, itin_id))
    return cursor.fetchone() is not None


# Seed initial demo / sample itineraries if not present
def seed_sample_itineraries() -> None:
    settings = get_settings()
    if str(settings.APP_ENV).strip().lower() != "development":
        raise RuntimeError("Sample itinerary seeding is available only in development.")
    if settings.DATABASE_URL.strip():
        raise RuntimeError("Sample itinerary seeding refuses a configured PostgreSQL database.")
    if not settings.SQLITE_FALLBACK_ENABLED:
        raise RuntimeError("Set SQLITE_FALLBACK_ENABLED=true to explicitly enable local SQLite.")

    ensure_itinerary_tables()
    sample_id = "sample-danang-hue-3d"

    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            if not _check_itinerary_exists(cursor, conn, sample_id):
                # Insert sample itinerary (3 days)
                _insert_itinerary(cursor, conn, sample_id, "Hành trình Xanh Đà Nẵng - Huế 3 Ngày", "Đà Nẵng & Huế", 3, "PUBLISHED")

                # Day 1: Da Nang (3 stops)
                day1_id = f"{sample_id}-day-1"
                _insert_itinerary_day(cursor, conn, day1_id, sample_id, 1, "Biểu tượng & Ẩm thực sông Hàn", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{day1_id}-s1", day1_id, "poi_cau_rong", 1, "08:30", "Ngắm Cầu Rồng")
                _insert_itinerary_stop(cursor, conn, f"{day1_id}-s2", day1_id, "poi_cho_han", 2, "11:00", "Khám phá ẩm thực Chợ Hàn")
                _insert_itinerary_stop(cursor, conn, f"{day1_id}-s3", day1_id, "poi_linh_ung", 3, "14:30", "Bán đảo Sơn Trà & Chùa Linh Ứng")

                # Day 2: Hue (2 stops)
                day2_id = f"{sample_id}-day-2"
                _insert_itinerary_day(cursor, conn, day2_id, sample_id, 2, "Di sản ngàn năm Cố đô Huế", "Huế")
                _insert_itinerary_stop(cursor, conn, f"{day2_id}-s1", day2_id, "poi_dai_noi", 1, "08:00", "Đại Nội Huế")
                _insert_itinerary_stop(cursor, conn, f"{day2_id}-s2", day2_id, "poi_thien_mu", 2, "11:00", "Chùa Thiên Mụ")

                # Day 3: Single stop (1 stop test case)
                day3_id = f"{sample_id}-day-3"
                _insert_itinerary_day(cursor, conn, day3_id, sample_id, 3, "Nghỉ dưỡng biển Mỹ Khê", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{day3_id}-s1", day3_id, "poi_my_khe", 1, "09:00", "Tắm biển Mỹ Khê")

            # Itinerary with empty day (0 stops test case)
            empty_id = "sample-empty-day-itin"
            if not _check_itinerary_exists(cursor, conn, empty_id):
                _insert_itinerary(cursor, conn, empty_id, "Hành trình thử nghiệm ngày trống", "Đà Nẵng", 1, "DRAFT")
                _insert_itinerary_day(cursor, conn, f"{empty_id}-day-1", empty_id, 1, "Ngày tự do", "Đà Nẵng")

            # ─── Multi-day Itinerary: 1 Day ───
            itin_1d = "sample-danang-1d"
            if not _check_itinerary_exists(cursor, conn, itin_1d):
                _insert_itinerary(cursor, conn, itin_1d, "Khám phá Đà Nẵng 1 Ngày", "Đà Nẵng", 1, "PUBLISHED")
                _insert_itinerary_day(cursor, conn, f"{itin_1d}-day-1", itin_1d, 1, "Dạo quanh thành phố", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{itin_1d}-d1-s1", f"{itin_1d}-day-1", "poi_cau_rong", 1, "09:00", "Cầu Rồng")
                _insert_itinerary_stop(cursor, conn, f"{itin_1d}-d1-s2", f"{itin_1d}-day-1", "poi_my_khe", 2, "15:00", "Biển Mỹ Khê")

            # ─── Multi-day Itinerary: 2 Days ───
            itin_2d = "sample-danang-2d"
            if not _check_itinerary_exists(cursor, conn, itin_2d):
                _insert_itinerary(cursor, conn, itin_2d, "Hành trình Đà Nẵng 2 Ngày", "Đà Nẵng", 2, "PUBLISHED")
                _insert_itinerary_day(cursor, conn, f"{itin_2d}-day-1", itin_2d, 1, "Sông Hàn & Phố xá", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{itin_2d}-d1-s1", f"{itin_2d}-day-1", "poi_cau_rong", 1, "08:30", "Cầu Rồng")
                _insert_itinerary_stop(cursor, conn, f"{itin_2d}-d1-s2", f"{itin_2d}-day-1", "poi_cho_han", 2, "11:00", "Chợ Hàn")
                _insert_itinerary_day(cursor, conn, f"{itin_2d}-day-2", itin_2d, 2, "Biển xanh non nước", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{itin_2d}-d2-s1", f"{itin_2d}-day-2", "poi_ngu_hanh_son", 1, "08:30", "Ngũ Hành Sơn")
                _insert_itinerary_stop(cursor, conn, f"{itin_2d}-d2-s2", f"{itin_2d}-day-2", "poi_my_khe", 2, "15:00", "Mỹ Khê")

            # ─── Multi-day Itinerary: 5 Days ───
            itin_5d = "sample-danang-hue-5d"
            if not _check_itinerary_exists(cursor, conn, itin_5d):
                _insert_itinerary(cursor, conn, itin_5d, "Đà Nẵng - Huế Trọn Vẹn 5 Ngày", "Đà Nẵng & Huế", 5, "PUBLISHED")
                # Day 1: 3 stops
                _insert_itinerary_day(cursor, conn, f"{itin_5d}-d1", itin_5d, 1, "Khám phá Sơn Trà", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d1-s1", f"{itin_5d}-d1", "poi_cau_rong", 1, "08:30", "Cầu Rồng")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d1-s2", f"{itin_5d}-d1", "poi_cho_han", 2, "11:00", "Chợ Hàn")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d1-s3", f"{itin_5d}-d1", "poi_linh_ung", 3, "15:00", "Chùa Linh Ứng")
                # Day 2: 2 stops
                _insert_itinerary_day(cursor, conn, f"{itin_5d}-d2", itin_5d, 2, "Danh thắng non nước", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d2-s1", f"{itin_5d}-d2", "poi_ngu_hanh_son", 1, "09:00", "Ngũ Hành Sơn")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d2-s2", f"{itin_5d}-d2", "poi_my_khe", 2, "15:30", "Biển Mỹ Khê")
                # Day 3: 1 stop
                _insert_itinerary_day(cursor, conn, f"{itin_5d}-d3", itin_5d, 3, "Đỉnh Bà Nà sương mù", "Đà Nẵng")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d3-s1", f"{itin_5d}-d3", "poi_ba_na", 1, "08:00", "Bà Nà Hills")
                # Day 4: 3 stops
                _insert_itinerary_day(cursor, conn, f"{itin_5d}-d4", itin_5d, 4, "Cố đô trầm mặc", "Huế")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d4-s1", f"{itin_5d}-d4", "poi_dai_noi", 1, "08:00", "Đại Nội Huế")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d4-s2", f"{itin_5d}-d4", "poi_thien_mu", 2, "11:00", "Chùa Thiên Mụ")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d4-s3", f"{itin_5d}-d4", "poi_dong_ba", 3, "15:00", "Chợ Đông Ba")
                # Day 5: 2 stops
                _insert_itinerary_day(cursor, conn, f"{itin_5d}-d5", itin_5d, 5, "Lăng tẩm hoàng gia", "Huế")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d5-s1", f"{itin_5d}-d5", "poi_khai_dinh", 1, "09:00", "Lăng Khải Định")
                _insert_itinerary_stop(cursor, conn, f"{itin_5d}-d5-s2", f"{itin_5d}-d5", "poi_tu_duc", 2, "14:00", "Lăng Tự Đức")

            # ─── Multi-day Itinerary: 7 Days (N-day test case) ───
            itin_7d = "sample-central-vietnam-7d"
            if not _check_itinerary_exists(cursor, conn, itin_7d):
                _insert_itinerary(cursor, conn, itin_7d, "Miền Trung Huyền Diệu 7 Ngày", "Đà Nẵng & Huế", 7, "PUBLISHED")
                for d_num in range(1, 8):
                    _insert_itinerary_day(cursor, conn, f"{itin_7d}-d{d_num}", itin_7d, d_num, f"Hành trình Ngày {d_num}", "Đà Nẵng" if d_num <= 3 else "Huế")
                    _insert_itinerary_stop(cursor, conn, f"{itin_7d}-d{d_num}-s1", f"{itin_7d}-d{d_num}", "poi_cau_rong" if d_num % 2 == 1 else "poi_dai_noi", 1, "09:00", f"Điểm 1 Ngày {d_num}")
                    _insert_itinerary_stop(cursor, conn, f"{itin_7d}-d{d_num}-s2", f"{itin_7d}-d{d_num}", "poi_my_khe" if d_num % 2 == 1 else "poi_thien_mu", 2, "14:00", f"Điểm 2 Ngày {d_num}")
            else:
                # Đảm bảo đủ 7 ngày kể cả khi CSDL từ xa (Supabase) đã được seed từ phiên bản cũ ít ngày hơn
                if _is_postgres_conn(conn):
                    cursor.execute("UPDATE itineraries SET total_days = 7 WHERE (itinerary_id = %s OR trip_id = %s) AND total_days < 7", (itin_7d, itin_7d))
                else:
                    cursor.execute("UPDATE itineraries SET total_days = 7 WHERE itinerary_id = ? AND total_days < 7", (itin_7d,))
                for d_num in range(1, 8):
                    day_id = f"{itin_7d}-d{d_num}"
                    if _is_postgres_conn(conn):
                        cursor.execute("SELECT itinerary_day_id FROM itinerary_days WHERE (itinerary_id = %s OR trip_id = %s) AND day_number = %s", (itin_7d, itin_7d, d_num))
                    else:
                        cursor.execute("SELECT itinerary_day_id FROM itinerary_days WHERE itinerary_id = ? AND day_number = ?", (itin_7d, d_num))
                    if not cursor.fetchone():
                        _insert_itinerary_day(cursor, conn, day_id, itin_7d, d_num, f"Hành trình Ngày {d_num}", "Đà Nẵng" if d_num <= 3 else "Huế")
                        _insert_itinerary_stop(cursor, conn, f"{day_id}-s1", day_id, "poi_cau_rong" if d_num % 2 == 1 else "poi_dai_noi", 1, "09:00", f"Điểm 1 Ngày {d_num}")
                        _insert_itinerary_stop(cursor, conn, f"{day_id}-s2", day_id, "poi_my_khe" if d_num % 2 == 1 else "poi_thien_mu", 2, "14:00", f"Điểm 2 Ngày {d_num}")

            conn.commit()
    except Exception as exc:
        logger.warning("Could not seed sample itineraries: %s", exc)


# Well-known fallback coordinates for standard named landmarks
LANDMARK_COORDINATES: dict[str, dict[str, Any]] = {
    "poi_cau_rong": {"name": "Cầu Rồng Đà Nẵng", "latitude": 16.0611, "longitude": 108.2270},
    "poi_cho_han": {"name": "Chợ Hàn Đà Nẵng", "latitude": 16.0678, "longitude": 108.2208},
    "poi_linh_ung": {"name": "Chùa Linh Ứng Bãi Bụt", "latitude": 16.1005, "longitude": 108.2778},
    "poi_dai_noi": {"name": "Đại Nội Huế (Hoàng Thành)", "latitude": 16.4699, "longitude": 107.5779},
    "poi_thien_mu": {"name": "Chùa Thiên Mụ Huế", "latitude": 16.4533, "longitude": 107.5451},
    "poi_khai_dinh": {"name": "Lăng Khải Định (Ứng Lăng)", "latitude": 16.3989, "longitude": 107.5904},
    "poi_my_khe": {"name": "Bãi biển Mỹ Khê", "latitude": 16.0592, "longitude": 108.2435},
    "poi_ngu_hanh_son": {"name": "Danh thắng Ngũ Hành Sơn", "latitude": 16.0044, "longitude": 108.2635},
    "poi_ba_na": {"name": "Khu du lịch Bà Nà Hills", "latitude": 15.9988, "longitude": 107.9960},
    "poi_dong_ba": {"name": "Chợ Đông Ba Huế", "latitude": 16.4719, "longitude": 107.5878},
    "poi_tu_duc": {"name": "Lăng Tự Đức (Khiêm Lăng)", "latitude": 16.4331, "longitude": 107.5658},
}


def get_poi_by_id(poi_id: str) -> dict[str, Any] | None:
    """Retrieve POI name, latitude, and longitude by POI ID or name."""
    clean_id = str(poi_id).strip()

    # 1. Check landmark coordinates cache
    if clean_id in LANDMARK_COORDINATES:
        return {
            "poi_id": clean_id,
            "name": LANDMARK_COORDINATES[clean_id]["name"],
            "latitude": LANDMARK_COORDINATES[clean_id]["latitude"],
            "longitude": LANDMARK_COORDINATES[clean_id]["longitude"],
        }

    # 2. Try querying the database pois table
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            if _is_postgres_conn(conn):
                cursor.execute(
                    """
                    SELECT name, ST_Y(geom::geometry), ST_X(geom::geometry)
                    FROM public.pois
                    WHERE poi_id::text = %s OR LOWER(name) = LOWER(%s)
                    LIMIT 1
                    """,
                    (clean_id, clean_id),
                )
            else:
                cursor.execute(
                    """
                    SELECT name, latitude, longitude
                    FROM pois
                    WHERE poi_id = %s OR LOWER(name) = LOWER(%s)
                    LIMIT 1
                    """,
                    (clean_id, clean_id),
                )
            row = cursor.fetchone()
            if row and row[0]:
                lat = float(row[1]) if row[1] is not None else None
                lng = float(row[2]) if row[2] is not None else None
                return {
                    "poi_id": clean_id,
                    "name": row[0],
                    "latitude": lat,
                    "longitude": lng,
                }
    except Exception as exc:
        logger.debug("POI DB lookup failed for %s: %s", clean_id, exc)

    # 3. Fallback to CSV cache
    csv_lookup = _load_csv_poi_lookup()
    if clean_id in csv_lookup:
        return csv_lookup[clean_id]
    if clean_id.lower() in csv_lookup:
        return csv_lookup[clean_id.lower()]

    return None


def get_itinerary_owner(itinerary_id: str) -> tuple[bool, str | None]:
    """Return (exists, owner_user_id) for an itinerary without auto-provisioning missing rows."""
    ensure_itinerary_tables()
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT user_id
                FROM itineraries
                WHERE itinerary_id = %s OR trip_id = %s
                LIMIT 1
                """,
                (str(itinerary_id), str(itinerary_id)),
            )
            row = cursor.fetchone()
            if not row:
                return False, None
            return True, (str(row[0]) if row[0] else None)
    except Exception as exc:
        logger.error("Error fetching itinerary owner for %s: %s", itinerary_id, exc)
        return False, None


def get_itinerary(itinerary_id: str) -> dict[str, Any] | None:
    """Retrieve itinerary record by itinerary_id."""
    ensure_itinerary_tables()
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT COALESCE(itinerary_id, trip_id), title, destination, COALESCE(total_days, days_count, 1), status, user_id
                FROM itineraries
                WHERE itinerary_id = %s OR trip_id = %s
                LIMIT 1
                """,
                (str(itinerary_id), str(itinerary_id)),
            )
            row = cursor.fetchone()
            if row:
                return {
                    "itinerary_id": str(row[0]),
                    "title": row[1],
                    "destination": row[2],
                    "total_days": int(row[3] or 1),
                    "status": row[4],
                    "user_id": str(row[5]) if row[5] else None,
                }
    except Exception as exc:
        logger.error("Error fetching itinerary %s: %s", itinerary_id, exc)

    return None


def get_itinerary_day(itinerary_id: str, day_number: int, _is_retry: bool = False) -> dict[str, Any] | None:
    """Retrieve day record for an itinerary."""
    ensure_itinerary_tables()
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            try:
                cursor.execute(
                    """
                    SELECT COALESCE(itinerary_day_id, day_id), COALESCE(itinerary_id, trip_id), day_number, theme, focus_city, custom_segment_modes
                    FROM itinerary_days
                    WHERE (itinerary_id = %s OR trip_id = %s) AND day_number = %s
                    LIMIT 1
                    """,
                    (str(itinerary_id), str(itinerary_id), int(day_number)),
                )
                row = cursor.fetchone()
                if row:
                    return {
                        "itinerary_day_id": str(row[0]),
                        "itinerary_id": str(row[1]),
                        "day_number": int(row[2]),
                        "theme": row[3],
                        "focus_city": row[4],
                        "custom_segment_modes": row[5] if len(row) > 5 else None,
                    }
            except Exception:
                # Fallback nếu cột custom_segment_modes chưa có trong DB hiện tại
                if hasattr(conn, "rollback"):
                    conn.rollback()
                cursor.execute(
                    """
                    SELECT COALESCE(itinerary_day_id, day_id), COALESCE(itinerary_id, trip_id), day_number, theme, focus_city
                    FROM itinerary_days
                    WHERE (itinerary_id = %s OR trip_id = %s) AND day_number = %s
                    LIMIT 1
                    """,
                    (str(itinerary_id), str(itinerary_id), int(day_number)),
                )
                row = cursor.fetchone()
                if row:
                    return {
                        "itinerary_day_id": str(row[0]),
                        "itinerary_id": str(row[1]),
                        "day_number": int(row[2]),
                        "theme": row[3],
                        "focus_city": row[4],
                        "custom_segment_modes": None,
                    }
    except Exception as exc:
        logger.error("Error fetching day %s for itinerary %s: %s", day_number, itinerary_id, exc)

    return None


class TransportStateConflict(Exception):
    """The itinerary changed while its route was being calculated."""


class TransportOwnershipError(Exception):
    """The itinerary is no longer owned by the caller."""


def _read_transport_day_state(cursor: Any, itinerary_id: str, day_number: int,
                              user_id: str, *, lock: bool = False) -> dict[str, Any]:
    suffix = " FOR UPDATE" if lock else ""
    cursor.execute(
        "SELECT user_id, updated_at FROM itineraries WHERE itinerary_id = %s OR trip_id = %s" + suffix,
        (itinerary_id, itinerary_id),
    )
    parent = cursor.fetchone()
    if not parent:
        raise TransportStateConflict("Chuyến đi không còn tồn tại. Vui lòng tải lại.")
    if str(parent[0]) != str(user_id):
        raise TransportOwnershipError("Bạn không có quyền chỉnh sửa lịch trình này.")
    cursor.execute(
        "SELECT COALESCE(itinerary_day_id, day_id), custom_segment_modes FROM itinerary_days "
        "WHERE (itinerary_id = %s OR trip_id = %s) AND day_number = %s" + suffix,
        (itinerary_id, itinerary_id, day_number),
    )
    day = cursor.fetchone()
    if not day:
        raise TransportStateConflict("Ngày không còn tồn tại. Vui lòng tải lại lịch trình.")
    cursor.execute(
        "SELECT COALESCE(itinerary_stop_id, stop_id), poi_id, COALESCE(sequence_no, sequence, 1) "
        "FROM itinerary_stops WHERE itinerary_day_id = %s OR day_id = %s "
        "ORDER BY COALESCE(sequence_no, sequence, 1) ASC",
        (str(day[0]), str(day[0])),
    )
    return {"version": parent[1], "day_id": str(day[0]), "modes": day[1],
            "stops": [tuple(row) for row in cursor.fetchall()]}


def get_transport_day_state(itinerary_id: str, day_number: int, user_id: str) -> dict[str, Any]:
    ensure_itinerary_tables()
    with get_connection() as conn:
        return _read_transport_day_state(conn.cursor(), itinerary_id, day_number, user_id)


def save_itinerary_day_custom_segment_modes(
    itinerary_id: str,
    day_number: int,
    custom_modes: dict[int, str],
    *,
    user_id: str,
    expected_state: dict[str, Any],
) -> bool:
    """Revalidate under a short lock; no routing/network work inside this transaction."""
    import json

    with get_connection() as conn:
        try:
            cursor = conn.cursor()
            if isinstance(conn, SQLiteConnectionWrapper):
                cursor.execute("BEGIN IMMEDIATE")
            current = _read_transport_day_state(cursor, itinerary_id, day_number, user_id, lock=True)
            if current != expected_state:
                raise TransportStateConflict("Lịch trình hoặc phương tiện đã thay đổi. Vui lòng tải lại rồi chọn lại.")
            raw = current["modes"]
            existing = json.loads(raw) if isinstance(raw, str) and raw else (raw or {})
            existing.update({str(index): mode for index, mode in custom_modes.items()})
            cursor.execute(
                "UPDATE itinerary_days SET custom_segment_modes = %s "
                "WHERE (itinerary_id = %s OR trip_id = %s) AND day_number = %s "
                "RETURNING COALESCE(itinerary_day_id, day_id)",
                (json.dumps(existing), itinerary_id, itinerary_id, day_number),
            )
            if cursor.fetchone() is None:
                raise TransportStateConflict("Ngày đã thay đổi. Vui lòng tải lại lịch trình.")
            cursor.execute(
                "UPDATE itineraries SET updated_at = %s WHERE itinerary_id = %s OR trip_id = %s",
                (_next_updated_at(current["version"], is_sqlite=isinstance(conn, SQLiteConnectionWrapper)),
                 itinerary_id, itinerary_id),
            )
            conn.commit()
            return True
        except Exception:
            conn.rollback()
            raise


def get_itinerary_day_stops(itinerary_day_id: str) -> list[dict[str, Any]]:
    """Retrieve stops assigned to an itinerary day, ordered by sequence_no."""
    ensure_itinerary_tables()
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT COALESCE(itinerary_stop_id, stop_id), poi_id, COALESCE(sequence_no, sequence, 1), COALESCE(time_slot, start_time)
                FROM itinerary_stops
                WHERE itinerary_day_id = %s OR day_id = %s
                ORDER BY COALESCE(sequence_no, sequence, 1) ASC
                """,
                (str(itinerary_day_id), str(itinerary_day_id)),
            )
            rows = cursor.fetchall()
            return [
                {
                    "itinerary_stop_id": str(r[0]),
                    "poi_id": str(r[1]),
                    "sequence_no": int(r[2]),
                    "time_slot": r[3],
                }
                for r in rows
            ]
    except Exception as exc:
        logger.error("Error fetching stops for day %s: %s", itinerary_day_id, exc)
        return []


def ensure_user_trip_itinerary(trip_id: str, max_days: int = 4) -> dict[str, Any]:
    """Tự động khởi tạo dữ liệu lộ trình các ngày cho chuyến đi do người dùng tạo."""
    ensure_itinerary_tables()
    safe_days = max(1, min(max_days, 10))

    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT COALESCE(itinerary_id, trip_id), title, destination, COALESCE(total_days, days_count), status "
                "FROM itineraries WHERE itinerary_id = %s OR trip_id = %s",
                (trip_id, trip_id),
            )
            row = cursor.fetchone()
            if row:
                return {
                    "itinerary_id": str(row[0]),
                    "title": row[1] or "Chuyến đi Đà Nẵng & Huế",
                    "destination": row[2] or "Đà Nẵng & Huế",
                    "total_days": int(row[3] or safe_days),
                    "status": row[4] or "DRAFT",
                }

            # Tạo mới
            _insert_itinerary(cursor, conn, trip_id, "Chuyến đi Đà Nẵng & Huế", "Đà Nẵng & Huế", safe_days, "DRAFT")

            # Khởi tạo stops theo ngày
            day_templates = [
                # Day 1: Biểu tượng Đà Nẵng
                {"theme": "Biểu tượng & Ẩm thực sông Hàn", "city": "Đà Nẵng", "stops": [("poi_cau_rong", "08:30", "Ngắm Cầu Rồng"), ("poi_cho_han", "11:00", "Ẩm thực Chợ Hàn"), ("poi_linh_ung", "14:30", "Chùa Linh Ứng Bãi Bụt")]},
                # Day 2: Danh thắng & Biển
                {"theme": "Danh thắng non nước & Biển xanh", "city": "Đà Nẵng", "stops": [("poi_ngu_hanh_son", "09:00", "Ngũ Hành Sơn"), ("poi_my_khe", "15:00", "Biển Mỹ Khê")]},
                # Day 3: Đỉnh Bà Nà
                {"theme": "Đỉnh Bà Nà sương mù", "city": "Đà Nẵng", "stops": [("poi_ba_na", "08:30", "Bà Nà Hills & Cầu Vàng")]},
                # Day 4: Cố đô Huế
                {"theme": "Cố đô trầm mặc", "city": "Huế", "stops": [("poi_dai_noi", "08:30", "Đại Nội Huế"), ("poi_thien_mu", "11:30", "Chùa Thiên Mụ"), ("poi_dong_ba", "15:00", "Chợ Đông Ba")]},
                # Day 5: Lăng tẩm hoàng gia
                {"theme": "Lăng tẩm hoàng gia", "city": "Huế", "stops": [("poi_khai_dinh", "09:00", "Lăng Khải Định"), ("poi_tu_duc", "14:00", "Lăng Tự Đức")]},
            ]

            for d_num in range(1, safe_days + 1):
                t_idx = (d_num - 1) % len(day_templates)
                template = day_templates[t_idx]
                day_id = f"{trip_id}-d{d_num}"
                _insert_itinerary_day(cursor, conn, day_id, trip_id, d_num, f"{template['theme']} (Ngày {d_num})", template["city"])
                for s_idx, (p_id, t_slot, note) in enumerate(template["stops"], start=1):
                    _insert_itinerary_stop(cursor, conn, f"{day_id}-s{s_idx}", day_id, p_id, s_idx, t_slot, note)

            conn.commit()
            return {
                "itinerary_id": trip_id,
                "title": "Chuyến đi Đà Nẵng & Huế",
                "destination": "Đà Nẵng & Huế",
                "total_days": safe_days,
                "status": "DRAFT",
            }
    except Exception as exc:
        logger.error("Error creating user trip itinerary %s: %s", trip_id, exc)
        return {
            "itinerary_id": trip_id,
            "title": "Chuyến đi Đà Nẵng & Huế",
            "destination": "Đà Nẵng & Huế",
            "total_days": safe_days,
            "status": "DRAFT",
        }
