from pathlib import Path
import sqlite3
import sys
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.auth.password import hash_password
from app.config import get_settings
from app.db import postgres
from app.main import app

USER_A = "10000000-0000-4000-8000-0000000000a1"
USER_B = "10000000-0000-4000-8000-0000000000b2"
POI_1 = "20000000-0000-4000-8000-000000000001"
POI_2 = "20000000-0000-4000-8000-000000000002"
PASSWORD = "T030-Collection-Owner-Pass!123"


@pytest.fixture
def t030_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    db_path = tmp_path / "t030_collections.sqlite"
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("ALLOW_SQLITE_FALLBACK", "true")
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("SQLITE_DB_PATH", str(db_path))
    monkeypatch.setenv("TEST_DATABASE_PATH", str(db_path))
    monkeypatch.setenv("JWT_SECRET_KEY", "t030-collection-ownership-test-secret-key-32")
    monkeypatch.setenv("JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(postgres, "_SQLITE_DB_PATH", db_path)
    get_settings.cache_clear()

    pw_hash = hash_password(PASSWORD)
    with postgres.get_connection() as conn:
        postgres._ensure_sqlite_tables(conn._conn)
        with conn.cursor() as cur:
            for uid, email in [(USER_A, "t030-a@example.invalid"), (USER_B, "t030-b@example.invalid")]:
                cur.execute(
                    "INSERT INTO users (user_id, full_name, email, password_hash, role, status) VALUES (%s, %s, %s, %s, 'USER', 'ACTIVE')",
                    (uid, f"User {uid[-2:]}", email, pw_hash),
                )
            for pid, name in [(POI_1, "Cầu Rồng Collection POI"), (POI_2, "Linh Ứng Collection POI")]:
                cur.execute(
                    """
                    INSERT INTO pois (
                        poi_id, name, category_id, city_id, sub_category, image_url,
                        green_score, satisfaction_score, estimated_cost, latitude, longitude, is_active
                    ) VALUES (%s, %s, %s, %s, 'landscape', %s, 90.0, 4.9, 0.0, 16.061, 108.227, 1)
                    """,
                    (
                        pid,
                        name,
                        "5615f7b6-ec5a-4cc5-9171-af200a866b96",
                        "887a5372-9e6f-48a7-bf50-1e6ef9f2ebce",
                        f"https://example.invalid/{pid}.jpg",
                    ),
                )
        conn.commit()

    with TestClient(app) as client:
        login_a = client.post("/auth/login", json={"email": "t030-a@example.invalid", "password": PASSWORD})
        login_b = client.post("/auth/login", json={"email": "t030-b@example.invalid", "password": PASSWORD})
        assert login_a.status_code == 200
        assert login_b.status_code == 200
        headers = {
            USER_A: {"Authorization": f"Bearer {login_a.json()['access_token']}"},
            USER_B: {"Authorization": f"Bearer {login_b.json()['access_token']}"},
        }
        yield client, headers, db_path

    get_settings.cache_clear()


def _snapshot(db_path: Path):
    with sqlite3.connect(db_path) as conn:
        return (
            conn.execute("SELECT collection_id, user_id, name, is_default FROM saved_place_collections ORDER BY 1").fetchall(),
            conn.execute("SELECT user_id, collection_id, poi_id FROM saved_place_collection_items ORDER BY 1, 2, 3").fetchall(),
        )


def test_t030_owner_lifecycle_and_bidirectional_ab_isolation(t030_env) -> None:
    client, headers, db_path = t030_env

    # 1. Owner A creates custom collection & lists collections
    created_a = client.post("/saved-places/collections", headers=headers[USER_A], json={"name": "Chuyến Đà Nẵng"})
    assert created_a.status_code == 201
    collection_a = created_a.json()["collection_id"]
    UUID(collection_a)

    created_b = client.post("/saved-places/collections", headers=headers[USER_B], json={"name": "Chuyến Huế của B"})
    assert created_b.status_code == 201
    collection_b = created_b.json()["collection_id"]

    list_a = client.get("/saved-places/collections", headers=headers[USER_A])
    assert list_a.status_code == 200
    items_a = list_a.json()["items"]
    assert any(item["is_default"] for item in items_a)
    assert any(item["collection_id"] == collection_a and item["name"] == "Chuyến Đà Nẵng" for item in items_a)
    assert all(item["collection_id"] != collection_b for item in items_a)

    default_a = next(item["collection_id"] for item in items_a if item["is_default"])

    # 2. Owner A adds POI_1 to collection_a and reads places inside collection_a
    added = client.post(f"/saved-places/collections/{collection_a}/places/{POI_1}", headers=headers[USER_A])
    assert added.status_code == 200
    assert added.json()["saved"] is True
    assert added.json()["changed"] is True

    places_a = client.get(f"/saved-places/collections/{collection_a}/places", headers=headers[USER_A])
    assert places_a.status_code == 200
    assert [item["id"] for item in places_a.json()["items"]] == [POI_1]

    # Listing collections with poi_id marks contains_poi and includes cover image
    list_with_poi = client.get(f"/saved-places/collections?poi_id={POI_1}", headers=headers[USER_A])
    assert list_with_poi.status_code == 200
    col_entry = next(item for item in list_with_poi.json()["items"] if item["collection_id"] == collection_a)
    assert col_entry["contains_poi"] is True
    assert col_entry["place_count"] == 1
    assert col_entry["cover_images"] == [f"https://example.invalid/{POI_1}.jpg"]

    # 3. Bidirectional foreign denial (B -> A and A -> B) + Guest (401) with zero DB mutation
    before = _snapshot(db_path)
    for actor_headers, target_collection, expected_status in [
        (headers[USER_B], collection_a, 404),
        (headers[USER_A], collection_b, 404),
        ({}, collection_a, 401),
    ]:
        for method, path, body in [
            ("GET", f"/saved-places/collections/{target_collection}/places", None),
            ("PATCH", f"/saved-places/collections/{target_collection}", {"name": "Hijacked"}),
            ("POST", f"/saved-places/collections/{target_collection}/places/{POI_2}", None),
            ("DELETE", f"/saved-places/collections/{target_collection}/places/{POI_1}", None),
            ("DELETE", f"/saved-places/collections/{target_collection}", None),
        ]:
            resp = client.request(method, path, headers=actor_headers, **({"json": body} if body else {}))
            assert resp.status_code == expected_status, (method, path, resp.status_code, resp.text)
            assert _snapshot(db_path) == before

    # B's collection listing never includes A's collections
    list_b = client.get("/saved-places/collections", headers=headers[USER_B])
    assert list_b.status_code == 200
    assert all(item["collection_id"] not in {collection_a, default_a} for item in list_b.json()["items"])

    # 4. Owner A renames, adds POI_2, removes POI_1, deletes custom collection_a (preserves POI_2 in default), cannot delete default
    renamed = client.patch(f"/saved-places/collections/{collection_a}", headers=headers[USER_A], json={"name": "Biển Đà Nẵng"})
    assert renamed.status_code == 200 and renamed.json()["changed"] is True

    assert client.post(f"/saved-places/collections/{collection_a}/places/{POI_2}", headers=headers[USER_A]).status_code == 200
    removed = client.delete(f"/saved-places/collections/{collection_a}/places/{POI_1}", headers=headers[USER_A])
    assert removed.status_code == 200 and removed.json()["changed"] is True and removed.json()["saved"] is False

    deleted_custom = client.delete(f"/saved-places/collections/{collection_a}", headers=headers[USER_A])
    assert deleted_custom.status_code == 200 and deleted_custom.json()["changed"] is True
    assert client.get(f"/saved-places/collections/{collection_a}/places", headers=headers[USER_A]).status_code == 404

    default_places = client.get(f"/saved-places/collections/{default_a}/places", headers=headers[USER_A])
    assert default_places.status_code == 200
    assert [item["id"] for item in default_places.json()["items"]] == [POI_2]

    delete_default = client.delete(f"/saved-places/collections/{default_a}", headers=headers[USER_A])
    assert delete_default.status_code == 409


def test_t030_invalid_uuid_nonexistent_ids_and_guest_denials(t030_env) -> None:
    client, headers, db_path = t030_env
    before = _snapshot(db_path)

    for method, path, body in [
        ("GET", "/saved-places", None),
        ("GET", "/saved-places/collections", None),
        ("POST", "/saved-places/collections", {"name": "Guest"}),
        ("POST", "/saved-places", {"poi_id": POI_1}),
        ("DELETE", f"/saved-places/{POI_1}", None),
    ]:
        assert client.request(method, path, **({"json": body} if body else {})).status_code == 401
    assert _snapshot(db_path) == before

    for method, path, body in [
        ("GET", "/saved-places/collections/not-a-uuid/places", None),
        ("PATCH", "/saved-places/collections/not-a-uuid", {"name": "x"}),
        ("POST", f"/saved-places/collections/not-a-uuid/places/{POI_1}", None),
        ("DELETE", f"/saved-places/collections/{uuid4()}/places/not-a-uuid", None),
        ("DELETE", "/saved-places/collections/not-a-uuid", None),
    ]:
        assert client.request(method, path, headers=headers[USER_A], **({"json": body} if body else {})).status_code == 422

    missing_cid = uuid4()
    missing_pid = uuid4()
    assert client.get(f"/saved-places/collections/{missing_cid}/places", headers=headers[USER_A]).status_code == 404
    assert client.post(f"/saved-places/collections/{missing_cid}/places/{POI_1}", headers=headers[USER_A]).status_code == 404

    default_id = client.get("/saved-places/collections", headers=headers[USER_A]).json()["items"][0]["collection_id"]
    assert client.post(f"/saved-places/collections/{default_id}/places/{missing_pid}", headers=headers[USER_A]).status_code == 404


def test_sqlite_cursor_wrapper_adapts_uuids_and_preserves_string_literals() -> None:
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE items (id TEXT, label TEXT, updated_at TEXT)")
    wrapper = postgres.SQLiteCursorWrapper(conn.cursor())
    uid1 = UUID(USER_A)
    uid2 = UUID(USER_B)
    wrapper.execute(
        "INSERT INTO public.items (id, label, updated_at) VALUES (%s, 'FOR UPDATE NOW()', NOW())",
        (uid1,),
    )
    wrapper.execute(
        "SELECT id, label FROM public.items WHERE id = ANY(%s) FOR UPDATE",
        ([uid1, uid2],),
    )
    row = wrapper.fetchone()
    assert row == (USER_A, "FOR UPDATE NOW()")
    conn.close()
