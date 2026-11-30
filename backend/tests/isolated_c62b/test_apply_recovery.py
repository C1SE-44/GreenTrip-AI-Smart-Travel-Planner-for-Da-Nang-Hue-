"""Run separately with --confcutdir=tests/isolated_c62b; actual SQLite G2 writer/journal, no external services."""
import ast
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from copy import deepcopy
import importlib
import json
from pathlib import Path
import re
import socket
import sqlite3
import sys
import threading
import types
from typing import Any
from uuid import UUID

import pytest
import httpx
from psycopg.errors import UniqueViolation

if not any(a.startswith("--confcutdir=") and "isolated_c62b" in a for a in sys.argv):
    pytest.skip("Run isolated C6.2B separately to keep infrastructure stubs out of other suites.", allow_module_level=True)

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
def forbidden(*a, **k):
    raise AssertionError("External DB/network/model access forbidden")
def stub(name, **values):
    mod = types.ModuleType(name)
    mod.__dict__.update(values)
    sys.modules[name] = mod
    return mod
stub("app.config", get_settings=forbidden, require_experimental_in_trip_community=forbidden)
stub("app.auth.dependencies", get_current_user_id=forbidden)
stub("app.pois.repository", list_pois=forbidden)
pg = stub("app.db.postgres", get_connection=forbidden, Any=Any, re=re, sqlite3=sqlite3, UUID=UUID, UniqueViolation=UniqueViolation)
tree = ast.parse((ROOT / "app/db/postgres.py").read_text(encoding="utf-8"))
nodes = [n for n in tree.body if isinstance(n, (ast.ClassDef, ast.FunctionDef)) and n.name in {
    "_adapt_sqlite_param", "_sqlite_custom_like", "SQLiteCursorWrapper", "SQLiteConnectionWrapper"}]
exec(compile(ast.Module(body=nodes, type_ignores=[]), "db/postgres.py", "exec"), pg.__dict__)

from fastapi import HTTPException
from app.assistant import service, store, workspaces
from app.assistant.schemas import ApplyRequest
from app.trips import itinerary_repository as repository
from app.trips.schemas import TripItinerarySyncRequest


class Crash(BaseException):
    """Simulated process death bypasses application exception recovery; SQLite contexts roll back."""


@pytest.fixture
def qa(tmp_path, monkeypatch):
    monkeypatch.setattr(socket.socket, "connect", forbidden)
    monkeypatch.setattr(socket, "create_connection", forbidden)
    monkeypatch.setattr(socket, "getaddrinfo", forbidden)
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", forbidden)
    monkeypatch.setattr(service, "extract", forbidden)
    monkeypatch.setattr(service, "catalogue", forbidden)
    session_path = tmp_path / "sessions.db"
    trip_path = tmp_path / "itineraries.db"
    monkeypatch.setattr(store, "PATH", session_path)
    store.initialize_store()
    workspaces.initialize_store()
    def connect():
        return pg.SQLiteConnectionWrapper(sqlite3.connect(trip_path, timeout=3, check_same_thread=False))
    for mod in (pg, repository, service, workspaces):
        monkeypatch.setattr(mod, "get_connection", connect)
    before = {"trip_id":"trip-A", "title":"Before", "destination":"Huế", "start_date":"2035-01-01", "days_count":1,
        "days":[{"day_id":"day-A", "day_number":1, "date":"2035-01-01", "title":"Day 1", "stops":[
            {"stop_id":sid,"title":sid,"poi_id":None,"stop_type":"custom","source":"manual","sequence":i,
             "start_time":f"{9+i*2:02}:00","end_time":f"{10+i*2:02}:00","duration_minutes":60}
            for i,sid in enumerate(["visited","skipped","future"])]}], "metadata":{"ideas":["idea-A"]}}
    repository.save_itinerary(TripItinerarySyncRequest.model_validate(before), "A")
    progress = {"version":1,"stops":[{"stopId":sid,"status":status,"statusUpdatedAt":"2035-01-01T09:00:00+07:00"}
        for sid,status in [("visited","VISITED"),("skipped","SKIPPED")]],"movements":[]}
    with workspaces.connection() as db:
        db.execute("INSERT INTO trip_workspaces VALUES(?,?,?,?,0)",("trip-A","A",json.dumps({"id":"trip-A","title":"Before","actualProgress":progress}),1))
    def read():
        return service.owned_itinerary("trip-A","A")
    def draft(slot=1, *, in_trip=True, title="After", draft_id=None):
        current=read()
        after=TripItinerarySyncRequest.model_validate(current).model_dump(mode="json")
        after["title"]=title
        value={"id":draft_id or f"draft-{slot}","kind":"itinerary","before_digest":service.digest(current),"itinerary":after,"warnings":[]}
        if in_trip:
            value["in_trip"]={"workspace_revision":workspaces.load_if_registered("trip-A","A")["workspaceRevision"],
                "locked_stop_ids":["visited","skipped"],"affected_stop_ids":[],"fixed_stop_ids":["visited","skipped"],"progress_snapshot":deepcopy(progress)}
        with store.session("A","trip-A","planner",slot) as state:
            state["draft"]=value
            state["plan_base"]=current
            state["plan_base_digest"]=service.digest(current)
            state["plan_edits"]={"example":True}
        return ApplyRequest(trip_id="trip-A", draft_id=value["id"], conversation_id=slot)
    def restart():
        # Modules hold no session state; reopen the on-disk stores as a restarted process would.
        importlib.reload(store)
        monkeypatch.setattr(store,"PATH",session_path)
        store.initialize_store()
        workspaces.initialize_store()
    def workspace():
        with workspaces.connection() as db:
            row=db.execute("SELECT data,revision FROM trip_workspaces WHERE trip_id='trip-A'").fetchone()
            return json.loads(row[0]),row[1]
    yield types.SimpleNamespace(read=read,draft=draft,restart=restart,workspace=workspace,progress=progress,trip_path=trip_path)


def outcome(fn):
    try:
        return fn()
    except HTTPException as exc:
        return exc


@pytest.mark.parametrize("same_slot", [True,False])
@pytest.mark.parametrize("in_trip", [False,True])
def test_actual_g2_revision_guard_prevents_two_apply_overwrites(qa,monkeypatch,same_slot,in_trip):
    first=qa.draft(1,in_trip=in_trip,title="First")
    second=first if same_slot else qa.draft(2,in_trip=in_trip,title="Second")
    original_read=service.owned_itinerary
    barrier=threading.Barrier(2)
    snapshots=[]
    def synchronized_read(*args):
        value=original_read(*args)
        snapshots.append(value["updated_at"])
        barrier.wait(timeout=3)
        return value
    monkeypatch.setattr(service,"owned_itinerary",synchronized_read)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[pool.submit(outcome,lambda request=req:service.apply("A",request)) for req in (first,second)]
        results=[future.result(timeout=6) for future in futures]
    assert snapshots[0]==snapshots[1]
    assert sum(isinstance(r,dict) for r in results)==1
    assert [r.status_code for r in results if isinstance(r,HTTPException)]==[409]
    current=original_read("trip-A","A")
    winner=next(r for r in results if isinstance(r,dict))
    assert current==winner["itinerary"]
    if not same_slot:
        losing_slot=2 if current["title"]=="First" else 1
        with store.session("A","trip-A","planner",losing_slot) as state:
            assert state["draft"] is not None


def test_stale_revision_from_non_assistant_editor_is_not_overwritten(qa,monkeypatch):
    request=qa.draft(in_trip=False)
    original_save=service.save_itinerary
    def concurrent_editor(payload,user_id,**kwargs):
        other=payload.model_copy(update={"title":"External editor"})
        repository.save_itinerary(other,user_id,expected_updated_at=kwargs["expected_updated_at"])
        return original_save(payload,user_id,**kwargs)
    monkeypatch.setattr(service,"save_itinerary",concurrent_editor)
    with pytest.raises(HTTPException) as error:
        service.apply("A",request)
    assert error.value.status_code==409 and qa.read()["title"]=="External editor"


def test_crash_after_itinerary_commit_reconciles_and_clears_only_its_draft(qa,monkeypatch):
    request=qa.draft()
    original=workspaces.reconcile_in_trip_apply
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    assert qa.read()["title"]=="After" and "_inTripApply" in qa.workspace()[0]
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",original)
    qa.restart()
    result=service.reconcile_in_trip_apply("A","trip-A")
    assert result["status"]=="APPLIED"
    with store.session("A","trip-A","planner") as state:
        assert state["draft"] is None
        assert "plan_base" not in state and state["plan_edits"]=={}
    assert result["actual_progress"]==qa.progress


def test_crash_after_workspace_finalize_recovers_from_receipt(qa,monkeypatch):
    request=qa.draft(slot=2)
    original=store.session
    @contextmanager
    def crash_session(*args,**kwargs):
        with original(*args,**kwargs) as state:
            yield state
            raise Crash()
    monkeypatch.setattr(store,"session",crash_session)
    with pytest.raises(Crash):
        service.apply("A",request)
    monkeypatch.setattr(store,"session",original)
    data,revision=qa.workspace()
    assert "_inTripApply" not in data and data["_lastInTripApply"]["outcome"]=="APPLIED"
    qa.restart()
    assert service.reconcile_in_trip_apply("A","trip-A")["status"]=="CLEAN"
    with store.session("A","trip-A","planner",2) as state:
        assert state["draft"] is None


def test_crash_before_save_cancels_intent_without_losing_progress(qa,monkeypatch):
    request=qa.draft()
    before=qa.read()
    monkeypatch.setattr(service,"save_itinerary",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    assert "_inTripApply" in qa.workspace()[0]
    qa.restart()
    result=service.reconcile_in_trip_apply("A","trip-A")
    assert result["status"]=="NOT_APPLIED" and qa.read()==before
    data,revision=qa.workspace()
    assert "_inTripApply" not in data and data["actualProgress"]==qa.progress
    assert data["_lastInTripApply"]["outcome"]=="NOT_APPLIED"
    with pytest.raises(HTTPException) as error:
        service.apply("A",request)
    assert error.value.status_code==409  # Workspace revision changed; a fresh preview is required.
    assert qa.read()==before


def test_pending_retry_requires_recovery_without_duplicate_save(qa,monkeypatch):
    request=qa.draft()
    original_save=service.save_itinerary
    writes=[]
    def save(*a,**k):
        result=original_save(*a,**k)
        writes.append(result.updated_at)
        return result
    monkeypatch.setattr(service,"save_itinerary",save)
    original_finalize=workspaces.reconcile_in_trip_apply
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    with pytest.raises(HTTPException) as error:
        service.apply("A",request)
    assert error.value.status_code==409 and error.value.detail["code"]=="IN_TRIP_RECONCILIATION_REQUIRED"
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",original_finalize)
    qa.restart()
    assert service.reconcile_in_trip_apply("A","trip-A")["status"]=="APPLIED"
    assert service.reconcile_in_trip_apply("A","trip-A")["status"]=="CLEAN"
    with pytest.raises(HTTPException) as error:
        service.apply("A",request)
    assert error.value.status_code==409 and len(writes)==1
    with store.session("A","trip-A","planner") as state:
        assert len([m for m in state["messages"] if m.get("action")=="itinerary_saved"])==1


def test_lost_workspace_finalize_response_recovers_without_nested_session_lock(qa,monkeypatch):
    request=qa.draft()
    original=workspaces.reconcile_in_trip_apply
    def lose_response(*a,**k):
        original(*a,**k)
        raise OSError("Response lost after committed workspace receipt")
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",lose_response)
    result=service.apply("A",request)
    assert result["action"]=="itinerary_saved" and result["actual_progress"]==qa.progress
    with store.session("A","trip-A","planner") as state:
        assert state["draft"] is None and len(state["messages"])==1


def test_workspace_revision_conflict_preserves_visited_skipped_and_draft(qa):
    request=qa.draft()
    progress=deepcopy(qa.progress)
    progress["stops"].append({"stopId":"future","status":"VISITED","statusUpdatedAt":"2035-01-01T15:00:00+07:00"})
    workspaces.save_actual_progress("trip-A","A",progress,1)
    before=qa.read()
    with pytest.raises(HTTPException) as error:
        service.apply("A",request)
    assert error.value.status_code==409 and qa.read()==before
    assert qa.workspace()[0]["actualProgress"]==progress
    assert "_inTripApply" not in qa.workspace()[0]


def test_conflicting_pg_revision_keeps_journal_and_progress_for_manual_resolution(qa,monkeypatch):
    request=qa.draft()
    original=service.save_itinerary
    def edit_then_save(payload,user,**kwargs):
        repository.save_itinerary(payload.model_copy(update={"title":"External"}),user,expected_updated_at=kwargs["expected_updated_at"])
        return original(payload,user,**kwargs)
    monkeypatch.setattr(service,"save_itinerary",edit_then_save)
    with pytest.raises(HTTPException) as error:
        service.apply("A",request)
    assert error.value.status_code==409 and error.value.detail["code"]=="IN_TRIP_RECONCILIATION_REQUIRED"
    data,revision=qa.workspace()
    assert data["actualProgress"]==qa.progress and "_inTripApply" in data
    before_workspace=qa.workspace()
    with pytest.raises(HTTPException) as error:
        service.reconcile_in_trip_apply("A","trip-A")
    assert error.value.status_code==409 and qa.workspace()==before_workspace
    assert qa.read()["title"]=="External"


def test_reconcile_does_not_cancel_an_apply_still_in_flight(qa,monkeypatch):
    request=qa.draft()
    writer_entered=threading.Event()
    recovery_attempted=threading.Event()
    original_save=service.save_itinerary
    original_sessions=store.trip_sessions
    def wait_for_recovery(*a,**k):
        writer_entered.set()
        assert recovery_attempted.wait(3)
        return original_save(*a,**k)
    @contextmanager
    def announce_recovery(*a,**k):
        recovery_attempted.set()
        with original_sessions(*a,**k) as states:
            yield states
    monkeypatch.setattr(service,"save_itinerary",wait_for_recovery)
    monkeypatch.setattr(store,"trip_sessions",announce_recovery)
    with ThreadPoolExecutor(max_workers=2) as pool:
        apply=pool.submit(service.apply,"A",request)
        assert writer_entered.wait(3)
        recovery=pool.submit(service.reconcile_in_trip_apply,"A","trip-A")
        assert apply.result(timeout=6)["action"]=="itinerary_saved"
        assert recovery.result(timeout=6)["status"]=="CLEAN"
    assert qa.workspace()[0]["_lastInTripApply"]["outcome"]=="APPLIED"
    assert qa.workspace()[0]["actualProgress"]==qa.progress


def test_completed_receipt_does_not_clear_newer_draft_or_account_b(qa):
    request=qa.draft()
    service.apply("A",request)
    newer=qa.draft(title="New preview",draft_id="new-draft")
    with store.session("B","trip-A","planner") as state:
        state["draft"]={"id":"private-B","in_trip":True}
    assert service.reconcile_in_trip_apply("A","trip-A")["status"]=="CLEAN"
    with store.session("A","trip-A","planner") as state:
        assert state["draft"]["id"]==newer.draft_id
    with store.session("B","trip-A","planner") as state:
        assert state["draft"]["id"]=="private-B"


def test_foreign_account_cannot_apply_or_reconcile_owner_journal(qa,monkeypatch):
    request=qa.draft()
    monkeypatch.setattr(service,"save_itinerary",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    before_workspace=qa.workspace()
    with sqlite3.connect(store.PATH) as db:
        before_sessions=db.execute("SELECT * FROM assistant_sessions ORDER BY user_id,mode").fetchall()
    for fn in (lambda:service.apply("B",request),lambda:service.reconcile_in_trip_apply("B","trip-A")):
        with pytest.raises(HTTPException) as error:
            fn()
        assert error.value.status_code==403
    assert qa.workspace()==before_workspace
    with sqlite3.connect(store.PATH) as db:
        assert db.execute("SELECT * FROM assistant_sessions ORDER BY user_id,mode").fetchall()==before_sessions


def test_reconciliation_cleanup_failure_retains_receipt_for_restart_retry(qa,monkeypatch):
    request=qa.draft()
    original_finalize=workspaces.reconcile_in_trip_apply
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",original_finalize)
    original_sessions=store.trip_sessions
    @contextmanager
    def fail_commit(*a,**k):
        with original_sessions(*a,**k) as states:
            yield states
            raise OSError("Session finalize failed")
    monkeypatch.setattr(store,"trip_sessions",fail_commit)
    with pytest.raises(HTTPException) as error:
        service.reconcile_in_trip_apply("A","trip-A")
    assert error.value.status_code==409 and error.value.detail["code"]=="IN_TRIP_RECONCILIATION_REQUIRED"
    assert qa.workspace()[0]["_lastInTripApply"]["outcome"]=="APPLIED"
    monkeypatch.setattr(store,"trip_sessions",original_sessions)
    qa.restart()
    assert service.reconcile_in_trip_apply("A","trip-A")["status"]=="CLEAN"
    with store.session("A","trip-A","planner") as state:
        assert state["draft"] is None


def test_partial_metadata_apply_uses_actual_g2_persisted_digest(qa):
    request=qa.draft()
    with store.session("A","trip-A","planner") as state:
        state["draft"]["itinerary"]["metadata"]={"peopleCount":2}
    result=service.apply("A",request)
    assert result["action"]=="itinerary_saved"
    assert result["itinerary"]["metadata"]=={"ideas":["idea-A"],"peopleCount":2}
    assert qa.workspace()[0]["_lastInTripApply"]["outcome"]=="APPLIED"


@pytest.mark.parametrize("metadata", [{},None,{"peopleCount":2}])
def test_metadata_digest_remains_recoverable_after_restart(qa,monkeypatch,metadata):
    if metadata in ({},None):
        with sqlite3.connect(qa.trip_path) as db:
            db.execute("UPDATE itineraries SET metadata_json='{}'")
    request=qa.draft()
    with store.session("A","trip-A","planner") as state:
        state["draft"]["itinerary"]["metadata"]=metadata
    original=workspaces.reconcile_in_trip_apply
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",original)
    qa.restart()
    assert service.reconcile_in_trip_apply("A","trip-A")["status"]=="APPLIED"
    with store.session("A","trip-A","planner") as state:
        assert state["draft"] is None


def test_recovery_preserves_statuses_with_unscheduled_future_stop_and_alternative(qa,monkeypatch):
    request=qa.draft(slot=3)
    with store.session("A","trip-A","planner",3) as state:
        after=state["draft"]["itinerary"]
        after["days"][0]["stops"]=[s for s in after["days"][0]["stops"] if s["stop_id"]!="future"]
        state["draft"]["in_trip"]["affected_stop_ids"]=["future"]
        state["draft"]["alternatives"]=[{"id":"unscheduled-choice","itinerary":after,"unscheduled_pois":[{"poi_id":None,"reasons":["NO_FEASIBLE_SLOT_FOUND"]}]}]
    request=request.model_copy(update={"alternative_id":"unscheduled-choice"})
    original=workspaces.reconcile_in_trip_apply
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    monkeypatch.setattr(workspaces,"reconcile_in_trip_apply",original)
    qa.restart()
    result=service.reconcile_in_trip_apply("A","trip-A")
    entries={s["stopId"]:s for s in result["actual_progress"]["stops"]}
    assert entries["visited"]==qa.progress["stops"][0] and entries["skipped"]==qa.progress["stops"][1]
    assert entries["future"]["status"]=="UNSCHEDULED"
    assert entries["future"]["reasonCodes"]==["NO_FEASIBLE_SLOT_FOUND"]
    with store.session("A","trip-A","planner",3) as state:
        assert state["draft"] is None
    assert service.reconcile_in_trip_apply("A","trip-A")["actual_progress"]==result["actual_progress"]


def test_receipt_recovery_does_not_overwrite_newer_progress(qa):
    request=qa.draft()
    with store.session("A","trip-A","planner") as state:
        interrupted=deepcopy(state)
    service.apply("A",request)
    progress=deepcopy(qa.progress)
    progress["stops"].append({"stopId":"future","status":"VISITED","statusUpdatedAt":"2035-01-01T15:00:00+07:00"})
    workspaces.save_actual_progress("trip-A","A",progress,qa.workspace()[1])
    # Restore only the old unfinalized session, as if its transaction had rolled back.
    with store.session("A","trip-A","planner") as state:
        state.clear()
        state.update(interrupted)
    qa.restart()
    assert service.reconcile_in_trip_apply("A","trip-A")["actual_progress"]==progress
    assert qa.workspace()[0]["actualProgress"]==progress


def test_existing_journal_begin_and_operation_identity_are_idempotent(qa,monkeypatch):
    request=qa.draft()
    monkeypatch.setattr(service,"save_itinerary",lambda *a,**k:(_ for _ in ()).throw(Crash()))
    with pytest.raises(Crash):
        service.apply("A",request)
    data,revision=qa.workspace()
    operation=data["_inTripApply"]
    assert workspaces.begin_in_trip_apply("trip-A","A",operation,1)["workspaceRevision"]==revision
    assert qa.workspace()==(data,revision)
    with pytest.raises(HTTPException) as error:
        workspaces.begin_in_trip_apply("trip-A","A",{**operation,"operation_id":"different"},revision)
    assert error.value.status_code==409
    with pytest.raises(HTTPException) as error:
        workspaces.reconcile_in_trip_apply("trip-A","A","different",operation["before_digest"],operation["base_updated_at"])
    assert error.value.status_code==409 and qa.workspace()==(data,revision)


def test_legacy_receipt_cleanup_does_not_create_empty_sessions(qa,monkeypatch):
    request=qa.draft(slot=3)
    original=store.session
    @contextmanager
    def crash_session(*a,**k):
        with original(*a,**k) as state:
            yield state
            raise Crash()
    monkeypatch.setattr(store,"session",crash_session)
    with pytest.raises(Crash):
        service.apply("A",request)
    monkeypatch.setattr(store,"session",original)
    # Receipt format is unchanged: no session/draft metadata was required or migrated.
    assert set(qa.workspace()[0]["_lastInTripApply"])=={"operation_id","outcome","itinerary_digest"}
    qa.restart()
    service.reconcile_in_trip_apply("A","trip-A")
    with sqlite3.connect(store.PATH) as db:
        rows=db.execute("SELECT mode,state FROM assistant_sessions").fetchall()
    assert len(rows)==1 and rows[0][0]=="planner:3"
    assert json.loads(rows[0][1])["draft"] is None


def test_experimental_feature_default_remains_disabled():
    tree=ast.parse((ROOT/"app/config.py").read_text(encoding="utf-8"))
    setting=next(n for n in ast.walk(tree) if isinstance(n,ast.AnnAssign) and isinstance(n.target,ast.Name) and n.target.id=="ENABLE_EXPERIMENTAL_IN_TRIP_COMMUNITY")
    assert isinstance(setting.value,ast.Constant) and setting.value.value is False
