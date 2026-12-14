import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function load(path, dependencies = {}, globals = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: (name) => dependencies[name],
    Intl,
    Date,
    console,
    atob: globalThis.atob,
    ...globals,
  });
  return exports;
}

const dates = load('../src/utils/tripDates.ts');
const transport = load('../src/services/transport.ts', {
  '@/lib/api': { fetchJson: async () => { throw new Error('Network not used'); } },
});
const accountTrips = load('../src/utils/accountTrips.ts', {
  '@/services/transport': transport,
});
const tripBudget = load('../src/utils/tripBudget.ts');
const itineraryService = load('../src/services/itineraryService.ts', {
  '@/lib/api': { fetchJson: async () => { throw new Error('Network not used'); } },
  '@/utils/tripDates': dates,
  '@/utils/accountTrips': accountTrips,
  '@/utils/tripBudget': tripBudget,
  './transport': transport,
  './accommodations': {},
});

test('canonicalIsoDate strictly validates calendar ISO dates and rejects legacy or invalid dates', () => {
  assert.equal(dates.isValidIsoDate('2027-02-29'), false);
  assert.equal(dates.isValidIsoDate('2028-02-29'), true);
  assert.equal(dates.canonicalIsoDate('2028-02-29'), '2028-02-29');
  assert.equal(dates.canonicalIsoDate('2027-02-29'), null);
  assert.equal(dates.canonicalIsoDate('Ngày 15 – 17 tháng 12'), null);
  assert.equal(dates.canonicalIsoDate('4 ngày • Tháng 12'), null);
});

test('calendarDaysInclusive counts DST-free calendar days including single day and cross-year', () => {
  assert.equal(
    dates.calendarDaysInclusive(new Date(2026, 11, 31), new Date(2026, 11, 31)),
    1,
  );
  assert.equal(
    dates.calendarDaysInclusive(new Date(2026, 11, 31), new Date(2027, 0, 2)),
    3,
  );
  assert.equal(
    dates.calendarDaysInclusive(new Date(2028, 1, 28), new Date(2028, 2, 1)),
    3,
  );
  assert.equal(
    dates.calendarDaysInclusive(new Date(2026, 5, 10), new Date(2026, 5, 9)),
    0,
  );
});

test('tripWhenLabel distinguishes unset, dates (including cross-year), YYYY-MM flex, and read-only legacy', () => {
  assert.equal(dates.tripWhenLabel({ hasExplicitWhen: false, daysCount: 3 }), 'Chưa chọn ngày');
  assert.equal(
    dates.tripWhenLabel({ dateMode: 'dates', startDate: '2026-12-31', daysCount: 3, hasExplicitWhen: true }),
    '31/12/2026 – 2/1/2027',
  );
  assert.equal(
    dates.tripWhenLabel({
      dateMode: 'flex',
      startDate: undefined,
      daysCount: 4,
      flexibleDays: 4,
      flexibleMonth: '2027-01',
      hasExplicitWhen: true,
    }),
    '4 ngày • Tháng 1, 2027',
  );
  // Legacy text displays read-only without forcing an ISO persistence write
  assert.equal(
    dates.tripWhenLabel({ startDate: 'Ngày 15 – 17 tháng 12', daysCount: 3 }),
    '15/12 – 17/12',
  );
});

test('legacy date without year never writes inferred ISO date through itineraryService', () => {
  const legacyTrip = {
    id: 'trip_legacy_1',
    title: 'Chuyến đi Đà Nẵng',
    destination: 'Đà Nẵng',
    startDate: 'Ngày 15 – 17 tháng 12',
    daysCount: 3,
    peopleCount: 2,
    createdAt: '',
  };
  const empty = itineraryService.createEmptyItinerary(legacyTrip);
  assert.equal(empty.start_date, null);
  assert.ok(empty.days.every((d) => d.date === null));

  const aligned = itineraryService.alignItineraryToTrip(empty, legacyTrip);
  assert.equal(aligned.itinerary.start_date, null);
  assert.ok(aligned.itinerary.days.every((d) => d.date === null));
});

test('extractTripMetadata and applyRemoteTripMetadata round-trip date metadata without duplicating daysCount', () => {
  const trip = {
    id: 'trip_flex_1',
    title: 'Chuyến đi Huế',
    destination: 'Huế',
    daysCount: 5,
    peopleCount: 2,
    dateMode: 'flex',
    flexibleDays: 5,
    flexibleMonth: '2027-01',
    hasExplicitWhen: true,
    createdAt: '',
  };
  const meta = accountTrips.extractTripMetadata(trip);
  assert.equal('daysCount' in meta, false);
  assert.equal(meta.dateMode, 'flex');
  assert.equal(meta.flexibleDays, 5);
  assert.equal(meta.flexibleMonth, '2027-01');
  assert.equal(meta.hasExplicitWhen, true);

  const hydrated = accountTrips.applyRemoteTripMetadata(meta, { id: 'trip_flex_1' });
  assert.equal(hydrated.dateMode, 'flex');
  assert.equal(hydrated.flexibleDays, 5);
  assert.equal(hydrated.flexibleMonth, '2027-01');
  assert.equal(hydrated.hasExplicitWhen, true);
});

test('alignItineraryToTrip handles Flex->Dates cross-year (D-25/D-28), 3->5 growth (D-26), and occupied shorten guard (D-27)', () => {
  const flexTrip = {
    id: 'trip_align_1',
    title: 'Đà Nẵng - Huế',
    destination: 'Đà Nẵng & Huế',
    daysCount: 3,
    peopleCount: 2,
    dateMode: 'flex',
    flexibleDays: 3,
    hasExplicitWhen: true,
    createdAt: '',
  };
  const flexPlan = itineraryService.createEmptyItinerary(flexTrip);
  flexPlan.days[0].stops.push({ id: 's1', title: 'Cầu Rồng', poi_id: 'p1', stop_type: 'poi' });
  assert.equal(flexPlan.start_date, null);
  assert.deepEqual(JSON.parse(JSON.stringify(flexPlan.days.map((d) => d.date))), [null, null, null]);

  // D-25 + D-28: Flex -> Dates (2026-12-31 .. 2027-01-02)
  const crossYearTrip = { ...flexTrip, dateMode: 'dates', startDate: '2026-12-31', daysCount: 3 };
  const alignedCross = itineraryService.alignItineraryToTrip(flexPlan, crossYearTrip);
  assert.equal(alignedCross.itinerary.start_date, '2026-12-31');
  assert.deepEqual(
    JSON.parse(JSON.stringify(alignedCross.itinerary.days.map((d) => d.date))),
    ['2026-12-31', '2027-01-01', '2027-01-02'],
  );
  assert.equal(alignedCross.itinerary.days[0].stops.length, 1);

  // D-26: Growing 3 -> 5 creates 2 additional empty days with consecutive dates
  const grownTrip = { ...crossYearTrip, daysCount: 5 };
  const alignedGrown = itineraryService.alignItineraryToTrip(alignedCross.itinerary, grownTrip);
  assert.equal(alignedGrown.itinerary.days.length, 5);
  assert.deepEqual(
    JSON.parse(JSON.stringify(alignedGrown.itinerary.days.map((d) => d.date))),
    ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'],
  );
  assert.equal(alignedGrown.itinerary.days[3].stops.length, 0);
  assert.equal(alignedGrown.itinerary.days[4].stops.length, 0);

  // D-27: Shortening 5 -> 3 when Day 5 has a stop preserves the occupied day rather than dropping stops
  const occupiedGrown = {
    ...alignedGrown.itinerary,
    days: alignedGrown.itinerary.days.map((d, idx) =>
      idx === 4 ? { ...d, stops: [{ id: 's5', title: 'Bà Nà Hills', poi_id: 'p5', stop_type: 'poi' }] } : d,
    ),
  };
  const shortened = itineraryService.alignItineraryToTrip(occupiedGrown, { ...grownTrip, daysCount: 3 });
  assert.equal(shortened.itinerary.days.length, 5);
  assert.equal(shortened.itinerary.days[4].stops.length, 1);
});

test('Guest localStorage draft preserves PR 1 dateMode, cross-year dates, and Flex transition without network', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  const guestCrossYear = {
    id: 'guest_trip_1',
    title: 'Guest Cross-Year',
    destination: 'Đà Nẵng',
    dates: '31/12/2026 – 2/1/2027',
    startDate: '2026-12-31',
    daysCount: 3,
    dateMode: 'dates',
    hasExplicitWhen: true,
    peopleCount: 2,
    createdAt: '2026-12-13T00:00:00Z',
  };
  assert.equal(accountTrips.saveGuestTrips(storage, [guestCrossYear]), true);
  assert.equal(accountTrips.loadGuestTrips(storage)[0].startDate, '2026-12-31');

  const guestFlex = {
    ...guestCrossYear,
    startDate: undefined,
    dates: '4 ngày • Tháng 1, 2027',
    dateMode: 'flex',
    daysCount: 4,
    flexibleDays: 4,
    flexibleMonth: '2027-01',
  };
  assert.equal(accountTrips.saveGuestTrips(storage, [guestFlex]), true);
  const loaded = accountTrips.loadGuestTrips(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].startDate, undefined);
  assert.equal(loaded[0].dateMode, 'flex');
  assert.equal(loaded[0].flexibleMonth, '2027-01');
  assert.equal(dates.tripWhenLabel(loaded[0]), '4 ngày • Tháng 1, 2027');
});
