import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function load(path, dependencies = {}, globals = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(
    code,
    {
      exports,
      require: (name) => dependencies[name],
      Intl,
      Date,
      console,
      atob: globalThis.atob,
      ...globals,
    },
  );
  return exports;
}

const dates = load('../src/utils/tripDates.ts');

test('Planner acknowledgement clears create-only/stale expectations while retaining newer queued edits', async () => {
  const source = readFileSync(new URL('../src/components/planner/TripItineraryView.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('view.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'saveSnapshot') callback = node.initializer.arguments[0].getText(ast);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(callback);
  const initial = { trip_id: 'new-claim', title: 'Tạo mới', days: [], expected_updated_at: '__missing__' };
  let state = { ...initial, title: 'Sửa lần hai trong lúc lưu' };
  const remote = { ...initial, expected_updated_at: undefined, updated_at: '2026-12-09T08:00:01Z' };
  const noop = () => {};
  const context = { exports: {}, console, saveVersion: { current: 2 }, syncedVersion: { current: 0 },
    latestTripRef: { current: {} }, extractTripMetadata: () => ({}), saveTripItineraryWithStatus: async () => ({ itinerary: remote, syncStatus: 'synced' }),
    latestPlan: { current: state }, savedPlan: { current: initial },
    pendingSave: { current: { version: 2, itinerary: state } }, cachePendingItinerary: noop,
    setPlan: update => { state = update(state); }, setIsSaving: noop, setSaveSyncStatus: noop,
    setHasUnsavedChanges: noop, setErrorMessage: noop, setSaveErrorAction: noop,
    hasUnsyncedDraft: { current: true }, localDraftAvailable: { current: true },
  };
  vm.runInNewContext(ts.transpileModule('export const save = ' + callback, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  await context.exports.save(initial, 1);
  assert.equal(state.title, 'Sửa lần hai trong lúc lưu');
  assert.equal(state.expected_updated_at, undefined);
  assert.equal(context.pendingSave.current.itinerary.title, state.title);
  assert.equal(context.pendingSave.current.itinerary.expected_updated_at, undefined);
  assert.equal(context.latestPlan.current.expected_updated_at, undefined);
  context.pendingSave.current = null;
  await context.exports.save(state, 2);
  assert.equal(state.expected_updated_at, undefined);
  assert.equal(context.hasUnsyncedDraft.current, false);
});

test('Schedule POST and metadata PATCH share one queue and use the preceding acknowledged revision', async () => {
  const { storage } = createStorage();
  let remote = { trip_id: 'shared-write', title: 'Huế', destination: 'Huế', start_date: null, days_count: 1, days: [], updated_at: '2026-12-09T01:00:00.000001Z' };
  let releasePost;
  const gate = new Promise(resolve => { releasePost = resolve; });
  const requests = [];
  const fetchJson = async (url, options = {}) => {
    if (!options.method) return remote;
    const body = JSON.parse(options.body);
    requests.push({ method: options.method, expected: body.expected_updated_at });
    assert.equal(body.expected_updated_at, remote.updated_at, 'Own writes must not cause a stale revision');
    if (options.method === 'POST') await gate;
    remote = { ...remote, ...body, updated_at: options.method === 'POST' ? '2026-12-09T01:00:00.000002Z' : '2026-12-09T01:00:00.000003Z' };
    delete remote.expected_updated_at;
    return remote;
  };
  const itinerary = load('../src/services/itineraryService.ts', { '@/utils/tripDates': dates, '@/lib/api': { fetchJson } }, { localStorage: storage });
  const trips = load('../src/services/tripService.ts', { '../lib/api': { fetchJson }, './itineraryService': itinerary }, { localStorage: storage });
  const loaded = await itinerary.getTripItinerary(remote.trip_id);
  const save = itinerary.saveTripItineraryWithStatus({ ...loaded, title: 'Sửa lịch' });
  const patch = trips.updateMyTrip(remote.trip_id, { destination: 'Đà Nẵng' });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(requests.filter(request => request.method === 'PATCH').length, 0);
  releasePost();
  await Promise.all([save, patch]);
  assert.deepEqual(requests.map(request => request.method), ['POST', 'PATCH']);
  assert.equal(remote.title, 'Sửa lịch');
  assert.equal(remote.destination, 'Đà Nẵng');
  // An older list/detail response must not undo a successful microsecond revision.
  itinerary.recordSyncedTripUpdatedAt(remote.trip_id, '2026-12-09T01:00:00.000001Z');
  assert.equal(itinerary.getSyncedTripUpdatedAt(remote.trip_id), '2026-12-09T01:00:00.000003Z');
});

test('Lost POST response followed by 409 acknowledges identical server content without a perpetual draft', async () => {
  const { storage } = createStorage();
  let remote = { trip_id: 'lost-response', title: 'Huế', destination: 'Huế', start_date: null, days_count: 1, days: [], updated_at: '2026-12-09T02:00:00.000001Z' };
  let posts = 0;
  const fetchJson = async (url, options = {}) => {
    if (!options.method) return remote;
    const body = JSON.parse(options.body);
    if (++posts === 1) {
      remote = { ...body, updated_at: '2026-12-09T02:00:00.000002Z' };
      delete remote.expected_updated_at;
      throw new TypeError('Response lost after server committed');
    }
    throw Object.assign(new Error('Stale version'), { status: 409 });
  };
  const service = load('../src/services/itineraryService.ts', { '@/utils/tripDates': dates, '@/lib/api': { fetchJson } }, { localStorage: storage });
  const initial = await service.getTripItinerary(remote.trip_id);
  const offline = await service.saveTripItineraryWithStatus({ ...initial, title: 'Đã lưu thật' });
  assert.equal(offline.syncStatus, 'local');
  const result = await service.saveTripItineraryWithStatus(offline.itinerary);
  assert.equal(result.syncStatus, 'synced');
  assert.equal(service.hasPendingItinerarySync(remote.trip_id), false);
  assert.equal(service.hasConflictItineraryDraft(remote.trip_id), false);
  assert.equal(result.itinerary.updated_at, remote.updated_at);
});

test('Reload reconciles an identical historical backup, preserving a genuinely different conflict', async () => {
  const { storage } = createStorage('x.' + Buffer.from(JSON.stringify({ sub: 'owner' })).toString('base64url') + '.x');
  const remote = { trip_id: 'historical', title: 'Huế', destination: 'Huế', start_date: null, days_count: 1, days: [], updated_at: '2026-12-09T03:00:00Z' };
  const service = load('../src/services/itineraryService.ts', { '@/utils/tripDates': dates, '@/lib/api': { fetchJson: async () => remote } }, { localStorage: storage });
  const key = 'greentrip_itinerary_conflict_account-owner_historical';
  storage.setItem(key, JSON.stringify({ itinerary: { ...remote, updated_at: 'old', expected_updated_at: 'old' } }));
  await service.getTripItinerary(remote.trip_id);
  assert.equal(service.hasConflictItineraryDraft(remote.trip_id), false);
  storage.setItem(key, JSON.stringify({ itinerary: { ...remote, title: 'Thay đổi riêng chưa lưu' } }));
  await service.getTripItinerary(remote.trip_id);
  assert.equal(service.hasConflictItineraryDraft(remote.trip_id), true);
});

function createStorage(token = 'test-session-token') {
  const data = new Map();
  return {
    data,
    storage: {
      getItem: (key) => (key === 'access_token' ? token : data.get(key) || null),
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
  };
}

test('G2 T047: saveTripItineraryWithStatus attaches server expected_updated_at after load and chains rapid writes', async () => {
  const { storage } = createStorage();
  const seenPosts = [];
  let remote = {
    trip_id: 'g2-trip-chain',
    title: 'Đà Nẵng ban đầu',
    destination: 'Đà Nẵng',
    start_date: null,
    days_count: 1,
    days: [{ day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', note: '', stops: [] }],
    updated_at: '2026-11-29T06:00:00.000001Z',
  };

  const service = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/g2-trip-chain' && !options.method) {
            return remote;
          }
          if (url === '/my-trips' && options.method === 'POST') {
            const body = JSON.parse(options.body);
            seenPosts.push(body);
            const nextVersion = seenPosts.length === 1
              ? '2026-11-29T06:00:01.000002Z'
              : '2026-11-29T06:00:02.000003Z';
            remote = { ...body, updated_at: nextVersion };
            delete remote.expected_updated_at;
            return remote;
          }
          throw Object.assign(new Error('Unexpected request'), { status: 500 });
        },
      },
    },
    { localStorage: storage },
  );

  const loaded = await service.getTripItinerary('g2-trip-chain');
  assert.equal(loaded.updated_at, '2026-11-29T06:00:00.000001Z');
  assert.equal(service.getSyncedTripUpdatedAt('g2-trip-chain'), '2026-11-29T06:00:00.000001Z');

  const firstWrite = service.saveTripItineraryWithStatus({ ...loaded, title: 'Đổi lần 1' });
  const secondWrite = service.saveTripItineraryWithStatus({ ...loaded, title: 'Đổi lần 2' });
  const [res1, res2] = await Promise.all([firstWrite, secondWrite]);

  assert.equal(res1.syncStatus, 'synced');
  assert.equal(res2.syncStatus, 'synced');
  assert.equal(seenPosts.length, 2);
  assert.equal(seenPosts[0].expected_updated_at, '2026-11-29T06:00:00.000001Z');
  assert.equal(seenPosts[1].expected_updated_at, '2026-11-29T06:00:01.000002Z');
  assert.equal(service.getSyncedTripUpdatedAt('g2-trip-chain'), '2026-11-29T06:00:02.000003Z');
});

test('G2 T047: 409 Conflict propagates error instead of local fallback and preserves draft in conflict backup', async () => {
  const { storage } = createStorage();
  let remote = {
    trip_id: 'g2-trip-conflict',
    title: 'Bản tab khác vừa lưu',
    destination: 'Huế',
    start_date: null,
    days_count: 1,
    days: [{ day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', note: '', stops: [] }],
    updated_at: '2026-11-29T06:10:00.000000Z',
  };

  const service = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/g2-trip-conflict' && !options.method) {
            return remote;
          }
          if (url === '/my-trips' && options.method === 'POST') {
            throw Object.assign(
              new Error('Chuyến đi đã được cập nhật ở nơi khác. Vui lòng tải lại để tránh ghi đè dữ liệu mới.'),
              {
                status: 409,
                detail: 'Chuyến đi đã được cập nhật ở nơi khác. Vui lòng tải lại để tránh ghi đè dữ liệu mới.',
              },
            );
          }
          throw Object.assign(new Error('Unexpected request'), { status: 500 });
        },
      },
    },
    { localStorage: storage },
  );

  const loaded = await service.getTripItinerary('g2-trip-conflict');
  remote = { ...remote, title: 'Bản mới từ thiết bị B', updated_at: '2026-11-29T06:11:00.000000Z' };

  await assert.rejects(
    service.saveTripItineraryWithStatus({ ...loaded, title: 'Tab A ghi đè muộn' }),
    (err) => err?.status === 409 && /cập nhật ở nơi khác/i.test(err.message),
  );

  assert.equal(service.hasPendingItinerarySync('g2-trip-conflict'), false);
  assert.equal(service.hasConflictItineraryDraft('g2-trip-conflict'), true);
  assert.equal(service.getConflictItineraryDraft('g2-trip-conflict')?.itinerary.title, 'Tab A ghi đè muộn');
  const reloaded = await service.getTripItinerary('g2-trip-conflict');
  assert.equal(reloaded.title, 'Bản mới từ thiết bị B');
  assert.equal(reloaded.updated_at, '2026-11-29T06:11:00.000000Z');
  service.clearConflictItineraryDraft('g2-trip-conflict');
  assert.equal(service.hasConflictItineraryDraft('g2-trip-conflict'), false);
});

test('G2 T047: offline 503 draft keeps server expected_updated_at instead of client clock updated_at on retry', async () => {
  const { storage } = createStorage();
  const seenPosts = [];
  let failOnce = true;
  let remote = {
    trip_id: 'g2-trip-offline-retry',
    title: 'Bản server T1',
    destination: 'Đà Nẵng',
    start_date: null,
    days_count: 1,
    days: [{ day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', note: '', stops: [] }],
    updated_at: '2026-11-29T05:00:00.123456Z',
  };

  const service = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/g2-trip-offline-retry' && !options.method) {
            return remote;
          }
          if (url === '/my-trips' && options.method === 'POST') {
            const body = JSON.parse(options.body);
            seenPosts.push(body);
            if (failOnce) {
              failOnce = false;
              throw Object.assign(new Error('Database unavailable'), { status: 503 });
            }
            remote = { ...body, updated_at: '2026-11-29T05:05:00.654321Z' };
            delete remote.expected_updated_at;
            return remote;
          }
          throw Object.assign(new Error('Unexpected request'), { status: 500 });
        },
      },
    },
    { localStorage: storage },
  );

  const loaded = await service.getTripItinerary('g2-trip-offline-retry');
  const offlineResult = await service.saveTripItineraryWithStatus({ ...loaded, title: 'Sửa lúc mất mạng' });
  assert.equal(offlineResult.syncStatus, 'local');
  // saveItineraryLocally sets client clock updated_at on local draft; retry must still send server updated_at.
  assert.notEqual(offlineResult.itinerary.updated_at, '2026-11-29T05:00:00.123456Z');

  const retryResult = await service.saveTripItineraryWithStatus(offlineResult.itinerary);
  assert.equal(retryResult.syncStatus, 'synced');
  assert.equal(seenPosts.length, 2);
  assert.equal(seenPosts[0].expected_updated_at, '2026-11-29T05:00:00.123456Z');
  assert.equal(seenPosts[1].expected_updated_at, '2026-11-29T05:00:00.123456Z');
});

test('G2.1 reload safety: reload after 409 loads latest server without auto-pushing stale draft and preserves backup', async () => {
  const { storage } = createStorage();
  let remote = {
    trip_id: 'g2-trip-reload',
    title: 'Server V1',
    destination: 'Đà Nẵng',
    start_date: null,
    days_count: 1,
    days: [{ day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', note: '', stops: [] }],
    updated_at: '2026-11-29T07:00:00.000001Z',
  };

  const session1 = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/g2-trip-reload' && !options.method) return remote;
          if (url === '/my-trips' && options.method === 'POST') {
            throw Object.assign(new Error('Conflict'), { status: 409, detail: 'Conflict' });
          }
          throw new Error('Unexpected call');
        },
      },
    },
    { localStorage: storage },
  );

  const loaded1 = await session1.getTripItinerary('g2-trip-reload');
  remote = { ...remote, title: 'Server V2 từ tab B', updated_at: '2026-11-29T07:05:00.000002Z' };
  await assert.rejects(
    session1.saveTripItineraryWithStatus({ ...loaded1, title: 'Bản nháp bị 409' }),
    (err) => err?.status === 409,
  );

  // Fresh module load simulates full page reload.
  let postCountOnReload = 0;
  const session2 = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/g2-trip-reload' && !options.method) return remote;
          if (options.method === 'POST') {
            postCountOnReload += 1;
            return remote;
          }
          throw new Error('Unexpected call');
        },
      },
    },
    { localStorage: storage },
  );

  const loadedAfterReload = await session2.getTripItinerary('g2-trip-reload');
  assert.equal(loadedAfterReload.title, 'Server V2 từ tab B');
  assert.equal(postCountOnReload, 0);
  assert.equal(session2.hasPendingItinerarySync('g2-trip-reload'), false);
  assert.equal(session2.hasConflictItineraryDraft('g2-trip-reload'), true);
  assert.equal(session2.getConflictItineraryDraft('g2-trip-reload')?.itinerary.title, 'Bản nháp bị 409');
  assert.equal(session2.getSyncedTripUpdatedAt('g2-trip-reload'), '2026-11-29T07:05:00.000002Z');
});

test('G2.1 storage failure safety: pendingKey is preserved when conflict backup cannot be written', async () => {
  const { data } = createStorage();
  const quotaStorage = {
    getItem: (key) => (key === 'access_token' ? 'test-session-token' : data.get(key) || null),
    setItem: (key, value) => {
      if (key.includes('greentrip_itinerary_conflict_')) {
        throw new Error('QuotaExceededError');
      }
      data.set(key, value);
    },
    removeItem: (key) => data.delete(key),
  };

  const service = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/g2-trip-quota' && !options.method) {
            return {
              trip_id: 'g2-trip-quota',
              title: 'Gốc',
              destination: 'Huế',
              start_date: null,
              days_count: 1,
              days: [{ day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', note: '', stops: [] }],
              updated_at: '2026-11-29T08:00:00.000001Z',
            };
          }
          if (url === '/my-trips' && options.method === 'POST') {
            throw Object.assign(new Error('Conflict'), { status: 409, detail: 'Conflict' });
          }
          throw new Error('Unexpected');
        },
      },
    },
    { localStorage: quotaStorage },
  );

  const loaded = await service.getTripItinerary('g2-trip-quota');
  await assert.rejects(
    service.saveTripItineraryWithStatus({ ...loaded, title: 'Bản duy nhất của user' }),
    (err) => err?.status === 409,
  );
  assert.equal(service.hasConflictItineraryDraft('g2-trip-quota'), false);
  assert.equal(service.hasPendingItinerarySync('g2-trip-quota'), true);
});

test('G2.1 persisted version baseline survives page reload so stale pending draft still sends expected_updated_at and gets 409', async () => {
  const { storage } = createStorage();
  const seenPosts = [];
  let failNetworkOnce = true;

  const remoteV1 = {
    trip_id: 'g2-trip-offline-reload',
    title: 'Server T1',
    destination: 'Đà Nẵng',
    start_date: null,
    days_count: 1,
    days: [{ day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', note: '', stops: [] }],
    updated_at: '2026-11-29T09:00:00.000001Z',
  };

  const session1 = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/g2-trip-offline-reload' && !options.method) return remoteV1;
          if (url === '/my-trips' && options.method === 'POST') {
            if (failNetworkOnce) {
              failNetworkOnce = false;
              throw new TypeError('Failed to fetch');
            }
          }
          throw new Error('Unexpected');
        },
      },
    },
    { localStorage: storage },
  );

  const loaded = await session1.getTripItinerary('g2-trip-offline-reload');
  const offlineSave = await session1.saveTripItineraryWithStatus({ ...loaded, title: 'Sửa offline trước F5' });
  assert.equal(offlineSave.syncStatus, 'local');

  // Fresh module load (after F5): syncedUpdatedAtByKey Map is empty, must read from syncedAtKey.
  const session2 = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips' && options.method === 'POST') {
            const body = JSON.parse(options.body);
            seenPosts.push(body);
            throw Object.assign(new Error('Conflict'), { status: 409, detail: 'Conflict with T2' });
          }
          throw new Error('Unexpected call');
        },
      },
    },
    { localStorage: storage },
  );

  const restoredDraft = await session2.getTripItinerary('g2-trip-offline-reload');
  assert.equal(restoredDraft.title, 'Sửa offline trước F5');
  assert.equal(session2.getSyncedTripUpdatedAt('g2-trip-offline-reload'), '2026-11-29T09:00:00.000001Z');

  await assert.rejects(
    session2.saveTripItineraryWithStatus(restoredDraft),
    (err) => err?.status === 409,
  );
  assert.equal(seenPosts[0].expected_updated_at, '2026-11-29T09:00:00.000001Z');
  assert.equal(session2.hasConflictItineraryDraft('g2-trip-offline-reload'), true);
  assert.equal(session2.hasPendingItinerarySync('g2-trip-offline-reload'), false);
});

test('G2.1 create new trip without prior version succeeds without false 409 and getMyTrips/updateMyTrip enforces PATCH concurrency', async () => {
  const { storage } = createStorage();
  const seenRequests = [];

  const fetchMock = async (url, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    seenRequests.push({ url, method, body });

    if (url === '/my-trips/new-trip-1' && method === 'GET') {
      throw Object.assign(new Error('Not found'), { status: 404 });
    }
    if (url === '/my-trips' && method === 'POST') {
      return { ...body, updated_at: '2026-11-29T10:00:00.000001Z' };
    }
    if (url === '/my-trips' && method === 'GET') {
      return [
        {
          trip_id: 'patch-trip-1',
          title: 'Chuyến đi PATCH',
          destination: 'Đà Nẵng',
          days_count: 1,
          updated_at: '2026-11-29T10:10:00.000001Z',
        },
      ];
    }
    if (url === '/my-trips/patch-trip-1' && method === 'PATCH') {
      if (seenRequests.filter((r) => r.method === 'PATCH').length === 1) {
        return { ...body, trip_id: 'patch-trip-1', days_count: 1, destination: 'Đà Nẵng', updated_at: '2026-11-29T10:11:00.000002Z' };
      }
      throw Object.assign(new Error('Conflict'), { status: 409 });
    }
    throw new Error(`Unexpected ${method} ${url}`);
  };

  const itinerarySvc = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': { fetchJson: fetchMock },
    },
    { localStorage: storage },
  );

  const tripSvc = load(
    '../src/services/tripService.ts',
    {
      '../lib/api': { API_BASE_URL: '/api', fetchJson: fetchMock },
      './itineraryService': itinerarySvc,
    },
    { localStorage: storage },
  );

  // 1. Brand-new trip does not send stale expected_updated_at
  const created = await itinerarySvc.saveTripItineraryWithStatus(
    itinerarySvc.createEmptyItinerary({ id: 'new-trip-1', title: 'Chuyến mới', destination: 'Huế', daysCount: 1 }),
  );
  assert.equal(created.syncStatus, 'synced');
  const firstPost = seenRequests.find((r) => r.method === 'POST');
  assert.equal(firstPost.body.expected_updated_at, undefined);

  // 2. getMyTrips seeds updated_at -> first PATCH sends T1 -> server returns T2 -> second PATCH sends T2
  await tripSvc.getMyTrips();
  assert.equal(itinerarySvc.getSyncedTripUpdatedAt('patch-trip-1'), '2026-11-29T10:10:00.000001Z');

  await tripSvc.updateMyTrip('patch-trip-1', { title: 'Tên mới 1' });
  const patchesAfter1 = seenRequests.filter((r) => r.method === 'PATCH');
  assert.equal(patchesAfter1[0].body.expected_updated_at, '2026-11-29T10:10:00.000001Z');
  assert.equal(itinerarySvc.getSyncedTripUpdatedAt('patch-trip-1'), '2026-11-29T10:11:00.000002Z');

  await assert.rejects(
    tripSvc.updateMyTrip('patch-trip-1', { title: 'Tên mới bị 409' }),
    (err) => err?.status === 409,
  );
  const patchesAfter2 = seenRequests.filter((r) => r.method === 'PATCH');
  assert.equal(patchesAfter2[1].body.expected_updated_at, '2026-11-29T10:11:00.000002Z');
  assert.equal(itinerarySvc.getSyncedTripUpdatedAt('patch-trip-1'), '2026-11-29T10:11:00.000002Z');
});

test('G2.1 account isolation keeps synced version and 409 backup scoped per user', async () => {
  const encodeJwt = (sub) => {
    const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub })}.sig`;
  };
  let currentToken = encodeJwt('user-alpha');
  const data = new Map();
  const storage = {
    getItem: (key) => (key === 'access_token' ? currentToken : data.get(key) || null),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };

  const service = load(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': dates,
      '@/lib/api': {
        fetchJson: async (url, options = {}) => {
          if (url === '/my-trips/shared-id-1' && !options.method) {
            return {
              trip_id: 'shared-id-1',
              title: 'Alpha trip',
              destination: 'Đà Nẵng',
              start_date: null,
              days_count: 1,
              days: [{ day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', note: '', stops: [] }],
              updated_at: '2026-11-29T11:00:00.000001Z',
            };
          }
          if (url === '/my-trips' && options.method === 'POST') {
            throw Object.assign(new Error('Conflict'), { status: 409 });
          }
          throw new Error('Unexpected');
        },
      },
    },
    { localStorage: storage },
  );

  const loadedA = await service.getTripItinerary('shared-id-1');
  await assert.rejects(
    service.saveTripItineraryWithStatus({ ...loadedA, title: 'Alpha unsaved' }),
    (err) => err?.status === 409,
  );
  assert.equal(service.hasConflictItineraryDraft('shared-id-1'), true);
  assert.equal(service.getSyncedTripUpdatedAt('shared-id-1'), '2026-11-29T11:00:00.000001Z');

  currentToken = encodeJwt('user-beta');
  assert.equal(service.hasConflictItineraryDraft('shared-id-1'), false);
  assert.equal(service.getSyncedTripUpdatedAt('shared-id-1'), undefined);

  currentToken = encodeJwt('user-alpha');
  assert.equal(service.getConflictItineraryDraft('shared-id-1')?.itinerary.title, 'Alpha unsaved');
});
