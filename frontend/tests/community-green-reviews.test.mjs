import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');

function loadModule(relativePath, fetchJson = async () => ({})) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {exports, require: () => ({fetchJson})});
  return exports;
}

test('community environmental prompts follow POI category and include only observable criteria', () => {
  const criteria = loadModule('../src/utils/communityGreen.ts');
  assert.deepEqual(Array.from(criteria.communityGreenCriteriaFor('quan-an')), [
    'cleanliness_waste', 'single_use_plastic', 'responsible_management',
  ]);
  assert.deepEqual(Array.from(criteria.communityGreenCriteriaFor('canh-quan')), [
    'cleanliness_waste', 'ecosystem_protection', 'responsible_management',
  ]);
  assert.equal(criteria.communityGreenCriteriaFor('other').length, 4);
  assert.deepEqual(Array.from(criteria.communityGreenCriteriaFor('\u1ea8m th\u1ef1c')), [
    'cleanliness_waste', 'single_use_plastic', 'responsible_management',
  ]);
});

test('isolated community client encodes POI IDs and submits a versioned own review explicitly', async () => {
  const calls = [];
  const api = loadModule('../src/services/communityGreenReviews.ts', async (path, init) => {
    calls.push({path, init});
    return {review: null};
  });
  await api.getCommunityGreenRating('poi/a');
  await api.getOwnCommunityGreenReview('poi/a');
  const input = {
    trip_id: 'trip-a', stop_id: 'stop-a', cleanliness_waste: 4,
    single_use_plastic: null, ecosystem_protection: null, responsible_management: 5,
    comment: 'visible observation', expected_version: 2,
  };
  await api.saveCommunityGreenReview('poi/a', input);
  assert.equal(calls[0].path, '/pois/poi%2Fa/community-green-rating');
  assert.equal(calls[1].path, '/pois/poi%2Fa/community-green-review');
  assert.equal(calls[2].init.method, 'PUT');
  assert.deepEqual(JSON.parse(calls[2].init.body), input);
});

test('in-trip recovery posts the trip id to the reconciliation endpoint', async () => {
  const calls = [];
  const api = loadModule('../src/services/travelAssistant.ts', async (path, init) => {
    calls.push({path, init});
    return {status: 'CLEAN', itinerary: {days: []}};
  });
  await api.reconcileInTripApply('trip/one');
  assert.equal(calls[0].path, '/assistant/in-trip/reconcile');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), {trip_id: 'trip/one'});
});

test('in-trip preview sends the selected action and stop details without applying the draft', async () => {
  const calls = [];
  const api = loadModule('../src/services/travelAssistant.ts', async (path, init) => {
    calls.push({path, init});
    return {draft: {id: 'draft-1', kind: 'itinerary', itinerary: null, warnings: []}, workspace_revision: 3};
  });
  await api.previewInTripAdjustment({
    tripId: 'trip/one',
    action: 'stay_longer',
    dayNumber: 2,
    stopId: 'stop/one',
    extraMinutes: 30,
  });
  assert.equal(calls[0].path, '/assistant/in-trip/preview');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    trip_id: 'trip/one',
    action: 'stay_longer',
    day_number: 2,
    stop_id: 'stop/one',
    extra_minutes: 30,
  });
});

test('experimental review components retain isolated visited-stop and own-review logic', () => {
  const panel = readFileSync(new URL('../src/components/planner/InTripAssistancePanel.tsx', import.meta.url), 'utf8');
  const rating = readFileSync(new URL('../src/components/poi/CommunityGreenRating.tsx', import.meta.url), 'utf8');
  const form = readFileSync(new URL('../src/components/planner/CommunityGreenReviewForm.tsx', import.meta.url), 'utf8');
  assert.match(panel, /status === 'VISITED' && poi/);
  assert.match(panel, /setReviewPromptStopId\(stop\.stop_id\)/);
  assert.match(panel, /<CommunityGreenReviewForm[\s\S]*?tripId=\{tripId\}[\s\S]*?stopId=\{stop\.stop_id\}/);
  assert.match(form, /getOwnCommunityGreenReview\(poiId/);
  assert.match(form, /saveCommunityGreenReview\(poiId/);
  assert.match(rating, /aggregate\.community_green_score == null/);
  assert.doesNotMatch(rating, /poi\.ecoScore|green_score\s*\+/);
  assert.match(panel, /onReconcile/);
});

test('MVP does not import or mount experimental community/in-trip UI by default', () => {
  const experimental = new Set(['CommunityGreenRating', 'CommunityGreenReviewForm', 'InTripAssistancePanel']);
  for (const file of ['App.tsx', 'pages/ExplorePage.tsx', 'components/poi/PoiDetailSection.tsx',
    'components/planner/TripItineraryView.tsx', 'components/planner/IdeationChatView.tsx']) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node) {
      if (ts.isImportDeclaration(node)) {
        const imported = node.moduleSpecifier.text.split('/').at(-1);
        assert.equal(experimental.has(imported), false, `${file} exposes ${imported}`);
      }
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        assert.equal(experimental.has(node.tagName.getText(tree)), false, `${file} mounts experimental UI`);
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  // Inspect source only: never load .env or backend services to check a default.
  const config = readFileSync(new URL('../../backend/app/config.py', import.meta.url), 'utf8');
  assert.match(config, /^\s*ENABLE_EXPERIMENTAL_IN_TRIP_COMMUNITY:\s*bool\s*=\s*False\s*$/m);
  for (const file of ['assistant/router.py', 'community_green/router.py']) {
    const source = readFileSync(new URL(`../../backend/app/${file}`, import.meta.url), 'utf8');
    assert.match(source, /Depends\(require_experimental_in_trip_community\)/);
  }
});
