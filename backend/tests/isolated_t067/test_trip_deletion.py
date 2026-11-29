"""Run with --confcutdir=tests/isolated_t067; reuse the isolated actual G2 SQLite writer."""
import ast
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import json
from pathlib import Path
import sqlite3
import sys
import threading
import types

import pytest

if not any(a.startswith("--confcutdir=") and "isolated_t067" in a for a in sys.argv):
    pytest.skip("Run T067 separately; infrastructure stubs must not affect other suites.", allow_module_level=True)

# Reuse C6.2B's infrastructure/fixture definitions without collecting/running its tests.
# Remove only its isolated invocation guard; no application config or services are loaded.
path = Path(__file__).resolve().parents[1] / "isolated_c62b/test_apply_recovery.py"
tree = ast.parse(path.read_text(encoding="utf-8"))
tree.body = [n for n in tree.body if not (isinstance(n, ast.If) and "pytest.skip(" in ast.unparse(n))]
helpers = types.ModuleType("_t067_recovery_helpers")
helpers.__file__ = str(path)
sys.modules[helpers.__name__] = helpers
exec(compile(tree, str(path), "exec"), helpers.__dict__)
qa = helpers.qa
service, store, workspaces, repository = helpers.service, helpers.store, helpers.workspaces, helpers.repository
Crash = helpers.Crash
from fastapi import HTTPException
from app.trips.schemas import TripItinerarySyncRequest
sys.modules["app.trips.pdf_service"] = types.SimpleNamespace(generate_itinerary_pdf=helpers.forbidden, sanitize_pdf_filename=helpers.forbidden)
from app.trips import my_trips_router as router


def transport():
    return {"version":1,"confirmedAlternatives":[{"alternativeId":"confirmed","itineraryFingerprint":"a"*64,
        "selections":[{"legId":"leg-1","mode":"CAR","selectedAt":"2035-01-01T00:00:00+07:00"}]}]}


def save_transport():
    data=workspaces.get_workspace("trip-A","A")
    revision=data.pop("workspaceRevision")
    data.update(destination="Huế",transportPlan=transport())
    return workspaces.put_workspace("trip-A",workspaces.WorkspaceWrite(data=data,expected_revision=revision),"A")


def delete(user="A",trip="trip-A"):
    return router.delete_my_trip(trip,current_user_id=user)


def assert_deleted(qa):
    with pytest.raises(HTTPException) as error:
        qa.read()
    assert error.value.status_code==410  # Workspace tombstone prevents assistant restore, too.
    with pytest.raises(HTTPException) as error:
        repository.get_itinerary_with_ownership("trip-A","A")
    assert error.value.status_code==404
    with pytest.raises(HTTPException) as error:
        workspaces.get_workspace("trip-A","A")
    assert error.value.status_code==410
    listed=workspaces.list_workspaces("A")
    assert listed=={"items":[],"deleted_ids":["trip-A"]}
    data,revision=qa.workspace()
    assert data=={"id":"trip-A","_tripDeletion":{"status":"COMPLETE"}}


def test_save_transport_delete_workspace_unavailable_and_stale_put_rejected(qa):
    previous=save_transport()
    assert previous["transportPlan"]==transport()
    result=delete()
    assert result.success is True
    assert_deleted(qa)
    previous.pop("workspaceRevision")
    with pytest.raises(HTTPException) as error:
        workspaces.put_workspace("trip-A",workspaces.WorkspaceWrite(data=previous,expected_revision=2),"A")
    assert error.value.status_code==410


def test_trip_without_workspace_creates_only_a_safe_tombstone(qa):
    with workspaces.connection() as db:
        db.execute("DELETE FROM trip_workspaces")
    assert delete().success
    assert_deleted(qa)


def test_repeated_delete_is_owner_bound_and_does_not_bump_revision(qa):
    save_transport()
    assert delete().success
    after=qa.workspace()
    assert delete().success and qa.workspace()==after
    with pytest.raises(HTTPException) as error:
        delete("B")
    assert error.value.status_code==403 and qa.workspace()==after
    with pytest.raises(HTTPException) as error:
        delete(trip="never-existed")
    assert error.value.status_code==404


def test_foreign_trip_delete_preserves_both_stores(qa):
    save_transport()
    before=qa.read(),qa.workspace()
    with pytest.raises(HTTPException) as error:
        delete("B")
    assert error.value.status_code==403
    assert (qa.read(),qa.workspace())==before


def test_mismatched_workspace_owner_is_never_cleaned(qa):
    before=qa.read()
    with workspaces.connection() as db:
        db.execute("UPDATE trip_workspaces SET user_id='B'")
    workspace=qa.workspace()
    with pytest.raises(HTTPException) as error:
        delete()
    assert error.value.status_code==403 and qa.workspace()==workspace
    assert repository.get_itinerary_with_ownership("trip-A","A").model_dump(mode="json")==before


def test_sqlite_prepare_failure_happens_before_pg_delete(qa,monkeypatch):
    save_transport()
    before=qa.read(),qa.workspace()
    monkeypatch.setattr(workspaces,"prepare_trip_deletion",lambda *a:(_ for _ in ()).throw(OSError("local storage unavailable")))
    with pytest.raises(HTTPException) as error:
        delete()
    assert error.value.status_code==503 and error.value.detail["code"]=="TRIP_DELETION_RECONCILIATION_REQUIRED"
    assert not error.value.detail.get("itinerary_deleted")
    assert (qa.read(),qa.workspace())==before


def test_sqlite_cleanup_failure_after_pg_delete_is_hidden_and_retryable(qa,monkeypatch):
    save_transport()
    finalize=workspaces.finalize_trip_deletion
    monkeypatch.setattr(workspaces,"finalize_trip_deletion",lambda *a:(_ for _ in ()).throw(OSError("cleanup unavailable")))
    with pytest.raises(HTTPException) as error:
        delete()
    assert error.value.status_code==503 and error.value.detail["itinerary_deleted"] is True
    assert workspaces.trip_deletion_state("trip-A","A")=={"status":"PENDING"}
    with pytest.raises(HTTPException) as error:
        workspaces.get_workspace("trip-A","A")
    assert error.value.status_code==410
    assert workspaces.list_workspaces("A")["items"]==[]
    with pytest.raises(HTTPException) as error:
        delete("B")
    assert error.value.status_code==403
    qa.restart()
    monkeypatch.setattr(workspaces,"finalize_trip_deletion",finalize)
    assert delete().success
    assert_deleted(qa)


def test_crash_after_primary_commit_uses_durable_owner_tombstone_after_restart(qa,monkeypatch):
    save_transport()
    finalize=workspaces.finalize_trip_deletion
    monkeypatch.setattr(workspaces,"finalize_trip_deletion",lambda *a:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        delete()
    qa.restart()
    monkeypatch.setattr(workspaces,"finalize_trip_deletion",finalize)
    assert delete().success
    assert_deleted(qa)


@pytest.mark.parametrize("committed",[False,True])
def test_primary_failure_or_lost_response_keeps_retry_information(qa,monkeypatch,committed):
    save_transport()
    original=router.delete_user_itinerary
    def fail(*a,**k):
        if committed:original(*a,**k)
        raise HTTPException(503,"Primary response unavailable")
    monkeypatch.setattr(router,"delete_user_itinerary",fail)
    with pytest.raises(HTTPException) as error:
        delete()
    assert error.value.status_code==503
    assert workspaces.trip_deletion_state("trip-A","A")["status"]=="PENDING"
    with pytest.raises(HTTPException) as error:
        workspaces.get_workspace("trip-A","A")
    assert error.value.status_code==410
    monkeypatch.setattr(router,"delete_user_itinerary",original)
    assert delete().success
    assert_deleted(qa)


def test_owned_legacy_orphan_can_be_cleaned_without_touching_another_user(qa):
    save_transport()
    repository.delete_user_itinerary("trip-A","A")  # Old backend defect left this workspace active.
    assert workspaces.get_workspace("trip-A","A")["transportPlan"]==transport()
    with pytest.raises(HTTPException) as error:
        delete("B")
    assert error.value.status_code==403
    assert delete().success
    assert_deleted(qa)


def test_pending_assistant_journal_blocks_delete_until_reconciled(qa,monkeypatch):
    request=qa.draft()
    original=service.save_itinerary
    monkeypatch.setattr(service,"save_itinerary",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    before=qa.read(),qa.workspace()
    with pytest.raises(HTTPException) as error:
        delete()
    assert error.value.status_code==409 and (qa.read(),qa.workspace())==before
    assert service.reconcile_in_trip_apply("A","trip-A")["status"]=="NOT_APPLIED"
    monkeypatch.setattr(service,"save_itinerary",original)
    assert delete().success


def test_delete_waits_for_active_assistant_apply_before_cleanup(qa,monkeypatch):
    save_transport()
    request=qa.draft()
    writer_started=threading.Event()
    delete_attempted=threading.Event()
    original_save=service.save_itinerary
    original_sessions=store.trip_sessions
    def write(*a,**k):
        writer_started.set()
        assert delete_attempted.wait(3)
        return original_save(*a,**k)
    @contextmanager
    def deletion_lock(*a,**k):
        delete_attempted.set()
        with original_sessions(*a,**k) as states:
            yield states
    monkeypatch.setattr(service,"save_itinerary",write)
    monkeypatch.setattr(store,"trip_sessions",deletion_lock)
    with ThreadPoolExecutor(max_workers=2) as pool:
        apply=pool.submit(service.apply,"A",request)
        assert writer_started.wait(3)
        deletion=pool.submit(delete)
        assert apply.result(timeout=6)["action"]=="itinerary_saved"
        assert deletion.result(timeout=6).success
    assert_deleted(qa)


def test_old_workspace_delete_is_idempotent_and_retains_pending_journal_guard(qa):
    assert workspaces.delete_workspace("trip-A","A")=={"deleted":True}
    before=qa.workspace()
    assert workspaces.delete_workspace("trip-A","A")=={"deleted":True} and qa.workspace()==before
    with pytest.raises(HTTPException) as error:
        workspaces.delete_workspace("trip-A","B")
    assert error.value.status_code==403


def test_client_cannot_forge_deletion_receipt(qa):
    with pytest.raises(ValueError):
        workspaces.WorkspaceWrite(data={"id":"trip-A","title":"Trip","destination":"Huế","_tripDeletion":{"status":"COMPLETE"}})
    assert "_tripDeletion" not in workspaces.get_workspace("trip-A","A")
