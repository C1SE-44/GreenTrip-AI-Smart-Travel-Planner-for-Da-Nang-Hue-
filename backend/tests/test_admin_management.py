"""Admin-only user and destination management API behavior."""
from pathlib import Path
import sys
import uuid

from fastapi.testclient import TestClient
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.auth.service import create_access_token  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.db.postgres import get_connection  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def test_admin_user_listing_and_destination_crud(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", " ")
    get_settings.cache_clear()

    user_id = str(uuid.uuid4())
    admin_id = str(uuid.uuid4())
    city_id = str(uuid.uuid4())
    city_name = f"Admin CRUD City {uuid.uuid4().hex[:8]}"
    category_id = "54da4319-c68b-4e42-a488-8ccdfba2b71c"
    user_email = f"admin-list-{uuid.uuid4().hex[:8]}@example.com"
    admin_email = f"admin-crud-{uuid.uuid4().hex[:8]}@example.com"
    poi_id: str | None = None

    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO public.users (user_id, full_name, email, phone, password_hash, role, status) "
                "VALUES (%s, %s, %s, %s, %s, 'USER', 'ACTIVE')",
                (user_id, "Admin Listing Test User", user_email, "+84901234567", "private-hash-for-test"),
            )
            cursor.execute(
                "INSERT INTO public.email_otps (email, otp_code, purpose, expires_at) "
                "VALUES (%s, %s, %s, %s)",
                (user_email, "123456", "LOGIN", "2099-01-01 00:00:00"),
            )
            cursor.execute(
                "INSERT INTO public.users (user_id, full_name, email, role, status) "
                "VALUES (%s, %s, %s, 'ADMIN', 'ACTIVE')",
                (admin_id, "Admin CRUD Tester", admin_email),
            )
            cursor.execute("INSERT INTO public.cities (city_id, name) VALUES (%s, %s)", (city_id, city_name))
        connection.commit()

    user_headers = {"Authorization": f"Bearer {create_access_token(user_id, role='USER')}"}
    admin_headers = {"Authorization": f"Bearer {create_access_token(admin_id, role='ADMIN')}"}
    create_payload = {
        "name": f"Admin CRUD Destination {uuid.uuid4().hex[:8]}",
        "city_id": city_id,
        "category_id": category_id,
        "address": "Test address",
        "description": "Admin API test destination",
        "latitude": 16.0544,
        "longitude": 108.2022,
        "average_visit_minutes": 90,
        "estimated_cost": 25000,
        "green_score": 0.9,
        "image_url": "https://example.com/admin-test.jpg",
        "is_active": True,
    }

    try:
        # The RBAC dependency is enforced by the API even when callers bypass the frontend.
        assert client.get("/admin/users").status_code == 401
        assert client.get("/admin/destination-options").status_code == 401
        assert client.post("/admin/pois", json=create_payload).status_code == 401
        assert client.get(f"/admin/pois/{uuid.uuid4()}").status_code == 401
        assert client.patch(f"/admin/pois/{uuid.uuid4()}", json={"name": "Blocked"}).status_code == 401
        assert client.delete(f"/admin/pois/{uuid.uuid4()}").status_code == 401
        assert client.delete(f"/admin/users/{user_id}").status_code == 401

        assert client.get("/admin/users", headers=user_headers).status_code == 403
        assert client.get("/admin/destination-options", headers=user_headers).status_code == 403
        assert client.post("/admin/pois", headers=user_headers, json=create_payload).status_code == 403
        assert client.patch(f"/admin/pois/{uuid.uuid4()}", headers=user_headers, json={"name": "Blocked"}).status_code == 403
        assert client.delete(f"/admin/pois/{uuid.uuid4()}", headers=user_headers).status_code == 403
        assert client.delete(f"/admin/users/{user_id}", headers=user_headers).status_code == 403

        users_response = client.get(f"/admin/users?q={user_email}", headers=admin_headers)
        assert users_response.status_code == 200, users_response.text
        user_item = users_response.json()["items"][0]
        assert set(user_item) == {"user_id", "full_name", "email", "role", "status", "created_at"}
        assert user_item["email"] == user_email
        assert "password_hash" not in str(users_response.json())
        assert "private-hash-for-test" not in str(users_response.json())
        assert "+84901234567" not in str(users_response.json())

        assert client.delete(f"/admin/users/{admin_id}", headers=admin_headers).status_code == 409
        assert client.delete(f"/admin/users/{uuid.uuid4()}", headers=admin_headers).status_code == 404

        options = client.get("/admin/destination-options", headers=admin_headers)
        assert options.status_code == 200
        assert any(city["id"] == city_id for city in options.json()["cities"])
        assert any(category["id"] == category_id for category in options.json()["categories"])

        mismatch = client.post(
            "/admin/pois", headers=admin_headers,
            json={**create_payload, "latitude": 16.0, "longitude": None},
        )
        assert mismatch.status_code == 422
        invalid_duration = client.post(
            "/admin/pois", headers=admin_headers,
            json={**create_payload, "average_visit_minutes": 0},
        )
        assert invalid_duration.status_code == 422

        create_response = client.post("/admin/pois", headers=admin_headers, json=create_payload)
        assert create_response.status_code == 201, create_response.text
        created = create_response.json()
        poi_id = created["poi"]["poi_id"]
        assert created["poi"]["name"] == create_payload["name"]
        assert created["audit_id"]

        detail_response = client.get(f"/admin/pois/{poi_id}", headers=admin_headers)
        assert detail_response.status_code == 200
        assert detail_response.json()["latitude"] == pytest.approx(16.0544)
        assert detail_response.json()["longitude"] == pytest.approx(108.2022)
        assert detail_response.json()["average_visit_minutes"] == 90

        public_active = client.get("/pois", params={"city": city_name, "limit": 100})
        assert public_active.status_code == 200, public_active.text
        assert any(item["id"] == poi_id for item in public_active.json()["items"])

        update_response = client.patch(
            f"/admin/pois/{poi_id}",
            headers=admin_headers,
            json={
                **create_payload,
                "name": "Updated Admin CRUD Destination",
                "description": "Updated description",
                "latitude": 16.06,
                "longitude": 108.21,
                "estimated_cost": 40000,
                "green_score": 0.75,
            },
        )
        assert update_response.status_code == 200, update_response.text
        assert update_response.json()["poi"]["name"] == "Updated Admin CRUD Destination"
        assert update_response.json()["poi"]["estimated_cost"] == 40000
        assert update_response.json()["poi"]["average_visit_minutes"] == 90
        assert client.patch(
            f"/admin/pois/{poi_id}",
            headers=admin_headers,
            json={"latitude": None, "longitude": None},
        ).status_code == 422

        assert client.get(f"/admin/pois/{uuid.uuid4()}", headers=admin_headers).status_code == 404
        assert client.post(
            "/admin/pois", headers=admin_headers,
            json={**create_payload, "category_id": str(uuid.uuid4())},
        ).status_code == 422

        delete_response = client.delete(f"/admin/pois/{poi_id}", headers=admin_headers)
        assert delete_response.status_code == 200, delete_response.text
        assert delete_response.json()["poi"]["is_active"] is False
        public_archived = client.get("/pois", params={"city": city_name, "limit": 100})
        assert public_archived.status_code == 200
        assert all(item["id"] != poi_id for item in public_archived.json()["items"])

        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT action FROM public.admin_audit_logs WHERE target_id = %s ORDER BY created_at ASC",
                    (poi_id,),
                )
                actions = [row[0] for row in cursor.fetchall()]
        assert "CREATE_POI" in actions
        assert "UPDATE_POI" in actions
        assert "ARCHIVE_POI" in actions

        delete_user_response = client.delete(f"/admin/users/{user_id}", headers=admin_headers)
        assert delete_user_response.status_code == 200, delete_user_response.text
        assert delete_user_response.json()["user_id"] == user_id
        assert delete_user_response.json()["avatar_cleanup_pending"] is False
        assert client.get("/auth/me", headers=user_headers).status_code == 404
        assert client.get(f"/admin/users?q={user_email}", headers=admin_headers).json()["total"] == 0

        with get_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT COUNT(*) FROM public.email_otps WHERE email = %s", (user_email,))
                assert cursor.fetchone()[0] == 0
                cursor.execute(
                    "SELECT action FROM public.admin_audit_logs WHERE target_id = %s",
                    (user_id,),
                )
                assert cursor.fetchone()[0] == "DELETE_USER"
    finally:
        with get_connection() as connection:
            with connection.cursor() as cursor:
                if poi_id:
                    cursor.execute("DELETE FROM public.admin_audit_logs WHERE target_id = %s", (poi_id,))
                    cursor.execute("DELETE FROM public.pois WHERE poi_id = %s", (poi_id,))
                cursor.execute("DELETE FROM public.admin_audit_logs WHERE target_id = %s", (user_id,))
                cursor.execute("DELETE FROM public.email_otps WHERE email = %s", (user_email,))
                cursor.execute("DELETE FROM public.cities WHERE city_id = %s", (city_id,))
                cursor.execute("DELETE FROM public.users WHERE user_id IN (%s, %s)", (user_id, admin_id))
            connection.commit()
