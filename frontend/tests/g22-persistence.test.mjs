import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const ts = createRequire(import.meta.url)('typescript');
function load(path, dependencies = {}, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: name => dependencies[name], Date, Intl, console,
    atob, AbortSignal, ...globals });
  return exports;
}
function storage() {
  const data = new Map();
  return { data, get length() { return data.size; }, key: i => [...data.keys()][i],
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
const token = 'x.' + Buffer.from(JSON.stringify({ sub: 'A' })).toString('base64url') + '.x';
const plan = () => ({ trip_id: 'trip', title: 'Trip', destination: 'Huế', days_count: 1,
  days: [{ day_id: 'd1', day_number: 1, date: null, title: '', note: '', stops: [] }] });
const dates = load('../src/utils/tripDates.ts');
function itinerary(s, fetchJson) {
  return load('../src/services/itineraryService.ts', { '@/utils/tripDates': dates, '@/lib/api': { fetchJson } }, { localStorage: s });
}

test('T045 server null start date clears stale account cache date', async () => {
  const s = storage(), account = load('../src/utils/accountTrips.ts');
  s.setItem(account.tripStorageKey('A'), JSON.stringify([{ id: 'trip', startDate: '2030-01-01', peopleCount: 9 }]));
  const trips = await account.loadAccountTrips(s, 'A', async () => [{ trip_id: 'trip', title: 'Server', destination: 'Huế', days_count: 1, start_date: null, metadata: { peopleCount: 2 } }]);
  assert.equal(trips[0].startDate, '');
  assert.equal(trips[0].peopleCount, 2);
});

test('T046 tombstone excludes stale pending draft and migration without touching account B', async () => {
  const s = storage(), account = load('../src/utils/accountTrips.ts');
  s.setItem('access_token', token);
  s.setItem(account.tripStorageKey('A'), JSON.stringify([{ id: 'trip', title: 'Old' }]));
  s.setItem(account.tripStorageKey('B'), JSON.stringify([{ id: 'other' }]));
  const service = itinerary(s, async () => { throw new Error('Unexpected API'); });
  service.clearLocalTripCaches('trip', 'A');
  // A stale tab writes a pending copy again after deletion.
  s.setItem('greentrip_itinerary_pending_account-A_trip', JSON.stringify(plan()));
  const trips = await account.loadAccountTrips(s, 'A', async () => [], async () => { throw new Error('must not migrate'); });
  assert.equal(trips.length, 0);
  await assert.rejects(service.getTripItinerary('trip'), e => e.status === 410);
  await assert.rejects(service.saveTripItineraryWithStatus(plan()), e => e.status === 410);
  assert.equal(JSON.parse(s.getItem(account.tripStorageKey('B')))[0].id, 'other');
});

function deletionService(s, fetchJson, clearLocalTripCaches) {
  const globals = { localStorage: s, sessionStorage: storage() };
  const workspace = load('../src/services/tripWorkspace.ts', {
    '@/lib/api': { fetchJson }, '@/utils/accountTrips': {}, '@/services/transport': {},
  }, globals);
  return load('../src/services/tripService.ts', {
    '../lib/api': { fetchJson }, './tripWorkspace': workspace,
    './itineraryService': { clearLocalTripCaches },
  }, globals);
}

test('T046 delete failure preserves cache; coordinated retry confirms cleanup before clearing', async () => {
  const s = storage(); s.setItem('access_token', token);
  let fail = true, cleared = 0, calls = [];
  const service = deletionService(s, async path => {
    calls.push(path);
    if (fail) throw Object.assign(new Error('offline'), { status: 503 });
    return { success: true, trip_id: 'trip' };
  }, () => cleared++);
  await assert.rejects(service.deleteMyTrip('trip'), /offline/);
  assert.equal(cleared, 0);
  fail = false;
  await service.deleteMyTrip('trip');
  assert.equal(cleared, 1);
  assert.equal(calls.length, 2);
});

test('T046 remote deletion hides a previously synced pending draft and does not auto-push it', async () => {
  const s = storage(), account = load('../src/utils/accountTrips.ts');
  s.setItem('access_token', token);
  s.setItem('greentrip_itinerary_synced_at_account-A_trip', '2030-01-01T00:00:00Z');
  s.setItem('greentrip_itinerary_pending_account-A_trip', JSON.stringify(plan()));
  const trips = await account.loadAccountTrips(s, 'A', async () => []);
  assert.equal(trips.length, 0);
  let writes = 0;
  const service = itinerary(s, async (_path, options) => {
    if (options?.method) writes++;
    throw Object.assign(new Error('deleted remotely'), { status: 404 });
  });
  await assert.rejects(service.getTripItinerary('trip'), e => e.status === 404);
  assert.equal(writes, 0);
  assert.ok(s.getItem('greentrip_itinerary_pending_account-A_trip'));
});

test('T046 failed plan deletion stops before workspace/cache cleanup', async () => {
  const s = storage(); s.setItem('access_token', token);
  let calls = 0, cleared = false;
  const service = deletionService(s, async () => {
    calls++; throw Object.assign(new Error('forbidden'), { status: 403 });
  }, () => { cleared = true; });
  await assert.rejects(service.deleteMyTrip('trip'), e => e.status === 403);
  assert.equal(calls, 1);
  assert.equal(cleared, false);
});

test('T046 cleanup of A after switching to B never clears B itinerary', () => {
  const s = storage();
  s.setItem('access_token', 'x.' + Buffer.from(JSON.stringify({ sub: 'B' })).toString('base64url') + '.x');
  s.setItem('greentrip_itinerary_account-B_trip', 'B plan');
  s.setItem('greentrip_itinerary_pending_account-B_trip', 'B pending');
  s.setItem('greentrip_itinerary_account-A_trip', 'A plan');
  const service = itinerary(s, async () => {});
  service.clearLocalTripCaches('trip', 'A');
  assert.equal(s.getItem('greentrip_itinerary_account-B_trip'), 'B plan');
  assert.equal(s.getItem('greentrip_itinerary_pending_account-B_trip'), 'B pending');
  assert.equal(s.getItem('greentrip_itinerary_account-A_trip'), null);
});

for (const failure of [Object.assign(new Error('timeout'), { name: 'TimeoutError' }), Object.assign(new Error('server'), { status: 503 })]) {
  test(`T059 ${failure.message}: local draft is labelled local, not synced`, async () => {
    const s = storage(); s.setItem('access_token', token);
    const service = itinerary(s, async () => { throw failure; });
    const result = await service.saveTripItineraryWithStatus(plan());
    assert.equal(result.syncStatus, 'local');
    assert.ok(s.getItem('greentrip_itinerary_pending_account-A_trip'));
  });
}

test('T059 offline and quota failure cannot report a durable save', async () => {
  const s = storage(); s.setItem('access_token', token);
  s.setItem = () => { throw new Error('QuotaExceededError'); };
  const service = itinerary(s, async () => { throw new Error('offline'); });
  await assert.rejects(service.saveTripItineraryWithStatus(plan()), /không thể lưu bản nháp/);
});

test('T059 validation rejection preserves draft for correction', async () => {
  const s = storage(); s.setItem('access_token', token);
  const service = itinerary(s, async (_path, options) => {
    if (options?.method === 'POST') throw Object.assign(new Error('validation'), { status: 422 });
    throw Object.assign(new Error('missing'), { status: 404 });
  });
  await assert.rejects(service.saveTripItineraryWithStatus(plan()), e => e.status === 422);
  assert.ok(s.getItem('greentrip_itinerary_pending_account-A_trip'));
});

test('T059 server success remains durable even when local storage is full', async () => {
  const s = storage(); s.setItem('access_token', token);
  s.setItem = () => { throw new Error('quota'); };
  const service = itinerary(s, async (_path, options) => {
    if (options?.method === 'POST') return { ...plan(), updated_at: '2030-01-01T00:00:00Z' };
    throw Object.assign(new Error('missing'), { status: 404 });
  });
  assert.equal((await service.saveTripItineraryWithStatus(plan())).syncStatus, 'synced');
});

test('T059 disabled browser storage cannot report guest draft saved', async () => {
  const s = storage();
  s.getItem = s.setItem = () => { throw new Error('SecurityError'); };
  const service = itinerary(s, async () => { throw new Error('unexpected API'); });
  await assert.rejects(service.saveTripItineraryWithStatus(plan()), /không hỗ trợ lưu nháp/);
});

test('T053 reducing occupied days keeps stops and warns instead of silently dropping them', () => {
  const service = itinerary(storage(), async () => {});
  const p = plan(); p.days_count = 2;
  p.days.push({ day_id: 'd2', day_number: 2, date: null, title: '', note: '', stops: [{ stop_id: 's1', title: 'Keep', sequence: 0 }] });
  const result = service.alignItineraryToTrip(p, { id: 'trip', title: p.title, destination: p.destination, daysCount: 1 });
  assert.equal(result.itinerary.days.length, 2);
  assert.equal(result.itinerary.days[1].stops[0].stop_id, 's1');
  assert.ok(result.warning);
});
