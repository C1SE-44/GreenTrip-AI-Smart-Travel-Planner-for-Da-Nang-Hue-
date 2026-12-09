import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const ts = createRequire(import.meta.url)('typescript');
const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
function load(text, globals = {}) {
  const exports = {};
  vm.runInNewContext(compile(text), { exports, Date, Intl, Error, console, URLSearchParams,
    fetch: () => { throw new Error('Network forbidden'); }, ...globals });
  return exports;
}
function api(mock) { return load(source('../src/services/poi.ts'), { require: name => { assert.equal(name, '@/lib/api'); return { fetchJson: mock }; } }); }
function nodeText(path, predicate) {
  const text = source(path), file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let result;
  function visit(node) { if (!result && predicate(node, file)) result = node.getText(file); ts.forEachChild(node, visit); }
  visit(file); assert.ok(result, 'Production callback found'); return result;
}
const page = (number, total, pages, ids) => ({ items: ids.map(id => ({ id, name: id })), pagination: { page: number, total, total_pages: pages, has_next: number < pages } });
const number = path => Number(new URL('https://mock.invalid' + path).searchParams.get('page'));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

for (const query of ['dai noi hue', 'ĐẠI NỘI HUẾ', '  đại   nội  ']) test(`T017 place search: ${query}`, () => {
  const service = api(() => { throw new Error('No API'); });
  assert.equal(service.matchesPoiSearch({ name: 'Đại Nội', city: 'Huế', description: '' }, query), true);
});
for (const query of ['bun bo hue', 'Bún Bò', 'mi quang', 'MÌ QUẢNG']) test(`T017 dish search from actual menu fields: ${query}`, () => {
  const service = api(() => { throw new Error('No API'); });
  assert.equal(service.matchesPoiSearch({ name: 'Quán A', description: '', ai_metadata: { menu_items: [{ name: 'Bún bò Huế' }, { name: 'Mì Quảng' }] } }, query), true);
});
test('T017 missing fields, nonmatching query and empty query remain safe', () => {
  const service = api(() => {});
  assert.equal(service.matchesPoiSearch({}, ''), true);
  assert.equal(service.matchesPoiSearch({ name: 'Cầu Rồng' }, 'dai noi'), false);
  assert.equal(service.matchesPoiSearch({ address: 'Đường Đống Đa', ai_metadata: { menu_items: [null] } }, 'duong dong da'), true);
});

test('T018 empty API stays empty and complete empty results may be cached', async () => {
  let calls = 0; const service = api(async () => { calls++; return page(1, 0, 1, []); });
  assert.equal((await service.getAllPois()).items.length, 0);
  assert.equal((await service.getAllPois()).items.length, 0); assert.equal(calls, 1);
});
for (const changed of [1, 3]) test(`T018 changing total_pages to ${changed} rejects incomplete cache and allows fresh retry`, async () => {
  let unstable = true, starts = 0;
  const service = api(async path => {
    const n = number(path); if (n === 1) starts++;
    return n === 1 ? page(1, 2, 2, ['a']) : page(n, 2, unstable ? changed : 2, ['b']);
  });
  await assert.rejects(service.getAllPois(), /phân trang/);
  unstable = false; assert.equal((await service.getAllPois()).items.length, 2); assert.equal(starts, 2);
});
for (const problem of ['empty-page', 'missing-pagination', 'wrong-page', 'missing-id', 'count-change', 'missing-unique']) test(`T018 ${problem} is not accepted or cached as a complete list`, async () => {
  let broken = true, starts = 0;
  const service = api(async path => {
    const n = number(path); if (n === 1) { starts++; return page(1, 2, 2, ['a']); }
    if (!broken) return page(2, 2, 2, ['b']);
    if (problem === 'empty-page') return page(2, 2, 2, []);
    if (problem === 'missing-pagination') return { items: [{ id: 'b' }] };
    if (problem === 'wrong-page') return page(1, 2, 2, ['b']);
    if (problem === 'missing-id') return { ...page(2, 2, 2, ['b']), items: [{}] };
    if (problem === 'count-change') return page(2, 3, 2, ['b']);
    return page(2, 2, 2, ['a']);
  });
  await assert.rejects(service.getAllPois()); broken = false;
  assert.equal((await service.getAllPois()).items.length, 2); assert.equal(starts, 2);
});
test('T018 later-page failure rejects all partial data and retry starts from page one', async () => {
  let fail = true, starts = 0;
  const service = api(async path => { const n = number(path); if (n === 1) starts++; if (n === 2 && fail) throw new Error('503'); return page(n, 2, 2, [String(n)]); });
  await assert.rejects(service.getAllPois(), /503/); fail = false;
  assert.equal((await service.getAllPois()).items.length, 2); assert.equal(starts, 2);
});
test('T018 overlapping pages deduplicate IDs when the distinct count is complete', async () => {
  const service = api(async path => number(path) === 1 ? page(1, 3, 2, ['a', 'b']) : page(2, 3, 2, ['b', 'c']));
  assert.equal((await service.getAllPois()).items.map(x => x.id).join(','), 'a,b,c');
});
test('T021 manual invalidation prevents an older in-flight read repopulating the cache', async () => {
  const old = deferred(); let calls = 0;
  const service = api(async () => ++calls === 1 ? old.promise : page(1, 1, 1, ['fresh']));
  const previous = service.getAllPois(); service.clearAllPoisCache();
  assert.equal((await service.getAllPois()).items[0].id, 'fresh');
  old.resolve(page(1, 1, 1, ['old'])); await previous;
  assert.equal((await service.getAllPois()).items[0].id, 'fresh'); assert.equal(calls, 2);
});

function exploreEffect(mock) {
  const body = nodeText('../src/pages/ExplorePage.tsx', node => ts.isArrowFunction(node) && node.getText().includes('async function loadPois()'));
  const state = { items: ['previous'], loading: false, error: null };
  const run = load(`export const run = ${body};`, {
    needsPois: true, cityFilter: 'all', categoryFilter: 'all', filterValues: {},
    getAllPois: mock, normalizePois: x => x,
    setLoading: value => { state.loading = value; }, setError: value => { state.error = value; },
    setAllPois: value => { state.items = value; },
    setLocalAuthenticPoiIds: () => {},
  }).run;
  return { run, state };
}
const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
test('T018 Explore empty result never injects sample/package POIs', async () => {
  const ui = exploreEffect(async () => ({ items: [] })); ui.run(); await tick();
  assert.equal(ui.state.items.length, 0); assert.equal(ui.state.loading, false); assert.equal(ui.state.error, null);
});
test('T020 all-source API failure is visible with no sample fallback', async () => {
  const ui = exploreEffect(async () => { throw new Error('All sources unavailable'); }); ui.run(); await tick();
  assert.equal(ui.state.items.length, 0); assert.equal(ui.state.loading, false); assert.equal(ui.state.error, 'All sources unavailable');
  const text = source('../src/pages/ExplorePage.tsx');
  assert.ok(text.includes(') : error && filteredPois.length === 0 ? (') && text.includes('onClick={reloadPois}') && text.includes('Thử tải lại dữ liệu'));
});
test('T018 late filter response cannot replace the newest catalogue', async () => {
  const old = deferred(), ui = exploreEffect(() => old.promise), cleanup = ui.run(); cleanup();
  old.resolve({ items: [{ id: 'old' }] }); await tick(); assert.deepEqual(ui.state.items, ['previous']);
});
test('T021 Explore refresh button invalidates cache and requests one new load', () => {
  const body = nodeText('../src/pages/ExplorePage.tsx', (node, file) => ts.isVariableDeclaration(node) && node.name.getText(file) === 'reloadPois');
  let clears = 0, key = 0;
  const run = load(`export const ${body};`, { clearAllPoisCache: () => clears++, setPoiReloadKey: fn => { key = fn(key); } }).reloadPois;
  run(); assert.equal(clears, 1); assert.equal(key, 1);
});

function geolocation(mock) {
  let text = nodeText('../src/components/poi/PoiMap.tsx', node => ts.isFunctionDeclaration(node) && node.name?.text === 'MapControlsLayer');
  const ast = ts.createSourceFile('control.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = ast.statements[0], point = declaration.body.statements.find(ts.isReturnStatement).getStart(ast);
  text = text.slice(0, point) + 'globalThis.state={locationError,locating};globalThis.locate=locateUser;' + text.slice(point);
  const slots = [], timers = new Map(), cleanup = []; let cursor = 0, timerId = 0, unmounted = false, lateWrites = 0;
  const flies = [], exports = {}, context = vm.createContext({ exports,
    require: name => { assert.equal(name, 'react/jsx-runtime'); return { jsx: () => null, jsxs: () => null }; },
    useMap: () => ({ flyTo: (...args) => flies.push(args) }),
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { if (unmounted) lateWrites++; else slots[i] = value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect: effect => { const i = cursor++; if (!(i in slots)) { slots[i] = true; cleanup.push(effect()); } },
    navigator: mock ? { geolocation: { getCurrentPosition: mock } } : {},
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id),
  });
  vm.runInContext(compile('export ' + text), context);
  const render = () => { cursor = 0; exports.MapControlsLayer({}); };
  render();
  return { render, locate: () => context.locate(), get state() { render(); return context.state; }, flies,
    timeout: () => { const batch = [...timers.values()]; timers.clear(); batch.forEach(fn => fn()); },
    unmount: () => { cleanup.forEach(fn => fn?.()); unmounted = true; }, get lateWrites() { return lateWrites; } };
}
test('T019 location is requested only after an explicit click and uses the granted coordinates', () => {
  let calls = 0;
  const map = geolocation((success, _error, options) => { calls++; assert.equal(options.enableHighAccuracy, false); success({ coords: { latitude: 10, longitude: 20 } }); });
  assert.equal(calls, 0); map.locate(); assert.equal(calls, 1);
  assert.equal(JSON.stringify(map.flies[0][0]), '[10,20]'); assert.equal(map.state.locating, false);
});
test('T019 denied permission never substitutes a Da Nang coordinate', () => {
  const map = geolocation((_ok, denied) => denied({ code: 1 })); map.locate();
  assert.equal(map.flies.length, 0); assert.match(map.state.locationError, /chưa cho phép/); assert.equal(map.state.locating, false);
});
test('T019 unsupported location displays an error without moving the map', () => {
  const map = geolocation(); map.locate(); assert.equal(map.flies.length, 0); assert.ok(map.state.locationError);
});
test('T019 timeout permits retry and ignores a late location result', () => {
  const callbacks = [], map = geolocation(success => callbacks.push(success));
  map.locate(); map.locate(); assert.equal(callbacks.length, 1);
  map.timeout(); assert.equal(map.state.locating, false);
  callbacks[0]({ coords: { latitude: 1, longitude: 2 } }); assert.equal(map.flies.length, 0);
  map.locate(); callbacks[1]({ coords: { latitude: 3, longitude: 4 } }); assert.equal(map.flies.length, 1);
});
test('T019 unmount prevents a late camera change or state update', () => {
  let callback; const map = geolocation(success => { callback = success; }); map.locate(); map.unmount();
  callback({ coords: { latitude: 1, longitude: 2 } }); assert.equal(map.flies.length, 0); assert.equal(map.lateWrites, 0);
});
test('T019 invalid geolocation coordinates are rejected', () => {
  const map = geolocation(success => success({ coords: { latitude: NaN, longitude: 200 } })); map.locate();
  assert.equal(map.flies.length, 0); assert.ok(map.state.locationError);
});
test('T019 existing card/marker viewport identity and coordinate checks stay intact', () => {
  const body = nodeText('../src/components/poi/PoiMap.tsx', node => ts.isFunctionDeclaration(node) && node.name?.text === 'isPoiInsideBounds');
  const inside = load(body.startsWith('export') ? body : 'export ' + body).isPoiInsideBounds;
  const bounds = { south: 10, north: 20, west: 100, east: 110 };
  assert.equal(inside({ lat: 15, lng: 105 }, bounds), true);
  assert.equal(inside({ lat: NaN, lng: 105 }, bounds), false);
  assert.equal(inside({ lat: 15, lng: 120 }, bounds), false);
});
