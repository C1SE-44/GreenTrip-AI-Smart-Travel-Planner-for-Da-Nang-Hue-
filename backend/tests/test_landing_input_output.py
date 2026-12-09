"""Real frontend sample serializer -> login-protected API -> DB -> reload."""
import json
from pathlib import Path
import subprocess

from app.trips.schemas import TripItinerarySyncRequest
from test_t030_collection_ownership import t030_env, USER_A, USER_B, POI_1, POI_2


def test_landing_samples_survive_login_retry_new_trip_and_owner_isolation(t030_env):
    client, headers, _db = t030_env
    items = []
    for poi_id in (POI_1, POI_2):
        assert client.post('/saved-places', headers=headers[USER_A], json={'poi_id':poi_id}).status_code == 200
    items = client.get('/saved-places', headers=headers[USER_A]).json()['items']
    helper = Path(__file__).resolve().parents[2] / 'frontend/tests/helpers/landing-api-payload.mjs'
    payloads = []
    for trip_id, owner in [('landing-new-one', USER_A), ('landing-new-two', USER_A), ('landing-other-owner', USER_B)]:
        generated = subprocess.run(['node',str(helper)],input=json.dumps({'items':items,'tripId':trip_id}),text=True,encoding='utf-8',capture_output=True,timeout=30,check=True)
        payload = json.loads(generated.stdout)
        assert client.post('/my-trips', json=payload).status_code == 401
        saved = client.post('/my-trips', headers=headers[owner], json=payload)
        assert saved.status_code == 201, saved.text
        retry = client.post('/my-trips', headers=headers[owner], json=payload)
        assert retry.status_code == 201, retry.text
        remote = client.get(f'/my-trips/{trip_id}',headers=headers[owner]).json()
        assert remote['metadata']['ideas'] == payload['metadata']['ideas']
        assert remote['days'] == TripItinerarySyncRequest.model_validate(payload).model_dump()['days']
        assert remote['start_date'] is None
        assert remote['days_count'] == 1
        assert [s['poi_id'] for s in remote['days'][0]['stops']] == [p['id'] for p in items]
        assert client.get(f'/my-trips/{trip_id}',headers=headers[USER_B if owner==USER_A else USER_A]).status_code in {403, 404}
        assert client.get(f'/trips/{trip_id}/itinerary',headers=headers[owner]).json() == remote
        payloads.append(payload)
    ids = [s['stop_id'] for p in payloads for d in p['days'] for s in d['stops']]
    assert len(ids) == len(set(ids)), 'Saved samples need globally unique stop IDs, not just day/POI IDs'
    assert len(client.get('/my-trips',headers=headers[USER_A]).json()) == 2

import pytest

@pytest.mark.parametrize('collision', ['day', 'stop'])
def test_cross_trip_row_ids_reject_cleanly_and_preserve_both_trips(t030_env, collision):
    client, headers, _db = t030_env
    def plan(trip, day, stop):
        return {'trip_id':trip,'title':trip,'destination':'Đà Nẵng','days_count':1,'days':[{'day_id':day,'day_number':1,'stops':[{'stop_id':stop,'poi_id':POI_1,'title':'Cầu Rồng','sequence':0}]}]}
    original=plan('original-trip','original-day','original-stop')
    assert client.post('/my-trips',headers=headers[USER_A],json=original).status_code==201
    second=plan('second-trip','second-day','second-stop')
    assert client.post('/my-trips',headers=headers[USER_B],json=second).status_code==201
    before=client.get('/my-trips/second-trip',headers=headers[USER_B]).json()
    bad=plan('second-trip','original-day' if collision=='day' else 'second-day','original-stop' if collision=='stop' else 'second-stop')
    response=client.post('/my-trips',headers=headers[USER_B],json=bad)
    assert response.status_code==422, response.text
    assert client.get('/my-trips/second-trip',headers=headers[USER_B]).json()==before
    assert client.get('/my-trips/original-trip',headers=headers[USER_A]).json()['days'][0]['stops'][0]['stop_id']=='original-stop'
