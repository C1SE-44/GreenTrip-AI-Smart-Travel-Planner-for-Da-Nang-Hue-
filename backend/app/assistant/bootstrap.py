"""Prepare private SQLite stores, independently of the PostgreSQL application schema."""
from pathlib import Path
import sqlite3
import tempfile

from app.assistant import store, workspaces
from app.config import Settings


def private_store_path(settings: Settings) -> Path:
    deployed = settings.APP_ENV in {"production", "prod", "staging"}
    configured = settings.ASSISTANT_STORE_PATH.strip()
    directory = settings.APP_DATA_DIR.strip()
    if settings.APP_ENV == "test":
        # Respect explicitly isolated fixtures, never write a checkout/default store in tests.
        current = store.PATH.resolve()
        temp_root = Path(tempfile.gettempdir()).resolve()
        if current != store._DEFAULT_PATH.resolve() and current.is_relative_to(temp_root):
            return current
        if not settings.TEST_DATABASE_PATH:
            raise RuntimeError("TEST_DATABASE_PATH must point inside the system temporary directory.")
        path = Path(settings.TEST_DATABASE_PATH).resolve().with_name("assistant_sessions.db")
        if not path.is_relative_to(temp_root):
            raise RuntimeError("Private test storage must stay inside the system temporary directory.")
        return path
    if deployed and not (configured or directory):
        raise RuntimeError("Set APP_DATA_DIR or ASSISTANT_STORE_PATH to writable persistent storage before starting a deployed backend.")
    path = Path(configured) if configured else Path(directory) / "assistant_sessions.db" if directory else store.PATH
    if deployed:
        if not path.is_absolute():
            raise RuntimeError("Deployed private SQLite storage requires an absolute persistent path.")
        resolved = path.resolve()
        temporary_roots = [Path(tempfile.gettempdir()).resolve(), Path('/tmp').resolve(), Path('/var/tmp').resolve()]
        if any(resolved.is_relative_to(root) for root in temporary_roots):
            raise RuntimeError("Deployed private SQLite storage cannot use a temporary directory.")
    return path.resolve()


def initialize_private_stores(settings: Settings) -> None:
    if settings.APP_ENV in {"production", "prod", "staging"} and not settings.DATABASE_URL.strip():
        raise RuntimeError("DATABASE_URL is required for a deployed backend; private SQLite does not replace PostgreSQL.")
    store.PATH = private_store_path(settings)
    try:
        store.initialize_store()
        workspaces.initialize_store()
    except (OSError, sqlite3.Error) as exc:
        raise RuntimeError(
            "Private SQLite storage initialization failed: check writable persistent directory, database permissions, schema and locks."
        ) from exc
