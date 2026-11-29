import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const plain = value => JSON.parse(JSON.stringify(value));
const stamp = '2030-01-01T00:00:00Z';
const fingerprint = 'a'.repeat(64);
const plan = (mode = 'CAR', legId = 'leg-1') => ({ version: 1, confirmedAlternatives: [{
  alternativeId: 'confirmed', itineraryFingerprint: fingerprint, selections: [{ legId, mode, selectedAt: stamp }],
}] });
function module(file, deps, globals = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => deps[name] || {}, AbortSignal, ...globals });
  return exports;
}
const transport = module('services/transport.ts', { '@/lib/api': {} });
function workspace(fetchJson, session) {
  return module('services/tripWorkspace.ts', {
    '@/lib/api': { fetchJson }, '@/services/transport': transport,
    '@/utils/accountTrips': { applyRemoteTripMetadata: value => value || {} },
  }, { localStorage: { getItem: () => session.token }, sessionStorage: { getItem: () => null } });
}

function server() {
  const data = new Map();
  const calls = [];
  const fetchJson = async (url, init) => {
    calls.push({ url, init });
    const id = decodeURIComponent(url.split('/').at(-1));
    const owner = init.headers.Authorization;
    const key = `${owner}:${id}`;
    const stored = data.get(key);
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body);
      if ((stored?.workspaceRevision || null) !== body.expected_revision) throw Object.assign(new Error('conflict'), { status: 409 });
      const saved = { ...body.data, workspaceRevision: (stored?.workspaceRevision || 0) + 1 };
      data.set(key, saved); return plain(saved);
    }
    if (!stored) throw Object.assign(new Error('missing'), { status: 404 });
    return plain(stored);
  };
  return { data, calls, fetchJson };
}

test('production service save → fresh module reload → trip A/B/A restores exact scoped choices', async () => {
  const api = server(), session = { token: 'account-A' };
  let service = workspace(api.fetchJson, session);
  await service.saveTripWorkspace({ id: 'trip-A', title: 'A', transportPlan: plan('CAR') });
  await service.saveTripWorkspace({ id: 'trip-B', title: 'B', transportPlan: plan('TRAIN') });
  service = workspace(api.fetchJson, session); // F5 loses every module/React cache.
  for (const [id, mode] of [['trip-A', 'CAR'], ['trip-B', 'TRAIN'], ['trip-A', 'CAR']]) {
    const loaded = await service.loadTripWorkspace(id);
    assert.equal(loaded.transportPlan.confirmedAlternatives[0].selections[0].mode, mode);
  }
  const a = await service.loadTripWorkspace('trip-A');
  assert.equal((await service.saveTripWorkspace({ ...a, transportPlan: plan('PRIVATE_CAR') })).workspaceRevision, 2);
  assert.ok(api.calls.every(({ init }) => init.signal));
});

test('account B never receives cached account A transport, including same trip ID', async () => {
  const api = server(), session = { token: 'A' }, service = workspace(api.fetchJson, session);
  await service.saveTripWorkspace({ id: 'same-id', transportPlan: plan('CAR') });
  session.token = 'B';
  assert.equal(await service.loadTripWorkspace('same-id'), undefined);
  await service.saveTripWorkspace({ id: 'same-id', transportPlan: plan('TRAIN') });
  session.token = 'A';
  assert.equal((await service.loadTripWorkspace('same-id')).transportPlan.confirmedAlternatives[0].selections[0].mode, 'CAR');
});

test('transport-only apply preserves workspace progress and metadata omitted by parent', async () => {
  const api = server(), session = { token: 'A' };
  const service = workspace(api.fetchJson, session);
  await service.saveTripWorkspace({ id: 'trip', title: 'Workspace title', actualProgress: { visited: ['p1'] }, transportPlan: plan() });
  await service.loadTripWorkspace('trip');
  const saved = await service.saveTripWorkspace({ id: 'trip', title: 'Parent title', transportPlan: plan('TRAIN'), workspaceRevision: 1 }, { transportOnly: true });
  assert.equal(saved.title, 'Workspace title');
  assert.deepEqual(plain(saved.actualProgress), { visited: ['p1'] });
  assert.equal(saved.transportPlan.confirmedAlternatives[0].selections[0].mode, 'TRAIN');
});

for (const operation of ['load', 'save']) {
  test(`late ${operation} result after account change is rejected`, async () => {
    const session = { token: 'A' }; let resolve;
    const service = workspace(() => new Promise(r => resolve = r), session);
    const pending = operation === 'load' ? service.loadTripWorkspace('trip') : service.saveTripWorkspace({ id: 'trip', transportPlan: plan() });
    await new Promise(r => setImmediate(r));
    session.token = 'B';
    resolve({ id: 'trip', workspaceRevision: 1, transportPlan: plan() });
    await assert.rejects(pending, /Tài khoản đã thay đổi/);
  });
}

test('persistence error rejects and leaves prior saved data unchanged', async () => {
  const api = server(), session = { token: 'A' };
  const first = workspace(api.fetchJson, session);
  await first.saveTripWorkspace({ id: 'trip', transportPlan: plan() });
  const before = plain([...api.data]);
  const failing = workspace(async (_url, init) => {
    if (init.method === 'PUT') throw Object.assign(new Error('workspace down'), { status: 503 });
    return api.fetchJson(_url, init);
  }, session);
  const trip = await failing.loadTripWorkspace('trip');
  await assert.rejects(failing.saveTripWorkspace({ ...trip, transportPlan: plan('TRAIN') }), /workspace down/);
  assert.deepEqual(plain([...api.data]), before);
});

test('malformed/foreign workspace and wrong save acknowledgement are rejected', async () => {
  const session = { token: 'A' };
  await assert.rejects(workspace(async () => ({ id: 'other-trip', workspaceRevision: 1 }), session).loadTripWorkspace('trip'), /không khớp/);
  await assert.rejects(workspace(async () => ({ id: 'trip', workspaceRevision: 1, transportPlan: plan('TRAIN') }), session)
    .saveTripWorkspace({ id: 'trip', transportPlan: plan('CAR') }), /chưa xác nhận/);
});

test('invalid mode, removed leg, unselectable option and stale fingerprint are never restored', () => {
  const legs = [{ leg_id: 'leg-1', options: [{ mode: 'CAR', availability: 'AVAILABLE', route_status: 'ROUTED' }] }];
  assert.deepEqual(plain(transport.currentTransportSelections(plan(), 'confirmed', fingerprint, legs)), { 'leg-1': 'CAR' });
  for (const [saved, fp, current] of [[plan('spaceship'), fingerprint, legs], [plan(), fingerprint, []],
    [plan(), 'b'.repeat(64), legs], [plan('TRAIN'), fingerprint, legs]]) {
    assert.deepEqual(plain(transport.currentTransportSelections(saved, 'confirmed', fp, current)), {});
  }
  assert.equal(transport.normalizeTransportPlan({ version: 1, confirmedAlternatives: 'bad' }), undefined);
});

const panelSource = readFileSync(new URL('../src/components/planner/TransportOptionsPanel.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('Panel.tsx', panelSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let apply, hydrate;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'applySelections') apply = node.initializer.getText(ast);
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
    && node.arguments[0].getText(ast).includes('loadTripWorkspace')) hydrate = node.arguments[0].getText(ast);
  ts.forEachChild(node, visit);
}
visit(ast);
function panelHarness(save, load = async () => ({ id: 'trip-A', transportPlan: plan(), workspaceRevision: 3 })) {
  const state = {};
  const context = {
    response: { alternative_id: 'confirmed', itinerary_fingerprint: fingerprint,
      legs: [{ leg_id: 'leg-1', options: [{ mode: 'CAR', availability: 'AVAILABLE', route_status: 'ROUTED' }] }] },
    canApply: true, saveInFlight: { current: false }, scopeKey: 'scope-A', currentScope: { current: 'scope-A' }, token: 'A', tokenNow: () => 'A',
    trip: { id: 'trip-A', title: 'Old title' }, latestTrip: { current: { id: 'trip-A', title: 'Latest title' } },
    workspaceRevision: 3, draft: { 'leg-1': 'CAR' }, storedPlan: undefined,
    buildConfirmedTransportPlan: transport.buildConfirmedTransportPlan, canSelectTransportOption: transport.canSelectTransportOption,
    saveTripWorkspace: save, loadTripWorkspace: load, AbortController, Error,
    onTripUpdate: trip => { state.updatedTrip = trip; },
  };
  for (const key of ['Saving', 'SaveError', 'SaveMessage', 'StoredPlan', 'WorkspaceRevision', 'WorkspaceReady']) {
    context[`set${key}`] = value => { state[key] = value; };
  }
  vm.runInNewContext(ts.transpileModule(`globalThis.apply = ${apply}; globalThis.hydrate = ${hydrate};`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  return { context, state };
}

test('actual hydration effect reads workspace without overwriting parent trip metadata', async () => {
  const { context, state } = panelHarness(async () => ({}));
  const cleanup = context.hydrate();
  await new Promise(r => setImmediate(r));
  assert.equal(state.StoredPlan.confirmedAlternatives[0].selections[0].mode, 'CAR');
  assert.equal(state.WorkspaceRevision, 3);
  assert.equal(state.WorkspaceReady, 'scope-A');
  assert.equal(state.updatedTrip, undefined);
  cleanup();
});

test('actual hydration effect discards late old-trip result and reports failure', async () => {
  let resolve;
  const { context, state } = panelHarness(async () => ({}), () => new Promise(r => resolve = r));
  const cleanup = context.hydrate();
  context.currentScope.current = 'scope-B';
  resolve({ transportPlan: plan(), workspaceRevision: 3 });
  await new Promise(r => setImmediate(r));
  assert.equal(state.StoredPlan, undefined);
  assert.equal(state.WorkspaceReady, '');
  cleanup();
  const failed = panelHarness(async () => ({}), async () => { throw new Error('down'); });
  failed.context.hydrate();
  await new Promise(r => setImmediate(r));
  assert.match(failed.state.SaveError, /Chưa tải được/);
  assert.equal(failed.state.WorkspaceReady, '');
});

test('actual apply waits for persistence, merges only transport into latest metadata, and prevents duplicate clicks', async () => {
  let resolve, calls = 0;
  const { context, state } = panelHarness(async () => { calls++; return new Promise(r => resolve = r); });
  const first = context.apply(); await context.apply();
  assert.equal(calls, 1); assert.equal(state.updatedTrip, undefined); assert.equal(state.SaveMessage, '');
  resolve({ id: 'trip-A', title: 'Stale server metadata', transportPlan: plan(), workspaceRevision: 4 });
  await first;
  assert.equal(state.updatedTrip.title, 'Latest title');
  assert.equal(state.updatedTrip.workspaceRevision, 4);
  assert.match(state.SaveMessage, /Đã lưu/);
});

test('actual apply reports persistence error without success; old success cannot update another trip', async () => {
  const failed = panelHarness(async () => { throw new Error('failed persistence'); });
  await failed.context.apply();
  assert.equal(failed.state.updatedTrip, undefined);
  assert.equal(failed.state.SaveMessage, '');
  assert.equal(failed.state.SaveError, 'failed persistence');
  let resolve;
  const old = panelHarness(() => new Promise(r => resolve = r));
  const pending = old.context.apply(); old.context.currentScope.current = 'scope-B';
  resolve({ transportPlan: plan(), workspaceRevision: 4 }); await pending;
  assert.equal(old.state.updatedTrip, undefined);
  assert.equal(old.state.SaveMessage, '');
});
