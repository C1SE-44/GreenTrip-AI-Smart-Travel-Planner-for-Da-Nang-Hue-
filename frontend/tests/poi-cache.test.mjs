import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadPoiService(fetchJsonMock, globals = {}) {
  const source = readFileSync(new URL('../src/services/poi.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const deps = {
    '@/lib/api': { fetchJson: fetchJsonMock },
  };
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => deps[name] || {},
    Date,
    Promise,
    Map,
    Set,
    URLSearchParams,
    console,
    ...globals,
  });
  return exports;
}

test('getAllPois deduplicates concurrent calls and serves subsequent reads from TTL cache', async () => {
  let requests = 0;
  const poiService = loadPoiService(async (path) => {
    requests += 1;
    const match = String(path).match(/page=(\d+)/);
    const page = match ? Number(match[1]) : 1;
    return {
      items: [{ id: `poi-${page}`, name: `POI ${page}` }],
      pagination: { page, limit: 100, total: 2, total_pages: 2, has_next: page < 2, has_previous: page > 1 },
    };
  });

  poiService.clearAllPoisCache();
  const [first, second] = await Promise.all([
    poiService.getAllPois({ city: 'Đà Nẵng' }),
    poiService.getAllPois({ city: 'Đà Nẵng' }),
  ]);

  assert.equal(requests, 2, 'Two concurrent callers must share 1 paginated fetch sequence');
  assert.equal(first.items.length, 2);
  assert.equal(second.items.length, 2);

  const third = await poiService.getAllPois({ city: 'Đà Nẵng' });
  assert.equal(requests, 2, 'Cached read within TTL must trigger 0 network calls');
  assert.equal(third.items.length, 2);
});

test('getPoisByIds reuses getAllPois cache without issuing extra network requests', async () => {
  let requests = 0;
  const poiService = loadPoiService(async () => {
    requests += 1;
    return {
      items: [
        { id: '1', name: 'Cầu Rồng' },
        { id: '2', name: 'Mỹ Khê' },
        { id: '3', name: 'Đại Nội' },
      ],
      pagination: { page: 1, limit: 100, total: 3, total_pages: 1, has_next: false, has_previous: false },
    };
  });

  poiService.clearAllPoisCache();
  await poiService.getAllPois();
  assert.equal(requests, 1);

  const matched = await poiService.getPoisByIds(['1', '3']);
  assert.equal(requests, 1, 'getPoisByIds must reuse cached getAllPois data');
  assert.deepEqual(
    Array.from(matched.map((p) => p.id)),
    ['1', '3'],
  );
});

test('getAllPois caps concurrent pagination batches to 2 requests at a time', async () => {
  let active = 0;
  let maxActive = 0;
  const poiService = loadPoiService(async (path) => {
    active += 1;
    if (active > maxActive) maxActive = active;
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    const match = String(path).match(/page=(\d+)/);
    const page = match ? Number(match[1]) : 1;
    return {
      items: [{ id: `p-${page}`, name: `POI ${page}` }],
      pagination: { page, limit: 100, total: 5, total_pages: 5, has_next: page < 5, has_previous: page > 1 },
    };
  });

  poiService.clearAllPoisCache();
  const res = await poiService.getAllPois();
  assert.equal(res.items.length, 5);
  assert.ok(maxActive <= 2, `Expected max concurrent requests <= 2, observed ${maxActive}`);
});

test('ExplorePage avoids refetching POIs on tab change and TripOverviewView removes hardcoded traveler_name', () => {
  const exploreSource = readFileSync(new URL('../src/pages/ExplorePage.tsx', import.meta.url), 'utf8');
  const overviewSource = readFileSync(new URL('../src/components/planner/TripOverviewView.tsx', import.meta.url), 'utf8');

  assert.ok(
    exploreSource.includes('const needsPois = initialView !== \'profile\';') &&
      exploreSource.includes('[needsPois, filterValues.localAuthenticOnly, poiReloadKey]') &&
      exploreSource.includes('getAllPois({}, (items) =>') && !exploreSource.includes('city: cityFilter !=='),
    'Ordinary Explore filters reuse the complete catalogue; only KG local eligibility triggers a qualified fetch',
  );
  assert.ok(
    !overviewSource.includes("traveler_name: 'Nguyên'") &&
      overviewSource.includes('currentUser?.full_name'),
    'TripOverviewView must read traveler_name from currentUser instead of hardcoding a developer name',
  );
});

test('Complete public catalogue survives a module reload, expires after ten minutes and is explicitly invalidated', async () => {
  let now = Date.now(), requests = 0;
  class Clock extends Date { static now() { return now; } }
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const fetchJson = async () => { requests++; return { items: [{ id: 'public-poi' }], pagination: { total: 1, total_pages: 1, has_next: false } }; };
  const environment = { sessionStorage: storage, Date: Clock };
  await loadPoiService(fetchJson, environment).getAllPois();
  assert.equal(requests, 1);
  assert.ok(data.has('greentrip_public_pois_v1'));
  assert.ok(data.has('greentrip_poi_preview_v1'));
  await loadPoiService(fetchJson, environment).getAllPois();
  assert.equal(requests, 1, 'F5/module reload reuses the full public snapshot');
  now += 10 * 60 * 1000 + 1;
  const service = loadPoiService(fetchJson, environment);
  await service.getAllPois();
  assert.equal(requests, 2);
  service.clearAllPoisCache();
  assert.equal(data.size, 0);
  await service.getAllPois();
  assert.equal(requests, 3);
});

test('Filtered, partial and quota-denied catalogue data never poison public session cache', async () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const page = { items: [{ id: 'public-poi' }], pagination: { total: 1, total_pages: 1, has_next: false } };
  await loadPoiService(async () => page, { sessionStorage: storage }).getAllPois({ city: 'Huế' });
  assert.equal(data.size, 0, 'Filtered catalogue is not persisted as the complete public list');
  await assert.rejects(loadPoiService(async () => ({ ...page, pagination: { total: 2, total_pages: 1 } }), { sessionStorage: storage }).getAllPois());
  assert.equal(data.has('greentrip_public_pois_v1'), false, 'Partial catalogue must not be persisted as complete');
  assert.ok(data.has('greentrip_poi_preview_v1'), 'Presentation preview uses a separate namespace');
  const restricted = { ...storage, setItem: () => { throw new Error('Quota'); } };
  assert.equal((await loadPoiService(async () => page, { sessionStorage: restricted }).getAllPois()).items.length, 1);
  storage.setItem('greentrip_public_pois_v1', '{broken');
  assert.equal((await loadPoiService(async () => page, { sessionStorage: storage }).getAllPois()).items.length, 1);
});


test('First catalogue page is visible before a slow later page, without caching partial data as complete', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const service = loadPoiService(async path => {
    const page = Number(new URLSearchParams(path.split('?')[1]).get('page'));
    if (page === 2) await gate;
    return { items: [{ id: String(page), name: 'Place' }], pagination: { page, total: 2, total_pages: 2, has_next: page === 1 } };
  });
  const seen = [];
  const request = service.getAllPois({}, items => seen.push(items.map(item => item.id)));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(JSON.parse(JSON.stringify(seen)), [['1']]);
  release();
  assert.equal((await request).items.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(seen)), [['1'], ['1', '2']]);
});


test('CDN preview paints before API completion and never becomes the canonical cache', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const data = new Map();
  const service = loadPoiService(async () => {
    await gate;
    return { items: [{ id: 'live', name: 'Live' }], pagination: { total: 1, total_pages: 1, has_next: false } };
  }, {
    window: {}, AbortSignal,
    sessionStorage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) },
    fetch: async url => {
      assert.equal(url, '/catalogue-preview.json');
      return { ok: true, json: async () => ({ items: [{ id: 'preview', name: 'Preview' }] }) };
    },
  });
  const seen = [];
  const pending = service.getAllPois({}, items => seen.push(items[0].id));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, ['preview']);
  assert.equal(data.has('greentrip_public_pois_v1'), false);
  release();
  assert.equal((await pending).items[0].id, 'live');
  assert.deepEqual(seen, ['preview', 'live']);
});
