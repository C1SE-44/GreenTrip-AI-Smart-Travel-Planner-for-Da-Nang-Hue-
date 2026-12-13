import sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.auth.service import create_access_token
from app.config import get_settings
from app.db import postgres
from app.main import app
from app.trips import itinerary_repository
from app.trips.schedule_validation import vietnam_today


@pytest.fixture
def isolated_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    test_db = tmp_path / "phase1_risks.sqlite"
    monkeypatch.setenv("ALLOW_SQLITE_FALLBACK", "true")
    monkeypatch.setenv("SQLITE_DB_PATH", str(test_db))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("JWT_SECRET_KEY", "phase1-test-jwt-secret-key-at-least-32-chars")
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setattr(postgres, "_SQLITE_DB_PATH", test_db)
    get_settings.cache_clear()
    yield test_db
    get_settings.cache_clear()


def _seed_active_users(*user_ids: str) -> None:
    with postgres.get_connection() as conn:
        if isinstance(conn, postgres.SQLiteConnectionWrapper):
            postgres._ensure_sqlite_tables(conn._conn)
        with conn.cursor() as cur:
            for uid in user_ids:
                cur.execute("SELECT 1 FROM public.users WHERE user_id = %s", (uid,))
                if cur.fetchone() is None:
                    cur.execute(
                        "INSERT INTO public.users (user_id, full_name, email, role, status) VALUES (%s, %s, %s, 'USER', 'ACTIVE')",
                        (uid, f"User {uid[:8]}", f"{uid}@example.invalid"),
                    )
        conn.commit()


def _sample_trip_payload(
    trip_id: str,
    *,
    day_id: str | None = None,
    stop_id: str | None = None,
    poi_id: str | None = "poi_cau_rong",
    start_date: str | None = None,
    metadata: dict | None = None,
    stop_start: str | None = "09:00",
    stop_end: str | None = "10:30",
) -> dict:
    chosen_start = start_date if start_date is not None else (vietnam_today() + timedelta(days=5)).isoformat()
    d1_id = day_id or f"day-1-{trip_id}"
    s1_id = stop_id or f"stop-1-{trip_id}"
    payload = {
        "trip_id": trip_id,
        "title": "Hành trình kiểm thử rủi ro Đợt 1",
        "destination": "Đà Nẵng & Huế",
        "start_date": chosen_start,
        "days_count": 2,
        "days": [
            {
                "day_id": d1_id,
                "day_number": 1,
                "date": chosen_start,
                "title": "Ngày 1",
                "note": "",
                "stops": [
                    {
                        "stop_id": s1_id,
                        "poi_id": poi_id,
                        "title": "Cầu Rồng",
                        "city": "Đà Nẵng",
                        "category": "checkin",
                        "sequence": 0,
                        "start_time": stop_start,
                        "end_time": stop_end,
                        "latitude": 16.061,
                        "longitude": 108.227,
                    },
                    {
                        "stop_id": f"{s1_id}-2"[:98],
                        "poi_id": "poi_ngu_hanh_son",
                        "title": "Ngũ Hành Sơn",
                        "city": "Đà Nẵng",
                        "category": "canh-quan",
                        "sequence": 1,
                        "start_time": "14:00" if stop_start else None,
                        "end_time": "15:30" if stop_end else None,
                        "latitude": 16.003,
                        "longitude": 108.263,
                    },
                ],
            },
            {
                "day_id": f"day-2-{trip_id}"[:98],
                "day_number": 2,
                "date": (datetime.fromisoformat(chosen_start).date() + timedelta(days=1)).isoformat(),
                "title": "Ngày 2",
                "note": "",
                "stops": [],
            },
        ],
    }
    if metadata is not None:
        payload["metadata"] = metadata
    return payload


def test_risk1_ownership_matrix_blocks_idor_and_legacy_unowned_rows(
    isolated_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "app.itineraries.routing_service.get_settings",
        lambda: type("S", (), {"GOOGLE_ROUTES_API_KEY": "test-routes-key"})(),
    )
    monkeypatch.setattr(
        "app.itineraries.routing_service.call_google_compute_routes",
        lambda payload, *_args, **_kwargs: {
            "routes": [
                {
                    "distanceMeters": 1500 * (len(payload.get("intermediates", [])) + 1),
                    "duration": f"{220 * (len(payload.get('intermediates', [])) + 1)}s",
                    "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@"},
                    "legs": [
                        {
                            "distanceMeters": 1500,
                            "duration": "220s",
                            "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC"},
                        }
                        for _ in range(len(payload.get("intermediates", [])) + 1)
                    ],
                }
            ]
        },
    )

    _seed_active_users("owner-user-1", "attacker-user-2")
    owner_token = create_access_token("owner-user-1")
    attacker_token = create_access_token("attacker-user-2")
    trip_id = "trip-idor-strict-1"
    payload = _sample_trip_payload(trip_id)

    with TestClient(app) as client:
        created = client.post(
            "/my-trips",
            json=payload,
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert created.status_code == 201

        # /trips/{id}/itinerary GET & PUT
        assert client.get(f"/trips/{trip_id}/itinerary").status_code == 404
        assert (
            client.get(f"/trips/{trip_id}/itinerary", headers={"Authorization": f"Bearer {attacker_token}"}).status_code
            == 404
        )
        assert (
            client.get(f"/trips/{trip_id}/itinerary", headers={"Authorization": f"Bearer {owner_token}"}).status_code
            == 200
        )

        assert client.put(f"/trips/{trip_id}/itinerary", json=payload).status_code == 401
        assert (
            client.put(
                f"/trips/{trip_id}/itinerary",
                json=payload,
                headers={"Authorization": f"Bearer {attacker_token}"},
            ).status_code
            == 404
        )

        # /my-trips/{id} GET/PATCH/DELETE
        assert client.get(f"/my-trips/{trip_id}").status_code == 401
        assert (
            client.get(f"/my-trips/{trip_id}", headers={"Authorization": f"Bearer {attacker_token}"}).status_code
            == 403
        )
        assert client.patch(f"/my-trips/{trip_id}", json={"title": "Hijacked"}).status_code == 401
        assert (
            client.patch(
                f"/my-trips/{trip_id}",
                json={"title": "Hijacked"},
                headers={"Authorization": f"Bearer {attacker_token}"},
            ).status_code
            == 403
        )
        assert client.delete(f"/my-trips/{trip_id}").status_code == 401
        assert (
            client.delete(f"/my-trips/{trip_id}", headers={"Authorization": f"Bearer {attacker_token}"}).status_code
            == 403
        )

        # /itineraries/{id}/days/1/route & segment-transport
        assert client.get(f"/itineraries/{trip_id}/days/1/route").status_code == 401
        assert (
            client.get(
                f"/itineraries/{trip_id}/days/1/route",
                headers={"Authorization": f"Bearer {attacker_token}"},
            ).status_code
            == 403
        )
        assert (
            client.get(
                f"/itineraries/{trip_id}/days/1/route",
                headers={"Authorization": f"Bearer {owner_token}"},
            ).status_code
            == 200
        )

        seg_payload = {"segment_index": 0, "selected_mode": "electric_bus", "priority_profile": "balanced"}
        assert client.post(f"/itineraries/{trip_id}/days/1/segment-transport", json=seg_payload).status_code == 401
        assert (
            client.post(
                f"/itineraries/{trip_id}/days/1/segment-transport",
                json=seg_payload,
                headers={"Authorization": f"Bearer {attacker_token}"},
            ).status_code
            == 403
        )
        owner_seg = client.post(
            f"/itineraries/{trip_id}/days/1/segment-transport",
            json=seg_payload,
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert owner_seg.status_code == 200
        assert owner_seg.json()["segments"][0]["selected_mode"] == "electric_bus"

        # /itineraries/compute must NOT leak owner's custom_segment_modes to guest or attacker
        compute_payload = {
            "itinerary_id": trip_id,
            "day_number": 1,
            "priority_profile": "balanced",
            "stops": [
                {
                    "order": 1,
                    "poi_id": "poi_cau_rong",
                    "name": "Cầu Rồng",
                    "latitude": 16.061,
                    "longitude": 108.227,
                },
                {
                    "order": 2,
                    "poi_id": "poi_ngu_hanh_son",
                    "name": "Ngũ Hành Sơn",
                    "latitude": 16.003,
                    "longitude": 108.263,
                },
            ],
        }
        attacker_compute = client.post(
            "/itineraries/compute",
            json=compute_payload,
            headers={"Authorization": f"Bearer {attacker_token}"},
        )
        assert attacker_compute.status_code == 200
        assert attacker_compute.json()["segments"][0]["selected_mode"] != "electric_bus"

        owner_compute = client.post(
            "/itineraries/compute",
            json=compute_payload,
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert owner_compute.status_code == 200
        assert owner_compute.json()["segments"][0]["selected_mode"] == "electric_bus"

        # Legacy unowned row (user_id IS NULL) must NOT be readable or mutable by any user
        with postgres.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(
                "INSERT INTO itineraries (trip_id, itinerary_id, user_id, title, destination, days_count) VALUES (%s, %s, NULL, %s, %s, %s)",
                ("trip-legacy-null", "trip-legacy-null", "Legacy Null Owner", "Đà Nẵng", 1),
            )
            cur.execute(
                "INSERT INTO itinerary_days (day_id, itinerary_day_id, trip_id, itinerary_id, day_number, title) VALUES (%s, %s, %s, %s, %s, %s)",
                ("trip-legacy-null-d1", "trip-legacy-null-d1", "trip-legacy-null", "trip-legacy-null", 1, "Ngày 1"),
            )
            conn.commit()

        assert (
            client.get(
                "/itineraries/trip-legacy-null/days/1/route",
                headers={"Authorization": f"Bearer {attacker_token}"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/itineraries/trip-legacy-null/days/1/segment-transport",
                json=seg_payload,
                headers={"Authorization": f"Bearer {attacker_token}"},
            ).status_code
            == 403
        )
        assert (
            client.get("/my-trips/trip-legacy-null", headers={"Authorization": f"Bearer {attacker_token}"}).status_code
            == 403
        )
        assert (
            client.put(
                "/trips/trip-legacy-null/itinerary",
                json=_sample_trip_payload("trip-legacy-null"),
                headers={"Authorization": f"Bearer {attacker_token}"},
            ).status_code
            == 404
        )

        # Reading non-existent trip_missing_999 must return 404 and NOT auto-create DB records
        assert (
            client.get(
                "/itineraries/trip_missing_999/days/1/route",
                headers={"Authorization": f"Bearer {owner_token}"},
            ).status_code
            == 404
        )
        with postgres.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) FROM itineraries WHERE trip_id = 'trip_missing_999'")
            assert cur.fetchone()[0] == 0


def test_risk1_sample_trip_is_public_read_only(isolated_env: Path) -> None:
    _seed_active_users("sample-tester")
    token = create_access_token("sample-tester")
    sample_payload = _sample_trip_payload("sample-readonly-1")
    itinerary_repository.save_itinerary(
        itinerary_repository.TripItinerarySyncRequest(**sample_payload),
        user_id=None,
        allow_sample_write=True,
    )

    with TestClient(app) as client:
        assert client.get("/trips/sample-readonly-1/itinerary").status_code == 200
        assert (
            client.put(
                "/trips/sample-readonly-1/itinerary",
                json=sample_payload,
                headers={"Authorization": f"Bearer {token}"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/my-trips",
                json=sample_payload,
                headers={"Authorization": f"Bearer {token}"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/itineraries/sample-readonly-1/days/1/segment-transport",
                json={"segment_index": 0, "selected_mode": "taxi_car", "priority_profile": "balanced"},
                headers={"Authorization": f"Bearer {token}"},
            ).status_code
            == 403
        )


def test_risk2_migration_021_and_long_100_char_ids(isolated_env: Path) -> None:
    migration_sql = (BACKEND_ROOT / "migrations" / "021_widen_itinerary_ids_and_metadata.sql").read_text(
        encoding="utf-8"
    )
    for expected in ("itinerary_id", "user_id", "itinerary_day_id", "itinerary_stop_id", "poi_id", "metadata_json"):
        assert expected in migration_sql

    _seed_active_users("user-" + "u" * 95)
    token = create_access_token("user-" + "u" * 95)
    long_trip_id = "trip-" + "t" * 95
    long_day_id = "day-" + "d" * 96
    long_stop_id = "stop-" + "s" * 95
    long_poi_id = "poi-" + "p" * 96
    assert len(long_trip_id) == 100
    assert len(long_day_id) == 100
    assert len(long_stop_id) == 100
    assert len(long_poi_id) == 100

    payload = _sample_trip_payload(
        long_trip_id,
        day_id=long_day_id,
        stop_id=long_stop_id,
        poi_id=long_poi_id,
    )
    with TestClient(app) as client:
        res = client.post("/my-trips", json=payload, headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 201
        loaded = client.get(f"/my-trips/{long_trip_id}", headers={"Authorization": f"Bearer {token}"})
        assert loaded.status_code == 200
        assert loaded.json()["trip_id"] == long_trip_id
        assert loaded.json()["days"][0]["day_id"] == long_day_id
        assert loaded.json()["days"][0]["stops"][0]["stop_id"] == long_stop_id
        assert loaded.json()["days"][0]["stops"][0]["poi_id"] == long_poi_id


def test_risk3_unified_vn_time_validation_and_day_date_sync(isolated_env: Path) -> None:
    _seed_active_users("vn-time-user")
    token = create_access_token("vn-time-user")
    yesterday = (vietnam_today() - timedelta(days=1)).isoformat()
    day_plus_5 = (vietnam_today() + timedelta(days=5)).isoformat()
    day_plus_10 = (vietnam_today() + timedelta(days=10)).isoformat()
    day_plus_11 = (vietnam_today() + timedelta(days=11)).isoformat()

    with TestClient(app) as client:
        # 1. All creation/update routes reject a past start_date identically
        param_res = client.post(
            "/trips/validate-parameters",
            json={"destination": "Đà Nẵng", "days": 2, "budget": 5000000, "people": 2, "start_date": yesterday},
        )
        assert param_res.status_code == 422

        past_payload = _sample_trip_payload("trip-past-date-1", start_date=yesterday)
        post_res = client.post("/my-trips", json=past_payload, headers={"Authorization": f"Bearer {token}"})
        put_res = client.put(
            "/trips/trip-past-date-1/itinerary",
            json=past_payload,
            headers={"Authorization": f"Bearer {token}"},
        )
        assert post_res.status_code == 422
        assert put_res.status_code == 422

        # 2. Save future trip, then PATCH start_date to yesterday -> 422; to +10d -> 200 & day dates shift
        future_payload = _sample_trip_payload("trip-shift-dates-1", start_date=day_plus_5)
        assert client.post("/my-trips", json=future_payload, headers={"Authorization": f"Bearer {token}"}).status_code == 201

        patch_past = client.patch(
            "/my-trips/trip-shift-dates-1",
            json={"start_date": yesterday},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert patch_past.status_code == 422

        patch_future = client.patch(
            "/my-trips/trip-shift-dates-1",
            json={"start_date": day_plus_10},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert patch_future.status_code == 200
        shifted = patch_future.json()
        assert shifted["start_date"] == day_plus_10
        assert shifted["days"][0]["date"] == day_plus_10
        assert shifted["days"][1]["date"] == day_plus_11


def test_risk4_metadata_ssot_roundtrip_limit_and_fallback(
    isolated_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_active_users("metadata-owner")
    token = create_access_token("metadata-owner")
    trip_id = "trip-metadata-ssot-1"
    metadata = {
        "peopleCount": 4,
        "totalBudget": 12000000,
        "budgetScope": "TOTAL_GROUP",
        "ideas": ["poi_cau_rong", "poi_ba_na"],
        "pacingLevel": "Relaxed",
        "preferences": ["eco", "food"],
        "transportPlan": {"priority": "eco_priority"},
        "coverImage": "/images/cover.jpg",
        "notes": "Đi chậm và ăn đặc sản địa phương",
    }
    payload = _sample_trip_payload(trip_id, metadata=metadata)

    with TestClient(app) as client:
        created = client.post("/my-trips", json=payload, headers={"Authorization": f"Bearer {token}"})
        assert created.status_code == 201
        assert created.json()["metadata"] == metadata

        summaries = client.get("/my-trips", headers={"Authorization": f"Bearer {token}"})
        assert summaries.status_code == 200
        assert summaries.json()[0]["metadata"] == metadata

        detail = client.get(f"/my-trips/{trip_id}", headers={"Authorization": f"Bearer {token}"})
        assert detail.status_code == 200
        assert detail.json()["metadata"] == metadata

        # PATCH metadata merges updates and persists in SSOT
        patched = client.patch(
            f"/my-trips/{trip_id}",
            json={"metadata": {"notes": "Đã cập nhật ghi chú", "peopleCount": 5}},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert patched.status_code == 200
        assert patched.json()["metadata"]["notes"] == "Đã cập nhật ghi chú"
        assert patched.json()["metadata"]["peopleCount"] == 5
        assert patched.json()["metadata"]["totalBudget"] == 12000000

        # PUT omitting metadata preserves stored metadata instead of wiping it
        no_meta_payload = _sample_trip_payload(trip_id)
        put_res = client.put(
            f"/trips/{trip_id}/itinerary",
            json=no_meta_payload,
            headers={"Authorization": f"Bearer {token}"},
        )
        assert put_res.status_code == 200
        assert put_res.json()["metadata"]["peopleCount"] == 5

        # Oversized >64KB metadata fails cleanly with 422
        oversized = _sample_trip_payload(trip_id, metadata={"notes": "x" * (70 * 1024)})
        assert (
            client.post("/my-trips", json=oversized, headers={"Authorization": f"Bearer {token}"}).status_code == 422
        )

        # Unmigrated DB fallback (_has_metadata_column == False) must degrade cleanly without 503
        monkeypatch.setattr(itinerary_repository, "_has_metadata_column", lambda *_args, **_kwargs: False)
        fallback_get = client.get(f"/my-trips/{trip_id}", headers={"Authorization": f"Bearer {token}"})
        assert fallback_get.status_code == 200
        assert fallback_get.json()["metadata"] is None
        fallback_list = client.get("/my-trips", headers={"Authorization": f"Bearer {token}"})
        assert fallback_list.status_code == 200
        assert fallback_list.json()[0]["metadata"] is None
        fallback_patch = client.patch(
            f"/my-trips/{trip_id}",
            json={"title": "Title Without Metadata Column", "metadata": {"notes": "ignored"}},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert fallback_patch.status_code == 200
        assert fallback_patch.json()["title"] == "Title Without Metadata Column"


def test_risk5_experimental_endpoints_disabled_by_default(
    isolated_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    token = create_access_token("flag-tester")
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("ENABLE_EXPERIMENTAL_IN_TRIP_COMMUNITY", "false")
    get_settings.cache_clear()
    _seed_active_users("flag-tester")

    with TestClient(app) as client:
        assert (
            client.post(
                "/assistant/in-trip/preview",
                json={"trip_id": "t1"},
                headers={"Authorization": f"Bearer {token}"},
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/assistant/in-trip/reconcile",
                json={"trip_id": "t1"},
                headers={"Authorization": f"Bearer {token}"},
            ).status_code
            == 404
        )
        assert client.get("/pois/poi_cau_rong/community-green-rating").status_code == 404
        assert (
            client.get(
                "/pois/poi_cau_rong/community-green-review",
                headers={"Authorization": f"Bearer {token}"},
            ).status_code
            == 404
        )
        assert (
            client.put(
                "/pois/poi_cau_rong/community-green-review",
                json={"rating": 5},
                headers={"Authorization": f"Bearer {token}"},
            ).status_code
            == 404
        )

    monkeypatch.setenv("ENABLE_EXPERIMENTAL_IN_TRIP_COMMUNITY", "true")
    get_settings.cache_clear()
    with TestClient(app) as client:
        # Routes pass the feature gate and hit request validation (422) rather than feature-gate 404
        preview_res = client.post(
            "/assistant/in-trip/preview",
            json={},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert preview_res.status_code == 422
        review_res = client.put(
            "/pois/poi_cau_rong/community-green-review",
            json={},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert review_res.status_code == 422
