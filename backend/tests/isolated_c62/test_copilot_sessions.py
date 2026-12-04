"""C6.2A: run separately with --confcutdir=tests/isolated_c62 (no app startup/.env)."""
import ast
from contextlib import contextmanager, nullcontext
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import socket
import sqlite3
import sys
import types
from unittest.mock import MagicMock
from urllib.parse import urlencode

import httpx
import jwt
import pytest

if not any(arg.startswith("--confcutdir=") and "isolated_c62" in arg for arg in sys.argv):
    pytest.skip("Run the isolated C6.2A group separately; infrastructure stubs must not affect other suites.", allow_module_level=True)

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
def forbidden(*a, **k):
    raise AssertionError("External network/DB/model forbidden in C6.2A")

settings = types.SimpleNamespace(JWT_SECRET_KEY="qa-only-secret-never-production-0000000000000000", JWT_ALGORITHM="HS256",
    RATE_LIMIT_ENABLED=True, REDIS_URL="")
def module(name, **values):
    value = types.ModuleType(name)
    value.__dict__.update(values)
    sys.modules[name] = value
    return value
module("app.config", get_settings=lambda: settings, require_experimental_in_trip_community=forbidden)
module("app.db.postgres", get_connection=forbidden)
auth_service = module("app.auth.service", jwt=jwt, get_settings=lambda: settings)
auth_tree = ast.parse((ROOT / "app/auth/service.py").read_text(encoding="utf-8"))
auth_nodes = [n for n in auth_tree.body if isinstance(n, (ast.ClassDef, ast.FunctionDef)) and n.name in {"AuthServiceUnavailable", "decode_access_token"}]
exec(compile(ast.Module(body=auth_nodes, type_ignores=[]), "auth/service.py", "exec"), auth_service.__dict__)
pipeline = module("app.trips.service", process_copilot_chat=forbidden, validate_and_process_trip_parameters=forbidden)
itineraries = module("app.trips.itinerary_repository", get_itinerary=forbidden, save_validated_itinerary=forbidden,
    get_itinerary_with_ownership=forbidden, save_itinerary=forbidden)
# Assistant's public POI catalogue is irrelevant to session/auth tests and must not fetch data.
module("app.pois.repository", list_pois=forbidden)

from fastapi import FastAPI
from fastapi.responses import Response
import fastapi.dependencies.utils
import fastapi.routing
from app.auth import dependencies as auth
from app.trips import router as copilot, copilot_stream
from app.trips.schemas import CopilotChatRequest, CopilotChatResponse
from app.assistant import router as assistant, service, store, workspaces
from app.assistant.schemas import ChatRequest, ApplyRequest
from app.rate_limit import rate_limiter


class Cursor:
    def __init__(self, db):
        self.cursor = db.cursor()
    def __enter__(self):
        return self
    def __exit__(self, *a):
        self.cursor.close()
    def execute(self, query, params):
        return self.cursor.execute(query.replace("public.", "").replace("%s", "?"), params)
    def fetchone(self):
        return self.cursor.fetchone()


class MemoryClient:
    """Actual ASGI routing/validation, inline sync handlers, no loopback/event-loop sockets."""
    def __init__(self, app):
        self.app = app
    def request(self, method, path, *, payload=None, params=None, authorization=None, ip="qa-client"):
        messages = []
        body = json.dumps(payload).encode() if payload is not None else b""
        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}
        async def send(message):
            messages.append(message)
        headers = [(b"host", b"asgi.test"), (b"content-type", b"application/json")]
        if authorization is not None:
            headers.append((b"authorization", authorization.encode()))
        scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method,
            "scheme": "http", "path": path, "raw_path": path.encode(), "root_path": "",
            "query_string": urlencode(params or {}).encode(), "headers": headers,
            "server": ("asgi.test", 80), "client": (ip, 0)}
        coro = self.app(scope, receive, send)
        try:
            coro.send(None)
        except StopIteration:
            pass
        else:
            coro.close()
            raise AssertionError("Unexpected external/async I/O")
        start = next(m for m in messages if m["type"] == "http.response.start")
        content = b"".join(m.get("body", b"") for m in messages if m["type"] == "http.response.body")
        return httpx.Response(start["status"], headers=start["headers"], content=content)


def token(user="A", *, expired=False, secret=None):
    return "Bearer " + jwt.encode({"sub": user, "type": "access", "exp": datetime.now(timezone.utc) + timedelta(seconds=-60 if expired else 3600)},
        secret or settings.JWT_SECRET_KEY, algorithm="HS256")


@pytest.fixture
def qa(tmp_path, monkeypatch):
    monkeypatch.setattr(socket.socket, "connect", forbidden)
    monkeypatch.setattr(socket, "create_connection", forbidden)
    monkeypatch.setattr(socket, "getaddrinfo", forbidden)
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", forbidden)
    async def inline(func, *a, **k):
        return func(*a, **k)
    monkeypatch.setattr(fastapi.dependencies.utils, "run_in_threadpool", inline)
    monkeypatch.setattr(fastapi.routing, "run_in_threadpool", inline)
    monkeypatch.setattr(store, "PATH", tmp_path / "sessions.db")
    store.initialize_store()
    workspaces.initialize_store()
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE users(user_id TEXT PRIMARY KEY,email TEXT,full_name TEXT,role TEXT,status TEXT)")
    db.executemany("INSERT INTO users VALUES(?,?,?,?,?)", [(u, u+"@qa.invalid", u, "USER", status) for u,status in [("A","ACTIVE"),("B","ACTIVE"),("locked","LOCKED"),("disabled","DISABLED")]])
    db.execute("CREATE TABLE itineraries(trip_id TEXT PRIMARY KEY,user_id TEXT)")
    db.executemany("INSERT INTO itineraries VALUES(?,?)", [("trip-A","A"),("trip-B","B")])
    connection = types.SimpleNamespace(cursor=lambda: Cursor(db))
    monkeypatch.setattr(auth, "get_connection", lambda: nullcontext(connection))
    monkeypatch.setattr(service, "get_connection", lambda: nullcontext(connection))
    monkeypatch.setattr(workspaces, "get_connection", lambda: nullcontext(connection))
    before = {"trip_id":"trip-A", "title":"Private A", "destination":"Huế", "days_count":1, "start_date":"2035-01-01", "days":[]}
    monkeypatch.setattr(service, "get_itinerary_with_ownership", lambda trip,user: types.SimpleNamespace(model_dump=lambda **k: {**before,"trip_id":trip}))
    calls = []
    def public_chat(request, connection):
        calls.append(request.model_dump())
        return CopilotChatResponse(reply_text="Public client-context preview", intent="general_chat")
    monkeypatch.setattr(copilot, "process_copilot_chat", public_chat)
    monkeypatch.setattr(copilot, "get_connection", lambda: types.SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(copilot_stream, "process_copilot_chat", public_chat)
    monkeypatch.setattr(copilot_stream, "get_connection", lambda: nullcontext(object()))
    def stream_response(iterator, **kwargs):
        # Execute the actual SSE generator synchronously; do not claim transport-level SSE E2E.
        return Response("".join(iterator), **kwargs)
    monkeypatch.setattr(copilot, "StreamingResponse", stream_response)
    # Remove token-by-token artificial delay only, keep production frames and generator.
    original_stream = copilot.stream_copilot_chat_events
    monkeypatch.setattr(copilot, "stream_copilot_chat_events", lambda payload: original_stream(payload, chunk_delay_seconds=0))
    monkeypatch.setattr(service, "extract", forbidden)
    monkeypatch.setattr(service, "catalogue", forbidden)
    app = FastAPI()
    app.include_router(copilot.router)
    app.include_router(assistant.router)
    app.dependency_overrides[copilot.get_trips_connection] = lambda: object()
    rate_limiter.reset()
    yield types.SimpleNamespace(client=MemoryClient(app), db=db, before=before, calls=calls)
    rate_limiter.reset()
    db.close()


@pytest.mark.parametrize("path", ["/trips/copilot/chat", "/trips/copilot/chat/stream"])
@pytest.mark.parametrize("credential,expected", [
    (lambda: token(),200), (lambda: None,200), (lambda: "",401), (lambda: "Bearer invalid",401),
    (lambda: "Basic abc",401), (lambda: " ",401), (lambda: "Bearer ",401),
    (lambda: token(expired=True),401), (lambda: token(secret="wrong-key"),401),
    (lambda: token("missing"),401), (lambda: token("locked"),403), (lambda: token("disabled"),403),
])
def test_copilot_optional_auth_is_strict(qa, path, credential, expected):
    response = qa.client.request("POST", path, payload={"message":"hello"}, authorization=credential())
    assert response.status_code == expected, response.text
    assert len(qa.calls) == int(expected == 200)
    if path.endswith("stream") and expected == 200:
        assert "event: complete" in response.text
    if expected != 200:
        assert "Public client-context preview" not in response.text


def test_locked_account_old_token_and_db_failure_fail_closed(qa, monkeypatch):
    credential = token()
    qa.db.execute("UPDATE users SET status='LOCKED' WHERE user_id='A'")
    assert qa.client.request("POST", "/trips/copilot/chat", payload={"message":"hello"}, authorization=credential).status_code == 403
    monkeypatch.setattr(auth, "get_connection", lambda: (_ for _ in ()).throw(OSError("DB unavailable")))
    assert qa.client.request("POST", "/trips/copilot/chat/stream", payload={"message":"hello"}, authorization=credential).status_code == 503
    assert qa.calls == []


@pytest.mark.parametrize("credential", [None, "A", "B"])
def test_stateless_copilot_cannot_select_private_server_session_by_extra_id(qa, credential):
    with store.session("A", "trip-A", "planner") as state:
        state["messages"] = [{"role":"assistant", "text":"PRIVATE-SECRET-A"}]
    payload = {"message":"hello", "user_id":"A", "session_id":"A", "trip_id":"trip-A",
               "trip_context":{"trip_id":"trip-A", "user_id":"A", "mode":"trip"}}
    response = qa.client.request("POST", "/trips/copilot/chat", payload=payload, authorization=token(credential) if credential else None)
    assert response.status_code == 200 and "PRIVATE-SECRET-A" not in response.text
    assert "trip_id" not in qa.calls[0] and "trip_id" not in qa.calls[0]["trip_context"]
    assert "user_id" not in qa.calls[0]["trip_context"]


@pytest.mark.parametrize("path,payload", [("/assistant/chat",{"message":"hello"}),
    ("/assistant/apply",{"trip_id":"trip-A","draft_id":"draft"})])
@pytest.mark.parametrize("credential,expected", [(None,401),("invalid",401),("locked",403),("disabled",403)])
def test_assistant_requires_valid_active_user(qa,path,payload,credential,expected):
    authorization = token(credential) if credential and credential != "invalid" else ("Bearer invalid" if credential else None)
    assert qa.client.request("POST",path,payload=payload,authorization=authorization).status_code == expected


def test_assistant_history_and_conversation_slots_are_account_scoped(qa):
    for user in ("A","B"):
        for slot in (1,2,3):
            response=qa.client.request("POST","/assistant/chat",payload={"message":"hello","conversation_id":slot,"context":{"title":f"{user}-{slot}"}},authorization=token(user))
            assert response.status_code == 200,response.text
    for user in ("A","B"):
        for slot in (1,2,3):
            result=qa.client.request("GET","/assistant/history",params={"conversation_id":slot},authorization=token(user)).json()
            assert len(result["messages"])==2 and result["context"]["title"]==f"{user}-{slot}"
        result=qa.client.request("GET","/assistant/conversations",authorization=token(user))
        assert [c["id"] for c in result.json()["items"]]==[1,2,3]


@pytest.mark.parametrize("slot", [0,4,-1,99])
@pytest.mark.parametrize("endpoint", ["chat","apply","history"])
def test_unsupported_conversation_slots_rejected_before_state_access(qa,slot,endpoint):
    if endpoint=="history":
        response=qa.client.request("GET","/assistant/history",params={"conversation_id":slot},authorization=token())
    else:
        payload={"message":"hello"} if endpoint=="chat" else {"trip_id":"trip-A","draft_id":"draft"}
        response=qa.client.request("POST","/assistant/"+endpoint,payload={**payload,"conversation_id":slot},authorization=token())
    assert response.status_code==422
    with sqlite3.connect(store.PATH) as db:
        assert db.execute("SELECT COUNT(*) FROM assistant_sessions").fetchone()[0]==0


@pytest.mark.parametrize("method,path,payload,params", [
    ("POST","/assistant/chat",{"message":"hello","mode":"planner","trip_id":"trip-A"},None),
    ("POST","/assistant/apply",{"mode":"planner","trip_id":"trip-A","draft_id":"draft"},None),
    ("GET","/assistant/history",None,{"trip_id":"trip-A","mode":"planner"}),
    ("GET","/assistant/conversations",None,{"trip_id":"trip-A","mode":"planner"}),
])
def test_foreign_trip_rejected_before_session_read_or_write(qa,method,path,payload,params):
    with store.session("A","trip-A","planner") as state:
        state["messages"]=[{"role":"user","text":"PRIVATE-A"}]
    with sqlite3.connect(store.PATH) as db:
        before=db.execute("SELECT * FROM assistant_sessions").fetchall()
    response=qa.client.request(method,path,payload=payload,params=params,authorization=token("B"))
    assert response.status_code==403 and "PRIVATE-A" not in response.text
    with sqlite3.connect(store.PATH) as db:
        assert db.execute("SELECT * FROM assistant_sessions").fetchall()==before


def test_apply_uses_account_slot_and_draft_identity(qa):
    with store.session("A","trip-A","planner",2) as state:
        state["draft"]={"id":"draft-A","kind":"budget","budget":1000000,"before_digest":service.digest(qa.before)}
    payload={"trip_id":"trip-A","mode":"planner","draft_id":"draft-A","conversation_id":1}
    assert qa.client.request("POST","/assistant/apply",payload=payload,authorization=token()).status_code==409
    result=qa.client.request("POST","/assistant/apply",payload={**payload,"conversation_id":2},authorization=token())
    assert result.status_code==200 and result.json()["action"]=="budget_saved"
    assert qa.client.request("POST","/assistant/apply",payload={**payload,"conversation_id":2},authorization=token()).status_code==409
    with store.session("A","trip-A","planner",2) as state:
        assert state["draft"] is None and state["context"]["budget"]==1000000


def test_workspace_only_owner_is_checked_before_private_session_access(qa):
    with workspaces.connection() as db:
        db.execute("INSERT INTO trip_workspaces VALUES(?,?,?,?,0)",("workspace-A","A",json.dumps({"id":"workspace-A","title":"private"}),1))
    with store.session("A","workspace-A","planner") as state:
        state["messages"]=[{"role":"user","text":"PRIVATE-WORKSPACE-A"}]
    response=qa.client.request("GET","/assistant/history",params={"trip_id":"workspace-A","mode":"planner"},authorization=token("B"))
    assert response.status_code==403 and "PRIVATE-WORKSPACE-A" not in response.text
    response=qa.client.request("POST","/assistant/chat",payload={"trip_id":"workspace-A","mode":"planner","message":"hello"},authorization=token("B"))
    assert response.status_code==403
    with sqlite3.connect(store.PATH) as db:
        assert db.execute("SELECT user_id FROM assistant_sessions").fetchall()==[("A",)]


def test_modes_trips_and_payload_user_id_cannot_cross_sessions(qa):
    with store.session("B","trip-B","planner") as state:
        state["messages"]=[{"role":"user","text":"PRIVATE-B"}]
    response=qa.client.request("POST","/assistant/chat",payload={"message":"hello","user_id":"B","context":{"title":"A context"}},authorization=token())
    assert response.status_code==200
    assert qa.client.request("GET","/assistant/history",authorization=token()).json()["context"]["title"]=="A context"
    assert qa.client.request("GET","/assistant/history",params={"mode":"planner"},authorization=token()).json()["messages"]==[]
    assert qa.client.request("GET","/assistant/history",params={"mode":"planner","trip_id":"trip-A"},authorization=token()).json()["messages"]==[]
    result=qa.client.request("GET","/assistant/history",params={"mode":"planner","trip_id":"trip-B"},authorization=token("B"))
    assert result.json()["messages"]==[{"role":"user","text":"PRIVATE-B"}]


def test_expired_jwt_never_falls_back_to_guest_assistant(qa):
    response=qa.client.request("POST","/assistant/chat",payload={"message":"hello"},authorization=token(expired=True))
    assert response.status_code==401
    with sqlite3.connect(store.PATH) as db:
        assert db.execute("SELECT COUNT(*) FROM assistant_sessions").fetchone()[0]==0


def test_rate_limit_window_reopens_without_sleep(qa,monkeypatch):
    import app.rate_limit as limits
    clock=[100.0]
    monkeypatch.setattr(limits.time,"monotonic",lambda:clock[0])
    payload={"message":"hello"}
    for _ in range(20):
        assert qa.client.request("POST","/assistant/chat",payload=payload,authorization=token()).status_code==200
    assert qa.client.request("POST","/assistant/chat",payload=payload,authorization=token()).status_code==429
    clock[0]+=61
    assert qa.client.request("POST","/assistant/chat",payload=payload,authorization=token()).status_code==200


def test_message_history_retention_covers_legacy_read_and_storage_boundary(qa):
    messages=[{"role":"user","text":str(i)} for i in range(100)]
    with store.session("A",None,"discover") as state:
        state["messages"]=messages
    result=qa.client.request("GET","/assistant/history",authorization=token()).json()
    assert len(result["messages"])==80 and result["messages"][0]["text"]=="20"
    # Simulate an older oversized row, then exercise actual history route.
    with sqlite3.connect(store.PATH) as db:
        db.execute("UPDATE assistant_sessions SET state=?",(json.dumps({"messages":messages,"draft":None}),))
    assert len(qa.client.request("GET","/assistant/history",authorization=token()).json()["messages"])==80
    assert qa.client.request("POST","/assistant/chat",payload={"message":"hello"},authorization=token()).status_code==200
    with store.session("A",None,"discover") as state:
        assert len(state["messages"])==80 and state["messages"][0]["text"]=="22"


@pytest.mark.parametrize("endpoint", ["chat","apply"])
def test_assistant_request_limits_shared_across_slots_and_retry_after(qa,endpoint):
    for i in range(20):
        payload={"message":"hello","conversation_id":i%3+1} if endpoint=="chat" else {"trip_id":"trip-A","draft_id":"missing","conversation_id":i%3+1}
        response=qa.client.request("POST","/assistant/"+endpoint,payload=payload,authorization=token())
        assert response.status_code==(200 if endpoint=="chat" else 409),response.text
    response=qa.client.request("POST","/assistant/"+endpoint,payload=payload,authorization=token())
    assert response.status_code==429 and int(response.headers["retry-after"])>=1
    other=qa.client.request("POST","/assistant/"+endpoint,payload=payload,authorization=token(),ip="second-qa-ip")
    assert other.status_code==(200 if endpoint=="chat" else 409)
