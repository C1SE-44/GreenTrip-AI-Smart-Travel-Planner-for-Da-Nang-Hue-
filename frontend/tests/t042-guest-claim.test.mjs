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
  }).outputText, { exports, require: name => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, Date, Intl, console, atob, AbortSignal,
  fetch: () => { throw new Error('Real networking forbidden'); }, ...globals });
  return exports;
}
const account = load('../src/utils/accountTrips.ts');
const dates = load('../src/utils/tripDates.ts');
const jwt = sub => 'x.' + Buffer.from(JSON.stringify({ sub })).toString('base64url') + '.x';
const error = status => Object.assign(new Error(`API ${status}`), { status });
const draft = () => ({ id: 'trip_guest', title: 'Guest Huế', destination: 'Huế', daysCount: 1,
  startDate: '2030-01-01', peopleCount: 3, ideas: ['poi-1'], totalBudget: 900000, preferences: ['culture'] });
const plan = () => ({ trip_id: 'trip_guest', title: 'Guest Huế', destination: 'Huế', days_count: 1, start_date: '2030-01-01',
  days: [{ day_id: 'day-1', day_number: 1, date: '2030-01-01', title: '', note: '', stops: [{ stop_id: 'stop-1', poi_id: 'poi-1', sequence: 0 }] }] });
function storage() {
  const data = new Map();
  return { data, get length() { return data.size; }, key: i => [...data.keys()][i],
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
function qa(api, withPlan = false) {
  const s = storage(); s.setItem('access_token', jwt('A'));
  account.saveGuestTrips(s, [draft()]);
  if (withPlan) s.setItem('greentrip_itinerary_trip_guest', JSON.stringify(plan()));
  const service = () => load('../src/services/itineraryService.ts', {
    '@/utils/tripDates': dates, '@/utils/accountTrips': account, '@/lib/api': { fetchJson: api },
  }, { localStorage: s, sessionStorage: storage() });
  return { s, service, run: (svc = service(), getOwned = async () => [], current = () => true) =>
    account.loadAccountTrips(s, 'A', getOwned, trip => svc.claimGuestTrip(trip, 'A'), current) };
}
const remote = () => ({ ...plan(), updated_at: '2030-01-01T00:00:00Z', metadata: { peopleCount: 3 } });
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

for (const withPlan of [false, true]) test(`T042 ${withPlan ? 'itinerary' : 'metadata-only'} claim preserves content and creates once`, async () => {
  let saved, posts = 0;
  const q = qa(async (_path, options) => {
    if (options.method !== 'POST') { if (saved) return saved; throw error(404); }
    posts++; saved = { ...JSON.parse(options.body), updated_at: '2030-01-01T00:00:00Z' }; return saved;
  }, withPlan);
  const rows = await q.run();
  assert.equal(rows.length, 1); assert.equal(posts, 1);
  assert.equal(saved.expected_updated_at, '__missing__');
  assert.equal(saved.metadata.peopleCount, 3); assert.deepEqual(saved.metadata.ideas, ['poi-1']);
  assert.equal(saved.metadata.totalBudget, 900000); assert.equal(saved.days.length, 1);
  assert.equal(saved.days[0].stops.length, withPlan ? 1 : 0);
  assert.equal(account.readGuestTrips(q.s, 'A').length, 0);
  await q.run(q.service(), async () => [{ trip_id: saved.trip_id, title: saved.title, destination: saved.destination, days_count: 1, metadata: saved.metadata }]);
  assert.equal(posts, 1);
});

test('T042 account list without a claim writer never deletes the only guest metadata', async () => {
  const q = qa(async () => { throw new Error('No API expected'); });
  await account.loadAccountTrips(q.s, 'A', async () => []);
  assert.equal(account.readGuestTrips(q.s, 'A')[0].peopleCount, 3);
  assert.equal(account.loadCachedAccountTrips(q.s, 'A').length, 1);
});

test('T042 reload during account fetch retains A metadata and hides it from B', async () => {
  const q = qa(async () => { throw new Error('No claim API expected'); });
  const pending = deferred(); let current = true;
  const loading = q.run(q.service(), () => pending.promise, () => current);
  assert.equal(account.loadCachedAccountTrips(q.s, 'A')[0].id, 'trip_guest');
  assert.equal(account.loadCachedAccountTrips(q.s, 'B').length, 0);
  current = false; q.s.setItem('access_token', jwt('B')); pending.resolve([]);
  await assert.rejects(loading, e => e.name === 'AbortError');
  assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
});

for (const failure of [error(503), new Error('timeout')]) test(`T042 ${failure.message} retains metadata/plan through reload and permits one explicit retry`, async () => {
  let fail = true, saved;
  const q = qa(async (_path, options) => {
    if (fail) throw failure;
    if (options.method !== 'POST') throw error(404);
    saved = JSON.parse(options.body); return { ...saved, updated_at: '2030-01-01T00:00:00Z' };
  }, true);
  await assert.rejects(q.run());
  assert.ok(q.s.getItem('greentrip_itinerary_pending_account-A_trip_guest'));
  assert.equal(account.loadCachedAccountTrips(q.s, 'A')[0].peopleCount, 3);
  assert.ok(q.s.getItem('greentrip_itinerary_trip_guest'));
  fail = false; await q.run(q.service());
  assert.equal(saved.days[0].stops[0].stop_id, 'stop-1');
});

test('T042 repeated owned claim reads server without POST or synthetic conflict', async () => {
  let posts = 0;
  const q = qa(async (_path, options) => { if (options.method) posts++; return remote(); }, true);
  const server = async () => [{ trip_id: 'trip_guest', title: 'SERVER', destination: 'Huế', days_count: 1 }];
  assert.equal((await q.run(q.service(), server))[0].title, 'SERVER');
  await q.run(q.service(), server);
  assert.equal(posts, 0);
  assert.equal(q.s.getItem('greentrip_itinerary_pending_account-A_trip_guest'), null);
  assert.equal(q.s.getItem('greentrip_itinerary_conflict_account-A_trip_guest'), null);
  assert.equal(account.readGuestTrips(q.s, 'B').length, 0);
});

test('T042 lost response is reconciled after reload without another POST', async () => {
  let saved, posts = 0;
  const q = qa(async (_path, options) => {
    if (!options.method) { if (saved) return saved; throw error(404); }
    posts++; saved = { ...JSON.parse(options.body), updated_at: '2030-01-01T00:00:00Z' }; throw new Error('response lost');
  });
  await assert.rejects(q.run());
  await q.run(q.service());
  assert.equal(posts, 1);
  assert.equal(account.readGuestTrips(q.s, 'A').length, 0);
  assert.equal(q.s.getItem('greentrip_itinerary_pending_account-A_trip_guest'), null);
  assert.equal(q.s.getItem('greentrip_itinerary_conflict_account-A_trip_guest'), null);
});

test('T042 409 verifies ownership once; never overwrites server or creates conflict draft', async () => {
  let gets = 0, posts = 0;
  const q = qa(async (_path, options) => {
    if (!options.method) { if (++gets === 1) throw error(404); return remote(); }
    posts++; throw error(409);
  });
  await q.run();
  assert.equal(posts, 1); assert.equal(gets, 2);
  assert.equal(q.s.getItem('greentrip_itinerary_conflict_account-A_trip_guest'), null);
});

for (const denied of [403, 404]) test(`T042 denied POST ${denied} preserves the only draft and does not retry`, async () => {
  let posts = 0;
  const q = qa(async (_path, options) => { if (!options.method) throw error(404); posts++; throw error(denied); }, true);
  await assert.rejects(q.run(), e => e.status === denied);
  assert.equal(posts, 1); assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
  assert.ok(q.s.getItem('greentrip_itinerary_trip_guest'));
  assert.equal(account.loadCachedAccountTrips(q.s, 'B').length, 0);
});

test('T042 foreign GET 403 never attempts a create', async () => {
  let posts = 0;
  const q = qa(async (_path, options) => { if (options.method) posts++; throw error(403); });
  await assert.rejects(q.run(), e => e.status === 403); assert.equal(posts, 0);
});

test('T042 logout and account B cannot claim or erase A unfinished backup', async () => {
  const q = qa(async () => { throw error(503); });
  await assert.rejects(q.run());
  account.saveGuestTrips(q.s, []);
  q.s.setItem('access_token', jwt('B'));
  let attempted = 0;
  const rows = await account.loadAccountTrips(q.s, 'B', async () => [], async () => { attempted++; return 'saved'; });
  assert.equal(rows.length, 0); assert.equal(attempted, 0);
  assert.equal(account.readGuestTrips(q.s, 'A')[0].id, 'trip_guest');
  assert.equal(account.loadGuestTrips(q.s).length, 0);
});

test('T042 unscoped legacy pending is never adopted on a client prefix or cache membership alone', async () => {
  const q = qa(async () => { throw error(403); });
  q.s.removeItem(account.GUEST_TRIPS_STORAGE_KEY);
  q.s.setItem('greentrip_itinerary_pending_trip_guest', JSON.stringify(plan()));
  q.s.setItem(account.tripStorageKey('A'), JSON.stringify([draft()]));
  await assert.rejects(q.service().getTripItinerary('trip_guest'), e => e.status === 403);
  assert.equal(q.s.getItem('greentrip_itinerary_pending_account-A_trip_guest'), null);
  assert.ok(q.s.getItem('greentrip_itinerary_pending_trip_guest'));
});

test('T042 quota failure stops before network and keeps the original metadata', async () => {
  let calls = 0;
  const q = qa(async () => { calls++; return remote(); });
  const original = q.s.getItem(account.GUEST_TRIPS_STORAGE_KEY);
  q.s.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(q.run()); assert.equal(calls, 0);
  assert.equal(q.s.getItem(account.GUEST_TRIPS_STORAGE_KEY), original);
});

test('T042 unavailable storage stops before network without deleting its existing bytes', async () => {
  let calls = 0;
  const q = qa(async () => { calls++; return remote(); });
  const original = q.s.data.get(account.GUEST_TRIPS_STORAGE_KEY);
  q.s.getItem = () => { throw new Error('SecurityError'); };
  await assert.rejects(q.run()); assert.equal(calls, 0);
  assert.equal(q.s.data.get(account.GUEST_TRIPS_STORAGE_KEY), original);
});

test('T042 409 followed by forbidden ownership retains the draft without further retry', async () => {
  let gets = 0, posts = 0;
  const q = qa(async (_path, options) => {
    if (!options.method) throw error(++gets === 1 ? 404 : 403);
    posts++; throw error(409);
  });
  await assert.rejects(q.run(), e => e.status === 403);
  assert.equal(posts, 1); assert.equal(gets, 2);
  assert.ok(q.s.getItem('greentrip_itinerary_pending_account-A_trip_guest'));
  assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
  assert.equal(q.s.getItem('greentrip_itinerary_conflict_account-A_trip_guest'), null);
});

test('T042 malformed guest plan is retained rather than replaced by empty days', async () => {
  const q = qa(async () => { throw new Error('No API expected'); });
  q.s.setItem('greentrip_itinerary_trip_guest', '{broken');
  await assert.rejects(q.run());
  assert.equal(q.s.getItem('greentrip_itinerary_trip_guest'), '{broken');
  assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
});

test('T042 account B cleanup never deletes A reserved legacy plan', async () => {
  const q = qa(async () => remote(), true);
  q.s.setItem(account.guestClaimOwnerKey('trip_guest'), 'A');
  const original = q.s.getItem('greentrip_itinerary_trip_guest');
  q.s.setItem('access_token', jwt('B'));
  q.service().clearLocalTripCaches('trip_guest', 'B');
  assert.equal(q.s.getItem('greentrip_itinerary_trip_guest'), original);
});

test('T042 stale POST success does not apply state, versions, or cleanup into B', async () => {
  const started = deferred(), finished = deferred();
  const q = qa(async (_path, options) => {
    if (!options.method) throw error(404);
    started.resolve(); return finished.promise;
  }, true);
  const claiming = q.run(); await started.promise;
  q.s.setItem('access_token', jwt('B')); finished.resolve(remote());
  await assert.rejects(claiming, e => e.name === 'AbortError');
  assert.equal(q.s.getItem('greentrip_itinerary_synced_at_account-B_trip_guest'), null);
  assert.equal(q.s.getItem('greentrip_itinerary_account-B_trip_guest'), null);
  assert.ok(q.s.getItem('greentrip_itinerary_trip_guest'));
  assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
});

test('T042 concurrent same-tab claim shares one create request', async () => {
  let posts = 0;
  const q = qa(async (_path, options) => { if (!options.method) throw error(404); posts++; return { ...JSON.parse(options.body), updated_at: '2030-01-01T00:00:00Z' }; });
  q.s.setItem(account.guestClaimOwnerKey('trip_guest'), 'A');
  const svc = q.service(); await Promise.all([svc.claimGuestTrip(draft(), 'A'), svc.claimGuestTrip(draft(), 'A')]);
  assert.equal(posts, 1);
});

function profileLoader(q, overrides = {}) {
  const text = readFileSync(new URL('../src/pages/ExplorePage.tsx', import.meta.url), 'utf8');
  const file = ts.createSourceFile('ExplorePage.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'loadUserProfile') declaration = node.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file); assert.ok(declaration);
  const applied = [], errors = [];
  const svc = q.service();
  const context = vm.createContext({ active: true, profileRequestId: 0, localStorage: q.s,
    getMe: async () => ({ user_id: 'A' }), getMyTrips: async () => [],
    loadAccountTrips: account.loadAccountTrips, loadCachedAccountTrips: account.loadCachedAccountTrips,
    loadGuestTrips: account.loadGuestTrips, claimGuestTrip: svc.claimGuestTrip,
    setProfileLoading() {}, setCurrentUser() {}, setTripsOwner() {},
    setUserTrips: rows => applied.push(rows), setTripLoadError: value => errors.push(value),
    quickLaunchTripRef: { current: null }, resolveTripCoverImage: () => '', SEEDED_SAMPLE_TRIPS: [], ...overrides });
  vm.runInContext(declaration + '; this.run = loadUserProfile;', context);
  return { run: () => context.run(), applied, errors };
}

test('T042 actual profile loader awaits claim and shows a recoverable error on 503', async () => {
  const q = qa(async () => { throw error(503); });
  const ui = profileLoader(q); await ui.run();
  assert.equal(ui.applied.at(-1)[0].peopleCount, 3);
  assert.ok(ui.errors.at(-1));
  assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
});

test('T042 profile loader ignores A completion after B becomes the active request', async () => {
  const started = deferred(), finish = deferred();
  const q = qa(async (_path, options) => {
    if (!options.method) throw error(404);
    started.resolve(); return finish.promise;
  });
  const ui = profileLoader(q, { getMe: async () => ({ user_id: JSON.parse(Buffer.from(q.s.getItem('access_token').split('.')[1], 'base64url')).sub }) });
  const a = ui.run(); await started.promise;
  q.s.setItem('access_token', jwt('B')); await ui.run();
  finish.resolve(remote()); await a;
  assert.equal(ui.applied.at(-1).length, 0);
  assert.equal(ui.errors.at(-1), null);
  assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
});

test('T042 server acknowledgment missing guest metadata cannot discard the original', async () => {
  const q = qa(async (_path, options) => { if (!options.method) throw error(404); return remote(); });
  await assert.rejects(q.run(), /đầy đủ/);
  assert.equal(account.readGuestTrips(q.s, 'A').length, 1);
  assert.ok(q.s.getItem('greentrip_itinerary_pending_account-A_trip_guest'));
});

test('T042 guest rendering cannot overwrite a corrupt backup with an empty list', () => {
  const s = storage(); s.setItem(account.GUEST_TRIPS_STORAGE_KEY, '{recoverable-original');
  assert.equal(account.saveGuestTrips(s, []), false);
  assert.equal(s.getItem(account.GUEST_TRIPS_STORAGE_KEY), '{recoverable-original');
});

test('T042 cleanup read failure cannot erase an unrelated guest trip', async () => {
  let saved;
  const q = qa(async (_path, options) => {
    if (!options.method) throw error(404);
    saved = { ...JSON.parse(options.body), updated_at: '2030-01-01T00:00:00Z' };
    q.s.setItem(account.GUEST_TRIPS_STORAGE_KEY, JSON.stringify([draft(), { ...draft(), id: 'unrelated' }]));
    const getItem = q.s.getItem;
    q.s.getItem = key => { if (key === account.GUEST_TRIPS_STORAGE_KEY) throw new Error('temporary read failure'); return getItem(key); };
    return saved;
  });
  await assert.rejects(q.run());
  assert.equal(JSON.parse(q.s.data.get(account.GUEST_TRIPS_STORAGE_KEY)).length, 2);
  assert.equal(saved.trip_id, 'trip_guest');
});
