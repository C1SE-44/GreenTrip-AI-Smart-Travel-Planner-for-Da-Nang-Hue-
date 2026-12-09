import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../src/components/planner/ItineraryRouteMap.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('ItineraryRouteMap.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let handler;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'handleSelectSegmentMode') handler = node.initializer.getText(ast);
  ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(handler);

function loadHandler(updateSegmentTransport) {
  const original = { segments: [{ segment_index: 0, selected_mode: 'walking', options: [] }] };
  const state = { route: original, error: null, busy: false, modal: original.segments[0] };
  const cache = new Map([['1:balanced:[{"poi_id":"p1"},{"poi_id":"p2"}]', original]]);
  const context = {
    routeData: original, isUpdatingSegment: false, activeDay: 1, itineraryId: 'trip A', priorityProfile: 'balanced',
    segmentRequestRef: { current: 0 }, segmentContext: 'A:1', segmentContextRef: { current: 'A:1' },
    getLiveStopsForDay: () => [{ poi_id: 'p1' }, { poi_id: 'p2' }], updateSegmentTransport,
    activeSegmentModal: original.segments[0], routeCacheRef: { current: cache }, Error,
    setRouteData: value => { state.route = value; }, setError: value => { state.error = value; },
    setIsUpdatingSegment: value => { state.busy = value; }, setActiveSegmentModal: value => { state.modal = value; },
  };
  vm.runInNewContext(ts.transpileModule(`globalThis.handler = ${handler}`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  return { send: context.handler, context, state, cache, original };
}

for (const status of [401, 403, 409, 422, 500, 502, 504]) {
  test(`API ${status}: no optimistic mode/cache update and visible error`, async () => {
    const error = Object.assign(new Error(`server ${status}`), { status });
    const { send, state, cache, original } = loadHandler(async () => { throw error; });
    await send(0, 'taxi_car');
    assert.equal(state.route, original);
    assert.equal(state.modal, original.segments[0]);
    assert.equal(cache.get('1:balanced:[{"poi_id":"p1"},{"poi_id":"p2"}]'), original);
    assert.equal(state.error, `server ${status}`);
    assert.equal(state.busy, false);
  });
}

test('only matching server confirmation updates selected mode and cache', async () => {
  let resolve, sent;
  const updated = { itinerary_id: 'trip A', day_number: 1, segments: [{ segment_index: 0, selected_mode: 'taxi_car' }] };
  const { send, state, original, cache } = loadHandler((...args) => { sent = args; return new Promise(r => resolve = r); });
  const request = send(0, 'taxi_car');
  assert.equal(state.route, original);
  assert.deepEqual(Array.from(sent), ['trip A', 1, 0, 'taxi_car', 'balanced']);
  resolve(updated); await request;
  assert.equal(state.route, updated);
  assert.equal(state.modal, updated.segments[0]);
  assert.equal(cache.get('1:balanced:[{"poi_id":"p1"},{"poi_id":"p2"}]'), updated);
  assert.equal(state.error, null);
});

for (const payload of [
  { itinerary_id: 'trip A', day_number: 1, segments: [] },
  { itinerary_id: 'trip B', day_number: 1, segments: [{ segment_index: 0, selected_mode: 'taxi_car' }] },
  { itinerary_id: 'trip A', day_number: 2, segments: [{ segment_index: 0, selected_mode: 'taxi_car' }] },
]) {
  test(`unconfirmed or mismatched ${payload.itinerary_id}/day ${payload.day_number} response cannot update UI`, async () => {
    const { send, state, original } = loadHandler(async () => payload);
    await send(0, 'taxi_car');
    assert.equal(state.route, original);
    assert.match(state.error, /không xác nhận/);
  });
}

test('late old trip/day response does not contaminate current view or cache', async () => {
  let resolve;
  const { send, state, cache, context, original } = loadHandler(() => new Promise(r => resolve = r));
  const request = send(0, 'taxi_car');
  context.segmentContextRef.current = 'B:2';
  resolve({ segments: [{ segment_index: 0, selected_mode: 'taxi_car' }] });
  await request;
  assert.equal(state.route, original);
  assert.equal(cache.get('1:balanced:[{"poi_id":"p1"},{"poi_id":"p2"}]'), original);
});

test('transport error is rendered inside mode selection modal', () => {
  assert.match(source, /role="alert"[^>]*>\{error\}/);
});
