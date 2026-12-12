import json
from types import SimpleNamespace

from app.cache import CacheBackend
from app.main import app as _app  # Match production import order for the existing Copilot handler cycle.
from app.itineraries import routing_service as routes
from app.itineraries.schemas import RouteStop
from app.trips import itinerary_constraints as constraints
from app.trips import itinerary_repository as repository


def test_route_dedup_cache_reuses_short_window_and_force_refresh_bypasses(monkeypatch):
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
    monkeypatch.setattr(routes, '_DEDUP_CACHE', worker())
    monkeypatch.setattr(routes, 'get_settings', lambda: SimpleNamespace(GOOGLE_ROUTES_API_KEY='test-key'))
    calls = []
    def provider(payload, api_key, client=None):
        calls.append(payload)
        return {'routes': [{'distanceMeters': 2000, 'duration': '300s',
            'polyline': {'encodedPolyline': '_p~iF~ps|U_ulLnnqC'},
            'legs': [{'distanceMeters': 2000, 'duration': '300s', 'polyline': {'encodedPolyline': '_p~iF~ps|U_ulLnnqC'}}]}]}
    monkeypatch.setattr(routes, 'call_google_compute_routes', provider)
    stops = [RouteStop(order=1, poi_id='a', name='A', latitude=16, longitude=108),
             RouteStop(order=2, poi_id='b', name='B', latitude=16.01, longitude=108.01)]
    first = routes.compute_google_route(stops, travel_mode='DRIVE')
    assert first.provider == 'google_routes' and first.distance_meters == 2000.0
    monkeypatch.setattr(routes, '_DEDUP_CACHE', worker())
    second = routes.compute_google_route(stops, travel_mode='DRIVE')
    assert second.distance_meters == 2000.0
    assert len(calls) == 1, 'Short-lived dedup cache prevents duplicate concurrent/immediate calls'
    routes.compute_google_route(stops, travel_mode='DRIVE', force_refresh=True)
    assert len(calls) == 2, 'Explicit refresh bypasses dedup cache'
    routes.compute_google_route(stops, travel_mode='WALK')
    assert len(calls) == 3, 'Travel mode is part of the dedup key'
    routes.compute_google_route(list(reversed(stops)), travel_mode='DRIVE')
    assert len(calls) == 4, 'Stop order is part of the dedup key'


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
