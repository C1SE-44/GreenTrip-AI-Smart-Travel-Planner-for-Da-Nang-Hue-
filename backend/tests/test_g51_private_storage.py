"""Private storage lifecycle only; never connect to PostgreSQL or external services."""
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock

from fastapi.testclient import TestClient
import pytest

from app import main
from app.assistant import bootstrap, store, workspaces
from app.config import Settings


@pytest.fixture
def qa(tmp_path, monkeypatch):
    settings = Settings(_env_file=None, APP_ENV="test", DATABASE_URL="", TEST_DATABASE_PATH=str(tmp_path / "main.sqlite"))
    path = tmp_path / "nested" / "sessions.db"
    monkeypatch.setattr(store, "PATH", path)
    monkeypatch.setattr(main, "get_settings", lambda: settings)
    return settings, path


def seed():
    with store.session("qa-user", "qa-trip", "trip") as session:
        session["messages"].append({"role": "user", "content": "retain this"})
    with workspaces.connection() as db:
        db.execute("INSERT INTO trip_workspaces VALUES(?,?,?,?,0)", ("qa-trip", "qa-user", json.dumps({"transportPlan": {"mode": "CAR"}}), 1))


def snapshot(path):
    with sqlite3.connect(path) as db:
        sessions = db.execute("SELECT * FROM assistant_sessions ORDER BY 1").fetchall()
    with workspaces.connection() as db:
        trips = db.execute("SELECT * FROM trip_workspaces ORDER BY 1").fetchall()
    return sessions, trips


def test_first_start_creates_missing_directories_and_both_stores(qa):
    _, path = qa
    assert not path.exists()
    with TestClient(main.app) as client:
        assert client.get("/health").status_code == 200
        assert path.exists()
        assert path.with_name("sessions_trips.db").exists()
        seed()
    assert len(snapshot(path)[0]) == len(snapshot(path)[1]) == 1


def test_restart_and_repeated_bootstrap_preserve_existing_records(qa):
    settings, path = qa
    with TestClient(main.app):
        seed()
    before = snapshot(path)
    for _ in range(2):
        with TestClient(main.app):
            bootstrap.initialize_private_stores(settings)
            assert snapshot(path) == before
    # A separate interpreter has no module state from this process.
    script = '''
import json, sqlite3, sys
from pathlib import Path
from app.assistant import store, workspaces
from app.assistant.bootstrap import initialize_private_stores
from app.config import Settings
store.PATH=Path(sys.argv[1])
initialize_private_stores(Settings(_env_file=None, APP_ENV='test', DATABASE_URL='', TEST_DATABASE_PATH=str(store.PATH.with_name('main.sqlite'))))
with sqlite3.connect(store.PATH) as db:
    sessions=db.execute('SELECT * FROM assistant_sessions ORDER BY 1').fetchall()
with workspaces.connection() as db:
    trips=db.execute('SELECT * FROM trip_workspaces ORDER BY 1').fetchall()
print(json.dumps([sessions,trips]))
'''
    result = subprocess.run([sys.executable, "-c", script, str(path)], cwd=Path(__file__).resolve().parents[1],
                            text=True, capture_output=True, check=True, timeout=20)
    assert json.loads(result.stdout) == json.loads(json.dumps(before))


def test_short_concurrent_workspace_transactions_serialize_without_lost_update(qa):
    bootstrap.initialize_private_stores(qa[0])
    seed()
    def increment():
        with workspaces.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            revision = db.execute("SELECT revision FROM trip_workspaces WHERE trip_id='qa-trip'").fetchone()[0]
            time.sleep(.03)
            db.execute("UPDATE trip_workspaces SET revision=? WHERE trip_id='qa-trip'", (revision + 1,))
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(increment) for _ in range(2)]
        for future in futures: future.result(timeout=5)
    assert snapshot(qa[1])[1][0][3] == 3


def test_workspace_transaction_failure_rolls_back_and_releases_connection(qa):
    bootstrap.initialize_private_stores(qa[0]); seed()
    before = snapshot(qa[1])
    with pytest.raises(RuntimeError):
        with workspaces.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("UPDATE trip_workspaces SET revision=99")
            raise RuntimeError("injected failure")
    assert snapshot(qa[1]) == before
    with pytest.raises(sqlite3.ProgrammingError, match="closed"):
        db.execute("SELECT 1")


def test_session_failure_preserves_history_and_releases_writer_lock(qa):
    bootstrap.initialize_private_stores(qa[0]); seed()
    before = snapshot(qa[1])
    with pytest.raises(RuntimeError):
        with store.session("qa-user", "qa-trip", "trip") as session:
            session["messages"].append({"role": "user", "content": "do not commit"})
            raise RuntimeError("injected session failure")
    assert snapshot(qa[1]) == before
    with store.session("qa-user", "qa-trip", "trip") as session:
        assert len(session["messages"]) == 1


def test_long_writer_can_exhaust_busy_timeout_without_corrupting_workspace(qa, monkeypatch):
    bootstrap.initialize_private_stores(qa[0]); seed()
    before = snapshot(qa[1])
    connect = sqlite3.connect
    with connect(qa[1].with_name("sessions_trips.db")) as blocker:
        blocker.execute("BEGIN IMMEDIATE")
        # Same busy-timeout mechanism, shortened only for this controlled contention test.
        with monkeypatch.context() as patch:
            patch.setattr(sqlite3, "connect", lambda path, **_kwargs: connect(path, timeout=.03))
            with pytest.raises(sqlite3.OperationalError, match="locked"):
                with workspaces.connection() as db:
                    db.execute("BEGIN IMMEDIATE")
    assert snapshot(qa[1]) == before


def test_readonly_existing_database_fails_startup_without_losing_rows(qa, monkeypatch):
    bootstrap.initialize_private_stores(qa[0]); seed()
    before = snapshot(qa[1])
    connect = sqlite3.connect
    def readonly(path, **_kwargs):
        return connect(Path(path).as_uri() + "?mode=ro", uri=True)
    with monkeypatch.context() as patch:
        patch.setattr(sqlite3, "connect", readonly)
        with pytest.raises(RuntimeError, match="Private SQLite storage initialization failed"):
            with TestClient(main.app): pass
    assert snapshot(qa[1]) == before


def test_unwritable_directory_fails_startup_clearly(qa, monkeypatch):
    def deny(*_args, **_kwargs): raise PermissionError("controlled permission denial")
    monkeypatch.setattr(Path, "mkdir", deny)
    with pytest.raises(RuntimeError, match="writable persistent directory"):
        with TestClient(main.app): pass


def test_incompatible_workspace_schema_is_not_dropped_or_replaced(qa):
    qa[1].parent.mkdir(parents=True)
    path = qa[1].with_name("sessions_trips.db")
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE trip_workspaces(trip_id TEXT, data TEXT)")
        db.execute("INSERT INTO trip_workspaces VALUES('legacy','keep')")
    with pytest.raises(RuntimeError, match="schema and locks"):
        bootstrap.initialize_private_stores(qa[0])
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM trip_workspaces").fetchall() == [('legacy', 'keep')]


def production(**overrides):
    return Settings(_env_file=None, APP_ENV="production", JWT_SECRET_KEY="g51-secret-configured-for-test-only-2026",
                    DATABASE_URL="postgresql://qa-only-placeholder/not-contacted",
                    FRONTEND_URL="https://example.com",
                    PUBLIC_API_URL="https://example.com/api",
                    **{"APP_DATA_DIR": "", "ASSISTANT_STORE_PATH": "", **overrides})


@pytest.mark.parametrize("settings,reason", [
    (production(), "APP_DATA_DIR"),
    (production(APP_DATA_DIR="relative-data"), "absolute"),
])
def test_deployed_backend_rejects_missing_or_relative_storage(settings, reason, monkeypatch):
    init = Mock(); monkeypatch.setattr(store, "initialize_store", init)
    with pytest.raises(RuntimeError, match=reason): bootstrap.initialize_private_stores(settings)
    init.assert_not_called()


def test_deployed_backend_rejects_temp_storage_and_missing_postgres(qa):
    with pytest.raises(RuntimeError, match="temporary directory"):
        bootstrap.private_store_path(production(APP_DATA_DIR=str(qa[1].parent)))
    settings = production(APP_DATA_DIR=str(Path.home() / "mounted-qa-volume"))
    settings.DATABASE_URL = ""
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        bootstrap.initialize_private_stores(settings)


def test_config_resolves_absolute_persistent_directory_and_file_override_without_contacting_db(monkeypatch):
    root = Path.home() / "qa-volume-not-created"
    settings = production(APP_DATA_DIR=str(root))
    assert bootstrap.private_store_path(settings) == root.resolve() / "assistant_sessions.db"
    settings.ASSISTANT_STORE_PATH = str(root / "private.db")
    assert bootstrap.private_store_path(settings) == root.resolve() / "private.db"
    monkeypatch.setattr(store, "PATH", root / "original.db")
    session_init, workspace_init = Mock(), Mock()
    monkeypatch.setattr(store, "initialize_store", session_init)
    monkeypatch.setattr(workspaces, "initialize_store", workspace_init)
    bootstrap.initialize_private_stores(settings)
    session_init.assert_called_once(); workspace_init.assert_called_once()
    assert not root.exists()


def test_test_environment_derives_temporary_path_instead_of_checkout(qa, monkeypatch):
    monkeypatch.setattr(store, "PATH", store._DEFAULT_PATH)
    assert bootstrap.private_store_path(qa[0]) == Path(qa[0].TEST_DATABASE_PATH).parent / "assistant_sessions.db"
