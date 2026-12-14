import logging
import os
import re
import sqlite3
import tempfile
import time
from pathlib import Path
from typing import Any
from uuid import UUID

from psycopg import Connection, connect
from psycopg.errors import UniqueViolation

from app.config import get_settings

logger = logging.getLogger(__name__)

# Đường dẫn tệp SQLite cục bộ khi không có PostgreSQL / Docker
_PROJECT_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_SQLITE_DB_PATH = _PROJECT_ROOT / "data" / "greentrip_local.db"
_SQLITE_DB_PATH = _DEFAULT_SQLITE_DB_PATH


def _adapt_sqlite_param(value: Any) -> Any:
    """Convert Python UUID bind values to canonical strings for sqlite3."""
    if isinstance(value, UUID):
        return str(value)
    return value


def _sqlite_custom_like(pattern: Any, string: Any) -> bool:
    if string is None or pattern is None:
        return False
    parts = []
    for segment in str(pattern).split("%"):
        subparts = [re.escape(s) for s in segment.split("_")]
        parts.append(".".join(subparts))
    regex_str = ".*".join(parts)
    try:
        return bool(re.search(f"^{regex_str}$", str(string), re.IGNORECASE | re.DOTALL))
    except Exception:
        return False


class SQLiteCursorWrapper:
    """Adapter bọc cursor của SQLite để tương thích hoàn toàn với các truy vấn psycopg."""

    def __init__(self, cursor: sqlite3.Cursor):
        self._cursor = cursor

    def execute(self, query: str, params: Any = None) -> "SQLiteCursorWrapper":
        # 1. Bỏ tiền tố schema public.
        clean_query = re.sub(r"\bpublic\.", "", query, flags=re.IGNORECASE)
        # 1b. Bỏ typecast postgres như ::text, ::jsonb, ::geometry
        clean_query = re.sub(r"::\w+", "", clean_query)
        # 1c. Chuyển đổi ILIKE của PostgreSQL sang LIKE của SQLite
        clean_query = re.sub(r"\bILIKE\b", "LIKE", clean_query, flags=re.IGNORECASE)
        # 1d. Chuyển đổi (SELECT ... LIMIT N) UNION ALL sang SELECT * FROM (SELECT ... LIMIT N) cho SQLite
        clean_query = re.sub(r"\(\s*(SELECT[\s\S]*?LIMIT\s+\d+)\s*\)", r"SELECT * FROM (\1)", clean_query, flags=re.IGNORECASE)
        # 1e. Chuyển đổi jsonb extraction ->> sang json_extract cho SQLite
        clean_query = re.sub(r"(\w+)\.ai_metadata->>'(\w+)'", r"json_extract(\1.ai_metadata, '$.\2')", clean_query)
        # 1f. Chuẩn hóa giá trị boolean nếu có (chỉ thay keyword đứng độc lập ngoài chuỗi SQL)
        # ponytail: preserve SQL single-quoted literals and column names containing TRUE/FALSE
        clean_query = re.sub(
            r"('(?:''|[^'])*')|\b(TRUE|FALSE)\b",
            lambda match: (
                match.group(1)
                if match.group(1) is not None
                else ("1" if match.group(2).upper() == "TRUE" else "0")
            ),
            clean_query,
            flags=re.IGNORECASE,
        )
        # 1g. SQLite không hỗ trợ IF NOT EXISTS trong ALTER TABLE ADD COLUMN
        clean_query = re.sub(r"\bADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\b", "ADD COLUMN", clean_query, flags=re.IGNORECASE)
        # 1h. Bỏ FOR UPDATE và chuyển NOW() sang CURRENT_TIMESTAMP ở ngoài chuỗi SQL
        clean_query = re.sub(
            r"('(?:''|[^'])*')|\bFOR\s+UPDATE\b",
            lambda match: match.group(1) if match.group(1) is not None else "",
            clean_query,
            flags=re.IGNORECASE,
        )
        clean_query = re.sub(
            r"('(?:''|[^'])*')|\bNOW\s*\(\s*\)",
            lambda match: match.group(1) if match.group(1) is not None else "CURRENT_TIMESTAMP",
            clean_query,
            flags=re.IGNORECASE,
        )

        # 2. Xử lý tham số %s và = ANY(%s)
        if params is not None:
            param_list = list(params) if isinstance(params, (list, tuple)) else [params]
            if "%s" in clean_query or "= ANY(" in clean_query or "= any(" in clean_query:
                new_params = []
                param_idx = 0
                # Lưu ý: Không dùng re.IGNORECASE cho placeholder %s để tránh match nhầm %S (ví dụ trong %%Sông Hàn%%)
                pattern = re.compile(r"(\=\s*ANY\s*\(\s*%s\s*\)|\=\s*any\s*\(\s*%s\s*\)|(?<!%)%s(?![a-zA-Z0-9_]))")

                def replacer(match: re.Match) -> str:
                    nonlocal param_idx
                    token = match.group(0)
                    val = param_list[param_idx] if param_idx < len(param_list) else None
                    param_idx += 1
                    if "ANY" in token.upper():
                        if isinstance(val, (list, tuple)) and len(val) > 0:
                            placeholders = ", ".join(["?"] * len(val))
                            new_params.extend(_adapt_sqlite_param(item) for item in val)
                            return f"IN ({placeholders})"
                        else:
                            return "IN (NULL)"
                    else:
                        new_params.append(_adapt_sqlite_param(val))
                        return "?"

                clean_query = pattern.sub(replacer, clean_query)
                params_to_pass = tuple(new_params)
            else:
                # Nếu query đã dùng sẵn cú pháp ? của sqlite hoặc không chứa %s
                params_to_pass = tuple(_adapt_sqlite_param(item) for item in param_list)
        else:
            clean_query = clean_query.replace("%s", "?")
            params_to_pass = None

        # 3. Chuyển đổi %% của psycopg sang % cho sqlite (thực hiện sau khi đã bind placeholder %s)
        clean_query = clean_query.replace("%%", "%")

        try:
            if params_to_pass is not None:
                self._cursor.execute(clean_query, params_to_pass)
            else:
                self._cursor.execute(clean_query)
        except sqlite3.IntegrityError as err:
            err_str = str(err).upper()
            if "UNIQUE" in err_str:
                raise UniqueViolation(str(err)) from err
            raise
        except sqlite3.OperationalError as err:
            err_str = str(err).lower()
            if "duplicate column name" in err_str:
                return self
            raise
        except Exception:
            raise
        return self

    def fetchone(self) -> Any:
        return self._cursor.fetchone()

    def fetchall(self) -> list[Any]:
        return self._cursor.fetchall()

    def fetchmany(self, size: int = 1) -> list[Any]:
        return self._cursor.fetchmany(size)

    def close(self):
        self._cursor.close()

    def __iter__(self):
        return iter(self._cursor)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self._cursor.close()


class SQLiteConnectionWrapper:
    """Adapter bọc Connection của SQLite để hoạt động như psycopg Connection."""

    def __init__(self, conn: sqlite3.Connection):
        self._conn = conn

    def cursor(self) -> SQLiteCursorWrapper:
        return SQLiteCursorWrapper(self._conn.cursor())

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        self._conn.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type is not None:
            self._conn.rollback()
        self._conn.close()


def _initialize_sqlite_tables_and_reference_data(
    conn: sqlite3.Connection,
    *,
    import_pois: bool,
) -> None:
    """Create local schema and optionally load the bundled POI reference data."""
    conn.execute("""
    CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        avatar_path TEXT,
        password_hash TEXT,
        role TEXT DEFAULT 'USER',
        status TEXT DEFAULT 'ACTIVE',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)
    user_columns = {row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "avatar_path" not in user_columns:
        conn.execute("ALTER TABLE users ADD COLUMN avatar_path TEXT")
    conn.execute("""
    CREATE TABLE IF NOT EXISTS email_otps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        otp_code TEXT NOT NULL,
        purpose TEXT NOT NULL,
        attempts INTEGER DEFAULT 0,
        expires_at TIMESTAMP NOT NULL,
        is_used BOOLEAN DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)
    conn.execute("""
    CREATE TABLE IF NOT EXISTS cities (
        city_id TEXT PRIMARY KEY,
        name TEXT NOT NULL
    );
    """)
    conn.execute("""
    CREATE TABLE IF NOT EXISTS poi_categories (
        category_id TEXT PRIMARY KEY,
        name TEXT NOT NULL
    );
    """)
    conn.execute("""
    CREATE TABLE IF NOT EXISTS pois (
        poi_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category_id TEXT,
        city_id TEXT,
        sub_category TEXT,
        image_url TEXT,
        gallery_urls TEXT,
        green_score REAL DEFAULT 85,
        satisfaction_score REAL DEFAULT 4.8,
        popularity_score REAL DEFAULT 90,
        address TEXT,
        description TEXT,
        estimated_cost REAL,
        ai_metadata TEXT,
        is_active INTEGER DEFAULT 1,
        cuisine TEXT,
        indoor_outdoor TEXT,
        latitude REAL,
        longitude REAL,
        opening_hours TEXT,
        average_visit_minutes INTEGER DEFAULT 60,
        phone_number TEXT,
        website_url TEXT,
        is_local_business INTEGER DEFAULT 0
    );
    """)
    for alter_sql in (
        "ALTER TABLE pois ADD COLUMN opening_hours TEXT;",
        "ALTER TABLE pois ADD COLUMN average_visit_minutes INTEGER DEFAULT 60;",
        "ALTER TABLE pois ADD COLUMN phone_number TEXT;",
        "ALTER TABLE pois ADD COLUMN website_url TEXT;",
        "ALTER TABLE pois ADD COLUMN is_local_business INTEGER DEFAULT 0;",
    ):
        try:
            conn.execute(alter_sql)
        except sqlite3.OperationalError:
            pass
    conn.execute("""
    CREATE TABLE IF NOT EXISTS saved_place_collections (
        collection_id TEXT PRIMARY KEY DEFAULT (
            lower(
                hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
                substr(hex(randomblob(2)), 2) || '-' ||
                substr('89ab', abs(random()) % 4 + 1, 1) ||
                substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))
            )
        ),
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)
    conn.execute("""
    CREATE TABLE IF NOT EXISTS saved_place_collection_items (
        user_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        poi_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (collection_id, poi_id)
    );
    """)
    conn.execute("""
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
        audit_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        admin_user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        target_table TEXT NOT NULL,
        target_id TEXT NOT NULL,
        changes_json TEXT NOT NULL DEFAULT '{}',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_pois_city_active ON pois(city_id, is_active);")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps(email, created_at);")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_saved_place_collections_user ON saved_place_collections(user_id, is_default, created_at);")
    conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_saved_place_collections_one_default ON saved_place_collections(user_id) WHERE is_default;")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_saved_place_collection_items_user_poi ON saved_place_collection_items(user_id, poi_id);")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_created ON admin_audit_logs(admin_user_id, created_at);")

    cur = conn.cursor()
    cur.execute("SELECT count(*) FROM cities")
    if cur.fetchone()[0] == 0:
        cur.executemany("INSERT INTO cities (city_id, name) VALUES (?, ?)", [
            ("887a5372-9e6f-48a7-bf50-1e6ef9f2ebce", "Da Nang"),
            ("8b55ab4c-ba9b-4d33-b1ce-d15fb33f7f22", "Hue"),
        ])

    cur.execute("SELECT count(*) FROM poi_categories")
    if cur.fetchone()[0] == 0:
        cur.executemany("INSERT INTO poi_categories (category_id, name) VALUES (?, ?)", [
            ("addc2e2e-69b6-4811-984d-8f88b50cd333", "Ẩm thực và quán ăn"),
            ("dcc56ade-20c6-4128-a598-3d15ffe157d7", "Quán cafe giải khát"),
            ("54da4319-c68b-4e42-a488-8ccdfba2b71c", "Di tích lịch sử và văn hóa"),
            ("5615f7b6-ec5a-4cc5-9171-af200a866b96", "Cảnh quan và thiên nhiên"),
            ("6131c4fb-b007-4669-98f2-9b00e32e44d9", "Tâm linh & Tôn giáo"),
        ])

    cur.execute("SELECT count(*) FROM pois")
    if import_pois and cur.fetchone()[0] == 0:
        csv_path = _PROJECT_ROOT / "data" / "processed" / "all_pois_cleaned.csv"
        if csv_path.exists():
            import csv
            import json
            contacts_path = _PROJECT_ROOT / "data" / "processed" / "poi_contacts_cache.json"
            opening_hours_by_id: dict[str, str] = {}
            if contacts_path.exists():
                try:
                    for item in json.loads(contacts_path.read_text(encoding="utf-8")):
                        if isinstance(item, dict) and item.get("poi_id") and item.get("opening_hours"):
                            opening_hours_by_id[str(item["poi_id"])] = json.dumps(item["opening_hours"], ensure_ascii=False)
                except Exception:
                    pass
            try:
                with open(csv_path, mode="r", encoding="utf-8") as f:
                    reader = csv.DictReader(f)
                    for r in reader:
                        pid = r.get("\ufeffpoi_id") or r.get("poi_id")
                        if not pid:
                            continue
                        name = r.get("name", "")
                        city_raw = r.get("city", "").lower()
                        city_id = "8b55ab4c-ba9b-4d33-b1ce-d15fb33f7f22" if ("hue" in city_raw or "huế" in city_raw) else "887a5372-9e6f-48a7-bf50-1e6ef9f2ebce"

                        cat_raw = r.get("category", "").lower()
                        if "cà phê" in cat_raw or "cafe" in cat_raw:
                            cat_id = "dcc56ade-20c6-4128-a598-3d15ffe157d7"
                        elif "di tích" in cat_raw or "văn hóa" in cat_raw or "lịch sử" in cat_raw:
                            cat_id = "54da4319-c68b-4e42-a488-8ccdfba2b71c"
                        elif "tâm linh" in cat_raw or "chùa" in cat_raw:
                            cat_id = "6131c4fb-b007-4669-98f2-9b00e32e44d9"
                        elif "cảnh quan" in cat_raw or "thiên nhiên" in cat_raw or "sinh thái" in cat_raw:
                            cat_id = "5615f7b6-ec5a-4cc5-9171-af200a866b96"
                        else:
                            cat_id = "addc2e2e-69b6-4811-984d-8f88b50cd333"

                        sub_cat = r.get("sub_category", "")
                        try:
                            gs = float(r.get("green_score", 0.85))
                            if gs <= 1.0:
                                gs = gs * 100
                        except (ValueError, TypeError):
                            gs = 85.0

                        try:
                            sat = float(r.get("satisfaction_score", 4.8))
                        except (ValueError, TypeError):
                            sat = 4.8

                        try:
                            cost = float(r.get("estimated_cost", 0))
                        except (ValueError, TypeError):
                            cost = 50000.0

                        cuisine = None
                        if "chay" in name.lower() or "vegan" in name.lower() or sub_cat == "vegetarian":
                            cuisine = "plant_based_vegan"

                        indoor = "indoor" if sub_cat in [
                            "museum", "museums_galleries", "indoor_attraction", "coffee", "vegetarian", "specialty_restaurant"
                        ] else "outdoor"

                        ai_meta = json.dumps({
                            "price_range_display": r.get("price_range_display", "35.000 – 120.000 ₫/người"),
                            "rainy_day_friendly": "true" if indoor == "indoor" else "false",
                        })

                        cur.execute("""
                            INSERT OR REPLACE INTO pois (
                                poi_id, name, category_id, city_id, sub_category,
                                image_url, green_score, satisfaction_score, popularity_score,
                                address, description, estimated_cost, ai_metadata,
                                is_active, cuisine, indoor_outdoor, latitude, longitude, opening_hours
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, (
                            pid, name, cat_id, city_id, sub_cat,
                            r.get("image_url", ""), gs, sat, 95.0,
                            r.get("address", ""), r.get("description", ""), cost, ai_meta,
                            1, cuisine, indoor, float(r.get("latitude") or 0), float(r.get("longitude") or 0),
                            opening_hours_by_id.get(str(pid), "{}"),
                        ))
            except Exception as e:
                logger.warning("Không thể nạp POIs vào CSDL SQLite: %s", e)

    if import_pois:
        # Correct corrupted downtown geocoding if an existing row carries old coordinates.
        try:
            cur.execute(
                """
                UPDATE pois
                SET latitude = 15.9977, longitude = 107.9885
                WHERE poi_id = '5c0d99bb-4e57-4869-8fdc-38470cf34a0d'
                  AND latitude BETWEEN 16.07 AND 16.08
                """
            )
        except Exception:
            pass

    conn.commit()


def _ensure_sqlite_tables(conn: sqlite3.Connection) -> None:
    """Create local SQLite schema without importing the POI catalogue."""
    _initialize_sqlite_tables_and_reference_data(conn, import_pois=False)


def _bootstrap_sqlite_reference_data(
    conn: sqlite3.Connection,
    *,
    import_pois: bool = True,
) -> None:
    """Initialize local reference rows and optionally import the bundled POI CSV."""
    _initialize_sqlite_tables_and_reference_data(conn, import_pois=import_pois)


# ponytail: 30s monotonic cooldown on Postgres connection failure instead of sticky disable; replace with pool/probe if needed
_POSTGRES_RETRY_COOLDOWN_SECONDS = 30.0
_POSTGRES_RETRY_AFTER: float = 0.0


def _resolve_sqlite_path(settings: Any) -> Path:
    """Choose the configured SQLite file or the development default."""
    app_env = str(getattr(settings, "APP_ENV", "development")).strip().lower()
    setting_name = "TEST_DATABASE_PATH" if app_env == "test" else "SQLITE_DATABASE_PATH"
    configured_path = str(getattr(settings, setting_name, "") or "").strip()
    if configured_path:
        return Path(configured_path).expanduser()
    if app_env == "test":
        return Path(tempfile.gettempdir()) / f"greentrip-test-{os.getpid()}.sqlite3"
    return _SQLITE_DB_PATH


def _open_sqlite(database_path: Path) -> SQLiteConnectionWrapper:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(database_path), check_same_thread=False)
    connection.create_function("like", 2, _sqlite_custom_like)
    return SQLiteConnectionWrapper(connection)


def _ensure_temporary_database_path(database_path: Path) -> Path:
    temp_root = Path(tempfile.gettempdir()).resolve()
    resolved_path = database_path.expanduser().resolve()
    if not resolved_path.is_relative_to(temp_root):
        raise RuntimeError("Test database path must be inside the system temporary directory.")
    return resolved_path


def get_connection() -> Any:
    """
    Dùng PostgreSQL khi DATABASE_URL được cấu hình và chỉ dùng SQLite cục bộ khi biến này trống.
    Nếu PostgreSQL đã được cấu hình nhưng không kết nối được, trả lỗi để API không báo lưu
    thành công khi dữ liệu chưa được đồng bộ lên máy chủ.
    """
    global _POSTGRES_RETRY_AFTER
    settings = get_settings()
    database_url = settings.DATABASE_URL.strip()
    app_env = str(getattr(settings, "APP_ENV", "development")).strip().lower()
    running_pytest = bool(os.getenv("PYTEST_CURRENT_TEST"))

    if running_pytest and database_url and app_env in {"staging", "production", "prod"}:
        raise RuntimeError("pytest requires an isolated test database provider.")

    if app_env == "test":
        test_path = _ensure_temporary_database_path(_resolve_sqlite_path(settings))
        return _open_sqlite(test_path)

    if database_url:
        if time.monotonic() < _POSTGRES_RETRY_AFTER:
            raise RuntimeError("PostgreSQL tạm thời không khả dụng; hệ thống từ chối lưu bản sao vào SQLite.")
        try:
            pg_conn = connect(
                database_url,
                connect_timeout=3,
            )
            return pg_conn
        except Exception as error:
            _POSTGRES_RETRY_AFTER = time.monotonic() + _POSTGRES_RETRY_COOLDOWN_SECONDS
            logger.exception("Không thể kết nối PostgreSQL đã cấu hình; không chuyển sang SQLite.")
            raise RuntimeError("không thể kết nối cơ sở dữ liệu PostgreSQL đã cấu hình.") from error

    if app_env in {"staging", "production", "prod"}:
        raise RuntimeError("Môi trường đã triển khai yêu cầu cấu hình DATABASE_URL của PostgreSQL.")

    # Chế độ CSDL cục bộ (Không phụ thuộc Docker/Postgres ngoài)
    if not bool(getattr(settings, "SQLITE_FALLBACK_ENABLED", False)) and not running_pytest:
        raise RuntimeError("Set SQLITE_FALLBACK_ENABLED=true to explicitly enable development SQLite.")

    sqlite_path = _resolve_sqlite_path(settings)
    if running_pytest:
        if sqlite_path == _DEFAULT_SQLITE_DB_PATH:
            sqlite_path = Path(tempfile.gettempdir()) / f"greentrip-pytest-{os.getpid()}.sqlite3"
        sqlite_path = _ensure_temporary_database_path(sqlite_path)

    sqlite_conn = _open_sqlite(sqlite_path)
    _bootstrap_sqlite_reference_data(sqlite_conn._conn, import_pois=True)
    return sqlite_conn
