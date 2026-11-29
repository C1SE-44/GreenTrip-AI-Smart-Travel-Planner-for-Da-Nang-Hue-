"""C7.1 isolated API/SQLite transactions and PostgreSQL SQL-contract checks (not PG integration)."""
import ast
from concurrent.futures import ThreadPoolExecutor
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

import httpx
import jwt
import pytest
from psycopg.errors import UniqueViolation

if not any(a.startswith("--confcutdir=") and "isolated_c71" in a for a in sys.argv):
    pytest.skip("Run separately with --confcutdir=tests/isolated_c71.", allow_module_level=True)

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))

def forbidden(*args, **kwargs):
    raise AssertionError("External settings/database/network forbidden")

def stub(name, **values):
    module = types.ModuleType(name)
    module.__dict__.update(values)
    sys.modules[name] = module
    return module

stub("app.config", get_settings=lambda: types.SimpleNamespace(REDIS_URL="", POI_CACHE_TTL_SECONDS=60))
pg = stub("app.db.postgres",get_connection=forbidden,Any=Any,re=re,sqlite3=sqlite3,UUID=UUID,UniqueViolation=UniqueViolation)
tree = ast.parse((ROOT / "app/db/postgres.py").read_text(encoding="utf-8"))
nodes = [n for n in tree.body if isinstance(n,(ast.ClassDef,ast.FunctionDef)) and n.name in {
    "_adapt_sqlite_param","_sqlite_custom_like","SQLiteCursorWrapper","SQLiteConnectionWrapper"}]
exec(compile(ast.Module(body=nodes,type_ignores=[]),"sqlite_adapter.py","exec"),pg.__dict__)
KEY = "isolated-test-signing-key-not-a-real-secret-1234"
def decode(token):
    try: return jwt.decode(token,KEY,algorithms=["HS256"])["sub"]
    except jwt.InvalidTokenError: return None
stub("app.auth.service",AuthServiceUnavailable=type("AuthServiceUnavailable",(Exception,),{}),decode_access_token=decode)

from fastapi import FastAPI
import fastapi.dependencies.utils
import fastapi.routing
from app.admin import repository, service, router
from app.admin.schemas import AdminPoiPatchRequest
from app.auth import dependencies
from app.cache import poi_cache


def request(app, data, user="a"):
    body = json.dumps(data).encode()
    headers = [(b"host",b"asgi.test"),(b"content-type",b"application/json")]
    if user:
        token = jwt.encode({"sub":user},KEY,algorithm="HS256") if user != "invalid" else "invalid.jwt"
        headers.append((b"authorization",f"Bearer {token}".encode()))
    messages=[]
    async def receive(): return {"type":"http.request","body":body,"more_body":False}
    async def send(message): messages.append(message)
    path="/admin/pois/p"
    scope={"type":"http","asgi":{"version":"3.0"},"http_version":"1.1","method":"PATCH",
        "scheme":"http","path":path,"raw_path":path.encode(),"query_string":b"","root_path":"",
        "headers":headers,"server":("asgi.test",80),"client":("asgi.test",0)}
    coro=app(scope,receive,send)
    try: coro.send(None)
    except StopIteration: pass
    else:
        coro.close()
        raise AssertionError("Unexpected external async I/O")
    start=next(m for m in messages if m["type"]=="http.response.start")
    return httpx.Response(start["status"],content=b"".join(m.get("body",b"") for m in messages if m["type"]=="http.response.body"))


@pytest.fixture
def qa(tmp_path,monkeypatch):
    for target,name in [(socket.socket,"connect"),(socket,"create_connection"),(socket,"getaddrinfo"),(httpx.HTTPTransport,"handle_request")]:
        monkeypatch.setattr(target,name,forbidden)
    path=tmp_path / "admin.sqlite"
    with sqlite3.connect(path) as db:
        db.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE users(user_id TEXT PRIMARY KEY,email TEXT,full_name TEXT,role TEXT,status TEXT);
            CREATE TABLE cities(city_id TEXT PRIMARY KEY,name TEXT);
            CREATE TABLE poi_categories(category_id TEXT PRIMARY KEY,name TEXT);
            CREATE TABLE pois(poi_id TEXT PRIMARY KEY,name TEXT,city_id TEXT,category_id TEXT,address TEXT,
                estimated_cost REAL,green_score REAL,is_active INTEGER,image_url TEXT);
            CREATE TABLE admin_audit_logs(audit_id TEXT PRIMARY KEY,admin_user_id TEXT REFERENCES users(user_id),
                action TEXT,target_table TEXT,target_id TEXT,changes_json TEXT);
            INSERT INTO users VALUES('a','a@example.invalid','Admin A','ADMIN','ACTIVE');
            INSERT INTO users VALUES('b','b@example.invalid','Admin B','ADMIN','ACTIVE');
            INSERT INTO users VALUES('user','user@example.invalid','User','USER','ACTIVE');
            INSERT INTO users VALUES('locked','locked@example.invalid','Locked','ADMIN','LOCKED');
            INSERT INTO users VALUES('disabled','disabled@example.invalid','Disabled','ADMIN','DISABLED');
            INSERT INTO pois VALUES('p','QA POI',NULL,NULL,NULL,100,0.5,1,NULL);
        """)
    def connect():
        db=sqlite3.connect(path,timeout=4,check_same_thread=False)
        db.execute("PRAGMA foreign_keys=ON")
        return pg.SQLiteConnectionWrapper(db)
    for module in (pg,repository,dependencies):
        monkeypatch.setattr(module,"get_connection",connect)
    async def inline(fn,*args,**kwargs): return fn(*args,**kwargs)
    monkeypatch.setattr(fastapi.dependencies.utils,"run_in_threadpool",inline)
    monkeypatch.setattr(fastapi.routing,"run_in_threadpool",inline)
    poi_cache.reset()
    app=FastAPI()
    app.include_router(router.router)
    yield types.SimpleNamespace(path=path,app=app)
    poi_cache.reset()


def state(qa):
    with sqlite3.connect(qa.path) as db:
        return (db.execute("SELECT estimated_cost,green_score,is_active FROM pois WHERE poi_id='p'").fetchone(),
                db.execute("SELECT audit_id,admin_user_id,changes_json FROM admin_audit_logs ORDER BY rowid").fetchall())


@pytest.mark.parametrize("data", [{},{"unknown":True},{"estimated_cost":-1},{"green_score":-0.1},
    {"green_score":1.1},{"green_score":"bad"},{"is_active":None},{"audit_id":"forged","is_active":False}])
def test_t088_invalid_payload_422_without_writes(qa,data):
    before=state(qa)
    assert request(qa.app,data).status_code==422
    assert state(qa)==before


def test_t088_valid_patch_commits_poi_audit_and_invalidates_cache_after_commit(qa,monkeypatch):
    original=poi_cache.invalidate_pois
    invalidations=[]
    def invalidate():
        current=state(qa)
        assert current[0]==(200,0.8,0) and len(current[1])==1
        invalidations.append(True)
        return original()
    monkeypatch.setattr(poi_cache,"invalidate_pois",invalidate)
    result=request(qa.app,{"estimated_cost":200,"green_score":0.8,"is_active":False})
    assert result.status_code==200,result.text
    body=result.json()
    assert set(body)=={"poi","audit_id","message"}
    assert body["poi"]["estimated_cost"]==200 and body["poi"]["is_active"] is False
    logs=state(qa)[1]
    assert body["audit_id"]==logs[0][0]
    assert logs[0][1]=="a"
    assert json.loads(logs[0][2])=={"estimated_cost":{"before":100,"after":200},
        "green_score":{"before":0.5,"after":0.8},"is_active":{"before":True,"after":False}}
    assert invalidations==[True]


@pytest.mark.parametrize("failure",["audit","update","response_read","commit"])
def test_t089_failure_rolls_back_both_records_without_cache_invalidation(qa,monkeypatch,failure):
    before=state(qa)
    original=pg.SQLiteCursorWrapper.execute
    selects=0
    def execute(cursor,sql,args=None):
        nonlocal selects
        if "FROM public.pois p" in sql: selects+=1
        if ((failure=="audit" and "INSERT INTO public.admin_audit_logs" in sql)
            or (failure=="update" and "UPDATE public.pois" in sql)
            or (failure=="response_read" and selects==2)):
            raise sqlite3.OperationalError("injected failure")
        return original(cursor,sql,args)
    monkeypatch.setattr(pg.SQLiteCursorWrapper,"execute",execute)
    if failure=="commit":
        monkeypatch.setattr(pg.SQLiteConnectionWrapper,"commit",lambda self: (_ for _ in ()).throw(sqlite3.OperationalError("commit failed")))
    monkeypatch.setattr(poi_cache,"invalidate_pois",forbidden)
    response=request(qa.app,{"estimated_cost":200})
    assert response.status_code==503
    assert "injected" not in response.text
    assert state(qa)==before


@pytest.mark.parametrize("user,code",[(None,401),("invalid",401),("user",403),("locked",403),("disabled",403)])
def test_admin_rbac_still_blocks_unauthorized_writes(qa,user,code):
    before=state(qa)
    assert request(qa.app,{"is_active":False},user).status_code==code
    assert state(qa)==before


def test_missing_poi_returns_404_without_audit(qa):
    with sqlite3.connect(qa.path) as db: db.execute("DELETE FROM pois")
    assert request(qa.app,{"is_active":False}).status_code==404
    assert state(qa)==(None,[])


def test_t089_redis_failure_keeps_committed_audit_and_rejects_stale_cache_key(qa,monkeypatch):
    old=poi_cache.build_pois_cache_key("list",{})
    poi_cache.set_json(old,{"ids":["p"]},60)
    class OfflineRedis:
        def setnx(self,*args): raise OSError("isolated Redis outage")
        def get(self,*args): raise OSError("isolated Redis outage")
    monkeypatch.setattr(poi_cache,"_get_redis_client",lambda: OfflineRedis())
    response=request(qa.app,{"is_active":False})
    assert response.status_code==200
    assert state(qa)[0][2]==0 and len(state(qa)[1])==1
    assert poi_cache._pending_poi_invalidation is True
    assert poi_cache.get_json(old) is None


@pytest.mark.parametrize("overlap",[True,False])
def test_t090_sqlite_concurrent_updates_have_chained_audits_and_own_response(qa,monkeypatch,overlap):
    original=pg.SQLiteCursorWrapper.execute
    first_read=threading.Event()
    second_started=threading.Event()
    def execute(cursor,sql,args=None):
        if "FROM public.pois p" in sql and threading.current_thread().name.startswith("first"):
            first_read.set()
            assert second_started.wait(3)
        return original(cursor,sql,args)
    monkeypatch.setattr(pg.SQLiteCursorWrapper,"execute",execute)
    def first():
        return service.patch_admin_poi(poi_id="p",admin_user_id="a",payload=AdminPoiPatchRequest(estimated_cost=200))
    def second():
        assert first_read.wait(3)
        second_started.set()
        return service.patch_admin_poi(poi_id="p",admin_user_id="b",payload=AdminPoiPatchRequest(**({"estimated_cost":300} if overlap else {"green_score":0.9})))
    with ThreadPoolExecutor(1,thread_name_prefix="first") as one, ThreadPoolExecutor(1,thread_name_prefix="second") as two:
        a=one.submit(first)
        b=two.submit(second)
        a,b=a.result(timeout=8),b.result(timeout=8)
    current,logs=state(qa)
    assert current==(300 if overlap else 200,0.5 if overlap else 0.9,1)
    assert [row[1] for row in logs]==["a","b"]
    assert json.loads(logs[0][2])=={"estimated_cost":{"before":100,"after":200}}
    assert json.loads(logs[1][2])==({"estimated_cost":{"before":200,"after":300}} if overlap else {"green_score":{"before":0.5,"after":0.9}})
    assert a.poi.estimated_cost==200 and a.poi.green_score==0.5
    assert b.poi.estimated_cost==(300 if overlap else 200)
    assert [a.audit_id,b.audit_id]==[row[0] for row in logs]


def test_t090_postgres_sql_contract_locks_only_poi_and_reads_response_before_commit(qa,monkeypatch):
    events=[]
    before=("p","QA POI","Huế","Culture",None,100,0.5,True,None)
    after=(*before[:5],200,*before[6:])
    class Connection:
        reads=0
        def __enter__(self): return self
        def __exit__(self,*args): pass
        def cursor(self): return self
        def execute(self,sql,args=None):
            if "SELECT" in sql:
                self.reads+=1
                if self.reads==1:
                    assert sql.rstrip().endswith("FOR UPDATE OF p")
                    assert args==("p",)
                events.append("before_locked" if self.reads==1 else "after_read")
            elif "UPDATE public.pois" in sql: events.append("update")
            elif "INSERT INTO public.admin_audit_logs" in sql:
                assert json.loads(args[-1])=={"estimated_cost":{"before":100,"after":200}}
                events.append("audit")
            else: raise AssertionError(sql)
        def fetchone(self): return before if self.reads==1 else after
        def commit(self): events.append("commit")
    monkeypatch.setattr(repository,"get_connection",Connection)
    result=repository.update_poi_with_audit(poi_id="p",admin_user_id="a",updates={"estimated_cost":200})
    assert result[0].estimated_cost==200
    assert events==["before_locked","update","audit","after_read","commit"]
