import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');

function transpileTs(relPath, deps = {}, globals = {}) {
  const source = readFileSync(new URL(relPath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => deps[name] ?? {},
    ...globals,
  });
  return exports;
}

function loadItineraryService() {
  const tripDates = transpileTs('../src/utils/tripDates.ts');
  return transpileTs(
    '../src/services/itineraryService.ts',
    {
      '@/utils/tripDates': tripDates,
      '@/lib/api': { fetchJson: async () => { throw new Error('no network in unit test'); } },
      '@/utils/accountTrips': {},
    },
    { console, Date, Map, Set, Math, Number, Array, Object, JSON, Promise },
  );
}

function loadSavedCollectionScheduler() {
  const itineraryService = loadItineraryService();
  const tripDates = transpileTs('../src/utils/tripDates.ts');
  return transpileTs(
    '../src/utils/savedCollectionScheduler.ts',
    {
      '@/data/pois': { evaluateLocalAuthentic: () => ({ isLocalAuthentic: false }) },
      '@/services/itineraryService': itineraryService,
      '@/components/planner/tripItineraryUtils': { getPoiVisitDurationMinutes: () => 90 },
      '@/utils/tripDates': tripDates,
    },
    { Date, Map, Set, Math, Number, Array, Object, JSON },
  );
}

// ── T035: Missing coordinates & empty collection ────────────────────────────

test('T035: empty collection produces honest empty state and does not fabricate Da Nang destination', () => {
  const scheduler = loadSavedCollectionScheduler();
  const result = scheduler.buildItineraryFromSavedCollection({
    collectionName: 'Trống',
    savedPois: [],
    allPois: [],
    daysCount: 2,
    startDate: '2026-12-01',
  });

  assert.equal(result.destinationSummary, '');
  assert.equal(result.scheduledSavedPois.length, 0);
  assert.equal(result.missingCoordinatePois.length, 0);
  assert.ok(result.warnings.some((w) => w.includes('chưa có địa điểm hợp lệ')));
  assert.equal(result.itinerary.days.every((d) => d.stops.length === 0), true);
});

test('T035: POIs with missing/NaN coordinates are handled deterministically with explicit warning and no fabricated coords', () => {
  const scheduler = loadSavedCollectionScheduler();
  const validPoi = {
    id: 'dn-valid-1',
    name: 'Cầu Rồng',
    category: 'di-tich',
    city: 'Đà Nẵng',
    lat: 16.0611,
    lng: 108.227,
  };
  const missingCoordA = {
    id: 'dn-missing-a',
    name: 'Quán Chay Ẩn Mình',
    category: 'quan-an',
    city: 'Đà Nẵng',
    lat: Number.NaN,
    lng: Number.NaN,
  };
  const missingCoordB = {
    id: 'dn-missing-b',
    name: 'Bảo tàng Nhỏ',
    category: 'di-tich',
    city: 'Đà Nẵng',
    lat: Number.NaN,
    lng: Number.NaN,
  };

  const result = scheduler.buildItineraryFromSavedCollection({
    collectionName: 'Đà Nẵng test',
    savedPois: [missingCoordA, validPoi, missingCoordB],
    allPois: [],
    daysCount: 1,
    pacing: 'Balanced',
  });

  assert.equal(result.destinationSummary, 'Đà Nẵng');
  assert.equal(result.scheduledSavedPois.length, 3);
  assert.deepEqual(
    JSON.parse(JSON.stringify(result.missingCoordinatePois.map((p) => p.id))),
    ['dn-missing-a', 'dn-missing-b'],
  );
  assert.ok(result.warnings.some((w) => w.includes('thiếu tọa độ bản đồ') && w.includes('Quán Chay Ẩn Mình')));

  const scheduledStops = result.itinerary.days[0].stops;
  // Valid coord POI placed first, then missing-coord POIs deterministically by name
  assert.equal(scheduledStops[0].poi_id, 'dn-valid-1');
  assert.deepEqual(
    JSON.parse(JSON.stringify(scheduledStops.slice(1).map((s) => s.poi_id))),
    ['dn-missing-b', 'dn-missing-a'],
  );
  // Missing-coord stops must NOT have fabricated coordinates
  for (const s of scheduledStops.slice(1)) {
    assert.equal(s.latitude, null);
    assert.equal(s.longitude, null);
  }
});

test('T035: BuildTripFromCollectionModal renders missingCoordinatePois warning banner', () => {
  const modalSrc = readFileSync(
    new URL('../src/components/saved/BuildTripFromCollectionModal.tsx', import.meta.url),
    'utf8',
  );
  assert.match(modalSrc, /builtPreview\.missingCoordinatePois\.length > 0/);
  assert.match(modalSrc, /builtPreview\.warnings\.map/);
});

// ── T056: optimizeDayRouteOrder anchor preservation ─────────────────────────

test('T056: optimizeDayRouteOrder preserves anchor first stop, reduces zig-zag, and keeps rest & stop IDs', () => {
  const mod = loadItineraryService();
  const makeStop = (id, title, lat, lng, start, end, stopType = 'poi') => ({
    stop_id: id,
    poi_id: stopType === 'rest' ? null : id,
    title,
    city: 'Đà Nẵng',
    address: null,
    category: stopType === 'rest' ? null : 'di-tich',
    stop_type: stopType,
    source: 'manual',
    sequence: 0,
    duration_minutes: 90,
    start_time: start,
    end_time: end,
    comment: null,
    latitude: lat,
    longitude: lng,
  });

  const zigZagDay = {
    day_id: 'd1',
    day_number: 1,
    date: '2026-11-16',
    title: 'Ngày 1',
    stops: [
      makeStop('cau-rong', 'Cầu Rồng', 16.0611, 108.227, '08:00', '09:30'),
      makeStop('ngu-hanh-son', 'Ngũ Hành Sơn', 16.0044, 108.2635, '09:45', '11:15'),
      makeStop('rest-1', 'Nghỉ trưa', null, null, '12:00', '13:30', 'rest'),
      makeStop('cho-han', 'Chợ Hàn', 16.0678, 108.2208, '13:45', '15:15'),
      makeStop('my-khe', 'Biển Mỹ Khê', 16.0592, 108.2435, '15:30', '17:00'),
    ],
  };

  const result = mod.optimizeDayRouteOrder(zigZagDay);
  assert.equal(result.reordered, true);
  assert.ok(result.afterKm < result.beforeKm);
  assert.ok(result.savedKm > 3);

  const orderedPlaceIds = result.day.stops
    .filter((s) => s.stop_type !== 'rest')
    .map((s) => s.stop_id);
  assert.equal(orderedPlaceIds[0], 'cau-rong', 'Anchor first stop must remain first');
  assert.equal(orderedPlaceIds[orderedPlaceIds.length - 1], 'ngu-hanh-son');
  assert.ok(result.day.stops.some((s) => s.stop_id === 'rest-1' && s.stop_type === 'rest'));

  // Re-running on already optimized day is idempotent
  const second = mod.optimizeDayRouteOrder(result.day);
  assert.equal(second.reordered, false);
  assert.equal(second.savedKm, 0);
});

// ── T074: Feasibility gate in TripOverviewView ──────────────────────────────

test('T074: TripOverviewView wires requestScheduleEntry (manual & assistant), FeasibilitySummary, and FeasibilityWarningDialog', () => {
  const overview = readFileSync(
    new URL('../src/components/planner/TripOverviewView.tsx', import.meta.url),
    'utf8',
  );
  assert.ok(overview.includes("requestScheduleEntry('assistant')"));
  assert.ok(overview.includes("requestScheduleEntry('manual')"));
  assert.ok(overview.includes('<FeasibilitySummary result={itineraryFeasibilityResult} />'));
  assert.ok(overview.includes('<FeasibilityWarningDialog'));
  assert.ok(overview.includes('evaluateTripFeasibility'));
  assert.ok(overview.includes('requiresFeasibilityConfirmation'));
  // T080 guard preserved alongside T074
  assert.ok(overview.includes('await applyCopilotProposalSafely'));
});
