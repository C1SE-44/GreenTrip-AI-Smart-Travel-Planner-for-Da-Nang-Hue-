"""Run in isolation: real Saved SQL/auth/limiter, temporary SQLite, fake route providers."""
import ast
import json
from pathlib import Path
import sqlite3
import sys
import types
from uuid import UUID

import httpx
import jwt
import pytest

if not any(a.startswith("--confcutdir=") and "isolated_t032_t068" in a for a in sys.argv):
    pytest.skip("Run separately with --confcutdir=tests/isolated_t032_t068.",allow_module_level=True)

path=Path(__file__).resolve().parents[1]/"isolated_c71/test_admin_transactions.py"
tree=ast.parse(path.read_text(encoding="utf-8"))
tree.body=[n for n in tree.body if not (isinstance(n,ast.If) and "pytest.skip(" in ast.unparse(n))]
helpers=types.ModuleType("_saved_routing_helpers")
helpers.__file__=str(path)
sys.modules[helpers.__name__]=helpers
exec(compile(tree,str(path),"exec"),helpers.__dict__)
qa=helpers.qa
from fastapi import FastAPI
from app.saved_places import repository as saved, collections_repository as collections, router as saved_router
from app.transport import router as preview
from app.itineraries import router as routes, routing_service
from app.itineraries.schemas import DayRouteResponse, RouteStop
from app.itineraries.service import build_day_segments
from app import rate_limit as limits

A="11111111-1111-4111-8111-111111111111"
B="22222222-2222-4222-8222-222222222222"
ACTIVE="33333333-3333-4333-8333-333333333333"
INACTIVE="44444444-4444-4444-8444-444444444444"
MISSING="55555555-5555-4555-8555-555555555555"
UNKNOWN="66666666-6666-4666-8666-666666666666"
STOPS=[{"order":i+1,"poi_id":str(i),"name":str(i),"latitude":16.0+i*.001,"longitude":108.0} for i in range(2)]


def call(app,path,data=None,user=A,method="POST",ip="qa",forwarded=None):
    headers=[(b"host",b"asgi.test"),(b"content-type",b"application/json")]
    if user:
        claims={"sub":user,**({"exp":1} if user=="expired" else {})}
        token=jwt.encode(claims,helpers.KEY,algorithm="HS256") if user!="bad" else "bad.jwt"
        headers.append((b"authorization",f"Bearer {token}".encode()))
    if forwarded: headers.extend([(b"x-forwarded-for",forwarded.encode()),(b"x-real-ip",forwarded.encode())])
    body=json.dumps(data).encode() if data is not None else b""
    messages=[]
    async def receive(): return {"type":"http.request","body":body,"more_body":False}
    async def send(message): messages.append(message)
    coro=app({"type":"http","asgi":{"version":"3.0"},"http_version":"1.1","method":method,"scheme":"http",
        "path":path,"raw_path":path.encode(),"query_string":b"","root_path":"","headers":headers,
        "server":("asgi.test",80),"client":(ip,0)},receive,send)
    try: coro.send(None)
    except StopIteration: pass
    else:
        coro.close()
        raise AssertionError("Unexpected async I/O")
    start=next(m for m in messages if m["type"]=="http.response.start")
    return httpx.Response(start["status"],headers=start["headers"],content=b"".join(m.get("body",b"") for m in messages if m["type"]=="http.response.body"))


@pytest.fixture(autouse=True)
def setup(qa,monkeypatch):
    async def inline(fn,*args,**kwargs): return fn(*args,**kwargs)
    monkeypatch.setattr(routes,"run_in_threadpool",inline)
    monkeypatch.setattr(limits,"get_settings",lambda:types.SimpleNamespace(REDIS_URL="",RATE_LIMIT_ENABLED=True))
    limits.rate_limiter.reset()
    for mod in (saved,collections): monkeypatch.setattr(mod,"get_connection",helpers.repository.get_connection)
    with sqlite3.connect(qa.path) as db:
        for user in (A,B): db.execute("INSERT INTO users VALUES(?,?,?,'USER','ACTIVE')",(user,user+"@example.invalid",user))
        for column in ("sub_category TEXT","description TEXT","latitude REAL","longitude REAL","satisfaction_score REAL",
                       "gallery_urls TEXT","cuisine TEXT","ai_metadata TEXT","opening_hours TEXT"):
            db.execute("ALTER TABLE pois ADD COLUMN "+column)
        for pid,active in ((ACTIVE,1),(INACTIVE,0),(UNKNOWN,None)):
            db.execute("INSERT INTO pois(poi_id,name,is_active) VALUES(?,?,?)",(pid,pid,active))
        db.executescript("""
            CREATE TABLE saved_place_collections(collection_id TEXT PRIMARY KEY DEFAULT
                (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
                user_id TEXT,name TEXT,is_default INTEGER DEFAULT 0,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
            CREATE UNIQUE INDEX default_collection ON saved_place_collections(user_id) WHERE is_default;
            CREATE TABLE saved_place_collection_items(user_id TEXT,collection_id TEXT,poi_id TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(collection_id,poi_id));
        """)
    app=FastAPI()
    app.include_router(saved_router.router)
    app.include_router(preview.router)
    app.include_router(routes.router,prefix="/itineraries")
    qa.app=app
    monkeypatch.setattr(routes.repository,"get_itinerary_owner",lambda id:(True,A))
    monkeypatch.setattr(routes.repository,"get_itinerary_day",lambda *args:{"custom_segment_modes":None})
    monkeypatch.setattr(routes.repository,"get_transport_day_state",lambda *args:{"stops":[("s0","0",0),("s1","1",1)]})
    monkeypatch.setattr(routes.repository,"save_itinerary_day_custom_segment_modes",lambda *args,**kwargs:True)
    def day_route(**kwargs):
        stops=[RouteStop.model_validate(s) for s in STOPS]
        segments,cost,carbon=build_day_segments(stops,custom_modes=kwargs.get("custom_modes"))
        return DayRouteResponse(itinerary_id=kwargs["itinerary_id"],day_number=kwargs["day_number"],
            total_stops=2,stops=stops,segments=segments,route={"type":"LineString","coordinates":[[108,16],[108,16.001]]},
            distance_meters=100,duration_seconds=100,day_total_cost_vnd=cost,day_total_carbon_kg=carbon)
    monkeypatch.setattr(routes,"get_itinerary_day_route",day_route)
    monkeypatch.setattr(routing_service,"compute_route_geometry",lambda *args,**kwargs:
        ({"type":"LineString","coordinates":[[108,16],[108,16.001]]},100,100,True,"mock"))
    monkeypatch.setattr(preview,"build_transport_preview",lambda p:{"status":"success","trip_id":p.trip_id,"alternative_id":p.alternative_id,
        "itinerary_fingerprint":"test","provider_capabilities":{"provider":"mock","route_profile":"driving","supported_modes":["CAR"]}})
    yield
    limits.rate_limiter.reset()


def memberships(qa):
    with sqlite3.connect(qa.path) as db: return db.execute("SELECT user_id,collection_id,poi_id FROM saved_place_collection_items ORDER BY 1,2,3").fetchall()


@pytest.mark.parametrize("target",["default","collection"])
@pytest.mark.parametrize("poi,code",[(ACTIVE,200),(INACTIVE,404),(MISSING,404),(UNKNOWN,404)])
def test_t032_save_endpoints_require_active_poi(qa,target,poi,code):
    cid=collections.create_collection(UUID(A),"QA")
    path="/saved-places" if target=="default" else f"/saved-places/collections/{cid}/places/{poi}"
    response=call(qa.app,path,{"poi_id":poi})
    assert response.status_code==code,response.text
    assert len(memberships(qa))==(1 if code==200 else 0)
    if code==200:
        again=call(qa.app,path,{"poi_id":poi})
        assert again.status_code==200 and again.json()["changed"] is False


def test_t032_historical_inactive_memberships_retained_hidden_and_removable(qa):
    cid=collections.create_collection(UUID(A),"QA")
    collections.add_place_to_collection(UUID(A),cid,UUID(ACTIVE))
    with sqlite3.connect(qa.path) as db: db.execute("UPDATE pois SET is_active=0 WHERE poi_id=?",(ACTIVE,))
    before=memberships(qa)
    assert call(qa.app,"/saved-places",method="GET").json()=={"items":[]}
    assert call(qa.app,f"/saved-places/collections/{cid}/places",method="GET").json()=={"items":[]}
    assert call(qa.app,f"/saved-places/collections/{cid}/places/{ACTIVE}").status_code==404
    assert memberships(qa)==before
    # Deleting a collection must still preserve its historical memberships in default.
    collections.delete_collection(UUID(A),cid)
    assert len(memberships(qa))==1
    assert call(qa.app,f"/saved-places/{ACTIVE}",method="DELETE").status_code==200
    assert memberships(qa)==[]


def test_t032_active_list_and_account_ownership(qa):
    cid=collections.create_collection(UUID(A),"Private")
    assert call(qa.app,f"/saved-places/collections/{cid}/places/{ACTIVE}").status_code==200
    assert call(qa.app,"/saved-places",method="GET").json()["items"][0]["id"]==ACTIVE
    before=memberships(qa)
    assert call(qa.app,f"/saved-places/collections/{cid}/places/{ACTIVE}",user=B).status_code==404
    assert call(qa.app,f"/saved-places/collections/{cid}/places",user=B,method="GET").status_code==404
    assert call(qa.app,"/saved-places",user=B,method="GET").json()=={"items":[]}
    assert memberships(qa)==before
    assert call(qa.app,"/saved-places",{"poi_id":ACTIVE},user=B).status_code==200
    assert {r[0] for r in memberships(qa)}=={A,B}


@pytest.mark.parametrize("user,code",[(None,401),("bad",401),("expired",401),("locked",403)])
def test_t032_saved_and_collection_writes_keep_auth_guards(qa,user,code):
    cid=collections.create_collection(UUID(A),"Private")
    assert call(qa.app,"/saved-places",{"poi_id":ACTIVE},user=user).status_code==code
    assert call(qa.app,f"/saved-places/collections/{cid}/places/{ACTIVE}",user=user).status_code==code
    assert memberships(qa)==[]


PREVIEW={"trip_id":"trip","alternative_id":"alt","itinerary":{"days":[{"day_number":1,"stops":[]}]}}
COMPUTE={"stops":STOPS}
SEGMENT={"segment_index":0,"selected_mode":"walking"}
ENDPOINTS=[("/transport/preview",PREVIEW,"POST"),("/itineraries/compute",COMPUTE,"POST"),
    ("/itineraries/trip/days/1/route",None,"GET"),("/itineraries/trip/days/1/segment-transport",SEGMENT,"POST")]


@pytest.mark.parametrize("path,data,method",ENDPOINTS)
def test_t068_each_compute_endpoint_limited_with_existing_429_contract(qa,path,data,method):
    for i in range(30):
        response=call(qa.app,path,data,method=method,forwarded=str(i))
        assert response.status_code==200,response.text
    response=call(qa.app,path,data,method=method,forwarded="different-spoof")
    assert response.status_code==429
    assert int(response.headers["retry-after"])>=1
    assert "detail" in response.json()
    assert call(qa.app,path,data,method=method,ip="other-client").status_code==200


def test_t068_shared_budget_cannot_be_bypassed_by_switching_endpoint(qa):
    for i in range(30):
        path,data,method=ENDPOINTS[i%4]
        assert call(qa.app,path,data,method=method).status_code==200
    for path,data,method in ENDPOINTS:
        assert call(qa.app,path,data,method=method).status_code==429


@pytest.mark.parametrize("path,data,method",ENDPOINTS)
def test_t068_auth_precedes_exhausted_limiter(qa,path,data,method):
    for i in range(30): limits.rate_limiter.check("route_compute","qa",30,60)
    assert call(qa.app,path,data,method=method,user="bad").status_code==401
    assert call(qa.app,path,data,method=method,user="expired").status_code==401
    assert call(qa.app,path,data,method=method,user="locked").status_code==403
    if "compute" not in path:
        assert call(qa.app,path,data,method=method,user=None).status_code==401
    if "/trip/" in path:
        assert call(qa.app,path,data,method=method,user=B).status_code==403


@pytest.mark.parametrize("path,data",[("/transport/preview",{}),("/itineraries/compute",{"stops":[{"latitude":100}]}),
    ("/itineraries/trip/days/1/segment-transport",{"segment_index":-1,"selected_mode":"spaceship"})])
def test_t068_invalid_input_stays_422_without_computation(qa,monkeypatch,path,data):
    monkeypatch.setattr(preview,"build_transport_preview",helpers.forbidden)
    monkeypatch.setattr(routes,"get_itinerary_day_route",helpers.forbidden)
    monkeypatch.setattr(routing_service,"compute_route_geometry",helpers.forbidden)
    assert call(qa.app,path,data).status_code==422


def test_t068_guest_public_compute_and_window_expiry(qa,monkeypatch):
    now=[1000.0]
    monkeypatch.setattr(limits.time,"monotonic",lambda:now[0])
    for i in range(30): assert call(qa.app,"/itineraries/compute",COMPUTE,user=None).status_code==200
    assert call(qa.app,"/itineraries/compute",COMPUTE,user=None).status_code==429
    now[0]+=61
    assert call(qa.app,"/itineraries/compute",COMPUTE,user=None).status_code==200


def test_t068_existing_preview_aggregate_stop_limit_not_changed(qa):
    stop={"title":"QA","latitude":16,"longitude":108}
    data={**PREVIEW,"itinerary":{"days":[{"day_number":1,"stops":[stop]*101},{"day_number":2,"stops":[stop]*100}]}}
    assert call(qa.app,"/transport/preview",data).status_code==422


def test_t068_exhausted_requests_do_not_compute_or_limit_saved_reads(qa,monkeypatch):
    for i in range(30): limits.rate_limiter.check("route_compute","qa",30,60)
    monkeypatch.setattr(preview,"build_transport_preview",helpers.forbidden)
    monkeypatch.setattr(routes,"get_itinerary_day_route",helpers.forbidden)
    monkeypatch.setattr(routing_service,"compute_route_geometry",helpers.forbidden)
    for path,data,method in ENDPOINTS:
        assert call(qa.app,path,data,method=method).status_code==429
    assert call(qa.app,"/saved-places",method="GET").status_code==200


def test_t068_public_sample_route_remains_available_to_guest(qa):
    assert call(qa.app,"/itineraries/sample-qa/days/1/route",method="GET",user=None).status_code==200


def test_t032_postgres_query_contract_filters_active_without_deleting_history(qa,monkeypatch):
    queries=[]
    class Connection:
        def __enter__(self): return self
        def __exit__(self,*args): pass
        def cursor(self): return self
        def execute(self,sql,args=None): queries.append(sql)
        def fetchone(self): return None
        def fetchall(self): return []
    monkeypatch.setattr(saved,"get_connection",Connection)
    assert saved.list_saved_places(UUID(A))==[]
    assert "WHERE p.is_active IS TRUE" in queries[0]
    with pytest.raises(saved.POINotFoundError): saved.lock_active_poi(Connection(),UUID(INACTIVE))
    assert "AND is_active IS TRUE FOR UPDATE" in queries[-1]
    assert all("DELETE" not in sql for sql in queries)
