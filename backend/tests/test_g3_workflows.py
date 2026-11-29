from datetime import timedelta
import json
from pathlib import Path
import subprocess

from test_t030_collection_ownership import t030_env, USER_A, POI_1, POI_2
from app.trips.schedule_validation import vietnam_today


def test_collection_to_frontend_scheduler_to_planner_and_calendar_reload(t030_env):
    client, headers, db_path = t030_env
    auth = headers[USER_A]
    # Explore heart -> default saved collection -> explicit album membership.
    for poi in (POI_1, POI_2):
        saved = client.post('/saved-places', headers=auth, json={'poi_id': poi})
        assert saved.status_code == 200, saved.text
    assert {p['id'] for p in client.get('/saved-places', headers=auth).json()['items']} == {POI_1, POI_2}
    collection = client.post('/saved-places/collections', headers=auth, json={'name': 'G3 QA collection'}).json()['collection_id']
    for poi in (POI_1, POI_2):
        assert client.post(f'/saved-places/collections/{collection}/places/{poi}', headers=auth).status_code == 200
    items = client.get(f'/saved-places/collections/{collection}/places', headers=auth).json()['items']
    root = Path(__file__).resolve().parents[2]
    start = (vietnam_today() + timedelta(days=20)).isoformat()
    script = root / 'frontend/tests/helpers/g3-payload.mjs'
    plans = []
    for trip_id in ('g3-collection-one', 'g3-collection-two'):
        generated = subprocess.run(['node', str(script)], input=json.dumps({'items': items, 'startDate': start, 'tripId': trip_id}), text=True, encoding='utf-8', capture_output=True, check=True, timeout=30)
        plan = json.loads(generated.stdout)
        assert plan['start_date'] == start
        assert {s['poi_id'] for d in plan['days'] for s in d['stops'] if s['poi_id']} == {POI_1, POI_2}
        saved = client.post('/my-trips', headers=auth, json=plan)
        assert saved.status_code == 201, saved.text
        # The same prepared request retry must not create a second trip ID.
        assert client.post('/my-trips', headers=auth, json=plan).status_code == 201
        planner = client.get(f'/my-trips/{trip_id}', headers=auth).json()
        calendar = client.get(f'/trips/{trip_id}/itinerary', headers=auth).json()
        assert planner == calendar
        assert planner['metadata']['ideas'] == [p['id'] for p in items]
        assert planner['metadata']['peopleCount'] == 3
        assert [s['poi_id'] for d in planner['days'] for s in d['stops']] == [s['poi_id'] for d in plan['days'] for s in d['stops']]
        assert len({s['stop_id'] for d in planner['days'] for s in d['stops']}) == 2
        assert [d['date'] for d in planner['days']] == [start, (vietnam_today() + timedelta(days=21)).isoformat()]
        plans.append(planner)
    assert len(client.get('/my-trips', headers=auth).json()) == 2
    assert not ({d['day_id'] for d in plans[0]['days']} & {d['day_id'] for d in plans[1]['days']})
    assert client.delete(f'/saved-places/collections/{collection}/places/{POI_1}', headers=auth).json()['saved'] is True
    assert client.delete(f'/saved-places/{POI_1}', headers=auth).status_code == 200
    assert {p['id'] for p in client.get('/saved-places', headers=auth).json()['items']} == {POI_2}
    assert {p['id'] for p in client.get(f'/saved-places/collections/{collection}/places', headers=auth).json()['items']} == {POI_2}
    # Removing a bookmark must not erase the already persisted trip stop.
    assert {s['poi_id'] for d in client.get('/my-trips/g3-collection-one', headers=auth).json()['days'] for s in d['stops']} == {POI_1, POI_2}
