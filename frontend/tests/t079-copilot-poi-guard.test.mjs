import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const exports = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(new URL('../src/utils/copilotPoiGuard.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports }
);
const { findInvalidProposalStops, keepVerifiedCatalogPois, proposalRejectionMessage } = exports;

const plain = (value) => JSON.parse(JSON.stringify(value));
const catalog = [
  { id: 'dn-1', city: 'Đà Nẵng' },
  { id: 'hue-1', city: 'Huế' },
  { id: 'ha-1', city: 'Hội An' },
];
const plan = (...stops) => ({ days: [{ stops }] });
const poi = (id, title = id) => ({ stop_type: 'poi', poi_id: id, title });

test('fabricated POI id is reported and never accepted', () => {
  assert.deepEqual(plain(findInvalidProposalStops(plan(poi('fake-999', 'Bịa')), plan(), catalog, 'Đà Nẵng')), ['Bịa']);
});

test('POI outside a single-city trip is reported; Hội An stays valid for Đà Nẵng', () => {
  assert.deepEqual(plain(findInvalidProposalStops(plan(poi('hue-1', 'Đại Nội')), plan(), catalog, 'Đà Nẵng')), ['Đại Nội']);
  assert.deepEqual(plain(findInvalidProposalStops(plan(poi('ha-1')), plan(), catalog, 'Đà Nẵng')), []);
});

test('multi-city trip accepts POIs from both cities', () => {
  assert.deepEqual(plain(findInvalidProposalStops(plan(poi('dn-1'), poi('hue-1')), plan(), catalog, 'Đà Nẵng & Huế')), []);
});

test('custom, rest and poi-less stops (even with internal stop ids) are never rejected', () => {
  const stops = [
    { stop_type: 'custom', poi_id: 'whatever', title: 'Tùy chỉnh' },
    { stop_type: 'rest', poi_id: null, title: 'Nghỉ' },
    { stop_type: 'poi', poi_id: null, stop_id: 'stop-1-1', title: 'Tàu hỏa' },
  ];
  assert.deepEqual(plain(findInvalidProposalStops(plan(...stops), plan(), catalog, 'Đà Nẵng')), []);
});

test('stops already in the saved plan stay valid even if the POI left the catalog', () => {
  assert.deepEqual(plain(findInvalidProposalStops(plan(poi('gone-1', 'Cũ')), plan(poi('gone-1')), catalog, 'Đà Nẵng')), []);
});

test('empty catalog cannot verify new POIs (fail closed)', () => {
  assert.deepEqual(plain(findInvalidProposalStops(plan(poi('dn-1', 'A')), plan(), [], 'Đà Nẵng')), ['A']);
});

test('suggested POIs without catalog entry are dropped, not synthesized', () => {
  const kept = keepVerifiedCatalogPois([{ id: 'dn-1' }, { id: 'fake' }], catalog);
  assert.deepEqual(plain(kept), [{ id: 'dn-1' }]);
});

test('rejection message tells the user the itinerary is unchanged', () => {
  assert.match(proposalRejectionMessage(['A', 'B']), /giữ nguyên/);
});

test('TripOverviewView wires the guard into propose and confirm without fake POIs', () => {
  const src = readFileSync(new URL('../src/components/planner/TripOverviewView.tsx', import.meta.url), 'utf8');
  assert.equal(src.match(/findInvalidProposalStops\(/g)?.length, 2);
  assert.ok(!/fallbackLat \+ i \* 0\.004/.test(src), 'no substitute coordinates for unknown POIs');
  assert.match(src, /proposalRejectionNotice/);
});
