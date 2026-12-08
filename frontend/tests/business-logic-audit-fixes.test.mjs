import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));

async function loadModules() {
  const server = await createServer({
    configFile: false,
    root,
    logLevel: 'silent',
    resolve: {
      alias: {
        '@': path.join(root, 'src'),
      },
    },
    optimizeDeps: { noDiscovery: true },
  });
  const itineraryMod = await server.ssrLoadModule('/src/services/itineraryService.ts');
  const poisMod = await server.ssrLoadModule('/src/data/pois.ts');
  return { itineraryMod, poisMod, close: () => server.close() };
}

function makePoi(overrides = {}) {
  return {
    id: 'poi-default',
    name: 'Điểm mẫu',
    category: 'di-tich',
    city: 'Đà Nẵng',
    lat: 16.06,
    lng: 108.22,
    image: '',
    description: '',
    rating: 4.5,
    visitDuration: '90 phút',
    isGreen: true,
    ...overrides,
  };
}

function makeStop(overrides = {}) {
  return {
    stop_id: 'stop-1',
    poi_id: 'poi-default',
    title: 'Điểm mẫu',
    city: 'Đà Nẵng',
    address: null,
    category: 'di-tich',
    stop_type: 'poi',
    source: 'manual',
    sequence: 0,
    duration_minutes: 90,
    start_time: '09:00',
    end_time: '10:30',
    comment: null,
    latitude: 16.06,
    longitude: 108.22,
    ...overrides,
  };
}

test('1. Tradeoff and nearby swaps never select luu-tru accommodation as daytime stop', async () => {
  const { itineraryMod, close } = await loadModules();
  try {
    const hotspot = makePoi({
      id: 'dn-hotspot',
      name: 'Bà Nà Hills',
      category: 'canh-quan',
      lat: 16.06,
      lng: 108.22,
      estimatedCost: 900_000,
      popularityScore: 4.9,
      ecoScore: 60,
    });
    const localHomestay = makePoi({
      id: 'dn-homestay',
      name: 'Homestay Bản Địa Xanh',
      category: 'luu-tru',
      lat: 16.0601,
      lng: 108.2201,
      estimatedCost: 0,
      popularityScore: 2.5,
      ecoScore: 95,
      isLocalBusiness: true,
      localBusinessType: 'homestay',
    });
    const localWorkshop = makePoi({
      id: 'dn-workshop',
      name: 'Xưởng Gốm Bản Địa',
      category: 'di-tich',
      lat: 16.063,
      lng: 108.215,
      estimatedCost: 40_000,
      popularityScore: 2.8,
      ecoScore: 88,
      isLocalBusiness: true,
      localBusinessType: 'craft_workshop',
    });

    const stop = makeStop({
      stop_id: 's1',
      poi_id: hotspot.id,
      title: hotspot.name,
      category: hotspot.category,
    });
    const day = { day_id: 'd1', day_number: 1, date: '2026-11-16', title: 'Ngày 1', stops: [stop] };

    const onlyHotel = itineraryMod.suggestNearbyAlternativesForStop(
      stop,
      day,
      [hotspot, localHomestay],
      new Set([hotspot.id]),
      3,
      { preferLocalAuthentic: true }
    );
    assert.equal(onlyHotel.length, 0);

    const mixed = [hotspot, localHomestay, localWorkshop];
    const greenRes = itineraryMod.optimizeItineraryWithTradeoff([day], mixed, 'green_local', 'driving', 2);
    const budgetRes = itineraryMod.optimizeItineraryWithTradeoff([day], mixed, 'budget', 'driving', 2);

    assert.equal(greenRes.days[0].stops[0].poi_id, localWorkshop.id);
    assert.equal(budgetRes.days[0].stops[0].poi_id, localWorkshop.id);
  } finally {
    await close();
  }
});

test('2. Indoor and nearby swaps skip closed POIs, enforce max 1 cafe/day, and warn on >10km rain swaps', async () => {
  const { itineraryMod, close } = await loadModules();
  try {
    const outdoorStop = makeStop({
      stop_id: 's-outdoor',
      poi_id: 'eco-hoa-vang',
      title: 'Suối Hoa Hòa Vang',
      category: 'canh-quan',
      latitude: 15.96,
      longitude: 108.02,
      start_time: '09:00',
      end_time: '10:30',
    });
    const existingCafe = makeStop({
      stop_id: 's-cafe',
      poi_id: 'cafe-1',
      title: 'Cà Phê Vườn Xanh',
      category: 'quan-an',
      latitude: 16.06,
      longitude: 108.22,
      start_time: '14:00',
      end_time: '15:00',
    });

    const allPois = [
      makePoi({
        id: 'eco-hoa-vang',
        name: 'Suối Hoa Hòa Vang',
        category: 'canh-quan',
        lat: 15.96,
        lng: 108.02,
      }),
      makePoi({
        id: 'cafe-1',
        name: 'Cà Phê Vườn Xanh',
        category: 'quan-an',
        sub_category: 'cafe',
        ai_metadata: { rainy_day_friendly: true },
      }),
      makePoi({
        id: 'closed-museum',
        name: 'Bảo tàng Đóng Cửa Thứ Hai',
        category: 'di-tich',
        lat: 16.05,
        lng: 108.21,
        ai_metadata: { rainy_day_friendly: true },
        opening_hours: { weekday_text: ['Thứ Hai: Đóng cửa', 'Thứ Ba: 08:00–17:00'] },
      }),
      makePoi({
        id: 'second-cafe',
        name: 'Cà Phê Sân Vườn Trong Nhà',
        category: 'quan-an',
        sub_category: 'cafe',
        lat: 16.051,
        lng: 108.211,
        ai_metadata: { rainy_day_friendly: true },
      }),
      makePoi({
        id: 'valid-indoor-far',
        name: 'Bảo tàng Điêu khắc Chăm',
        category: 'di-tich',
        lat: 16.0606,
        lng: 108.2235,
        ai_metadata: { rainy_day_friendly: true },
        opening_hours: { weekday_text: ['Thứ Hai: 07:00–17:00'] },
      }),
    ];

    // Monday 2026-11-16: closed-museum is closed, second-cafe breaks 1 cafe/day cap -> picks valid-indoor-far (>10km from Hoa Vang)
    const day = {
      day_id: 'd1',
      day_number: 1,
      date: '2026-11-16',
      title: 'Ngày 1',
      stops: [outdoorStop, existingCafe],
    };

    const indoorSwaps = itineraryMod.suggestIndoorAlternativesForDay(day, allPois, new Set(['eco-hoa-vang', 'cafe-1']));
    assert.equal(indoorSwaps.length, 1);
    assert.equal(indoorSwaps[0].replacement.id, 'valid-indoor-far');
    assert.ok(indoorSwaps[0].distanceKm > 10);
    assert.match(indoorSwaps[0].reason, /lưu ý thời gian quay về trung tâm/i);

    const nearby = itineraryMod.suggestNearbyAlternativesForStop(
      outdoorStop,
      day,
      allPois,
      new Set(['eco-hoa-vang', 'cafe-1']),
      5
    );
    assert.deepEqual(nearby.map((n) => n.poi.id), ['valid-indoor-far']);
  } finally {
    await close();
  }
});

test('3. optimizeDayRouteOrder computes realistic travel gap >15 min for distant stops', async () => {
  const { itineraryMod, close } = await loadModules();
  try {
    // Reordered path puts Sơn Trà -> Mỹ Khê -> Bà Nà (~25+ km leg before last stop)
    const day = {
      day_id: 'd1',
      day_number: 1,
      date: '2026-11-16',
      title: 'Ngày 1',
      stops: [
        makeStop({ stop_id: 'son-tra', poi_id: 'son-tra', title: 'Sơn Trà', latitude: 16.101, longitude: 108.278, start_time: '08:00', end_time: '09:30' }),
        makeStop({ stop_id: 'ba-na', poi_id: 'ba-na', title: 'Bà Nà Hills', latitude: 15.9977, longitude: 107.9881, start_time: '09:45', end_time: '11:15' }),
        makeStop({ stop_id: 'my-khe', poi_id: 'my-khe', title: 'Biển Mỹ Khê', latitude: 16.0592, longitude: 108.2435, start_time: '11:30', end_time: '13:00' }),
      ],
    };

    const res = itineraryMod.optimizeDayRouteOrder(day);
    assert.equal(res.reordered, true);
    const stops = res.day.stops;
    const toMin = (hhmm) => {
      const [h, m] = hhmm.split(':').map(Number);
      return h * 60 + m;
    };
    const gapToLast = toMin(stops[2].start_time) - toMin(stops[1].end_time);
    assert.ok(gapToLast > 15, `Expected travel gap > 15 min for distant leg, got ${gapToLast}`);
  } finally {
    await close();
  }
});

test('4. Planner metrics and swap reasons avoid fabricated default rating (4.6) and ecoScore (85)', async () => {
  const { itineraryMod, close } = await loadModules();
  try {
    const unratedPoi = makePoi({ id: 'no-rating', rating: 0, ecoScore: undefined });
    const unratedCandidate = makePoi({ id: 'no-eco', name: 'Điểm chưa có Eco', rating: 0, ecoScore: undefined, lat: 16.062, lng: 108.222 });
    const day = {
      day_id: 'd1',
      day_number: 1,
      date: '2026-11-16',
      title: 'Ngày 1',
      stops: [makeStop({ stop_id: 's1', poi_id: 'no-rating', title: 'Điểm chưa đánh giá' })],
    };

    const metrics = itineraryMod.computeItineraryResearchMetrics([day], new Map([[unratedPoi.id, unratedPoi]]), 'driving', 2);
    assert.equal(metrics.userSatisfactionScore, null);

    const nearby = itineraryMod.suggestNearbyAlternativesForStop(
      day.stops[0],
      day,
      [unratedPoi, unratedCandidate],
      new Set(['no-rating']),
      2
    );
    assert.equal(nearby.length, 1);
    assert.equal(/Eco\s*85/i.test(nearby[0].reason), false);
  } finally {
    await close();
  }
});

test('5. computeTripBudgetSummary tracks unknownCostStopsCount & estimateCarbonFootprint scales by peopleCount', async () => {
  const { itineraryMod, close } = await loadModules();
  try {
    const priced = makePoi({ id: 'p1', estimatedCost: 50_000 });
    const unpriced = makePoi({ id: 'p2', estimatedCost: null });
    const days = [
      {
        day_id: 'd1',
        day_number: 1,
        date: '2026-11-16',
        title: 'Ngày 1',
        stops: [
          makeStop({ stop_id: 's1', poi_id: 'p1' }),
          makeStop({ stop_id: 's2', poi_id: 'p2' }),
        ],
      },
    ];
    const summary = itineraryMod.computeTripBudgetSummary(days, new Map([['p1', priced], ['p2', unpriced]]), 3, 200_000);
    assert.equal(summary.totalCost, 150_000);
    assert.equal(summary.unknownCostStopsCount, 1);

    const bus1 = itineraryMod.estimateCarbonFootprint(10_000, 'transit', 1);
    const bus4 = itineraryMod.estimateCarbonFootprint(10_000, 'transit', 4);
    assert.equal(bus1.co2Grams, 420);
    assert.equal(bus4.co2Grams, 1680);
    assert.equal(bus4.savedPercent, 75);
  } finally {
    await close();
  }
});

test('6. evaluateLocalAuthentic aligns eco threshold (>= 75) with backend ECO_CERTIFIED_MIN_SCORE', async () => {
  const { poisMod, close } = await loadModules();
  try {
    const belowThreshold = poisMod.evaluateLocalAuthentic({
      city: 'Đà Nẵng',
      category: 'quan-an',
      lng: 108.215,
      ecoScore: 72,
      isGreen: true,
      isLocalBusiness: true,
      localBusinessType: 'local_food',
      popularityScore: 3.1,
    });
    const atThreshold = poisMod.evaluateLocalAuthentic({
      city: 'Đà Nẵng',
      category: 'quan-an',
      lng: 108.215,
      ecoScore: 75,
      isGreen: true,
      isLocalBusiness: true,
      localBusinessType: 'local_food',
      popularityScore: 3.1,
    });

    assert.equal(belowThreshold.isLocalAuthentic, false);
    assert.equal(atThreshold.isLocalAuthentic, true);
  } finally {
    await close();
  }
});
