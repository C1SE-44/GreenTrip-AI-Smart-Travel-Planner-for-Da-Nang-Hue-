import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const panel = fs.readFileSync(path.resolve('src/components/planner/AccommodationRecommendationsPanel.tsx'), 'utf8');
const service = fs.readFileSync(path.resolve('src/services/accommodations.ts'), 'utf8');
const workspace = fs.readFileSync(path.resolve('src/pages/ExplorePage.tsx'), 'utf8');
const tripTypes = fs.readFileSync(path.resolve('src/components/explore/exploreUtils.ts'), 'utf8');
const ts = createRequire(import.meta.url)('typescript');
const tree = ts.createSourceFile('AccommodationRecommendationsPanel.tsx', panel, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

// Execute the retained panel's actual pure helpers/actions, without mounting obsolete Planner UI.
function panelLogic(globals = {}) {
  const helperNames = new Set(['normalizeCityKey', 'estimateDistance', 'estimateDailyStayLegs', 'fallbackGroups',
    'roomCountDraftKey', 'saveSelection']);
  const helpers = tree.statements.filter(node => ts.isFunctionDeclaration(node) && helperNames.has(node.name?.text));
  let action;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'saveBooked') action = node;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.ok(action, 'Current manual accommodation validation must exist');
  const source = helpers.map(node => node.getText(tree)).join('\n') + '\nconst ' + action.getText(tree) + ';\n'
    + `exports.logic = { ${[...helperNames, 'saveBooked'].join(',')} };`;
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, ...globals });
  return exports.logic;
}

test('retained accommodation panel uses the API with scoped request cancellation', () => {
  assert.ok(service.includes("'/api/accommodations/recommendations'"));
  assert.ok(panel.includes('recommendAccommodations(request, controller.signal)'));
  assert.ok(panel.includes('alternative_id: alternativeId'));
  assert.ok(panel.includes('room_counts_by_group: roomCountRequestMap'));
  assert.ok(panel.includes('latestRequest.current === requestKey'));
  assert.ok(panel.includes('responseRequestKey === requestKey'));
  assert.ok(panel.includes('responseContextKey === requestContextKey'));
  assert.ok(panel.includes('return () => controller.abort()'));
});

test('current MVP discovers catalogue stays through Explore instead of the removed TravelAssistant', () => {
  assert.ok(workspace.includes("{ id: 'luu-tru', label: 'Lưu trú xanh' }"));
  assert.ok(workspace.includes("const allStays = filteredPois.filter((p) => p.category === 'luu-tru')"));
  const source = ts.createSourceFile('ExplorePage.tsx', workspace, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let predicate;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'matchCity') predicate = node.initializer.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(predicate, 'Explore must keep a city predicate for its filtered catalogue');
  const matchesCity = vm.runInNewContext(`(cityFilter, poi) => (${predicate})`);
  assert.equal(matchesCity('Huế', { city: 'Huế' }), true);
  assert.equal(matchesCity('Huế', { city: 'Đà Nẵng' }), false);
  assert.equal(matchesCity('all', { city: 'Đà Nẵng' }), true);
  assert.match(workspace, /return matchCity && matchCat/);
});

test('accommodation UI keeps empty/error states separate from real catalogue recommendations', () => {
  assert.ok(panel.includes('Đang tải bản ghi lưu trú trong catalogue'));
  assert.ok(panel.includes('Chưa tải được dữ liệu lưu trú'));
  assert.ok(panel.includes('Chưa có bản ghi lưu trú thật trong catalogue'));
  assert.ok(panel.includes('contextResponse?.groups || (activeError || guestLocked ? fallbackGroups'));
  assert.ok(panel.includes('Không nhận được phản hồi recommendation'));
  assert.ok(!panel.includes('MOCK_HOTELS'));
});

test('retained accommodation selections update trip metadata without rewriting the itinerary', () => {
  assert.match(tripTypes, /accommodationPlan\?:\s*import\('@\/services\/accommodations'\)\.AccommodationPlan/);
  assert.ok(panel.includes('onTripUpdate({ ...trip, accommodationPlan: plan })'));
  assert.ok(panel.includes("status: 'SELECTED'"));
  assert.ok(panel.includes("status: 'BOOKED_BY_USER'"));
  assert.ok(panel.includes('Tôi đã đặt nơi này'));
  assert.ok(panel.includes("status: 'CHOOSE_LATER'"));
  assert.ok(panel.includes('Chỉ lưu thông tin bạn nhập; không tạo booking record'));
  assert.ok(panel.includes('itinerary chưa bị thay đổi'));
});

test('accommodation distance uses only matching city/day POIs and deduplicates visits', () => {
  const logic = panelLogic();
  const group = { city: 'Huế', day_numbers: [1] };
  const stay = { latitude: 16.46, longitude: 107.59 };
  const matching = { poi_id: 'hue', city: 'Thua Thien Hue', latitude: 16.47, longitude: 107.59 };
  const itinerary = { days: [{ day_number: 1, stops: [matching, { ...matching },
    { poi_id: 'dn', city: 'Đà Nẵng', latitude: 16.05, longitude: 108.2 },
    { poi_id: 'no-coordinates', city: 'Huế' }] }, { day_number: 2, stops: [matching] }] };
  const expected = logic.estimateDistance(stay, group, { days: [{ day_number: 1, stops: [matching] }] });
  assert.ok(expected > 0 && expected < 2);
  assert.equal(logic.estimateDistance(stay, group, itinerary), expected);
  assert.equal(logic.normalizeCityKey('ĐÀ NẴNG'), logic.normalizeCityKey('Da Nang'));
  assert.equal(logic.estimateDistance({}, group, itinerary), null);
  assert.equal(logic.estimateDistance(stay, group, { days: [{ day_number: 2, stops: [matching] }] }), null);
  assert.equal(logic.estimateDailyStayLegs({}, group, itinerary).length, 0);
});

test('missing coordinates stay unknown; fallback groups never invent accommodation candidates', () => {
  const logic = panelLogic();
  const itinerary = { days: [{ day_number: 1, stops: [{ poi_id: 'hue', city: 'Huế' }] }] };
  assert.equal(logic.estimateDistance({ latitude: 16, longitude: 107 }, { city: 'Huế', day_numbers: [1] }, itinerary), null);
  const groups = logic.fallbackGroups(itinerary, 1);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].coordinate_poi_count, 0);
  assert.equal(groups[0].status, 'no_data');
  assert.equal(groups[0].recommendations.length, 0);
});

test('manual accommodation rejects invalid name, coordinates, price and room count before saving', () => {
  for (const invalid of [{ name: ' ' }, { latitude: '16' }, { latitude: '91', longitude: '108' },
    { latitude: 'abc', longitude: '108' }, { nightlyPrice: '-1' }, { nightlyPrice: '1.5' },
    { roomCount: '0' }, { roomCount: '21' }]) {
    let issue = '', writes = 0;
    const draft = { name: 'Hotel', address: '', latitude: '', longitude: '', nightlyPrice: '', roomCount: '', ...invalid };
    const logic = panelLogic({ alternativeId: 'confirmed', manualDrafts: { 'confirmed::hue': draft },
      setValidationErrors: fn => { issue = fn({})['confirmed::hue']; },
      writeSelection: () => { writes++; }, setManualOpen: () => {}, itinerary: { days: [] } });
    logic.saveBooked({ group_id: 'hue', nights: 2 });
    assert.ok(issue, `No validation error for ${JSON.stringify(invalid)}`);
    assert.equal(writes, 0);
  }
});

test('valid manual stay keeps missing coordinates unset and selection leaves itinerary untouched', () => {
  let selected;
  const itinerary = { days: [{ day_number: 1, stops: [] }] };
  const trip = { id: 'trip', itinerary };
  const before = JSON.stringify(trip);
  const logic = panelLogic({ alternativeId: 'confirmed', manualDrafts: { 'confirmed::hue': {
    name: ' Hotel ', address: ' Address ', latitude: '', longitude: '', nightlyPrice: '500000', roomCount: '2',
  } }, setValidationErrors: () => {}, writeSelection: (_group, value) => { selected = value; },
  setManualOpen: () => {}, itinerary });
  const group = { group_id: 'hue', city: 'Huế', nights: 2, day_numbers: [1], nights_status: 'ESTIMATED' };
  logic.saveBooked(group);
  assert.equal(selected.name, 'Hotel');
  assert.equal(selected.estimatedTotalCost, 2_000_000);
  assert.equal(selected.latitude, undefined);
  assert.equal(selected.averageCoordinateDistanceKm, undefined);
  const plan = logic.saveSelection(trip, group, 'confirmed', 'signature', selected);
  assert.equal(plan.groups[0].status, 'BOOKED_BY_USER');
  assert.equal(plan.groups[0].itineraryVariantId, 'confirmed');
  assert.equal(JSON.stringify(trip), before);
});

test('saved user-entered accommodation details are reloaded for editing', () => {
  for (const fragment of [
    "selected?.status === 'BOOKED_BY_USER'",
    'selected.nightlyPrice == null ?',
    'selected.roomCount == null ?',
    'value={draft.nightlyPrice}',
    'value={draft.roomCount}',
  ]) assert.ok(panel.includes(fragment), `Missing persisted form value: ${fragment}`);
});
