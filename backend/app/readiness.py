"""Bounded read-only probes; no bootstrap, seeds or migrations."""
from contextlib import closing
import sqlite3

from psycopg import connect

from app.assistant import store
from app.config import Settings


def readiness_checks(settings: Settings) -> dict[str, bool]:
    checks = {"postgresql": False, "private_storage": False}
    if settings.DATABASE_URL.strip():
        try:
            with connect(settings.DATABASE_URL, connect_timeout=3, autocommit=True,
                         options="-c default_transaction_read_only=on -c statement_timeout=2000") as db:
                with db.cursor() as cursor:
                    for query in (
                        "SELECT 1", "SELECT postgis_version()",
                        "SELECT user_id,status FROM public.users LIMIT 0",
                        "SELECT poi_id,geom FROM public.pois LIMIT 0",
                        "SELECT trip_id,metadata_json FROM public.itineraries LIMIT 0",
                        "SELECT day_id,custom_segment_modes FROM public.itinerary_days LIMIT 0",
                    ):
                        cursor.execute(query)
            checks["postgresql"] = True
        except Exception:
            # Do not return or log connection strings, credentials or upstream exceptions.
            pass
    try:
        files = [(store.PATH, "SELECT user_id,scope,mode,state FROM assistant_sessions LIMIT 0"),
                 (store.PATH.with_name(store.PATH.stem + "_trips.db"), "SELECT trip_id,user_id,data,revision,deleted FROM trip_workspaces LIMIT 0")]
        for path, query in files:
            with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=1)) as db:
                db.execute(query)
        checks["private_storage"] = True
    except (OSError, sqlite3.Error):
        pass
    return checks
