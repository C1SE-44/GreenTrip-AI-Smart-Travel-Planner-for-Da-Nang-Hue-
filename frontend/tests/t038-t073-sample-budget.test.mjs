import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadTsModule(relativePath, stubs = {}) {
  const fullPath = path.join(frontendRoot, relativePath);
  const source = readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  }).outputText;

  const module = { exports: {} };
  const customRequire = (specifier) => {
    if (Object.prototype.hasOwnProperty.call(stubs, specifier)) {
      return stubs[specifier];
    }
    throw new Error(`Unexpected import "${specifier}" while loading ${relativePath}`);
  };
  const fn = vm.runInThisContext(
    `(function (exports, require, module, __filename, __dirname) { ${transpiled}\n})`,
    { filename: fullPath },
  );
  fn(module.exports, customRequire, module, fullPath, path.dirname(fullPath));
  return module.exports;
}

const samplePoiValidation = loadTsModule('src/utils/samplePoiValidation.ts');
const tripBudget = loadTsModule('src/utils/tripBudget.ts');
const tripDates = loadTsModule('src/utils/tripDates.ts');
const saveLandingSample = loadTsModule('src/services/saveLandingSample.ts', {
  '@/utils/tripDates': tripDates,
  '@/utils/tripBudget': tripBudget,
  '@/utils/samplePoiValidation': samplePoiValidation,
  '@/services/auth': { getAccessToken: () => 'tok-test' },
  '@/services/itineraryService': {
    saveTripItineraryWithStatus: async () => ({ syncStatus: 'synced' }),
    stopFromPoi: (poi) => ({
      poi_id: poi.id,
      name: poi.name,
      city: poi.city,
      category: poi.category,
      lat: poi.lat,
      lng: poi.lng,
    }),
  },
  '@/utils/accountTrips': {
    extractTripMetadata: (trip) => ({ total_budget: trip.totalBudget ?? null }),
  },
});

const FIXED_NOW = new Date('2026-06-01T02:00:00.000Z');
const FUTURE_START = '2026-06-05';

function makePlace(id, name, isActive) {
  return {
    id,
    name,
    city: 'Đà Nẵng',
    category: 'Văn hóa',
    shortDesc: name,
    fullDesc: name,
    address: 'Đà Nẵng',
    photos: [{ src: '/img.webp', alt: name }],
    poi: {
      id,
      name,
      city: 'Đà Nẵng',
      category: 'di-tich',
      lat: 16.06,
      lng: 108.22,
      ...(isActive === undefined ? {} : { is_active: isActive }),
    },
    suggestedWindow: '08:00 - 17:00',
    greenScore: 80,
    rating: 4.5,
    reviews: 10,
  };
}

// ============================================================================
// T038 — SAMPLE POI ACTIVE STATUS
// ============================================================================

test('T038: valid sample POIs pass verification against a complete authoritative catalog', () => {
  const status = samplePoiValidation.detectCatalogStatus({
    pagination: { total: 2, total_pages: 1, has_next: false },
    loadedCount: 2,
    hasActiveFilters: false,
    hasError: false,
  });
  assert.equal(status, 'complete');

  const assessment = samplePoiValidation.assessSamplePoiAvailability(
    [
      { id: 'poi-1', name: 'Chợ Cồn', role: 'stop' },
      { id: 'stay-1', name: 'Seahorse Hotel', role: 'stay' },
    ],
    {
      status,
      activeIds: ['poi-1', 'stay-1'],
      inactiveIds: [],
    },
  );
  assert.equal(assessment.verificationStatus, 'verified');
  assert.equal(assessment.canSave, true);
  assert.equal(assessment.warning, null);
  assert.deepEqual(assessment.issues, []);
});

test('T038: inactive POI is blocked and warned without inventing a replacement', () => {
  const assessment = samplePoiValidation.assessSamplePoiAvailability(
    [
      { id: 'poi-1', name: 'Chợ Cồn', role: 'stop' },
      { id: 'poi-disabled', name: 'Bảo tàng Chăm', role: 'stop', isActive: false },
    ],
    {
      status: 'complete',
      activeIds: ['poi-1'],
      inactiveIds: ['poi-disabled'],
    },
  );
  assert.equal(assessment.verificationStatus, 'has_unavailable_pois');
  assert.equal(assessment.canSave, false);
  assert.deepEqual(assessment.inactivePoiIds, ['poi-disabled']);
  assert.deepEqual(assessment.missingPoiIds, []);
  assert.match(assessment.warning, /Bảo tàng Chăm/);
});

test('T038: missing POI from a complete authoritative catalog is flagged and blocks save', () => {
  const assessment = samplePoiValidation.assessSamplePoiAvailability(
    [
      { id: 'poi-1', name: 'Chợ Cồn', role: 'stop' },
      { id: 'poi-deleted-by-admin', name: 'Cầu Rồng', role: 'stop' },
    ],
    {
      status: 'complete',
      activeIds: ['poi-1'],
      inactiveIds: [],
    },
  );
  assert.equal(assessment.verificationStatus, 'has_unavailable_pois');
  assert.equal(assessment.canSave, false);
  assert.deepEqual(assessment.missingPoiIds, ['poi-deleted-by-admin']);
  assert.match(assessment.warning, /Cầu Rồng/);
});

test('T038: incomplete paginated catalog is NOT treated as complete and does not falsely block valid samples', () => {
  const paginatedStatus = samplePoiValidation.detectCatalogStatus({
    pagination: { total: 250, total_pages: 3, has_next: true },
    loadedCount: 100,
  });
  assert.equal(paginatedStatus, 'incomplete');

  const filteredStatus = samplePoiValidation.detectCatalogStatus({
    pagination: { total: 20, total_pages: 1, has_next: false },
    loadedCount: 20,
    hasActiveFilters: true,
  });
  assert.equal(filteredStatus, 'incomplete');

  const assessment = samplePoiValidation.assessSamplePoiAvailability(
    [{ id: 'poi-on-page-2', name: 'Đại Nội Huế', role: 'stop' }],
    { status: paginatedStatus, activeIds: ['poi-on-page-1'] },
  );
  assert.equal(assessment.verificationStatus, 'unverified');
  assert.equal(assessment.canSave, true);
  assert.deepEqual(assessment.missingPoiIds, []);
  assert.match(assessment.warning, /tải một phần|đang lọc/);
});

test('T038: unavailable API distinguishes unknown status from missing/inactive POIs', () => {
  const apiErrorStatus = samplePoiValidation.detectCatalogStatus({
    pagination: null,
    loadedCount: 0,
    hasError: true,
  });
  assert.equal(apiErrorStatus, 'unavailable');

  const assessment = samplePoiValidation.assessSamplePoiAvailability(
    [{ id: 'poi-1', name: 'Chợ Cồn', role: 'stop' }],
    { status: apiErrorStatus, activeIds: [] },
  );
  assert.equal(assessment.verificationStatus, 'unverified');
  assert.equal(assessment.canSave, true);
  assert.deepEqual(assessment.missingPoiIds, []);
  assert.match(assessment.warning, /chưa sẵn sàng/);
});

test('T038: sampleTripPayload rejects disabled or missing POIs against complete catalog while preserving valid saves', () => {
  const p1 = makePlace('poi-1', 'Chợ Cồn');
  const pDisabled = makePlace('poi-2', 'Điểm đã tắt', false);

  assert.throws(
    () =>
      saveLandingSample.sampleTripPayload(
        {
          destination: 'danang',
          days: 2,
          places: [p1, pDisabled],
          plan: [{ dayNumber: 1, title: 'Ngày 1', stops: [{ placeId: 'poi-1' }, { placeId: 'poi-2' }] }],
        },
        'trip-disabled',
        FIXED_NOW,
      ),
    /Điểm đã tắt/,
  );

  const pActive2 = makePlace('poi-2', 'Cầu Rồng');
  assert.throws(
    () =>
      saveLandingSample.sampleTripPayload(
        {
          destination: 'danang',
          days: 2,
          places: [p1, pActive2],
          plan: [{ dayNumber: 1, title: 'Ngày 1', stops: [{ placeId: 'poi-1' }, { placeId: 'poi-2' }] }],
          activeCatalog: { status: 'complete', activeIds: ['poi-1'] },
        },
        'trip-missing',
        FIXED_NOW,
      ),
    /Cầu Rồng/,
  );

  const valid = saveLandingSample.sampleTripPayload(
    {
      destination: 'danang',
      days: 2,
      places: [p1, pActive2],
      plan: [{ dayNumber: 1, title: 'Ngày 1', stops: [{ placeId: 'poi-1' }, { placeId: 'poi-2' }] }],
      activeCatalog: { status: 'complete', activeIds: ['poi-1', 'poi-2'] },
    },
    'trip-valid',
    FIXED_NOW,
  );
  assert.equal(valid.trip.id, 'trip-valid');
  assert.deepEqual(valid.trip.ideas, ['poi-1', 'poi-2']);
});

test('T038: tripPackages, TripPackagesSection, and ExplorePage wire authoritative catalog status without removing T079 save checks', () => {
  const tripPackagesSrc = readFileSync(path.join(frontendRoot, 'src/components/home/tripPackages.ts'), 'utf8');
  const sectionSrc = readFileSync(path.join(frontendRoot, 'src/components/home/TripPackagesSection.tsx'), 'utf8');
  const exploreSrc = readFileSync(path.join(frontendRoot, 'src/pages/ExplorePage.tsx'), 'utf8');
  const saveSrc = readFileSync(path.join(frontendRoot, 'src/services/saveLandingSample.ts'), 'utf8');

  assert.match(tripPackagesSrc, /assessSamplePoiAvailability/);
  assert.match(sectionSrc, /disabled=\{!tripPackage\.availability\.canSave\}/);
  assert.match(exploreSrc, /poisCatalogStatus=/);
  assert.match(saveSrc, /result\.syncStatus !== 'synced'/);
});

// ============================================================================
// T073 — BUDGET CONTRACT CONSISTENCY
// ============================================================================

test('T073: minimumTripBudgetVnd matches backend contract (200,000 VND * days * travelers)', () => {
  assert.equal(tripBudget.MIN_TRIP_BUDGET_PER_PERSON_DAY_VND, 200_000);
  assert.equal(tripBudget.MAX_TRIP_BUDGET_VND, 1_000_000_000);
  assert.equal(tripBudget.minimumTripBudgetVnd(3, 2), 1_200_000);
  assert.equal(tripBudget.minimumTripBudgetVnd(1, 1), 200_000);
  assert.equal(tripBudget.minimumTripBudgetVnd(0, 2), null);
  assert.equal(tripBudget.minimumTripBudgetVnd(3, 0), null);
});

test('T073: calculateTripBudget rejects zero, negative, below minimum, and above maximum consistently for TOTAL_GROUP and PER_PERSON', () => {
  // Zero & negative
  assert.match(tripBudget.calculateTripBudget('0', 'TOTAL_GROUP', 2, 0, { daysCount: 3 }).error, /lớn hơn 0/);
  assert.match(tripBudget.calculateTripBudget('-500000', 'TOTAL_GROUP', 2, 0, { daysCount: 3 }).error, /lớn hơn 0/);
  assert.match(tripBudget.calculateTripBudget('-1', 'PER_PERSON', 2, 0, { daysCount: 3 }).error, /lớn hơn 0/);

  // Below minimum: 2 travelers * 3 days = 1,200,000 VND
  const belowGroup = tripBudget.calculateTripBudget('1199999', 'TOTAL_GROUP', 2, 0, { daysCount: 3 });
  assert.equal(belowGroup.inputAmount, 1_199_999); // never silently mutated
  assert.equal(belowGroup.totalBudget, null);
  assert.match(belowGroup.error, /1\.200\.000 VND/);

  const belowPerPerson = tripBudget.calculateTripBudget('599999', 'PER_PERSON', 2, 0, { daysCount: 3 });
  assert.equal(belowPerPerson.inputAmount, 599_999);
  assert.equal(belowPerPerson.totalBudget, null);
  assert.match(belowPerPerson.error, /1\.200\.000 VND/);

  // Exactly minimum
  const exactGroup = tripBudget.calculateTripBudget('1.200.000', 'TOTAL_GROUP', 2, 0, { daysCount: 3 });
  assert.equal(exactGroup.error, null);
  assert.equal(exactGroup.totalBudget, 1_200_000);

  const exactPerPerson = tripBudget.calculateTripBudget('600.000', 'PER_PERSON', 2, 0, { daysCount: 3 });
  assert.equal(exactPerPerson.error, null);
  assert.equal(exactPerPerson.totalBudget, 1_200_000);

  // Maximum (1,000,000,000 VND)
  const maxGroup = tripBudget.calculateTripBudget('1000000000', 'TOTAL_GROUP', 2, 0, { daysCount: 3 });
  assert.equal(maxGroup.error, null);
  assert.equal(maxGroup.totalBudget, 1_000_000_000);

  const maxPerPerson = tripBudget.calculateTripBudget('500000000', 'PER_PERSON', 2, 0, { daysCount: 3 });
  assert.equal(maxPerPerson.error, null);
  assert.equal(maxPerPerson.totalBudget, 1_000_000_000);

  // Above maximum
  const aboveGroup = tripBudget.calculateTripBudget('1000000001', 'TOTAL_GROUP', 2, 0, { daysCount: 3 });
  assert.equal(aboveGroup.totalBudget, null);
  assert.match(aboveGroup.error, /1\.000\.000\.000 VND/);

  const abovePerPerson = tripBudget.calculateTripBudget('500000001', 'PER_PERSON', 2, 0, { daysCount: 3 });
  assert.equal(abovePerPerson.totalBudget, null);
  assert.match(abovePerPerson.error, /1\.000\.000\.000 VND/);

  // Huge unsafe integer
  const huge = tripBudget.calculateTripBudget('999999999999999999999', 'TOTAL_GROUP', 2, 0, { daysCount: 3 });
  assert.equal(huge.totalBudget, null);
  assert.ok(huge.error);
});

test('T073: calculateTripBudget supports omitted optional budget when allowOptional is true and formats VND safely', () => {
  const omitted = tripBudget.calculateTripBudget('', 'TOTAL_GROUP', 2, 0, { daysCount: 3, allowOptional: true });
  assert.equal(omitted.error, null);
  assert.equal(omitted.inputAmount, null);
  assert.equal(omitted.totalBudget, null);

  assert.equal(tripBudget.formatVndAmount(1_200_000), '1.200.000');
  assert.equal(tripBudget.formatVndAmount(Number.NaN), '0');
  assert.equal(tripBudget.formatVndAmount(Number.POSITIVE_INFINITY), '0');
});

test('T073: saveLandingSample validateSampleDetails aligns with backend budget contract and preserves optional budget', () => {
  // Omitted optional budget -> valid
  assert.doesNotThrow(() =>
    saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2 }, FIXED_NOW, 3),
  );

  // Zero & negative -> rejected
  assert.throws(
    () => saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: 0 }, FIXED_NOW, 3),
    /lớn hơn 0/,
  );
  assert.throws(
    () => saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: -100_000 }, FIXED_NOW, 3),
    /lớn hơn 0/,
  );

  // Below minimum (2 * 3 * 200,000 = 1,200,000) -> rejected
  assert.throws(
    () => saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: 1_199_999 }, FIXED_NOW, 3),
    /1\.200\.000 VND/,
  );

  // Exactly minimum -> valid
  assert.doesNotThrow(() =>
    saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: 1_200_000 }, FIXED_NOW, 3),
  );

  // Maximum (1,000,000,000) -> valid
  assert.doesNotThrow(() =>
    saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: 1_000_000_000 }, FIXED_NOW, 3),
  );

  // Above maximum (1,000,000,001 & old 100B cap) -> rejected
  assert.throws(
    () => saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: 1_000_000_001 }, FIXED_NOW, 3),
    /1\.000\.000\.000 VND/,
  );
  assert.throws(
    () => saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: 100_000_000_000 }, FIXED_NOW, 3),
    /1\.000\.000\.000 VND/,
  );

  // Non-finite -> rejected
  assert.throws(
    () => saveLandingSample.validateSampleDetails({ startDate: FUTURE_START, peopleCount: 2, totalBudget: Number.POSITIVE_INFINITY }, FIXED_NOW, 3),
    /lớn hơn 0/,
  );
});
