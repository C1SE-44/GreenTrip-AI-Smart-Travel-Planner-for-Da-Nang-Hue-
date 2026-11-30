import copy

from fastapi.testclient import TestClient

from test_g2_trip_data_integrity import (
    isolated_env, _seed_active_users, _auth_header, _trip_payload, _snapshot_db,
)
from app.main import app


def test_metadata_partial_full_save_and_patch_preserve_other_fields(isolated_env):
    _seed_active_users('g22-owner')
    headers = _auth_header('g22-owner')
    metadata = {'peopleCount': 3, 'totalBudget': 2000000, 'preferences': ['culture'], 'ideas': ['poi-a']}
    with TestClient(app) as client:
        payload = _trip_payload('g22-meta', metadata=metadata)
        created = client.post('/my-trips', json=payload, headers=headers)
        assert created.status_code == 201
        partial = copy.deepcopy(payload)
        partial['metadata'] = {'peopleCount': 4}
        partial['expected_updated_at'] = created.json()['updated_at']
        saved = client.put('/trips/g22-meta/itinerary', json=partial, headers=headers)
        assert saved.status_code == 200, saved.text
        assert saved.json()['metadata'] == {**metadata, 'peopleCount': 4}
        patched = client.patch('/my-trips/g22-meta', headers=headers, json={
            'title': 'Updated title', 'metadata': {'totalBudget': 3000000, 'ideas': []},
            'expected_updated_at': saved.json()['updated_at'],
        })
        assert patched.status_code == 200, patched.text
        remote = client.get('/my-trips/g22-meta', headers=headers).json()
        assert remote['title'] == 'Updated title'
        assert remote['metadata'] == {**metadata, 'peopleCount': 4, 'totalBudget': 3000000, 'ideas': []}
        assert remote['days'] == saved.json()['days']


def test_move_reorder_remove_and_reduce_days_leave_no_orphans(isolated_env):
    _seed_active_users('g22-owner')
    headers = _auth_header('g22-owner')
    with TestClient(app) as client:
        created = client.post('/my-trips', headers=headers, json=_trip_payload('g22-mutations', stop_count=3))
        assert created.status_code == 201
        payload = created.json()
        original = payload['days'][0]['stops']
        moved, retained = original[0], original[2]
        added = copy.deepcopy(original[1])
        added.update(stop_id='g22-added-stop', title='Added place', start_time=None, end_time=None)
        payload['days'][0]['stops'] = [retained]
        payload['days'][1]['stops'] = [moved, added]
        for day in payload['days']:
            for index, stop in enumerate(day['stops']):
                stop['sequence'] = index
        payload['expected_updated_at'] = payload.pop('updated_at')
        saved = client.post('/my-trips', headers=headers, json=payload)
        assert saved.status_code == 201, saved.text
        reloaded = client.get('/my-trips/g22-mutations', headers=headers).json()
        assert [s['stop_id'] for d in reloaded['days'] for s in d['stops']] == [retained['stop_id'], moved['stop_id'], added['stop_id']]
        reloaded['days'][0]['stops'] += reloaded['days'][1]['stops']
        reloaded['days'][0]['stops'].reverse()
        for index, stop in enumerate(reloaded['days'][0]['stops']):
            stop['sequence'] = index
            stop['start_time'] = stop['end_time'] = None
        reloaded['days'] = reloaded['days'][:1]
        reloaded['days_count'] = 1
        reloaded['expected_updated_at'] = reloaded.pop('updated_at')
        reduced = client.put('/trips/g22-mutations/itinerary', headers=headers, json=reloaded)
        assert reduced.status_code == 200, reduced.text
        assert len(client.get('/my-trips/g22-mutations', headers=headers).json()['days']) == 1
        assert [s['stop_id'] for s in reduced.json()['days'][0]['stops']] == [added['stop_id'], moved['stop_id'], retained['stop_id']]
        snapshot = _snapshot_db(isolated_env, 'g22-mutations')
        assert snapshot
        from app.db import postgres
        with postgres.get_connection() as conn:
            assert conn._conn.execute('SELECT count(*) FROM itinerary_stops WHERE day_id NOT IN (SELECT day_id FROM itinerary_days)').fetchone()[0] == 0
