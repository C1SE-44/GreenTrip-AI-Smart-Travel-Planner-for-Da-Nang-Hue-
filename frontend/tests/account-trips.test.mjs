import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const exports = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(new URL('../src/utils/accountTrips.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports }
);
const { GUEST_TRIPS_STORAGE_KEY, applyRemoteTripMetadata, extractTripMetadata, guestClaimOwnerKey, loadAccountTrips, loadCachedAccountTrips, loadGuestTrips, readGuestTrips, saveGuestTrips, tripStorageKey } = exports;

const storage = () => {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
    key: (index) => [...entries.keys()][index] ?? null,
    get length() { return entries.size; },
  };
};

test('Switching accounts never loads the previous account browser cache', async () => {
  const db = storage();
  db.setItem(tripStorageKey('alice'), JSON.stringify([{ id: 'a', title: 'Alice private' }]));
  db.setItem(tripStorageKey('bob'), JSON.stringify([{ id: 'b', title: 'Bob private' }]));
  let queries = 0;
  const server = (id) => async () => {
    queries++;
    return [{ id, title: 'Server copy' }];
  };
  assert.equal((await loadAccountTrips(db, 'alice', server('a')))[0].id, 'a');
  assert.equal((await loadAccountTrips(db, 'bob', server('b')))[0].id, 'b');
  assert.equal(queries, 2);
});

test('Legacy cache migration requires server-confirmed ownership and keeps ideas', async () => {
  const db = storage();
  const original = JSON.stringify([
    { id: 'a', ideas: ['poi'], peopleCount: 4 },
    { id: 'foreign', ideas: ['private'] },
  ]);
  db.setItem('greentrip_user_trips', original);
  const own = await loadAccountTrips(db, 'alice', async () => [
    { trip_id: 'a', title: 'Own', destination: 'Huế', days_count: 2 },
  ]);
  assert.equal(own.length, 1);
  assert.equal(own[0].ideas[0], 'poi');
  assert.equal(own[0].peopleCount, 4);
  assert.equal(db.getItem('greentrip_user_trips'), original);
  assert.equal((await loadAccountTrips(db, 'bob', async () => [])).length, 0);
});

test('Server-owned duration and dates stay authoritative while local trip details are retained', async () => {
  const db = storage();
  db.setItem(tripStorageKey('alice'), JSON.stringify([{
    id: 'a',
    title: 'Trip',
    destination: 'Huế',
    startDate: '6 ngày • Tháng 12',
    daysCount: 6,
    peopleCount: 3,
    preferences: ['beach'],
    ideas: ['poi-1'],
    localMetadataOverrides: { startDate: '6 ngày • Tháng 12', daysCount: 6 },
  }]));
  const [trip] = await loadAccountTrips(db, 'alice', async () => [
    { trip_id: 'a', title: 'Trip', destination: 'Huế', start_date: '2026-11-01', days_count: 4 },
  ]);
  assert.equal(trip.startDate, '2026-11-01');
  assert.equal(trip.daysCount, 4);
  assert.equal(trip.peopleCount, 3);
  assert.deepEqual(Array.from(trip.preferences), ['beach']);
  assert.deepEqual(Array.from(trip.ideas), ['poi-1']);
});

test('Failed verification does not discard or automatically claim legacy trips', async () => {
  const db = storage();
  db.setItem('greentrip_user_trips', '[{"id":"unassigned"}]');
  await assert.rejects(
    loadAccountTrips(db, 'alice', async () => {
      throw Error('offline');
    })
  );
  assert.equal(db.getItem(tripStorageKey('alice')), null);
  assert.equal(db.getItem('greentrip_user_trips'), '[{"id":"unassigned"}]');
});

test('An injected account cache never overrides a server-owned list', async () => {
  const db = storage();
  db.setItem(tripStorageKey('bob'), JSON.stringify([{ id: 'alice-private', ideas: ['secret'] }]));
  const rows = await loadAccountTrips(db, 'bob', async () => []);
  assert.equal(rows.length, 0);
});

test('An account cache without a pending sync record is not treated as an owned trip', async () => {
  const db = storage();
  db.setItem(tripStorageKey('alice'), JSON.stringify([
    { id: 'trip_123', title: 'Alice draft', ideas: ['poi-1'] },
    { id: 'not-owned-server-trip', title: 'Unverified' },
  ]));
  db.setItem(tripStorageKey('bob'), JSON.stringify([{ id: 'trip_456', title: 'Bob draft' }]));
  const aliceTrips = await loadAccountTrips(db, 'alice', async () => []);
  const bobTrips = await loadAccountTrips(db, 'bob', async () => []);
  assert.deepEqual(Array.from(aliceTrips, (trip) => trip.id), []);
  assert.deepEqual(Array.from(bobTrips, (trip) => trip.id), []);
});

test('Pending itinerary drafts reappear in the same account trip list after a failed sync', async () => {
  const db = storage();
  const draft = {
    trip_id: 'trip-unsynced-alice',
    title: 'Đà Nẵng cuối tuần',
    destination: 'Đà Nẵng',
    start_date: '2026-12-10',
    days_count: 3,
    days: [],
  };
  db.setItem(`greentrip_itinerary_pending_account-${encodeURIComponent('alice')}_${draft.trip_id}`, JSON.stringify(draft));
  db.setItem(tripStorageKey('alice'), JSON.stringify([{ id: draft.trip_id, peopleCount: 4, ideas: ['poi-1'] }]));

  const aliceTrips = await loadAccountTrips(db, 'alice', async () => []);
  assert.equal(aliceTrips.length, 1);
  assert.equal(aliceTrips[0].title, draft.title);
  assert.equal(aliceTrips[0].startDate, draft.start_date);
  assert.equal(aliceTrips[0].peopleCount, 4);
  assert.equal(JSON.stringify(aliceTrips[0].ideas), JSON.stringify(['poi-1']));

  const bobTrips = await loadAccountTrips(db, 'bob', async () => []);
  assert.equal(JSON.stringify(bobTrips), '[]');
});

test('A failed account trip request can fall back to only the signed-in user cache', () => {
  const db = storage();
  db.setItem(tripStorageKey('alice'), JSON.stringify([{ id: 'alice-trip', title: 'Alice trip' }]));
  db.setItem(tripStorageKey('bob'), JSON.stringify([{ id: 'bob-trip', title: 'Bob trip' }]));

  assert.equal(JSON.stringify(loadCachedAccountTrips(db, 'alice')), JSON.stringify([{ id: 'alice-trip', title: 'Alice trip' }]));
  assert.equal(loadCachedAccountTrips(db, 'unknown').length, 0);
});

test('A failed account trip request also keeps that account pending drafts visible', () => {
  const db = storage();
  const draft = {
    trip_id: 'trip-local-retry',
    title: 'Huế cần đồng bộ',
    destination: 'Huế',
    days_count: 2,
    days: [],
  };
  db.setItem(`greentrip_itinerary_pending_account-${encodeURIComponent('alice')}_${draft.trip_id}`, JSON.stringify(draft));

  assert.equal(loadCachedAccountTrips(db, 'alice')[0].id, draft.trip_id);
  assert.equal(JSON.stringify(loadCachedAccountTrips(db, 'bob')), '[]');
});

test('Guest trip list survives a reload and keeps itinerary metadata', () => {
  const db = storage();
  const guestTrips = [
    { id: 'trip_123', title: 'Huế cuối tuần', destination: 'Huế', daysCount: 2, peopleCount: 3, ideas: ['poi-1'] },
    { id: 'sample-danang-hue-3d', title: 'Sample' },
  ];

  assert.equal(saveGuestTrips(db, guestTrips), true);
  assert.equal(JSON.stringify(loadGuestTrips(db)), JSON.stringify([guestTrips[0]]));
  assert.equal(db.getItem(GUEST_TRIPS_STORAGE_KEY)?.includes('sample-'), false);
});

test('Guest trip storage handles malformed data and unavailable storage safely', () => {
  const db = storage();
  db.setItem(GUEST_TRIPS_STORAGE_KEY, '{bad json');
  assert.equal(JSON.stringify(loadGuestTrips(db)), '[]');

  const blockedStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('storage blocked'); },
  };
  assert.equal(saveGuestTrips(blockedStorage, [{ id: 'trip_123' }]), false);
  assert.equal(JSON.stringify(loadCachedAccountTrips(blockedStorage, 'alice')), '[]');
});

test('Server remote.metadata acts as SSOT over stale local cache while legacy rows keep local fallback', async () => {
  const db = storage();
  db.setItem(tripStorageKey('alice'), JSON.stringify([
    {
      id: 'trip-ssot-1',
      title: 'Old cached title',
      destination: 'Đà Nẵng',
      daysCount: 2,
      peopleCount: 1,
      totalBudget: 1000000,
      ideas: ['old-poi'],
      pacingLevel: 'Fast',
      notes: 'stale local note',
      createdAt: '2026-10-01',
    },
    {
      id: 'trip-legacy-1',
      title: 'Legacy trip',
      destination: 'Huế',
      daysCount: 2,
      peopleCount: 4,
      totalBudget: 8000000,
      notes: 'retained local note',
      createdAt: '2026-10-01',
    },
  ]));

  const trips = await loadAccountTrips(db, 'alice', async () => [
    {
      trip_id: 'trip-ssot-1',
      title: 'Server SSOT title',
      destination: 'Đà Nẵng & Huế',
      days_count: 3,
      start_date: '2026-12-10',
      metadata: {
        peopleCount: 5,
        totalBudget: 15000000,
        ideas: ['poi-server-1', 'poi-server-2'],
        pacingLevel: 'Relaxed',
        notes: 'server authoritative note',
      },
    },
    {
      trip_id: 'trip-legacy-1',
      title: 'Legacy trip',
      destination: 'Huế',
      days_count: 2,
      start_date: '2026-12-15',
      metadata: null,
    },
  ]);

  const ssotTrip = trips.find((t) => t.id === 'trip-ssot-1');
  assert.ok(ssotTrip);
  assert.equal(ssotTrip.peopleCount, 5);
  assert.equal(ssotTrip.totalBudget, 15000000);
  assert.equal(JSON.stringify(ssotTrip.ideas), JSON.stringify(['poi-server-1', 'poi-server-2']));
  assert.equal(ssotTrip.pacingLevel, 'Relaxed');
  assert.equal(ssotTrip.notes, 'server authoritative note');

  const legacyTrip = trips.find((t) => t.id === 'trip-legacy-1');
  assert.ok(legacyTrip);
  assert.equal(legacyTrip.peopleCount, 4);
  assert.equal(legacyTrip.totalBudget, 8000000);
  assert.equal(legacyTrip.notes, 'retained local note');

  const extracted = extractTripMetadata({
    id: 'trip-x',
    title: 'Excluded field',
    destination: 'Đà Nẵng',
    peopleCount: 3,
    totalBudget: 6000000,
    budgetScope: 'TOTAL_GROUP',
    ideas: ['poi-1'],
    pacingLevel: 'Balanced',
    preferences: ['eco'],
    coverImage: '/cover.jpg',
    notes: 'clean',
  });
  assert.equal(JSON.stringify(extracted), JSON.stringify({
    peopleCount: 3,
    totalBudget: 6000000,
    budgetScope: 'TOTAL_GROUP',
    ideas: ['poi-1'],
    pacingLevel: 'Balanced',
    preferences: ['eco'],
    coverImage: '/cover.jpg',
    notes: 'clean',
  }));
  assert.equal(applyRemoteTripMetadata({ peopleCount: 6 }, { peopleCount: 2 }).peopleCount, 6);
});


test('Guest starts empty, cannot store two drafts, and an account never claims without consent', async () => {
  const db = storage();
  assert.equal(loadGuestTrips(db).length, 0);
  assert.equal(saveGuestTrips(db, [{ id: 'guest-one' }]), true);
  assert.equal(saveGuestTrips(db, [{ id: 'guest-one' }, { id: 'guest-two' }]), false);
  assert.equal(saveGuestTrips(db, [{ id: 'guest-two' }]), false, 'A second entry point cannot replace the first draft');
  let claims = 0;
  const claim = async () => { claims++; return 'saved'; };
  assert.equal((await loadAccountTrips(db, 'bob', async () => [], claim)).length, 0);
  assert.equal(claims, 0);
  assert.equal(loadGuestTrips(db).length, 1);
  const accepted = await loadAccountTrips(db, 'alice', async () => [], claim, () => true, true);
  assert.equal(accepted[0].id, 'guest-one');
  assert.equal(claims, 1);
  assert.equal(loadGuestTrips(db).length, 0);
  assert.equal((await loadAccountTrips(db, 'bob', async () => [], claim)).length, 0);
});

test('Guest can save a new trip after account sign-in claims or reserves a prior draft', async () => {
  const db = storage();
  assert.equal(saveGuestTrips(db, [{ id: 'guest-one', destination: 'Đà Nẵng' }]), true);
  await loadAccountTrips(db, 'alice', async () => [], async () => 'saved', () => true, true);
  assert.equal(db.getItem(guestClaimOwnerKey('guest-one')), null);
  assert.equal(db.getItem(GUEST_TRIPS_STORAGE_KEY), null);
  assert.equal(saveGuestTrips(db, [{ id: 'guest-after-login', destination: 'Huế' }]), true);
  assert.deepEqual([...loadGuestTrips(db).map((t) => t.id)], ['guest-after-login']);

  // Even if an account claim stayed reserved ('owned' or transient error), a new Guest is not blocked.
  const partialDb = storage();
  assert.equal(saveGuestTrips(partialDb, [{ id: 'alice-reserved', destination: 'Đà Nẵng' }]), true);
  await loadAccountTrips(partialDb, 'alice', async () => [], async () => 'owned', () => true, true);
  assert.equal(partialDb.getItem(guestClaimOwnerKey('alice-reserved')), 'alice');
  assert.equal(loadGuestTrips(partialDb).length, 0);
  assert.equal(saveGuestTrips(partialDb, [{ id: 'new-guest', destination: 'Huế' }]), true);
  assert.deepEqual([...loadGuestTrips(partialDb).map((t) => t.id)], ['new-guest']);
  assert.equal(saveGuestTrips(partialDb, [{ id: 'new-guest' }, { id: 'second-guest' }]), false);
  assert.equal(saveGuestTrips(partialDb, [{ id: 'second-guest' }]), false);
  assert.equal(saveGuestTrips(partialDb, []), true, 'Guest deleting own draft must keep alice reserved copy');
  assert.equal(loadGuestTrips(partialDb).length, 0);
  assert.deepEqual([...readGuestTrips(partialDb, 'alice').map((t) => t.id)], ['alice-reserved']);
  assert.equal(readGuestTrips(partialDb, 'bob').length, 0);
});
