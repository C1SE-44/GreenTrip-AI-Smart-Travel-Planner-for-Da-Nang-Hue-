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

test('G2 T047: 409 Conflict propagates error instead of local fallback and clears stale pending draft so reload gets fresh server state', async () => {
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
  const reloaded = await service.getTripItinerary('g2-trip-conflict');
  assert.equal(reloaded.title, 'Bản mới từ thiết bị B');
  assert.equal(reloaded.updated_at, '2026-11-29T06:11:00.000000Z');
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
