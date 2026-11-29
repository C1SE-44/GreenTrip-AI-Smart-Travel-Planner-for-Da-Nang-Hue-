from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
import sqlite3
import sys
import threading

from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.auth.service import create_access_token
from app.config import get_settings
from app.db import postgres
from app.main import app
from app.trips.itinerary_repository import save_itinerary
from app.trips.schedule_validation import vietnam_today
from app.trips.schemas import TripItinerarySyncRequest


@pytest.fixture
def isolated_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    test_db = tmp_path / "g2_trip_data_integrity.sqlite"
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("TEST_DATABASE_PATH", str(test_db))
    monkeypatch.setenv("ALLOW_SQLITE_FALLBACK", "true")
    monkeypatch.setenv("JWT_SECRET_KEY", "g2-trip-integrity-test-jwt-secret-key-32-chars")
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
                        (uid, f"User {uid[:12]}", f"{uid}@example.invalid"),
                    )
        conn.commit()


def _auth_header(user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


def _trip_payload(
    trip_id: str,
    *,
    title: str = "Hành trình Đà Nẵng V1",
    destination: str = "Đà Nẵng",
    start_offset_days: int = 10,
    version_tag: str = "v1",
    stop_count: int = 2,
    metadata: dict | None = None,
    expected_updated_at: str | None = None,
) -> dict:
    start = (vietnam_today() + timedelta(days=start_offset_days)).isoformat()
    day2 = (vietnam_today() + timedelta(days=start_offset_days + 1)).isoformat()
    stops_day1 = []
    for idx in range(stop_count):
        start_hour = 8 + idx * 2
        stops_day1.append(
            {
                "stop_id": f"stop-{trip_id}-{version_tag}-{idx}",
                "poi_id": None,
                "title": f"Điểm dừng {version_tag} #{idx + 1}",
                "city": "Đà Nẵng",
                "category": "canh-quan",
                "stop_type": "custom",
                "source": "manual",
                "sequence": idx,
                "duration_minutes": 60,
                "start_time": f"{start_hour:02d}:00",
                "end_time": f"{start_hour + 1:02d}:00",
                "latitude": 16.061,
                "longitude": 108.227,
            }
        )

    payload: dict = {
        "trip_id": trip_id,
        "title": title,
        "destination": destination,
        "start_date": start,
        "days_count": 2,
        "days": [
            {
                "day_id": f"day-1-{trip_id}-{version_tag}",
                "day_number": 1,
                "date": start,
                "title": f"Ngày 1 {version_tag}",
                "note": f"Ghi chú {version_tag}",
                "stops": stops_day1,
            },
            {
                "day_id": f"day-2-{trip_id}-{version_tag}",
                "day_number": 2,
                "date": day2,
                "title": f"Ngày 2 {version_tag}",
                "note": "",
                "stops": [],
            },
        ],
        "metadata": metadata if metadata is not None else {"peopleCount": 2, "version": version_tag},
    }
    if expected_updated_at is not None:
        payload["expected_updated_at"] = expected_updated_at
    return payload


def _snapshot_db(db_path: Path, trip_id: str) -> dict:
    conn = sqlite3.connect(str(db_path))
    try:
        itin = conn.execute(
            "SELECT trip_id, user_id, title, destination, start_date, days_count, updated_at, metadata_json "
            "FROM itineraries WHERE trip_id = ?",
            (trip_id,),
        ).fetchone()
        days = conn.execute(
            "SELECT day_id, trip_id, day_number, date, title, note "
            "FROM itinerary_days WHERE trip_id = ? ORDER BY day_number",
            (trip_id,),
        ).fetchall()
        stops = conn.execute(
            "SELECT s.stop_id, s.day_id, s.title, s.sequence, s.start_time, s.end_time "
            "FROM itinerary_stops s JOIN itinerary_days d ON s.day_id = d.day_id "
            "WHERE d.trip_id = ? ORDER BY d.day_number, s.sequence",
            (trip_id,),
        ).fetchall()
        all_days = conn.execute("SELECT COUNT(*) FROM itinerary_days").fetchone()[0]
        all_stops = conn.execute("SELECT COUNT(*) FROM itinerary_stops").fetchone()[0]
        return {
            "itinerary": itin,
            "days": days,
            "stops": stops,
            "all_days_count": all_days,
            "all_stops_count": all_stops,
        }
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# T048 — Transaction Failure / Partial Save / Rollback
# ---------------------------------------------------------------------------


def test_t048_save_succeeds_atomically_and_reads_updated_at_before_commit(
    isolated_env: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _seed_active_users("user-t048-atomic")
    headers = _auth_header("user-t048-atomic")
    events: list[tuple[str, str]] = []

    orig_execute = postgres.SQLiteCursorWrapper.execute
    orig_commit = postgres.SQLiteConnectionWrapper.commit

    def traced_execute(self, query: str, params=None):
        events.append(("exec", " ".join(query.split())))
        return orig_execute(self, query, params)

    def traced_commit(self):
        events.append(("commit", "COMMIT"))
        return orig_commit(self)

    with TestClient(app) as client:
        monkeypatch.setattr(postgres.SQLiteCursorWrapper, "execute", traced_execute)
        monkeypatch.setattr(postgres.SQLiteConnectionWrapper, "commit", traced_commit)

        v1 = _trip_payload("trip-t048-atomic", version_tag="v1")
        post_res = client.post("/my-trips", json=v1, headers=headers)
        assert post_res.status_code == 201
        post_body = post_res.json()
        assert "expected_updated_at" not in post_body
        assert post_body["updated_at"]

        commit_idx = next(i for i, item in enumerate(events) if item[0] == "commit")
        after_commit = [q for kind, q in events[commit_idx + 1 :] if "itineraries" in q.lower()]
        assert after_commit == []

        events.clear()
        v2 = _trip_payload(
            "trip-t048-atomic",
            title="Hành trình Đà Nẵng V2",
            version_tag="v2",
            expected_updated_at=post_body["updated_at"],
        )
        put_res = client.put("/trips/trip-t048-atomic/itinerary", json=v2, headers=headers)
        assert put_res.status_code == 200
        assert put_res.json()["title"] == "Hành trình Đà Nẵng V2"

        commit_idx_2 = next(i for i, item in enumerate(events) if item[0] == "commit")
        assert [q for _, q in events[commit_idx_2 + 1 :] if "itineraries" in q.lower()] == []


def test_t048_rollback_on_day_insert_failure_preserves_previous_trip(
    isolated_env: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _seed_active_users("user-t048-day-fail")
    headers = _auth_header("user-t048-day-fail")
    trip_id = "trip-t048-day-fail"

    with TestClient(app) as client:
        v1 = _trip_payload(trip_id, title="Bản gốc V1", version_tag="v1", stop_count=2)
        res = client.post("/my-trips", json=v1, headers=headers)
        assert res.status_code == 201
        before = _snapshot_db(isolated_env, trip_id)

        orig_execute = postgres.SQLiteCursorWrapper.execute

        def failing_day_insert(self, query: str, params=None):
            if "INSERT INTO public.itinerary_days" in query:
                raise sqlite3.OperationalError("injected failure on itinerary_days insert")
            return orig_execute(self, query, params)

        monkeypatch.setattr(postgres.SQLiteCursorWrapper, "execute", failing_day_insert)

        v2 = _trip_payload(
            trip_id,
            title="Bản hỏng V2",
            version_tag="v2",
            stop_count=3,
            metadata={"peopleCount": 9, "version": "v2"},
        )
        failed = client.post("/my-trips", json=v2, headers=headers)
        assert failed.status_code == 503

    assert _snapshot_db(isolated_env, trip_id) == before


def test_t048_rollback_on_second_stop_insert_failure_preserves_previous_trip(
    isolated_env: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _seed_active_users("user-t048-stop-fail")
    headers = _auth_header("user-t048-stop-fail")
    trip_id = "trip-t048-stop-fail"

    with TestClient(app) as client:
        v1 = _trip_payload(trip_id, title="Bản ổn định V1", version_tag="v1", stop_count=2)
        res = client.post("/my-trips", json=v1, headers=headers)
        assert res.status_code == 201
        before = _snapshot_db(isolated_env, trip_id)

        orig_execute = postgres.SQLiteCursorWrapper.execute
        stop_insert_calls = 0

        def fail_on_second_stop(self, query: str, params=None):
            nonlocal stop_insert_calls
            if "INSERT INTO public.itinerary_stops" in query:
                stop_insert_calls += 1
                if stop_insert_calls == 2:
                    raise sqlite3.OperationalError("injected failure on second stop")
            return orig_execute(self, query, params)

        monkeypatch.setattr(postgres.SQLiteCursorWrapper, "execute", fail_on_second_stop)

        v2 = _trip_payload(trip_id, title="Bản lỗi giữa chừng V2", version_tag="v2", stop_count=2)
        failed = client.put(f"/trips/{trip_id}/itinerary", json=v2, headers=headers)
        assert failed.status_code == 503

    assert _snapshot_db(isolated_env, trip_id) == before


def test_t048_rollback_on_initial_create_failure_leaves_no_orphan_parent(
    isolated_env: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _seed_active_users("user-t048-orphan")
    headers = _auth_header("user-t048-orphan")
    trip_id = "trip-t048-orphan"
    orig_execute = postgres.SQLiteCursorWrapper.execute

    def fail_on_stop_insert(self, query: str, params=None):
        if "INSERT INTO public.itinerary_stops" in query:
            raise sqlite3.OperationalError("injected stop failure during create")
        return orig_execute(self, query, params)

    monkeypatch.setattr(postgres.SQLiteCursorWrapper, "execute", fail_on_stop_insert)

    with TestClient(app) as client:
        v1 = _trip_payload(trip_id, title="Tạo mới lỗi", version_tag="v1", stop_count=1)
        failed = client.post("/my-trips", json=v1, headers=headers)
        assert failed.status_code == 503

    snapshot = _snapshot_db(isolated_env, trip_id)
    assert snapshot["itinerary"] is None
    assert snapshot["days"] == []
    assert snapshot["stops"] == []
    assert snapshot["all_days_count"] == 0
    assert snapshot["all_stops_count"] == 0


def test_t048_patch_metadata_rollback_preserves_day_dates_and_parent(
    isolated_env: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _seed_active_users("user-t048-patch-fail")
    headers = _auth_header("user-t048-patch-fail")
    trip_id = "trip-t048-patch-fail"

    with TestClient(app) as client:
        v1 = _trip_payload(trip_id, title="Tên trước PATCH", start_offset_days=10, version_tag="v1")
        created = client.post("/my-trips", json=v1, headers=headers)
        assert created.status_code == 201
        before = _snapshot_db(isolated_env, trip_id)

        orig_execute = postgres.SQLiteCursorWrapper.execute

        def fail_parent_update(self, query: str, params=None):
            if query.strip().startswith("UPDATE public.itineraries SET"):
                raise sqlite3.OperationalError("injected failure updating parent itineraries")
            return orig_execute(self, query, params)

        monkeypatch.setattr(postgres.SQLiteCursorWrapper, "execute", fail_parent_update)

        new_start = (vietnam_today() + timedelta(days=20)).isoformat()
        failed = client.patch(
            f"/my-trips/{trip_id}",
            json={"title": "Tên mới bị rollback", "start_date": new_start},
            headers=headers,
        )
        assert failed.status_code == 503

    assert _snapshot_db(isolated_env, trip_id) == before


# ---------------------------------------------------------------------------
# T047 — Concurrent Trip Editing / Optimistic Concurrency Control
# ---------------------------------------------------------------------------


def test_t047_post_my_trips_rejects_stale_expected_updated_at_with_409(isolated_env: Path) -> None:
    _seed_active_users("user-t047-post")
    headers = _auth_header("user-t047-post")
    trip_id = "trip-t047-post"

    with TestClient(app) as client:
        r1 = client.post("/my-trips", json=_trip_payload(trip_id, title="Ban đầu"), headers=headers)
        assert r1.status_code == 201
        u1 = r1.json()["updated_at"]

        client_a = client.post(
            "/my-trips",
            json=_trip_payload(trip_id, title="Bản A thắng", version_tag="a", expected_updated_at=u1),
            headers=headers,
        )
        assert client_a.status_code == 201
        u2 = client_a.json()["updated_at"]
        assert u2 != u1

        client_b_stale = client.post(
            "/my-trips",
            json=_trip_payload(trip_id, title="Bản B cũ", version_tag="b", expected_updated_at=u1),
            headers=headers,
        )
        assert client_b_stale.status_code == 409

        latest = client.get(f"/my-trips/{trip_id}", headers=headers)
        assert latest.status_code == 200
        assert latest.json()["title"] == "Bản A thắng"
        assert latest.json()["days"][0]["stops"][0]["title"] == "Điểm dừng a #1"


def test_t047_put_itinerary_rejects_stale_expected_updated_at_with_409(isolated_env: Path) -> None:
    _seed_active_users("user-t047-put")
    headers = _auth_header("user-t047-put")
    trip_id = "trip-t047-put"

    with TestClient(app) as client:
        r1 = client.put(f"/trips/{trip_id}/itinerary", json=_trip_payload(trip_id, title="Ban đầu"), headers=headers)
        assert r1.status_code == 200
        u1 = r1.json()["updated_at"]

        r2 = client.put(
            f"/trips/{trip_id}/itinerary",
            json=_trip_payload(trip_id, title="Bản cập nhật mới", version_tag="a", expected_updated_at=u1),
            headers=headers,
        )
        assert r2.status_code == 200
        assert r2.json()["updated_at"] != u1

        stale_put = client.put(
            f"/trips/{trip_id}/itinerary",
            json=_trip_payload(trip_id, title="Ghi đè cũ", version_tag="b", expected_updated_at=u1),
            headers=headers,
        )
        assert stale_put.status_code == 409

        latest = client.get(f"/trips/{trip_id}/itinerary", headers=headers)
        assert latest.status_code == 200
        assert latest.json()["title"] == "Bản cập nhật mới"


def test_t047_patch_metadata_rejects_stale_expected_updated_at_with_409(isolated_env: Path) -> None:
    _seed_active_users("user-t047-patch")
    headers = _auth_header("user-t047-patch")
    trip_id = "trip-t047-patch"

    with TestClient(app) as client:
        created = client.post("/my-trips", json=_trip_payload(trip_id, title="Tên gốc"), headers=headers)
        assert created.status_code == 201
        u1 = created.json()["updated_at"]

        patch_ok = client.patch(
            f"/my-trips/{trip_id}",
            json={"title": "Tên từ tab 1", "expected_updated_at": u1},
            headers=headers,
        )
        assert patch_ok.status_code == 200
        u2 = patch_ok.json()["updated_at"]
        assert u2 != u1

        patch_stale = client.patch(
            f"/my-trips/{trip_id}",
            json={"title": "Tên từ tab 2 bị cũ", "expected_updated_at": u1},
            headers=headers,
        )
        assert patch_stale.status_code == 409

        latest = client.get(f"/my-trips/{trip_id}", headers=headers)
        assert latest.status_code == 200
        assert latest.json()["title"] == "Tên từ tab 1"


def test_t047_cross_route_conflicts_between_post_put_and_patch(isolated_env: Path) -> None:
    _seed_active_users("user-t047-cross")
    headers = _auth_header("user-t047-cross")
    trip_id = "trip-t047-cross"

    with TestClient(app) as client:
        created = client.post("/my-trips", json=_trip_payload(trip_id, title="Khởi tạo"), headers=headers)
        assert created.status_code == 201
        u1 = created.json()["updated_at"]

        patched = client.patch(
            f"/my-trips/{trip_id}",
            json={"title": "Sửa qua PATCH", "expected_updated_at": u1},
            headers=headers,
        )
        assert patched.status_code == 200
        u2 = patched.json()["updated_at"]
        assert u2 != u1

        assert (
            client.post(
                "/my-trips",
                json=_trip_payload(trip_id, title="POST cũ", expected_updated_at=u1),
                headers=headers,
            ).status_code
            == 409
        )
        assert (
            client.put(
                f"/trips/{trip_id}/itinerary",
                json=_trip_payload(trip_id, title="PUT cũ", expected_updated_at=u1),
                headers=headers,
            ).status_code
            == 409
        )

        posted = client.post(
            "/my-trips",
            json=_trip_payload(trip_id, title="POST hợp lệ", expected_updated_at=u2),
            headers=headers,
        )
        assert posted.status_code == 201
        u3 = posted.json()["updated_at"]
        assert u3 != u2

        assert (
            client.patch(
                f"/my-trips/{trip_id}",
                json={"title": "PATCH cũ", "expected_updated_at": u2},
                headers=headers,
            ).status_code
            == 409
        )


def test_t047_missing_sentinel_blocks_duplicate_create_and_matches_assistant_caller(isolated_env: Path) -> None:
    _seed_active_users("user-t047-missing")
    headers = _auth_header("user-t047-missing")

    # Direct repository call matching backend/app/assistant/service.py:1434-1438
    req1 = TripItinerarySyncRequest(**_trip_payload("trip-t047-assistant-create", title="Tạo từ assistant"))
    created_repo = save_itinerary(req1, "user-t047-missing", expected_updated_at="__missing__")
    assert created_repo.trip_id == "trip-t047-assistant-create"

    with pytest.raises(HTTPException) as exc_info:
        save_itinerary(req1, "user-t047-missing", expected_updated_at="__missing__")
    assert exc_info.value.status_code == 409

    # HTTP route with expected_updated_at="__missing__"
    with TestClient(app) as client:
        first = client.post(
            "/my-trips",
            json=_trip_payload("trip-t047-http-missing", title="Tạo mới một lần", expected_updated_at="__missing__"),
            headers=headers,
        )
        assert first.status_code == 201

        second = client.post(
            "/my-trips",
            json=_trip_payload("trip-t047-http-missing", title="Ghi đè nhầm", expected_updated_at="__missing__"),
            headers=headers,
        )
        assert second.status_code == 409


def test_t047_deleted_trip_cannot_be_silently_resurrected_with_stale_token(isolated_env: Path) -> None:
    _seed_active_users("user-t047-deleted")
    headers = _auth_header("user-t047-deleted")
    trip_id = "trip-t047-deleted"

    with TestClient(app) as client:
        created = client.post("/my-trips", json=_trip_payload(trip_id, title="Sắp bị xóa"), headers=headers)
        assert created.status_code == 201
        u1 = created.json()["updated_at"]

        deleted = client.delete(f"/my-trips/{trip_id}", headers=headers)
        assert deleted.status_code == 200

        resurrect = client.post(
            "/my-trips",
            json=_trip_payload(trip_id, title="Ghi đè sau khi xóa", expected_updated_at=u1),
            headers=headers,
        )
        assert resurrect.status_code == 409
        assert client.get(f"/my-trips/{trip_id}", headers=headers).status_code == 404


def test_t047_ownership_denial_precedes_concurrency_check(isolated_env: Path) -> None:
    _seed_active_users("owner-t047", "attacker-t047")
    owner_headers = _auth_header("owner-t047")
    attacker_headers = _auth_header("attacker-t047")
    trip_id = "trip-t047-idor"

    with TestClient(app) as client:
        created = client.post("/my-trips", json=_trip_payload(trip_id, title="Riêng tư"), headers=owner_headers)
        assert created.status_code == 201
        u1 = created.json()["updated_at"]

        for candidate_expected in (u1, "2020-01-01T00:00:00+00:00", "__missing__"):
            assert (
                client.post(
                    "/my-trips",
                    json=_trip_payload(trip_id, title="Cướp", expected_updated_at=candidate_expected),
                    headers=attacker_headers,
                ).status_code
                == 404
            )
            assert (
                client.put(
                    f"/trips/{trip_id}/itinerary",
                    json=_trip_payload(trip_id, title="Cướp", expected_updated_at=candidate_expected),
                    headers=attacker_headers,
                ).status_code
                == 404
            )
            assert (
                client.patch(
                    f"/my-trips/{trip_id}",
                    json={"title": "Cướp", "expected_updated_at": candidate_expected},
                    headers=attacker_headers,
                ).status_code
                == 403
            )


def test_t047_multithreaded_concurrent_writes_prevent_silent_lost_update(isolated_env: Path) -> None:
    _seed_active_users("user-t047-race")
    headers = _auth_header("user-t047-race")
    trip_id = "trip-t047-race"

    with TestClient(app) as client:
        created = client.post("/my-trips", json=_trip_payload(trip_id, title="Gốc V1"), headers=headers)
        assert created.status_code == 201
        u1 = created.json()["updated_at"]

    barrier = threading.Barrier(2)

    def submit_update(label: str) -> tuple[int, dict]:
        payload = _trip_payload(
            trip_id,
            title=f"Cập nhật {label}",
            version_tag=label,
            expected_updated_at=u1,
        )
        with TestClient(app) as thread_client:
            barrier.wait(timeout=5)
            response = thread_client.post("/my-trips", json=payload, headers=headers)
            return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_a = pool.submit(submit_update, "threadA")
        f_b = pool.submit(submit_update, "threadB")
        res_a = f_a.result(timeout=15)
        res_b = f_b.result(timeout=15)

    statuses = sorted([res_a[0], res_b[0]])
    assert statuses == [201, 409]

    winner_label = "threadA" if res_a[0] == 201 else "threadB"
    with TestClient(app) as client:
        stored = client.get(f"/my-trips/{trip_id}", headers=headers)
        assert stored.status_code == 200
        body = stored.json()
        assert body["title"] == f"Cập nhật {winner_label}"
        assert body["days"][0]["stops"][0]["title"] == f"Điểm dừng {winner_label} #1"


def test_t047_invalid_expected_updated_at_returns_422_and_omitted_stays_backward_compatible(
    isolated_env: Path,
) -> None:
    _seed_active_users("user-t047-compat")
    headers = _auth_header("user-t047-compat")
    trip_id = "trip-t047-compat"

    with TestClient(app) as client:
        bad_post = client.post(
            "/my-trips",
            json={**_trip_payload(trip_id), "expected_updated_at": "not-a-timestamp"},
            headers=headers,
        )
        assert bad_post.status_code == 422

        bad_patch = client.patch(
            f"/my-trips/{trip_id}",
            json={"title": "ABC", "expected_updated_at": "not-a-timestamp"},
            headers=headers,
        )
        assert bad_patch.status_code == 422

        first = client.post("/my-trips", json=_trip_payload(trip_id, title="Không token 1"), headers=headers)
        assert first.status_code == 201

        second = client.post("/my-trips", json=_trip_payload(trip_id, title="Không token 2"), headers=headers)
        assert second.status_code == 201
        assert second.json()["title"] == "Không token 2"

        unversioned_patch = client.patch(
            f"/my-trips/{trip_id}",
            json={"title": "Không token PATCH"},
            headers=headers,
        )
        assert unversioned_patch.status_code == 200
        assert unversioned_patch.json()["title"] == "Không token PATCH"
