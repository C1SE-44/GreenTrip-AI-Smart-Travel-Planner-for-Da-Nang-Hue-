import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const ts = createRequire(import.meta.url)('typescript');
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const collection = (id = 'c') => ({ collection_id: id, name: id, contains_poi: false, place_count: 0, cover_images: [] });
function storage() { const data = new Map([['access_token', 'A']]); return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) }; }
function events() { const listeners = new Map(); return { addEventListener: (k, fn) => { if (!listeners.has(k)) listeners.set(k, new Set()); listeners.get(k).add(fn); }, removeEventListener: (k, fn) => listeners.get(k)?.delete(fn), dispatchEvent: e => { for (const fn of [...(listeners.get(e.type) || [])]) fn(e); }, requestAnimationFrame: fn => fn() }; }
function clock() { let id = 0; const timers = new Map(); return { timers, setTimeout: (fn, ms) => { timers.set(++id, { fn, ms }); return id; }, clearTimeout: key => timers.delete(key), fire: () => { const batch = [...timers.values()]; timers.clear(); for (const t of batch) t.fn(); } }; }
function compile(source) { return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText; }
function service(api = async () => ({ items: [] }), timers = clock()) {
  const s = storage(), window = events(), exports = {};
  vm.runInNewContext(compile(readFileSync(new URL('../src/services/savedPlaces.ts', import.meta.url), 'utf8')), {
    exports, require: name => { assert.equal(name, '@/lib/api'); return { fetchJson: api }; },
    localStorage: s, sessionStorage: { getItem: () => null }, Headers, AbortController,
    setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
    fetch: () => { throw new Error('Network forbidden'); },
  });
  return { s, window, api: exports, timers };
}

// Minimal hook scheduler runs the real component callbacks/effects, without a browser or Vite.
function component(kind, q, overrides = {}) {
  const names = {
    provider: ['../src/context/SavedPlacesContext.tsx', 'SavedPlacesProvider', 'refresh,refreshCollections,toggleSaved,setPlaces', 'places,collections,pendingIds,loading,error,feedback'],
    modal: ['../src/components/saved/SaveToCollectionModal.tsx', 'SaveToCollectionModal', 'loadCollections,toggleCollection,createAndSave,close,setCollectionName', 'collections,loading,pendingCollectionId,error,message,creatingCollection,collectionName,visibleCollections'],
    view: ['../src/components/saved/SavedPlacesView.tsx', 'SavedPlacesView', 'saveCollectionName,confirmDeleteCollection,removeFromCollection,addSavedPlaceToCollection,setSelectedCollectionId,setDialog,setDeleteConfirm', 'selectedCollectionId,collectionPlaces,collectionError,dialog,dialogSaving,dialogError,deleteError,addingPlaceId'],
  };
  const [path, name, handlers, state] = names[kind];
  let source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const parsed = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let point;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) point = node.body.statements.find(ts.isReturnStatement).getStart(parsed);
    ts.forEachChild(node, visit);
  }
  visit(parsed); assert.ok(point);
  source = source.slice(0, point) + `globalThis.handlers={${handlers}};globalThis.state={${state}};` + source.slice(point);
  const slots = []; let cursor = 0, effects = [], mounted = true, writesAfterUnmount = 0;
  const equal = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const react = {
    useState(initial) { const i = cursor++; if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial }; return [slots[i].value, value => { if (!mounted) { writesAfterUnmount++; return; } slots[i].value = typeof value === 'function' ? value(slots[i].value) : value; }]; },
    useRef(initial) { const i = cursor++; if (!slots[i]) slots[i] = { current: initial }; return slots[i]; },
    useMemo(fn, deps) { const i = cursor++; if (!slots[i] || !equal(slots[i].deps, deps)) slots[i] = { value: fn(), deps }; return slots[i].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const i = cursor++; if (!slots[i] || !equal(slots[i].deps, deps)) effects.push(() => { slots[i]?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); },
    createContext: () => ({ Provider: 'Provider' }), useContext: () => null,
  };
  const saved = { places: [], collections: [], savedIds: new Set(), pendingIds: new Set(), loading: false, error: null, refresh: async () => {}, openCollectionPicker() {}, ...overrides.saved };
  const api = { ...q.api,
    getSavedPlaces: async () => ({ items: [] }), getSavedCollections: async () => ({ items: [] }),
    getCollectionPlaces: async () => ({ items: [] }), savePlace: async () => ({}), removeSavedPlace: async () => ({}),
    addPlaceToCollection: async () => ({}), removePlaceFromCollection: async () => ({ saved: true }),
    createSavedCollection: async () => ({ collection_id: 'new' }), renameSavedCollection: async () => ({}), deleteSavedCollection: async () => ({}),
    ...overrides.api };
  const jsx = (type, props) => ({ type, props });
  const context = vm.createContext({ exports: {},
    require: dep => {
      if (dep === 'react') return react;
      if (dep === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
      if (dep === 'react-router-dom') return { useNavigate: () => navigate, useLocation: () => location };
      if (dep === '@/services/savedPlaces') return api;
      if (dep === '@/context/SavedPlacesContext') return { useSavedPlaces: () => saved };
      if (dep === '@/data/pois') return { pois: [], categoryLabels: {}, normalizePoi: x => x, normalizePois: x => x };
      if (dep.endsWith('savedPlacesFilters')) return { filterSavedPlaces: x => x };
      if (dep === '@/services/poi') return { getPois: () => { throw new Error('Unexpected directory request'); } };
      return new Proxy({}, { get: (_target, key) => key === '__esModule' ? true : () => null });
    }, localStorage: q.s, sessionStorage: { getItem: () => null, removeItem() {} }, window: q.window,
    setTimeout: q.timers.setTimeout, clearTimeout: q.timers.clearTimeout, Event, HTMLElement: class {},
    document: { activeElement: null }, console,
    fetch: () => { throw new Error('Network forbidden'); },
  });
  let navigate = () => {};
  const location = { pathname: '/saved', search: '', hash: '' };
  vm.runInContext(compile(source), context);
  const fn = context.exports[name] || context.exports.default;
  let props = { poi: { id: 'poi-A', name: 'A' }, onClose() {}, onChanged: async () => {}, ...overrides.props };
  const render = (next = {}) => { props = { ...props, ...next }; cursor = 0; effects = []; const tree = fn(props); for (const effect of effects) effect(); return tree; };
  return { render, api, saved, changeNavigation: () => { navigate = () => {}; }, get h() { return context.handlers; }, get state() { return context.state; }, get writesAfterUnmount() { return writesAfterUnmount; },
    unmount() { mounted = false; for (const slot of slots) slot?.cleanup?.(); } };
}
async function ready(h) { h.render(); await tick(); h.render(); }

test('T033 hung request has a 12s deadline, aborts transport, and retry is explicit', async () => {
  let calls = 0, signal, hang = true;
  const q = service(async (_path, init) => { calls++; signal = init.signal; assert.equal(init.headers.get('Authorization'), 'Bearer A'); if (hang) return new Promise(() => {}); return { saved: true }; });
  const pending = q.api.savePlace('p');
  assert.equal([...q.timers.timers.values()][0].ms, 12000);
  q.timers.fire(); await assert.rejects(pending, e => e.name === 'TimeoutError');
  assert.ok(signal.aborted); assert.equal(calls, 1); assert.equal(q.timers.timers.size, 0);
  hang = false; assert.equal((await q.api.savePlace('p')).saved, true); assert.equal(calls, 2);
});

test('T033 cancellation rejects an ignored signal and an already canceled request never starts', async () => {
  let calls = 0;
  const q = service(() => { calls++; return new Promise(() => {}); });
  const control = new AbortController(), pending = q.api.getSavedCollections('p', control.signal);
  control.abort(); await assert.rejects(pending, e => e.name === 'AbortError');
  await assert.rejects(q.api.getSavedPlaces(control.signal), e => e.name === 'AbortError');
  assert.equal(calls, 1); assert.equal(q.timers.timers.size, 0);
});

test('T033 every saved/collection operation uses bounded service requests without retry', async () => {
  const calls = [], q = service(async (path, init) => { calls.push([path, init]); return { items: [] }; });
  await q.api.getSavedPlaces(); await q.api.getCollectionPlaces('c'); await q.api.getSavedCollections('p');
  await q.api.createSavedCollection('name'); await q.api.renameSavedCollection('c', 'new');
  await q.api.deleteSavedCollection('c'); await q.api.addPlaceToCollection('c', 'p');
  await q.api.removePlaceFromCollection('c', 'p'); await q.api.savePlace('p'); await q.api.removeSavedPlace('p');
  assert.equal(calls.length, 10); assert.ok(calls.every(([, init]) => init.signal && init.headers.get('Authorization') === 'Bearer A'));
  assert.equal(q.timers.timers.size, 0);
});

test('T033 a scoped mutation cannot inherit B token between two awaited steps', async () => {
  let calls = 0;
  const q = service(async () => { calls++; return {}; });
  const request = q.api.createSavedRequestScope().start('mutation');
  q.s.setItem('access_token', 'B');
  await assert.rejects(q.api.addPlaceToCollection('A-collection', 'p', request.signal), e => e.name === 'AbortError');
  assert.equal(calls, 0);
});

test('T033 repeated refresh applies only the latest response', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const old = deferred(), recent = deferred(); let count = 0;
  h.api.getSavedPlaces = () => (++count === 1 ? old.promise : recent.promise);
  const a = h.h.refresh(), b = h.h.refresh();
  recent.resolve({ items: [{ id: 'new' }] }); await b;
  old.resolve({ items: [{ id: 'old' }] }); await a; h.render();
  assert.equal(h.state.places[0].id, 'new'); assert.equal(h.state.loading, false);
});

test('T033 stale refresh without an auth event cannot apply A to B', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const old = deferred(); h.api.getSavedPlaces = () => old.promise;
  const pending = h.h.refresh(); q.s.setItem('access_token', 'B');
  old.resolve({ items: [{ id: 'A-private' }] }); await pending; h.render();
  assert.equal(h.state.places.length, 0);
});

test('T033 A finally never clears B pending on the same POI or emits stale feedback', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const a = deferred(), b = deferred(); let calls = 0;
  h.api.savePlace = () => (++calls === 1 ? a.promise : b.promise);
  const old = h.h.toggleSaved('X'); h.render();
  q.s.setItem('access_token', 'B'); q.window.dispatchEvent(new Event('auth-change')); await tick(); h.render();
  const current = h.h.toggleSaved('X'); h.render();
  a.resolve({}); await old; h.render();
  assert.equal(h.state.pendingIds.has('X'), true); assert.equal(h.state.feedback, null);
  b.resolve({}); await current; h.render(); assert.equal(h.state.pendingIds.size, 0);
  assert.equal(h.state.feedback.isError, false);
});

test('T033 toggle does not show success after switching accounts during its follow-up refresh', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const reading = deferred(); h.api.getSavedPlaces = () => reading.promise;
  const pending = h.h.toggleSaved('X'); await tick();
  q.s.setItem('access_token', 'B'); reading.resolve({ items: [{ id: 'A' }] }); await pending; h.render();
  assert.equal(h.state.feedback, null); assert.equal(h.state.places.length, 0);
});

test('T033 timeout releases provider pending and allows another mutation attempt', async () => {
  const q = service(() => new Promise(() => {})), h = component('provider', q); await ready(h);
  h.api.savePlace = q.api.savePlace;
  const pending = h.h.toggleSaved('X'); q.timers.fire(); await pending; h.render();
  assert.equal(h.state.pendingIds.size, 0); assert.equal(h.state.feedback.isError, true);
  h.api.savePlace = async () => ({}); await h.h.toggleSaved('X'); h.render();
  assert.equal(h.state.feedback.isError, false);
});

test('T033 failed persistence never produces provider success feedback', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  h.api.savePlace = async () => { throw new Error('503'); };
  await h.h.toggleSaved('X'); h.render();
  assert.equal(h.state.feedback.isError, true); assert.equal(h.state.pendingIds.size, 0);
});

test('T033 modal POI A response cannot change POI B membership', async () => {
  const q = service(), old = deferred(); let calls = 0;
  const h = component('modal', q, { api: { getSavedCollections: () => ++calls === 1 ? old.promise : Promise.resolve({ items: [collection('B')] }) } });
  h.render(); h.render({ poi: { id: 'poi-B', name: 'B' } }); await tick(); h.render();
  old.resolve({ items: [collection('A')] }); await tick(); h.render();
  assert.equal(h.state.collections[0].collection_id, 'B');
});

test('T033 modal unmount/close cancels work and never calls onChanged for a stale mutation', async () => {
  const q = service(), pending = deferred(); let changed = 0, signal;
  const h = component('modal', q, { props: { onChanged: async () => { changed++; } }, api: { addPlaceToCollection: (_c, _p, s) => { signal = s; return pending.promise; } } });
  await ready(h); const saving = h.h.toggleCollection(collection()); h.h.close(); h.unmount();
  assert.ok(signal.aborted); pending.resolve({}); await saving; assert.equal(changed, 0);
  assert.equal(h.writesAfterUnmount, 0);
});

test('T033 account switch stops createAndSave before adding a POI to the old account collection', async () => {
  const q = service(), pending = deferred(); let additions = 0;
  const h = component('modal', q, { api: { createSavedCollection: () => pending.promise, addPlaceToCollection: async () => { additions++; } } });
  await ready(h); h.h.setCollectionName('Album'); h.render();
  const saving = h.h.createAndSave({ preventDefault() {} }); q.s.setItem('access_token', 'B');
  q.window.dispatchEvent(new Event('auth-change')); pending.resolve({ collection_id: 'A' }); await saving; h.render();
  assert.equal(additions, 0); assert.equal(h.state.message, null);
});

test('T033 createAndSave timeout releases its button and does not announce success', async () => {
  const q = service(() => new Promise(() => {}));
  const h = component('modal', q, { api: { createSavedCollection: q.api.createSavedCollection } });
  await ready(h); h.h.setCollectionName('Album'); h.render();
  const pending = h.h.createAndSave({ preventDefault() {} }); q.timers.fire(); await pending; h.render();
  assert.equal(h.state.creatingCollection, false); assert.ok(h.state.error); assert.equal(h.state.message, null);
});

test('T033 collection created but POI save fails: no false success and no automatic recreation', async () => {
  const q = service(); let created = 0;
  const h = component('modal', q, { api: { createSavedCollection: async () => { created++; return { collection_id: 'c' }; }, addPlaceToCollection: async () => { throw new Error('failed'); } } });
  await ready(h); h.h.setCollectionName('Album'); h.render();
  await h.h.createAndSave({ preventDefault() {} }); h.render();
  assert.equal(created, 1); assert.ok(h.state.error); assert.equal(h.state.message, null); assert.equal(h.state.creatingCollection, false);
});

test('T033 modal old finally cannot clear B POI mutation state', async () => {
  const q = service(), old = deferred(), recent = deferred(); let calls = 0;
  const h = component('modal', q, { api: { addPlaceToCollection: () => ++calls === 1 ? old.promise : recent.promise } });
  await ready(h); const a = h.h.toggleCollection(collection('A'));
  await ready({ render: () => h.render({ poi: { id: 'poi-B', name: 'B' } }) });
  const b = h.h.toggleCollection(collection('B')); old.resolve({}); await a; h.render();
  assert.equal(h.state.pendingCollectionId, 'B'); recent.resolve({}); await b; h.render(); assert.equal(h.state.pendingCollectionId, null);
});

for (const action of ['rename', 'delete', 'add', 'remove']) test(`T033 view ${action} ignores A response after account switch`, async () => {
  const q = service(), pending = deferred(); let refreshed = 0;
  const apiName = { rename: 'renameSavedCollection', delete: 'deleteSavedCollection', add: 'addPlaceToCollection', remove: 'removePlaceFromCollection' }[action];
  const h = component('view', q, { saved: { collections: [collection('c')], refresh: async () => { refreshed++; } }, api: { [apiName]: () => pending.promise } });
  await ready(h); h.h.setSelectedCollectionId('c'); h.h.setDialog({ mode: 'rename', collection: collection('c') }); h.h.setDeleteConfirm(collection('c')); await ready(h);
  const operation = { rename: () => h.h.saveCollectionName('new'), delete: () => h.h.confirmDeleteCollection(), add: () => h.h.addSavedPlaceToCollection('p'), remove: () => h.h.removeFromCollection('p') }[action]();
  q.s.setItem('access_token', 'B'); q.window.dispatchEvent(new Event('auth-change')); await ready(h);
  pending.resolve({}); await operation; h.render();
  assert.equal(refreshed, 0); assert.equal(h.state.selectedCollectionId, null); assert.equal(h.state.collectionPlaces.length, 0);
  assert.equal(h.state.dialogSaving, false); assert.equal(h.state.addingPlaceId, null); assert.equal(h.state.collectionError, null);
});

for (const action of ['rename', 'delete', 'add', 'remove']) test(`T033 view ${action} failure retains selection and exposes an error`, async () => {
  const q = service(); let refreshed = 0;
  const apiName = { rename: 'renameSavedCollection', delete: 'deleteSavedCollection', add: 'addPlaceToCollection', remove: 'removePlaceFromCollection' }[action];
  const h = component('view', q, { saved: { collections: [collection('c')], refresh: async () => { refreshed++; } }, api: { [apiName]: async () => { throw new Error('503'); } } });
  await ready(h); h.h.setSelectedCollectionId('c'); h.h.setDialog({ mode: 'rename', collection: collection('c') }); h.h.setDeleteConfirm(collection('c')); await ready(h);
  await { rename: () => h.h.saveCollectionName('new'), delete: () => h.h.confirmDeleteCollection(), add: () => h.h.addSavedPlaceToCollection('p'), remove: () => h.h.removeFromCollection('p') }[action]();
  h.render(); assert.equal(refreshed, 0); assert.equal(h.state.selectedCollectionId, 'c');
  assert.ok(h.state.dialogError || h.state.deleteError || h.state.collectionError);
  assert.equal(h.state.dialogSaving, false); assert.equal(h.state.addingPlaceId, null);
});

test('Collection removal hides the place immediately and restores it on a failed request', async () => {
  const q = service(), pending = deferred();
  const place = { id: 'p', name: 'Test', category: 'di-tich', lat: 16, lng: 108 };
  let refreshed = 0;
  const h = component('view', q, { saved: { collections: [collection('c')], refresh: async () => { refreshed++; } }, api: { getCollectionPlaces: async () => ({ items: [place] }), removePlaceFromCollection: () => pending.promise } });
  await ready(h); h.h.setSelectedCollectionId('c'); await ready(h);
  assert.equal(h.state.collectionPlaces.length, 1);
  const removal = h.h.removeFromCollection('p'); h.render();
  assert.equal(h.state.collectionPlaces.length, 0);
  assert.equal(refreshed, 0);
  pending.reject(new Error('network failed')); await removal; h.render();
  assert.equal(h.state.collectionPlaces[0].id, 'p');
  assert.ok(h.state.collectionError);
});

test('Collection removal confirms without waiting for the background refresh', async () => {
  const q = service(), refreshPending = deferred();
  const place = { id: 'p', name: 'Test', category: 'di-tich', lat: 16, lng: 108 };
  let requested = false;
  const h = component('view', q, { saved: { collections: [collection('c')], refresh: (options) => { requested = options?.silent === true; return refreshPending.promise; } }, api: { getCollectionPlaces: async () => ({ items: [place] }), removePlaceFromCollection: async () => ({ saved: true, changed: true }) } });
  await ready(h); h.h.setSelectedCollectionId('c'); await ready(h);
  await h.h.removeFromCollection('p'); h.render();
  assert.equal(h.state.collectionPlaces.length, 0);
  assert.equal(requested, true);
  refreshPending.resolve();
});

test('T033 refresh timeout releases loading and can be retried', async () => {
  const q = service(() => new Promise(() => {})), h = component('provider', q); await ready(h);
  h.api.getSavedPlaces = q.api.getSavedPlaces; h.api.getSavedCollections = q.api.getSavedCollections;
  const pending = h.h.refresh(); q.timers.fire(); await pending; h.render();
  assert.equal(h.state.loading, false); assert.ok(h.state.error);
  h.api.getSavedPlaces = h.api.getSavedCollections = async () => ({ items: [] });
  await h.h.refresh(); h.render(); assert.equal(h.state.error, null); assert.equal(h.state.loading, false);
});

test('T033 collections refresh wins against an older paired refresh', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const old = deferred(); let calls = 0;
  h.api.getSavedCollections = () => ++calls === 1 ? old.promise : Promise.resolve({ items: [collection('new')] });
  const paired = h.h.refresh(); await h.h.refreshCollections();
  old.resolve({ items: [collection('old')] }); await paired; h.render();
  assert.equal(h.state.collections[0].collection_id, 'new');
});

test('T033 stale 401 cannot remove the new account session', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const old = deferred(); h.api.getSavedPlaces = () => old.promise;
  const pending = h.h.refresh(); q.s.setItem('access_token', 'B');
  old.reject(Object.assign(new Error('expired A'), { status: 401 })); await pending;
  assert.equal(q.s.getItem('access_token'), 'B');
});

test('T033 rapid same-POI clicks cannot submit duplicate mutations', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const pending = deferred(); let calls = 0;
  h.api.savePlace = () => { calls++; return pending.promise; };
  const first = h.h.toggleSaved('p'); await h.h.toggleSaved('p');
  assert.equal(calls, 1); pending.resolve({}); await first;
});

test('T033 view unmount cancels collection loading without late state writes', async () => {
  const q = service(), pending = deferred(); let signal;
  const h = component('view', q, { saved: { collections: [collection()] }, api: { getCollectionPlaces: (_id, s) => { signal = s; return pending.promise; } } });
  await ready(h); h.h.setSelectedCollectionId('c'); h.render(); h.unmount();
  assert.ok(signal.aborted); pending.resolve({ items: [{ id: 'late' }] }); await tick();
  assert.equal(h.writesAfterUnmount, 0);
});

test('T033 modal account change hides the old checkbox data even before unmount', async () => {
  const q = service(), h = component('modal', q, { api: { getSavedCollections: async () => ({ items: [collection('A')] }) } });
  await ready(h); assert.equal(h.state.visibleCollections.length, 1);
  q.s.setItem('access_token', 'B'); q.window.dispatchEvent(new Event('auth-change')); h.render();
  assert.equal(h.state.visibleCollections.length, 0);
});

test('T033 unrelated storage events do not close the picker or cancel its current mutation', async () => {
  const q = service(), pending = deferred(); let closed = 0, signal;
  const h = component('modal', q, { props: { onClose: () => { closed++; } }, api: { addPlaceToCollection: (_c, _p, s) => { signal = s; return pending.promise; } } });
  await ready(h); const saving = h.h.toggleCollection(collection());
  q.window.dispatchEvent(new Event('storage'));
  assert.equal(closed, 0); assert.equal(signal.aborted, false);
  pending.resolve({}); await saving; h.render(); assert.ok(h.state.message);
});

test('T033 storage account switch invalidates the old request and clears visible state', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const pending = deferred(); h.api.savePlace = () => pending.promise;
  const saving = h.h.toggleSaved('p'); q.s.setItem('access_token', 'B');
  q.window.dispatchEvent(new Event('storage')); await ready(h);
  pending.resolve({}); await saving; h.render();
  assert.equal(h.state.pendingIds.size, 0); assert.equal(h.state.feedback, null);
});

test('T033 provider effect restart clears canceled pending instead of leaving the button locked', async () => {
  const q = service(), h = component('provider', q); await ready(h);
  const pending = deferred(); h.api.savePlace = () => pending.promise;
  const saving = h.h.toggleSaved('p'); h.render(); assert.equal(h.state.pendingIds.has('p'), true);
  h.changeNavigation(); await ready(h);
  assert.equal(h.state.pendingIds.size, 0);
  pending.resolve({}); await saving; h.render(); assert.equal(h.state.feedback, null);
});

// Reuse the two existing G3 Saved regressions, excluding every Vite/browser import and test.
{
  const source = readFileSync(new URL('./g3-workflows.test.mjs', import.meta.url), 'utf8');
  const file = ts.createSourceFile('g3-workflows.test.mjs', source, ts.ScriptTarget.Latest, true);
  const helpers = file.statements.filter(node => ts.isFunctionDeclaration(node) && ['loadCode', 'callback', 'deferred', 'requestsFor'].includes(node.name?.text));
  const cases = file.statements.filter(node => ts.isExpressionStatement(node)
    && (/^test\('A\/D: late collection refresh/.test(node.getText(file)) || /^test\('A: failed bookmark mutation/.test(node.getText(file))));
  assert.equal(cases.length, 2);
  vm.runInNewContext([...helpers, ...cases].map(node => node.getText(file)).join('\n'), {
    ts, vm, assert, AbortController, URLSearchParams,
    source: path => readFileSync(new URL(path, import.meta.url), 'utf8'),
    test: (name, fn) => test(`Existing G3: ${name}`, fn),
    fetch: () => { throw new Error('Network forbidden'); },
  });
}
