import json
from types import SimpleNamespace

from app.cache import CacheBackend
from app.main import app as _app  # Match production import order for the existing Copilot handler cycle.
from app.itineraries import routing_service as routes
from app.itineraries.schemas import RouteStop
from app.trips import itinerary_constraints as constraints
from app.trips import itinerary_repository as repository


def test_route_cache_reuses_across_workers_and_expires_fallback(monkeypatch):
    clock = [0.0]
    store = {}
    class Redis:
        def get(self, key):
            row = store.get(key)
            return row[1] if row and row[0] > clock[0] else None
        def setex(self, key, ttl, value):
            store[key] = (clock[0] + ttl, value)
    redis = Redis()
    def worker():
        cache = CacheBackend()
        monkeypatch.setattr(cache, '_get_redis_client', lambda: redis)
        return cache
    monkeypatch.setattr(routes, '_ROUTE_CACHE', worker())
    calls = []
    available = [False]
    def provider(url, client=None):
        calls.append(url)
        return {'code': 'Ok', 'routes': [{'geometry': {'coordinates': [[108, 16], [108.01, 16.01]]},
            'distance': 2000, 'duration': 300, 'legs': [{'distance': 2000, 'duration': 300}]}]} if available[0] else None
    monkeypatch.setattr(routes, 'fetch_osrm_json', provider)
    stops = [RouteStop(order=1, poi_id='a', name='A', latitude=16, longitude=108),
             RouteStop(order=2, poi_id='b', name='B', latitude=16.01, longitude=108.01)]
    fallback = routes.compute_route_geometry(stops)
    assert fallback[3] is True and fallback[1] > 0
    monkeypatch.setattr(routes, '_ROUTE_CACHE', worker())
    assert routes.compute_route_geometry(stops)[3] is True
    assert len(calls) == 1, 'Separate worker shares the Redis-backed cached result'
    clock[0] = routes.FALLBACK_CACHE_TTL_SECONDS + 1
    available[0] = True
    assert routes.compute_route_geometry(stops)[4] == 'osrm'
    assert len(calls) == 2, 'Fallback must not mask provider recovery forever'
    routes.compute_route_geometry(stops, osrm_url='https://other-provider.invalid/route')
    assert len(calls) == 3, 'Provider URL is part of the geometry key'
    routes.compute_route_geometry(list(reversed(stops)))
    assert len(calls) == 4, 'Stop order is part of the geometry key'


def test_opening_hours_for_many_ids_uses_one_query_and_keeps_missing_unknown():
    class Cursor:
        calls = []
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def execute(self, sql, params): self.calls.append((sql, params))
        def fetchall(self): return [('poi-1', json.dumps({'status_text': '08:00-17:00'})), ('poi-2', None)]
    cursor = Cursor()
    connection = SimpleNamespace(cursor=lambda: cursor)
    result = constraints._batch_db_opening_hours(connection, [f'poi-{index}' for index in range(20)] * 2)
    assert len(cursor.calls) == 1
    assert 'ANY' in cursor.calls[0][0]
    assert len(cursor.calls[0][1][0]) == 20
    assert result['poi-1'] == {'status_text': '08:00-17:00'}
    assert result['poi-2'] is None and result['poi-19'] is None


def test_schema_probe_cache_is_bounded_by_database_identity_and_ttl(monkeypatch):
    repository._COLUMN_CACHE.clear()
    clock = [0.0]
    monkeypatch.setattr(repository, 'time', SimpleNamespace(monotonic=lambda: clock[0]))
    class Cursor:
        calls = 0
        def execute(self, *args): self.calls += 1
        def fetchone(self): return (1,)
    cursor = Cursor()
    def connection(database): return SimpleNamespace(info=SimpleNamespace(host='host', port=5432, dbname=database, user='user'))
    first = connection('first')
    for _ in range(20): assert repository._has_metadata_column(first, cursor)
    assert cursor.calls == 1
    assert repository._has_metadata_column(connection('second'), cursor)
    assert cursor.calls == 2
    clock[0] = 61
    assert repository._has_metadata_column(first, cursor)
    assert cursor.calls == 3
    repository._COLUMN_CACHE.clear()
