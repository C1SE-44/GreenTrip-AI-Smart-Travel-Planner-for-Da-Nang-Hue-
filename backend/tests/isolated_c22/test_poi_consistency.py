"""Isolated C2.2: run with --confcutdir=tests/isolated_c22, no application startup/.env."""
import ast
import inspect
import json as json_module
from urllib.parse import urlencode
from contextlib import nullcontext
from pathlib import Path
import socket
import sys
import types
from unittest.mock import MagicMock

import pytest
import httpx

if not any(arg.startswith("--confcutdir=") and "isolated_c22" in arg for arg in sys.argv):
    pytest.skip("Run C2.2 separately with --confcutdir=tests/isolated_c22; infrastructure stubs must not affect other suites.", allow_module_level=True)

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


def forbidden(*args, **kwargs):
    raise AssertionError("External DB/network/settings forbidden in C2.2")


# Stub only infrastructure boundaries, before any production module is imported.
settings = types.SimpleNamespace(REDIS_URL="", POI_CACHE_TTL_SECONDS=60, DATABASE_URL="mock-only", NEO4J_DATABASE="qa")
for name, values in {
    "app.config": {"get_settings": lambda: settings},
    "app.db.postgres": {"get_connection": forbidden},
    "app.db.neo4j": {"get_driver": lambda: None, "is_neo4j_in_cooldown": lambda: False, "mark_neo4j_unavailable": lambda: None},
}.items():
    module = types.ModuleType(name)
    module.__dict__.update(values)
    sys.modules[name] = module

from fastapi import FastAPI
import fastapi.dependencies.utils
import fastapi.routing
from app.cache import CacheBackend, poi_cache
from app.pois import explanation_repository as explanation, repository, router
from app.pois.model import POI
from app.pois.schemas import PaginatedPOIResponse, PaginationMetadata
from app.pois.weights import parse_slider_weights, matches_slider_filters
from app.recommendations import service as recommendations, router as rec_router
from app.admin import service as admin
from app.admin.schemas import AdminPoiItem, AdminPoiPatchRequest


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setattr(socket, "create_connection", forbidden)
    monkeypatch.setattr(socket.socket, "connect", forbidden)
    monkeypatch.setattr(socket, "getaddrinfo", forbidden)
    monkeypatch.setattr(explanation, "connect", forbidden)
    monkeypatch.setattr(recommendations, "fetch_local_authentic_poi_ids", lambda: set())
    poi_cache.reset()
    yield
    poi_cache.reset()


class MemoryASGIClient:
    """Real ASGI routing/validation; sync dependencies run inline, no event-loop sockets."""
    def __init__(self, app):
        self.app = app
    def request(self, method, path, params=None, json=None):
        body = json_module.dumps(json).encode() if json is not None else b""
        messages = []
        async def receive():
            return {"type": "http.request", "body": body, "more_body": False}
        async def send(message):
            messages.append(message)
        scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
                 "method": method, "scheme": "http", "path": path, "raw_path": path.encode(),
                 "query_string": urlencode(params or {}).encode(), "root_path": "",
                 "headers": [(b"host", b"asgi.test"), (b"content-type", b"application/json")],
                 "server": ("asgi.test", 80), "client": ("asgi.test", 0)}
        coro = self.app(scope, receive, send)
        try:
            coro.send(None)
        except StopIteration:
            pass
        else:
            coro.close()
            raise AssertionError("Unexpected async I/O in isolated ASGI test")
        start = next(m for m in messages if m["type"] == "http.response.start")
        content = b"".join(m.get("body", b"") for m in messages if m["type"] == "http.response.body")
        return httpx.Response(start["status"], headers=start["headers"], content=content)
    def get(self, path, **kwargs):
        return self.request("GET", path, **kwargs)
    def post(self, path, **kwargs):
        return self.request("POST", path, **kwargs)


@pytest.fixture
def client(monkeypatch):
    async def inline(func, *args, **kwargs):
        return func(*args, **kwargs)
    monkeypatch.setattr(fastapi.dependencies.utils, "run_in_threadpool", inline)
    monkeypatch.setattr(fastapi.routing, "run_in_threadpool", inline)
    app = FastAPI()
    app.include_router(router.router)
    app.include_router(rec_router.router, prefix="/v1/recommendations")
    app.dependency_overrides[rec_router.get_recommendation_connection] = lambda: None
    yield MemoryASGIClient(app)


def facts(name="Current PG", source="POSTGRESQL_FALLBACK"):
    return {"poi": {"id": "p", "name": name, "is_local_business": True}, "facts": [], "fact_source": source}


@pytest.mark.parametrize("status,expected", [("not_found", 404), ("unavailable", 503)])
def test_graph_and_csv_cannot_override_pg_status(client, monkeypatch, status, expected):
    monkeypatch.setattr(explanation, "_fetch_from_relational_db", lambda _: explanation._RelationalLookup(status))
    monkeypatch.setattr(explanation, "get_driver", forbidden)
    monkeypatch.setattr(explanation, "_fetch_from_csv_fallback", forbidden)
    assert client.get("/pois/p/explanation-facts").status_code == expected


def test_graph_uses_current_pg_identity_and_pg_fallback(client, monkeypatch):
    monkeypatch.setattr(explanation, "_fetch_from_relational_db", lambda _: explanation._RelationalLookup("found", facts()))
    driver = MagicMock()
    driver.session.return_value.__enter__.return_value.run.return_value.single.return_value = {"poi": {"id": "p", "name": "stale graph"}, "facts": []}
    monkeypatch.setattr(explanation, "get_driver", lambda: driver)
    response = client.get("/pois/p/explanation-facts")
    assert response.status_code == 200 and response.json()["poi"]["name"] == "Current PG"
    assert response.json()["fact_source"] == "NEO4J"
    monkeypatch.setattr(explanation, "get_driver", lambda: None)
    response = client.get("/pois/p/explanation-facts")
    assert response.status_code == 200 and response.json()["fact_source"] == "POSTGRESQL_FALLBACK"
    assert response.headers["cache-control"] == "no-store"


def test_admin_disable_invalidates_list_local_keys_and_explanation(client, monkeypatch):
    active = True
    monkeypatch.setattr(explanation, "_fetch_from_relational_db", lambda _: explanation._RelationalLookup("found", facts()) if active else explanation._RelationalLookup("not_found"))
    def page(**kwargs):
        return PaginatedPOIResponse(items=[{"id": "p", "name": "Current PG"}] if active else [],
            pagination=PaginationMetadata(page=1, limit=10, total=int(active), total_pages=int(active), has_next=False, has_previous=False))
    monkeypatch.setattr(router, "get_poi_page", page)
    assert client.get("/pois").json()["items"][0]["id"] == "p"
    assert client.get("/pois").headers["x-cache"] == "HIT"
    for prefix in ("list", "local_authentic_ids", "explain"):
        key = poi_cache.build_pois_cache_key(prefix, {})
        poi_cache.set_json(key, {"ids": ["p"]}, 60)
    keys = list(poi_cache._memory_store)
    assert client.get("/pois/p/explanation-facts").status_code == 200
    def update(**kwargs):
        nonlocal active
        active = kwargs["updates"]["is_active"]
        return AdminPoiItem(poi_id="p", name="POI", city="Huế", category="Culture", is_active=active), "audit"
    monkeypatch.setattr(admin, "update_poi_with_audit", update)
    admin.patch_admin_poi(poi_id="p", admin_user_id="qa", payload=AdminPoiPatchRequest(is_active=False))
    assert client.get("/pois").json()["items"] == []
    assert client.get("/pois/p/explanation-facts").status_code == 404
    for key in keys:
        assert poi_cache.get_json(key) is None
        poi_cache.set_json(key, {"ids": ["stale"]}, 60)
        assert poi_cache.get_json(key) is None


def test_pg_status_null_is_unverified(monkeypatch):
    conn = MagicMock()
    conn.cursor.return_value.__enter__.return_value.fetchone.return_value = ("p", "POI", None, True, None, "culture", "Culture", "Huế", "HUE")
    monkeypatch.setattr(explanation, "connect", lambda *a, **k: conn)
    assert explanation._fetch_from_relational_db("p").status == "unavailable"
    conn.close.assert_called_once()


class Redis:
    def __init__(self):
        self.values = {}
    def get(self, key):
        return self.values.get(key)
    def setnx(self, key, value):
        if key in self.values:
            return False
        self.values[key] = str(value)
        return True
    def incr(self, key):
        self.values[key] = str(int(self.values.get(key, 0)) + 1)
        return int(self.values[key])
    def setex(self, key, ttl, value):
        self.values[key] = value


@pytest.mark.parametrize("redis_enabled", [False, True])
def test_cache_stale_writer_cannot_resurrect_old_key(monkeypatch, redis_enabled):
    cache, redis = CacheBackend(), Redis()
    monkeypatch.setattr(cache, "_get_redis_client", lambda: redis if redis_enabled else None)
    old = cache.build_pois_cache_key("list", {})
    cache.set_json(old, {"old": True}, 60)
    cache.invalidate_pois()
    fresh = cache.build_pois_cache_key("list", {})
    assert old != fresh
    cache.set_json(old, {"late": True}, 60)
    assert cache.get_json(old) is None and cache.get_json(fresh) is None


def test_redis_recovery_flushes_invalidation_missed_during_outage(monkeypatch):
    cache, redis, online = CacheBackend(), Redis(), True
    monkeypatch.setattr(cache, "_get_redis_client", lambda: redis if online else None)
    old = cache.build_pois_cache_key("list", {})
    cache.set_json(old, {"old": True}, 60)
    online = False
    cache.invalidate_pois()
    fallback = cache.build_pois_cache_key("list", {})
    online = True
    fresh = cache.build_pois_cache_key("list", {})
    assert fresh != old and fresh != fallback
    assert cache.get_json(old) is None


def test_local_authentic_cache_dict_is_readable_and_versioned(monkeypatch):
    driver = MagicMock()
    driver.session.return_value.__enter__.return_value.run.return_value = [{"id": "p"}]
    monkeypatch.setattr(explanation, "get_driver", lambda: driver)
    assert explanation.fetch_local_authentic_poi_ids() == {"p"}
    assert explanation.fetch_local_authentic_poi_ids() == {"p"}
    assert driver.session.call_count == 1
    poi_cache.invalidate_pois()
    assert explanation.fetch_local_authentic_poi_ids() == {"p"}
    assert driver.session.call_count == 2


def row(id="good", **changes):
    return {"poi_id": id, "name": "Heritage culture " + id, "description": "culture heritage temple",
            "category_name": "Di tích lịch sử và văn hóa", "city": "Huế", "lat": 16.4, "lng": 107.5,
            "estimated_cost": 50000, "green_score": .8, "is_local_business": True,
            "local_business_type": "homestay", "popularity_score": 3.0,
            "eco_features": ["walk"], "ai_metadata": {}, **changes}


@pytest.mark.parametrize("flag,bad", [
    ("local_authentic_only", {"is_local_business": None}),
    ("local_authentic_only", {"is_local_business": False}),
    ("local_authentic_only", {"local_business_type": "other", "green_score": .2}),
    ("eco_certified_only", {"green_score": .5, "eco_features": []}),
    ("green_transit_only", {"eco_features": [], "ai_metadata": {}}),
    ("green_transit_only", {"eco_features": ["review"], "ai_metadata": {"green_transit": "true"}}),
])
@pytest.mark.parametrize("context", [{}, {"interests": ["culture"]}, {"ideas": ["seed"]}])
def test_strict_flags_across_recommendation_paths(client, monkeypatch, flag, bad, context):
    monkeypatch.setattr(recommendations, "list_recommendation_pois", lambda *a, **k: [row("seed"), row(), row("bad", **bad)])
    weights = parse_slider_weights(**{flag: True})
    response = client.post("/v1/recommendations/poi", json={**context, "slider_weights": weights.model_dump()})
    assert response.status_code == 200, response.text
    ids = [poi["poi_id"] for poi in response.json()["data"]]
    assert "good" in ids and "bad" not in ids


def test_explicit_budget_cap_uses_pb08_tier_estimate_before_soft_ranking(client, monkeypatch):
    monkeypatch.setattr(recommendations, "list_recommendation_pois", lambda *a, **k: [row(), row("expensive", estimated_cost=None, budget_tier="$$")])
    weights = parse_slider_weights().model_copy(update={"max_budget": 200000})
    response = client.post("/v1/recommendations/poi", json={"slider_weights": weights.model_dump()})
    assert [p["poi_id"] for p in response.json()["data"]] == ["good"]
    # PB07/general budget tier remains a soft preference, not an implicit hard filter.
    assert client.post("/v1/recommendations/poi", json={"budget_tier": "budget"}).json()["total"] == 2


class Cursor:
    def __init__(self, queries):
        self.queries, self.query = queries, ""
    def __enter__(self):
        return self
    def __exit__(self, *args):
        pass
    def execute(self, query, params=()):
        self.query = query
        self.queries.append((query, params))
    def fetchall(self):
        return []
    def fetchone(self):
        return (0,)


def sql_connection(monkeypatch):
    queries = []
    conn = types.SimpleNamespace(cursor=lambda: Cursor(queries))
    monkeypatch.setattr(repository, "get_connection", lambda: nullcontext(conn))
    monkeypatch.setattr(repository, "fetch_local_authentic_poi_ids", lambda: set())
    return queries


@pytest.mark.parametrize("flag,sql", [("local_authentic_only", "COALESCE(p.is_local_business, FALSE) = TRUE"),
    ("eco_certified_only", ">= 75.0"), ("green_transit_only", "(p.ai_metadata->'green_transit') = 'true'::jsonb")])
def test_poi_api_strict_filters_reach_list_and_count_sql(client, monkeypatch, flag, sql):
    queries = sql_connection(monkeypatch)
    response = client.get("/pois", params={flag: "true"})
    assert response.status_code == 200 and response.json()["items"] == []
    assert len(queries) == 2 and all(sql in query and "p.is_active IS TRUE" in query for query, params in queries)
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("params,code", [({"city": "unknown"}, 200), ({"category": "unknown"}, 200),
    ({"budget_tier": "unknown"}, 422), ({"eco_priority": "unknown"}, 422),
    ({"local_authentic_only": "maybe"}, 422), ({"green_weight": 101}, 422)])
def test_existing_filter_validation_contract(client, monkeypatch, params, code):
    queries = sql_connection(monkeypatch)
    response = client.get("/pois", params=params)
    assert response.status_code == code, response.text
    if code == 200:
        assert response.json()["items"] == [] and len(queries) == 2
        assert "unknown" in str(queries[0][1])
    else:
        assert queries == []


def test_unknown_query_key_remains_ignored(client, monkeypatch):
    queries = sql_connection(monkeypatch)
    response = client.get("/pois", params={"unknown_filter": "value"})
    assert response.status_code == 200 and response.json()["items"] == []
    assert len(queries) == 2 and all("value" not in str(params) for query, params in queries)


@pytest.mark.parametrize("tier,max_budget", [("free", 0), ("$", 100000), ("$$", 400000), ("$$$", 1000000), ("$$$$", None)])
def test_budget_query_preserves_exact_tier_and_pb08_caps(client, monkeypatch, tier, max_budget):
    queries = sql_connection(monkeypatch)
    response = client.get("/pois", params={"budget_tier": tier})
    assert response.status_code == 200
    assert all("p.budget_tier = %s" in query and tier in params for query, params in queries)
    assert client.get("/pois/weights", params={"budget_tier": tier}).json()["max_budget"] == max_budget
    params = client.app.openapi()["paths"]["/pois"]["get"]["parameters"]
    assert sum(p["name"] == "budget_tier" for p in params) == 1


def test_existing_read_only_explanation_regressions(monkeypatch):
    """Reuse old read-only tests with already stubbed infrastructure, no conftest/app.main."""
    path = ROOT / "tests/test_poi_explanation_read_only.py"
    tree = ast.parse(path.read_text(encoding="utf-8"))
    keep = [n for n in tree.body if isinstance(n, (ast.ClassDef, ast.FunctionDef))]
    scope = {"Any": object, "pytest": pytest, "SimpleNamespace": types.SimpleNamespace,
             "repository": explanation, "POI_ID": "qa-p"}
    exec(compile(ast.Module(body=keep, type_ignores=[]), str(path), "exec"), scope)
    selected = [n for n in scope if n.startswith("test_") and n != "test_postgres_authoritatively_confirms_missing_or_inactive"]
    import inspect
    for name in selected:
        with pytest.MonkeyPatch.context() as patch:
            scope[name](**({"monkeypatch": patch} if "monkeypatch" in inspect.signature(scope[name]).parameters else {}))
