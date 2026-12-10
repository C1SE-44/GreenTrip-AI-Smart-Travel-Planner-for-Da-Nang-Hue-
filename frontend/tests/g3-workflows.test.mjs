import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
const ts = createRequire(import.meta.url)('typescript');
const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
function loadCode(code, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, Date, Intl, Promise, Map, Set, URLSearchParams, console, ...globals });
  return exports;
}
function callback(path, predicate, globals) {
  const text = source(path), file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found;
  function visit(node) {
    if (!found && (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && predicate(node.getText(file))) found = node;
    ts.forEachChild(node, visit);
  }
  visit(file); assert.ok(found, 'production callback found');
  return loadCode(`export const run = ${found.getText(file)};`, globals).run;
}
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }

test('A: overlapping POI pages do not create duplicate cards/IDs', async () => {
  const service = loadCode(source('../src/services/poi.ts'), { require: () => ({ fetchJson: async url => {
    const page = Number(new URL('http://local' + url).searchParams.get('page'));
    return { items: page === 1 ? [{ id: 'a' }, { id: 'b' }] : [{ id: 'b' }, { id: 'c' }], pagination: { total_pages: 2, total: 3 } };
  } }) });
  const result = await service.getAllPois({ limit: 2 });
  assert.equal(result.items.length, new Set(result.items.map(p => p.id)).size);
});

function requestsFor(getToken) {
  const service = loadCode(source('../src/services/savedPlaces.ts'), {
    require: () => ({ fetchJson: () => { throw new Error('Unexpected request'); } }),
    localStorage: { getItem: getToken }, sessionStorage: { getItem: () => null }, AbortController,
  });
  return { current: service.createSavedRequestScope() };
}

test('A/D: late collection refresh from A cannot replace B collections', async () => {
  const pending = deferred(); let token = 'A', collections = ['B'];
  const run = callback('../src/context/SavedPlacesContext.tsx', text => text.startsWith('async ()') && text.includes('getSavedCollections(undefined,') && !text.includes('Promise.all'), {
    requests: requestsFor(() => token),
    getAccessToken: () => token, getSavedCollections: () => pending.promise,
    collectionRequestIdRef: { current: 0 }, setCollections: value => { collections = value; },
    errorStatus: error => error.status, expireSession: () => { throw new Error('B must not expire'); },
  });
  const task = run(); token = 'B'; pending.resolve({ items: ['A'] }); await task;
  assert.equal(collections[0], 'B');
});

test('B/C: collection scheduler emits API ISO date and preserves saved POI identity', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const scheduler = await server.ssrLoadModule('/src/utils/savedCollectionScheduler.ts');
    const poi = { id: 'poi-a', name: 'Địa điểm A', category: 'canh-quan', city: 'Đà Nẵng', lat: 16.06, lng: 108.22, visitDuration: '60 phút', image: '', ecoScore: 0.9 };
    const result = scheduler.buildItineraryFromSavedCollection({ tripId: 'collection-trip', collectionName: 'A', savedPois: [poi, poi], allPois: [poi], daysCount: 2, startDate: '2030-01-02' });
    assert.equal(result.itinerary.start_date, '2030-01-02');
    assert.deepEqual(result.itinerary.days.flatMap(d => d.stops).filter(s => s.poi_id).map(s => s.poi_id), ['poi-a']);
  } finally { await server.close(); }
});

test('C/D: Calendar never autosaves A plan while props already show B', () => {
  const writes = [];
  const run = callback('../src/components/planner/TripCalendarView.tsx', text => text.includes('trip.daysCount') && text.includes('persistPlan('), {
    trip: { id: 'B', title: 'B', daysCount: 2 }, plan: { trip_id: 'A', days: [{}] }, loadedTripId: 'A',
    embedded: false,
    alignItineraryToTrip: p => ({ changed: true, itinerary: { ...p, title: 'B' } }),
    setPlan: () => {}, persistPlan: p => writes.push(p),
  });
  run(); assert.equal(writes.length, 0);
});

test('D: cancelled Calendar A read cannot overwrite completed B read', async () => {
  const a = deferred(), b = deferred(), applied = [];
  const build = trip => callback('../src/components/planner/TripCalendarView.tsx', text => text.includes('getTripItinerary(trip.id)') && text.includes('active = false'), {
    trip, embedded: false, latestTripRef: { current: trip }, latestAllPoisRef: { current: [] },
    getTripItinerary: id => id === 'A' ? a.promise : b.promise,
    normalizeLegacyLunchBreaks: p => ({ itinerary: p }), hydrateItineraryWithPois: p => ({ itinerary: p }),
    alignItineraryToTrip: p => ({ itinerary: p }), createEmptyItinerary: t => ({ trip_id: t.id }),
    setPlan: p => applied.push(p.trip_id), setLoadedTripId: () => {}, setSelectedCalendarDay: () => {}, setSelectedMapPoiId: () => {}, setSaveError: () => {}, setIsSaving: () => {},
  });
  const cleanup = build({ id: 'A' })(); cleanup(); build({ id: 'B' })();
  b.resolve({ trip_id: 'B' }); await new Promise(r => setImmediate(r));
  a.resolve({ trip_id: 'A' }); await new Promise(r => setImmediate(r));
  assert.equal(applied.at(-1), 'B'); assert.equal(applied.filter(x => x === 'A').length <= 1, true);
});

function collectionCaller(stored = true) {
  const scheduler = loadCode(source('../src/utils/savedCollectionScheduler.ts'), { require: () => ({}) });
  const account = loadCode(source('../src/utils/accountTrips.ts'));
  const navigation = loadCode(source('../src/components/explore/exploreNavigation.ts'));
  const saved = [], opened = []; let trips = [];
  const run = callback('../src/pages/ExplorePage.tsx', text => text.includes('rebaseSavedCollectionPlan(') && text.includes('setActiveOverviewTrip('), {
    localStorage: { getItem: () => 'A' }, sessionStorage: { getItem: () => null },
    rebaseSavedCollectionPlan: scheduler.rebaseSavedCollectionPlan, allPois: [], resolveTripCoverImage: () => 'image',
    extractTripMetadata: account.extractTripMetadata, persistTripItinerary: async p => { saved.push(p); return stored; },
    buildPlannerHref: navigation.buildPlannerHref,
    setUserTrips: fn => { trips = fn(trips); }, setActiveOverviewTrip: () => {}, setSelectedTripForDetails: () => {},
    setActiveTripSubTab: () => {}, setViewMode: () => {}, setCollectionPlannerConfig: () => {}, navigate: path => opened.push(path),
  });
  return { run, saved, opened, trips: () => trips };
}
const collectionPayload = () => ({ title: 'Collection trip', destination: 'Huế', startDate: '2030-01-02', daysCount: 1, peopleCount: 3,
  pacing: 'Relaxed', savedPoiIds: ['poi-a'], itinerary: { trip_id: 'trip-col-stable', days: [{ day_id: 'preview-day', day_number: 1,
    stops: [{ stop_id: 'preview-stop', poi_id: 'poi-a', sequence: 0 }] }] } });

test('B: actual Explore collection caller persists metadata/rebased IDs before navigating; same-ID retry stays one trip', async () => {
  const caller = collectionCaller();
  await caller.run(collectionPayload()); await caller.run(collectionPayload());
  assert.equal(caller.saved[0].metadata.peopleCount, 3);
  assert.equal(caller.saved[0].metadata.ideas[0], 'poi-a');
  assert.equal(caller.saved[0].metadata.pacingLevel, 'Relaxed');
  assert.equal(caller.saved[0].days[0].day_id, 'trip-col-stable-day-1');
  assert.equal(caller.saved[0].days[0].stops[0].stop_id, 'trip-col-stable-d1-stop-0');
  assert.equal(caller.trips().length, 1);
  assert.equal(caller.opened[0], '/planner?trip=trip-col-stable&tab=itinerary');
});

test('B: actual collection caller cannot show a created trip when persistence reports failure', async () => {
  const caller = collectionCaller(false);
  await assert.rejects(caller.run(collectionPayload()), /chưa được lưu/);
  assert.equal(caller.trips().length, 0); assert.equal(caller.opened.length, 0);
});

test('B: modal catches create error and reuses stable trip ID on retry', async () => {
  const ids = [], errors = []; let count = 0;
  const submission = { current: { busy: false, tripId: '' } }, cryptoApi = { randomUUID: () => 'fixed' };
  const run = callback('../src/components/saved/BuildTripFromCollectionModal.tsx', text => text.includes('await onConfirmBuild('), {
    collectionPois: [{ id: 'poi-a' }], submitting: false, submission,
    crypto: cryptoApi, setSubmitting: () => {}, setLoadError: e => errors.push(e),
    builtPreview: { itinerary: collectionPayload().itinerary, optionalMealGapSuggestions: [], destinationSummary: 'Huế' },
    acceptedGapIds: [], effectiveTitle: 'Collection trip', applyOptionalMealGapsToPlan: p => p,
    startDate: '2030-01-02', daysCount: 1, peopleCount: 3, pacing: 'Relaxed',
    onConfirmBuild: async p => { ids.push(p.itinerary.trip_id); if (++count === 1) throw new Error('server rejected'); },
  });
  const first = run(); const duplicate = run();
  await Promise.all([first, duplicate]); await run();
  assert.equal(ids.length, 2);
  assert.equal(errors.filter(Boolean).length, 1);
  assert.equal(ids[0], ids[1]); assert.equal(ids[0], 'trip-col-fixed');
  submission.current.tripId = '';
  delete cryptoApi.randomUUID;
  await run(); assert.match(ids[2], /^trip-col-\d+-/);
});

test('A: failed bookmark mutation does not emit a success message', async () => {
  const feedback = []; let refreshed = 0, pending = new Set();
  const run = callback('../src/context/SavedPlacesContext.tsx', text => text.includes('await removeSavedPlace(poiId,'), {
    requests: requestsFor(() => 'A'), mutations: { current: new Map() },
    getAccessToken: () => 'A', pendingIds: pending, savedIds: new Set(), goToLogin: () => {},
    setPendingIds: fn => { pending = fn(pending); }, setError: () => {}, savePlace: async () => { throw { status: 503 }; },
    refresh: async () => { refreshed++; }, showFeedback: (_message, isError) => feedback.push(isError),
    errorStatus: error => error.status, expireSession: () => {},
  });
  await run('poi-a');
  assert.equal(feedback[0], true); assert.equal(refreshed, 0); assert.equal(pending.size, 0);
});

test('A: late Explore filter response cannot replace the latest filter catalogue', async () => {
  const a = deferred(), b = deferred(), applied = [];
  const effect = city => callback('../src/pages/ExplorePage.tsx', text => text.includes('async function loadPois()'), {
    needsPois: true, cityFilter: city, categoryFilter: 'all', filterValues: {},
    setLoading: () => {}, setError: () => {}, setLocalAuthenticPoiIds: () => {}, getAllPois: () => city === 'A' ? a.promise : b.promise,
    normalizePois: items => items, setAllPois: items => applied.push(Array.from(items, item => item.id)),
  });
  const cleanup = effect('A')(); cleanup(); effect('B')();
  b.resolve({ items: [{ id: 'B' }] }); await new Promise(r => setImmediate(r));
  a.resolve({ items: [{ id: 'A' }] }); await new Promise(r => setImmediate(r));
  assert.deepEqual(applied, [['B']], 'Keep current cards until the newest complete catalogue arrives');
});

test('C: Calendar civil dates do not shift a day in a browser west of UTC', () => {
  const previous = process.env.TZ; process.env.TZ = 'America/Los_Angeles';
  try {
    const run = callback('../src/components/planner/TripCalendarView.tsx', text => text.includes('const dayNames') && text.includes('dayOfMonth'), {
      activePlan: { days: [{ day_number: 1, date: '2030-01-02', stops: [] }] }, startMeta: { year: 2030, month: 1, day: 2 },
      calendarEventLanes: () => [],
    });
    assert.equal(run()[0].dayOfMonth, 2);
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

test('D: changing account clears the selected trip and collection build session', () => {
  const cleared = [];
  const make = (previous, owner) => callback('../src/pages/ExplorePage.tsx', text => text.includes('setCollectionPlannerConfig(null)') && text.includes('setTripCopilotPlanUpdate(null)'), {
    previousPlannerOwner: { current: previous }, currentUser: { user_id: owner },
    setCollectionPlannerConfig: v => cleared.push(v), setActiveOverviewTrip: v => cleared.push(v), setSelectedTripForDetails: v => cleared.push(v),
    setTripCopilotPlan: v => cleared.push(v), setTripCopilotPlanUpdate: v => cleared.push(v),
  });
  make('A', 'B')(); assert.equal(cleared.length, 5); assert.ok(cleared.every(v => v === null));
  cleared.length = 0;
  make(null, 'A')(); assert.equal(cleared.length, 0, 'first login keeps guest resume intent');
});

test('B: failing to load collection B cannot leave collection A available to build', async () => {
  let places = ['A'], error;
  const run = callback('../src/components/saved/BuildTripFromCollectionModal.tsx', text => text.includes('getCollectionPlaces(selectedCollectionId)'), {
    isOpen: true, selectedCollectionId: 'B', initialCollectionPois: null, initialCollectionId: 'A', reloadKey: 0, daysTouched: true,
    setCollectionPois: p => { places = p; }, setLoadingPlaces: () => {}, setLoadError: e => { error = e; },
    getCollectionPlaces: async () => { throw new Error('collection unavailable'); },
  });
  run(); await new Promise(r => setImmediate(r));
  assert.equal(places.length, 0); assert.ok(error);
});

test('A: failed later page is not cached as a complete catalogue and retry refetches', async () => {
  let fail = true, firstPages = 0;
  const service = loadCode(source('../src/services/poi.ts'), { require: () => ({ fetchJson: async url => {
    const page = Number(new URL('http://local' + url).searchParams.get('page'));
    if (page === 1) firstPages++;
    if (page === 2 && fail) throw new Error('page unavailable');
    return { items: [{ id: `page-${page}` }], pagination: { total_pages: 2, total: 2 } };
  } }) });
  await assert.rejects(service.getAllPois({ limit: 1 }), /page unavailable/);
  fail = false;
  assert.equal((await service.getAllPois({ limit: 1 })).items.length, 2);
  assert.equal(firstPages, 2);
});

test('C: Calendar displays an unsynced result instead of treating it as server success', async () => {
  const errors = [];
  const run = callback('../src/components/planner/TripCalendarView.tsx', text => text.includes('saveTripItineraryWithStatus(nextPlan)'), {
    loadedTripId: 'A', trip: { id: 'A' }, currentTripId: { current: 'A' }, setPlan: () => {}, setIsSaving: () => {},
    saveTripItineraryWithStatus: async () => ({ syncStatus: 'local', syncMessage: 'Unsent calendar changes' }), setSaveError: e => errors.push(e),
  });
  run({ trip_id: 'A' }); await new Promise(r => setImmediate(r));
  assert.equal(errors[0], 'Unsent calendar changes');
});
