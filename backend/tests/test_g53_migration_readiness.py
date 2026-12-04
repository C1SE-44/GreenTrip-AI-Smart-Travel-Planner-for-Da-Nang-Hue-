"""Source/manifest checks only: these do not execute PostgreSQL SQL."""
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "migrations"


def test_manifest_tracks_every_numbered_file_by_bytes_including_both_015():
    entries = json.loads((ROOT / "manifest.json").read_text())["migrations"]
    names = [entry["filename"] for entry in entries]
    assert names == sorted(path.name for path in ROOT.glob("[0-9]*.sql"))
    assert len(names) == len(set(names)) == 23
    assert [name for name in names if name.startswith("015_")] == [
        "015_add_itinerary_day_note.sql", "015_community_green_reviews.sql"
    ]
    assert names.index("021_widen_itinerary_ids_and_metadata.sql") < names.index(
        "022_allow_locked_disabled_user_status.sql"
    )
    for entry in entries:
        assert hashlib.sha256((ROOT / entry["filename"]).read_bytes().replace(b'\r\n', b'\n')).hexdigest() == entry["sha256"]


def test_status_migration_preserves_legacy_values_without_updating_accounts():
    old = (ROOT / "018_db_3nf_fk_indexes_and_audit.sql").read_text()
    sql = (ROOT / "022_allow_locked_disabled_user_status.sql").read_text()
    pattern = r"CHECK \(UPPER\(status\) IN \(([^)]+)\)\)"
    legacy = set(re.findall(r"'([^']+)'", re.search(pattern, old)[1]))
    allowed = set(re.findall(r"'([^']+)'", re.search(pattern, sql)[1]))
    assert allowed == legacy | {"LOCKED", "DISABLED"}
    executable = re.sub(r"--[^\n]*", "", sql)
    assert not re.search(r"\b(UPDATE|INSERT|DELETE|TRUNCATE)\b", executable, re.I)
    assert executable.strip().startswith("BEGIN;")
    assert executable.strip().endswith("COMMIT;")
    assert "conrelid = 'public.users'::regclass" in sql
    assert "conname = 'chk_users_status'" in sql and "contype = 'c'" in sql
    assert "IF status_expression IS NULL THEN" in sql
    assert "IF normalized_expression NOT IN" in sql
    assert sql.count("RAISE EXCEPTION") == 2
    assert "LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE" in sql
    assert "lock_timeout = '5s'" in sql and "statement_timeout = '30s'" in sql
    assert sql.index("IF normalized_expression NOT IN") < sql.index("DROP CONSTRAINT")
    assert "VALIDATE CONSTRAINT chk_users_status" in sql


def test_staging_documentation_keeps_baseline_and_runtime_gates_explicit():
    doc = (ROOT / "README.md").read_text(encoding="utf-8")
    for dependency in ("email_otps", "saved_places", "service_role", "PostGIS", "pg_trgm", "gen_random_uuid", "metadata_json"):
        assert dependency in doc
    for gate in ("INCOMPLETE", "BLOCKED", "schema-only", "pg_get_constraintdef", "Rollback"):
        assert gate in doc
