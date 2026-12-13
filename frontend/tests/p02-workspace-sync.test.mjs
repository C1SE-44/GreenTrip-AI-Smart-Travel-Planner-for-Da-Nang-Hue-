import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');

function loadTsModule(relativePath) {
  const source = fs.readFileSync(path.resolve(relativePath), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(transpiled, { exports: mod.exports, module: mod });
  return mod.exports;
}

const { getTripIdeaIds, computeToggledTripPlaces } = loadTsModule('src/components/planner/tripIdeaSelection.ts');
const { extractTripMetadata, applyRemoteTripMetadata } = loadTsModule('src/utils/accountTrips.ts');

test('getTripIdeaIds treats ideas as canonical and falls back to savedPlaces only when ideas is undefined', () => {
  assert.deepEqual(Array.from(getTripIdeaIds({ ideas: ['poi-a'], savedPlaces: ['poi-legacy'] })), ['poi-a']);
  assert.deepEqual(Array.from(getTripIdeaIds({ ideas: [], savedPlaces: ['poi-legacy'] })), []);
  assert.deepEqual(Array.from(getTripIdeaIds({ savedPlaces: ['poi-legacy'] })), ['poi-legacy']);
  assert.deepEqual(Array.from(getTripIdeaIds(null)), []);
});

test('computeToggledTripPlaces adds and removes canonical POIs cleanly', () => {
  const resolvePoiId = (id) => (id === 'Cầu Rồng' ? 'poi-cau-rong' : id);
  const added = computeToggledTripPlaces({ ideas: ['poi-1'] }, ['Cầu Rồng', 'poi-2'], false, resolvePoiId);
  assert.deepEqual(Array.from(added.ideas), ['poi-1', 'poi-cau-rong', 'poi-2']);
  assert.deepEqual(Array.from(added.savedPlaces), ['poi-1', 'poi-cau-rong', 'poi-2']);

  const removed = computeToggledTripPlaces({ ideas: added.ideas }, ['Cầu Rồng'], true, resolvePoiId);
  assert.deepEqual(Array.from(removed.ideas), ['poi-1', 'poi-2']);
  assert.deepEqual(Array.from(removed.savedPlaces), ['poi-1', 'poi-2']);
});

test('extractTripMetadata and applyRemoteTripMetadata preserve ideas (including empty) and pacingLevel on reload', () => {
  const encoded = extractTripMetadata({
    peopleCount: 3,
    ideas: ['poi-hue-1', 'poi-dn-2'],
    pacingLevel: 'Fast',
  });
  const hydrated = applyRemoteTripMetadata(encoded);
  assert.deepEqual(Array.from(hydrated.ideas), ['poi-hue-1', 'poi-dn-2']);
  assert.equal(hydrated.pacingLevel, 'Fast');

  const clearedEncoded = extractTripMetadata({ peopleCount: 3, ideas: [] });
  const clearedHydrated = applyRemoteTripMetadata(clearedEncoded, { ideas: ['stale'] });
  assert.deepEqual(Array.from(clearedHydrated.ideas), []);
});

test('P0.2 wiring keeps ExplorePage, AddToTripModal, and TripItineraryView synchronized via single source', () => {
  const exploreSource = fs.readFileSync(path.resolve('src/pages/ExplorePage.tsx'), 'utf8');
  const modalSource = fs.readFileSync(path.resolve('src/components/planner/AddToTripModal.tsx'), 'utf8');
  const itineraryViewSource = fs.readFileSync(path.resolve('src/components/planner/TripItineraryView.tsx'), 'utf8');

  assert.equal(exploreSource.includes('saveTripWorkspace'), false, 'ExplorePage must not write ideas to /trip-workspaces');
  assert.ok(exploreSource.includes('persistPlannerTripMetadata(nextTrip, { previousTripOverride: previousTrip })'), 'commitTripPlaces must persist via PG metadata endpoint');
  assert.ok(exploreSource.includes('onPlanChange={handlePlannerPlanChange}'), 'ExplorePage must keep Copilot drawer plan synced with Timeline changes');
  assert.ok(exploreSource.includes('onUpdateTrip={(updatedTrip) => handlePlannerTripUpdate(updatedTrip)}'), 'Planner updates must route through unified persistence handler');
  assert.ok(exploreSource.includes('const { transportPlan: _nextTransport, ...nextPgMetadata } = nextMetadata;'), 'PG metadata sync must ignore SQLite-owned transportPlan');
  assert.ok(modalSource.includes('getTripIdeaIds(trip)'), 'AddToTripModal must read canonical getTripIdeaIds');
  assert.ok(itineraryViewSource.includes('...(snapshot.metadata || {}),'), 'saveSnapshot must merge snapshot.metadata with latestTripRef');
  assert.ok(itineraryViewSource.includes('onPlanChange?.(plan)'), 'TripItineraryView must emit plan updates to parent');
});
