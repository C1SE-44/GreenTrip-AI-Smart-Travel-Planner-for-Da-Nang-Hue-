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

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

const tripOverviewConstants = load('../src/components/planner/tripOverviewConstants.ts');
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

test('parseOptionalTripTotalBudget validates integer VND range and distinguishes 0 from empty clear', () => {
  assert.deepEqual(plain(tripOverviewConstants.parseOptionalTripTotalBudget('')), { value: null, error: null });
  assert.deepEqual(plain(tripOverviewConstants.parseOptionalTripTotalBudget('   ')), { value: null, error: null });
  assert.deepEqual(plain(tripOverviewConstants.parseOptionalTripTotalBudget('0')), { value: 0, error: null });
  assert.deepEqual(plain(tripOverviewConstants.parseOptionalTripTotalBudget('1')), { value: 1, error: null });
  assert.deepEqual(plain(tripOverviewConstants.parseOptionalTripTotalBudget('5000000')), { value: 5_000_000, error: null });
  assert.deepEqual(plain(tripOverviewConstants.parseOptionalTripTotalBudget('999999999')), { value: 999_999_999, error: null });
  assert.deepEqual(plain(tripOverviewConstants.parseOptionalTripTotalBudget('1000000000')), { value: 1_000_000_000, error: null });

  const minusOne = tripOverviewConstants.parseOptionalTripTotalBudget('-1');
  assert.equal(minusOne.value, null);
  assert.ok(minusOne.error);

  const negative = tripOverviewConstants.parseOptionalTripTotalBudget('-100');
  assert.equal(negative.value, null);
  assert.ok(negative.error);

  const decimal = tripOverviewConstants.parseOptionalTripTotalBudget('123.9');
  assert.equal(decimal.value, null);
  assert.ok(decimal.error);

  const nonNumeric = tripOverviewConstants.parseOptionalTripTotalBudget('500k');
  assert.equal(nonNumeric.value, null);
  assert.ok(nonNumeric.error);

  const exceeding = tripOverviewConstants.parseOptionalTripTotalBudget('1000000001');
  assert.equal(exceeding.value, null);
  assert.ok(exceeding.error);
});

test('categoryBudgets normalization and semantic budgetTier mapping remain deterministic without losing sibling tabs', () => {
  const normalized = tripOverviewConstants.normalizeCategoryBudgets(
    { dining: '$$', lodging: 'invalid', activities: '$$$' },
  );
  assert.deepEqual(plain(normalized), { dining: '$$', lodging: 'any', activities: '$$$' });

  const hydrated = tripOverviewConstants.normalizeCategoryBudgets(
    undefined,
    'dining:$;lodging:$$;activities:$$$',
  );
  assert.deepEqual(plain(hydrated), { dining: '$', lodging: '$$', activities: '$$$' });

  const updatedDiningOnly = tripOverviewConstants.normalizeCategoryBudgets({
    ...hydrated,
    dining: '$$$',
  });
  assert.equal(
    tripOverviewConstants.formatCategoryBudgetsTier(updatedDiningOnly),
    'dining:$$$;lodging:$$;activities:$$$',
  );

  assert.equal(
    tripOverviewConstants.resolveSemanticBudgetTier({ dining: 'any', lodging: 'any', activities: 'any' }),
    undefined,
  );
  assert.equal(
    tripOverviewConstants.resolveSemanticBudgetTier({ dining: 'any', lodging: 'any', activities: 'any' }, 'standard'),
    'standard',
  );
  assert.equal(
    tripOverviewConstants.resolveSemanticBudgetTier({ dining: '$', lodging: '$', activities: 'any' }),
    'budget',
  );
  assert.equal(
    tripOverviewConstants.resolveSemanticBudgetTier({ dining: '$$', lodging: '$', activities: '$$' }),
    'budget',
  );
  assert.equal(
    tripOverviewConstants.resolveSemanticBudgetTier({ dining: '$$', lodging: 'any', activities: '$$' }),
    'standard',
  );
  assert.equal(
    tripOverviewConstants.resolveSemanticBudgetTier({ dining: '$$$', lodging: '$$', activities: 'any' }),
    'luxury',
  );
});

test('extractTripMetadata and applyRemoteTripMetadata preserve 0, handle explicit null clear, and keep PER_PERSON semantics', () => {
  const zeroTrip = {
    id: 'trip-zero',
    title: 'Đà Nẵng 0đ',
    destination: 'Đà Nẵng',
    dates: '2026-08-01',
    startDate: '2026-08-01',
    daysCount: 2,
    peopleCount: 2,
    totalBudget: 0,
    budgetInputAmount: 0,
    budgetScope: 'TOTAL_GROUP',
    categoryBudgets: { dining: '$', lodging: '$$', activities: 'any' },
    budgetTier: 'dining:$;lodging:$$;activities:any',
  };

  const zeroMeta = accountTrips.extractTripMetadata(zeroTrip);
  assert.equal(zeroMeta.totalBudget, 0);
  assert.equal(zeroMeta.budgetInputAmount, 0);
  assert.equal(zeroMeta.budgetScope, 'TOTAL_GROUP');
  assert.deepEqual(plain(zeroMeta.categoryBudgets), { dining: '$', lodging: '$$', activities: 'any' });
  assert.equal(zeroMeta.budgetTier, 'dining:$;lodging:$$;activities:any');

  const hydratedZero = accountTrips.applyRemoteTripMetadata(
    zeroMeta,
    { ...zeroTrip, totalBudget: undefined, budgetInputAmount: undefined },
  );
  assert.equal(hydratedZero.totalBudget, 0);
  assert.equal(hydratedZero.budgetInputAmount, 0);
  assert.deepEqual(plain(hydratedZero.categoryBudgets), { dining: '$', lodging: '$$', activities: 'any' });

  const clearedMeta = accountTrips.extractTripMetadata({
    ...zeroTrip,
    totalBudget: null,
    budgetInputAmount: null,
    budgetScope: null,
  });
  assert.equal(clearedMeta.totalBudget, null);
  assert.equal(clearedMeta.budgetInputAmount, null);
  assert.equal(clearedMeta.budgetScope, null);

  const hydratedCleared = accountTrips.applyRemoteTripMetadata(clearedMeta, zeroTrip);
  assert.equal(hydratedCleared.totalBudget, undefined);
  assert.equal(hydratedCleared.budgetInputAmount, undefined);
  assert.equal(hydratedCleared.budgetScope, undefined);

  const partialMerged = accountTrips.applyRemoteTripMetadata(
    { budgetTier: 'standard' },
    {
      ...zeroTrip,
      totalBudget: 2_500_000,
      budgetInputAmount: 1_250_000,
      budgetScope: 'PER_PERSON',
    },
  );
  assert.equal(partialMerged.totalBudget, 2_500_000);
  assert.equal(partialMerged.budgetInputAmount, 1_250_000);
  assert.equal(partialMerged.budgetScope, 'PER_PERSON');
});

test('computeTripBudgetSummary supports maxBudget = 0 without division-by-zero NaN or Infinity', () => {
  const poiById = new Map([
    ['poi-paid', { id: 'poi-paid', estimatedCost: 150_000 }],
    ['poi-free', { id: 'poi-free', estimatedCost: 0 }],
  ]);

  const zeroEmpty = itineraryService.computeTripBudgetSummary(
    [{ day: 1, title: 'Day 1', stops: [{ poi_id: 'poi-free', stop_type: 'poi' }] }],
    poiById,
    2,
    0,
  );
  assert.deepEqual(plain(zeroEmpty), {
    totalCost: 0,
    maxBudget: 0,
    remaining: 0,
    isOverBudget: false,
    percentUsed: 0,
  });

  const zeroOver = itineraryService.computeTripBudgetSummary(
    [{ day: 1, title: 'Day 1', stops: [{ poi_id: 'poi-paid', stop_type: 'poi' }] }],
    poiById,
    2,
    0,
  );
  assert.deepEqual(plain(zeroOver), {
    totalCost: 300_000,
    maxBudget: 0,
    remaining: -300_000,
    isOverBudget: true,
    percentUsed: 100,
  });

  const clearedBudget = itineraryService.computeTripBudgetSummary(
    [{ day: 1, title: 'Day 1', stops: [{ poi_id: 'poi-paid', stop_type: 'poi' }] }],
    poiById,
    2,
    null,
  );
  assert.deepEqual(plain(clearedBudget), {
    totalCost: 300_000,
    maxBudget: null,
    remaining: null,
    isOverBudget: false,
    percentUsed: 0,
  });
});

test('B-08 & B-09: buildUpdatedTripBudgetFields preserves PER_PERSON scope when editing categories and handles explicit clear vs TOTAL_GROUP edit', () => {
  const perPersonPrevious = {
    totalBudget: 6_000_000,
    budgetInputAmount: 3_000_000,
    budgetScope: 'PER_PERSON',
  };

  // Editing only dining category without changing totalBudgetDraft preserves PER_PERSON & 3M per person
  const partialEdit = tripOverviewConstants.buildUpdatedTripBudgetFields(
    perPersonPrevious,
    { dining: '$$$', lodging: '$$', activities: '$$$' },
    6_000_000,
  );
  assert.deepEqual(plain(partialEdit), {
    categoryBudgets: { dining: '$$$', lodging: '$$', activities: '$$$' },
    budgetTier: 'dining:$$$;lodging:$$;activities:$$$',
    totalBudget: 6_000_000,
    budgetInputAmount: 3_000_000,
    budgetScope: 'PER_PERSON',
  });

  // Explicitly changing totalBudget updates scope to TOTAL_GROUP
  const editedTotal = tripOverviewConstants.buildUpdatedTripBudgetFields(
    perPersonPrevious,
    { dining: '$$$', lodging: '$$', activities: '$$$' },
    4_000_000,
  );
  assert.deepEqual(plain(editedTotal), {
    categoryBudgets: { dining: '$$$', lodging: '$$', activities: '$$$' },
    budgetTier: 'dining:$$$;lodging:$$;activities:$$$',
    totalBudget: 4_000_000,
    budgetInputAmount: 4_000_000,
    budgetScope: 'TOTAL_GROUP',
  });

  // Explicitly clearing existing budget emits nulls for server overwrite
  const cleared = tripOverviewConstants.buildUpdatedTripBudgetFields(
    perPersonPrevious,
    { dining: 'any', lodging: 'any', activities: 'any' },
    null,
  );
  assert.deepEqual(plain(cleared), {
    categoryBudgets: { dining: 'any', lodging: 'any', activities: 'any' },
    budgetTier: 'dining:any;lodging:any;activities:any',
    totalBudget: null,
    budgetInputAmount: null,
    budgetScope: null,
  });
});

test('Guest localStorage draft preserves PR 2 totalBudget=0, PER_PERSON scope, categoryBudgets, and explicit clear', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };
  const guestZero = {
    id: 'guest_budget_1',
    title: 'Guest Budget',
    destination: 'Huế',
    dates: '2 ngày',
    daysCount: 2,
    peopleCount: 2,
    totalBudget: 0,
    budgetInputAmount: 0,
    budgetScope: 'TOTAL_GROUP',
    categoryBudgets: { dining: '$', lodging: '$$$', activities: '$$' },
    budgetTier: 'dining:$;lodging:$$$;activities:$$',
    createdAt: '2026-12-13T00:00:00Z',
  };
  assert.equal(accountTrips.saveGuestTrips(storage, [guestZero]), true);
  const loadedZero = accountTrips.loadGuestTrips(storage);
  assert.equal(loadedZero[0].totalBudget, 0);
  assert.deepEqual(plain(loadedZero[0].categoryBudgets), { dining: '$', lodging: '$$$', activities: '$$' });

  const guestCleared = { ...guestZero, totalBudget: undefined, budgetInputAmount: undefined, budgetScope: undefined };
  assert.equal(accountTrips.saveGuestTrips(storage, [guestCleared]), true);
  const loadedCleared = accountTrips.loadGuestTrips(storage);
  assert.equal(loadedCleared[0].totalBudget, undefined);
  assert.deepEqual(plain(loadedCleared[0].categoryBudgets), { dining: '$', lodging: '$$$', activities: '$$' });
});
