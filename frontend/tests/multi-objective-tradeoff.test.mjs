import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import {
  computeGreenScoreBreakdown,
  evaluateCrowdProfile,
  isTimeInCrowdPeakWindow,
} from '../src/data/pois.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

async function loadItineraryService() {
  const tripDatesSource = await readFile(path.join(root, 'src/utils/tripDates.ts'), 'utf8');
  const tripDatesCode = ts.transpileModule(tripDatesSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const tripDatesUrl = `data:text/javascript;base64,${Buffer.from(tripDatesCode).toString('base64')}`;

  const accountTripsStubUrl = `data:text/javascript;base64,${Buffer.from(
    'export function extractTripMetadata() { return {}; }\nexport function guestClaimOwnerKey(tripId) { return `greentrip_guest_claim_owner_${tripId}`; }\n',
  ).toString('base64')}`;

  const source = await readFile(path.join(root, 'src/services/itineraryService.ts'), 'utf8');
  const testableSource = source
    .replace(
      "import { fetchJson } from '@/lib/api';",
      'const fetchJson = async () => { throw new Error("Network is not used by these tests"); };',
    )
    .replace("from '@/utils/tripDates';", `from '${tripDatesUrl}';`)
    .replace("from '@/utils/accountTrips';", `from '${accountTripsStubUrl}';`);
  const compiled = ts.transpileModule(testableSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
}

const SAMPLE_POIS = [
  {
    id: 'dn-bana',
    name: 'Bà Nà Hills & Cầu Vàng',
    category: 'canh-quan',
    city: 'Đà Nẵng',
    lat: 15.9977,
    lng: 107.9881,
    image: '',
    description: '',
    rating: 4.7,
    visitDuration: '5 giờ',
    ecoScore: 68,
    estimatedCost: 900000,
    isLocalBusiness: false,
    popularityScore: 4.8,
  },
  {
    id: 'dn-local-craft',
    name: 'Làng đá mỹ nghệ Non Nước',
    category: 'di-tich',
    city: 'Đà Nẵng',
    lat: 16.004,
    lng: 108.263,
    image: '',
    description: '',
    rating: 4.8,
    visitDuration: '1.5 giờ',
    ecoScore: 92,
    estimatedCost: 0,
    isLocalBusiness: true,
    localBusinessType: 'craft_workshop',
    popularityScore: 3.1,
  },
  {
    id: 'dn-local-food',
    name: 'Quán Mì Quảng Bản Địa Tây Sông Hàn',
    category: 'quan-an',
    city: 'Đà Nẵng',
    lat: 16.065,
    lng: 108.212,
    image: '',
    description: '',
    rating: 4.7,
    visitDuration: '1 giờ',
    ecoScore: 88,
    estimatedCost: 45000,
    isLocalBusiness: true,
    popularityScore: 3.2,
  },
  {
    id: 'hue-dainoi',
    name: 'Đại Nội Huế (Hoàng Thành)',
    category: 'di-tich',
    city: 'Huế',
    lat: 16.4698,
    lng: 107.5784,
    image: '',
    description: '',
    rating: 4.9,
    visitDuration: '2.5 giờ',
    ecoScore: 92,
    estimatedCost: 200000,
    isLocalBusiness: false,
    popularityScore: 4.9,
  },
  {
    id: 'hue-thuybieu',
    name: 'Làng sinh thái Thủy Biều',
    category: 'canh-quan',
    city: 'Huế',
    lat: 16.4395,
    lng: 107.5378,
    image: '',
    description: '',
    rating: 4.8,
    visitDuration: '2 giờ',
    ecoScore: 96,
    estimatedCost: 0,
    isLocalBusiness: true,
    localBusinessType: 'craft_workshop',
    popularityScore: 2.9,
  },
];

test('optimizeDays strictly isolates Da Nang and Hue onto separate days', async () => {
  const { optimizeDays, detectSameDayIntercityConflict } = await loadItineraryService();
  const emptyDays = [
    { day_id: 'd1', day_number: 1, date: null, title: 'Ngày 1', stops: [] },
    { day_id: 'd2', day_number: 2, date: null, title: 'Ngày 2', stops: [] },
  ];
  const res = optimizeDays(emptyDays, SAMPLE_POIS, 300);
  const poiById = new Map(SAMPLE_POIS.map((p) => [p.id, p]));
  for (const day of res.days) {
    assert.strictEqual(
      detectSameDayIntercityConflict(day, poiById),
      false,
      `Day ${day.day_number} must not mix Da Nang and Hue`
    );
  }
});

test('computeGreenScoreBreakdown and evaluateCrowdProfile produce structured explanations & peak hours', () => {
  const bd = computeGreenScoreBreakdown(SAMPLE_POIS[4]);
  assert.strictEqual(bd.pillars.length, 4);
  assert.strictEqual(bd.pillars.reduce((acc, p) => acc + p.weightPct, 0), 100);
  assert.ok(bd.summaryReason.includes('cộng đồng'));

  const crowd = evaluateCrowdProfile(SAMPLE_POIS[3]);
  assert.strictEqual(crowd.level, 'high');
  assert.ok(crowd.peakHours);
  assert.strictEqual(isTimeInCrowdPeakWindow('09:30', crowd), true);
  assert.strictEqual(isTimeInCrowdPeakWindow('07:30', crowd), false);
});

test('formatCarbonEquivalence converts saved CO2 to % vs car and tree-days', async () => {
  const { formatCarbonEquivalence } = await loadItineraryService();
  const txt = formatCarbonEquivalence(1200, 76);
  assert.ok(txt && txt.includes('76%') && txt.includes('20 ngày cây xanh'));
});

test('Budget proposals reject unknown prices, unrelated categories and closed venues without changing modes', async () => {
  const { optimizeItineraryWithTradeoff } = await loadItineraryService();
  const original = { ...SAMPLE_POIS[0], id: 'priced', lat: 16, lng: 108 };
  const stop = { stop_id: 's', poi_id: original.id, title: original.name, stop_type: 'poi', city: original.city, latitude: 16, longitude: 108, start_time: '09:00', end_time: '10:00', duration_minutes: 60 };
  const days = [{ day_id: 'd', day_number: 1, date: null, stops: [stop] }];
  const alternatives = [
    { ...original, id: 'no-price', estimatedCost: null },
    { ...original, id: 'wrong-category', category: 'quan-an', estimatedCost: 10000 },
    { ...original, id: 'closed', estimatedCost: 10000, opening_hours: { status_text: '17:00 - 22:00' } },
  ];
  const result = optimizeItineraryWithTradeoff(days, [original, ...alternatives], 'budget', 'motorcycle', 2);
  assert.equal(result.swappedCount, 0);
  assert.equal(result.recommendedTransportMode, 'motorcycle');
  assert.deepEqual(result.days, days);
});

test('Route proposals account for travel duration and reject late-night or known closed schedules', async () => {
  const { optimizeDayRouteOrder } = await loadItineraryService();
  const stops = [[16,108],[16,108.1],[16,108.02]].map(([latitude,longitude], index) => ({
    stop_id: 's'+index, poi_id: 'p'+index, title: 'Điểm '+index, stop_type: 'poi', sequence: index,
    latitude, longitude, duration_minutes: 60, start_time: `${8+index*2}:00`.padStart(5,'0'), end_time: `${9+index*2}:00`.padStart(5,'0'),
  }));
  const day = { day_id: 'd', day_number: 1, date: null, stops };
  const walking = optimizeDayRouteOrder(day, undefined, 'walking');
  const car = optimizeDayRouteOrder(day, undefined, 'driving');
  assert.equal(walking.reordered, true);
  assert.equal(car.reordered, true);
  assert.ok(walking.day.stops[1].start_time > car.day.stops[1].start_time);
  const late = { ...day, stops: stops.map(stop => ({ ...stop, start_time: '21:00', end_time: '22:00' })) };
  assert.equal(optimizeDayRouteOrder(late, undefined, 'walking').reordered, false);
  const pois = new Map(stops.map(stop => [stop.poi_id, { id: stop.poi_id, opening_hours: { status_text: '17:00 - 22:00' } }]));
  assert.equal(optimizeDayRouteOrder(day, pois, 'driving').reordered, false);
});

test('optimizeItineraryWithTradeoff swaps crowded spot for local eco alternative and updates 5 research metrics', async (t) => {
  const { computeItineraryResearchMetrics, optimizeItineraryWithTradeoff } = await loadItineraryService();
  const days = [
    {
      day_id: 'd1',
      day_number: 1,
      date: null,
      title: 'Ngày 1 · Đà Nẵng',
      stops: [
        {
          stop_id: 's1',
          poi_id: 'dn-bana',
          title: 'Bà Nà Hills & Cầu Vàng',
          city: 'Đà Nẵng',
          address: 'Hòa Ninh',
          category: 'canh-quan',
          stop_type: 'poi',
          source: 'manual',
          sequence: 0,
          duration_minutes: 240,
          start_time: '09:00',
          end_time: '13:00',
          comment: null,
          latitude: 15.9977,
          longitude: 107.9881,
        },
        {
          stop_id: 's2',
          poi_id: 'dn-local-food',
          title: 'Quán Mì Quảng Bản Địa Tây Sông Hàn',
          city: 'Đà Nẵng',
          address: 'Hải Châu',
          category: 'quan-an',
          stop_type: 'poi',
          source: 'manual',
          sequence: 1,
          duration_minutes: 60,
          start_time: '14:30',
          end_time: '15:30',
          comment: null,
          latitude: 16.065,
          longitude: 108.212,
        },
      ],
    },
  ];
  const poiById = new Map(SAMPLE_POIS.map((p) => [p.id, p]));
  const before = computeItineraryResearchMetrics(days, poiById, 'driving');
  assert.strictEqual(before.emissionReductionPct, 0);
  assert.strictEqual(before.crowdedStopCount, 1);

  const res = optimizeItineraryWithTradeoff(days, SAMPLE_POIS, 'green_local', 'driving', 2);
  assert.strictEqual(res.swappedCount, 1);
  const fast = optimizeItineraryWithTradeoff(days, SAMPLE_POIS, 'fast', 'driving', 2);
  const cheap = {...SAMPLE_POIS[0], id:'fixture-cheap', name:'Fixture cheaper local alternative', lat:15.998, lng:107.988, estimatedCost:10000, popularityScore:2, isLocalBusiness:true};
  const budget = optimizeItineraryWithTradeoff(days, [...SAMPLE_POIS,cheap], 'budget', 'driving', 2);
  assert.equal(fast.swappedCount,0);
  assert.equal(fast.recommendedTransportMode,'driving');
  assert.equal(budget.swappedCount,1);
  assert.ok(budget.after.totalCost < budget.before.totalCost);
  assert.equal(budget.recommendedTransportMode,'driving', 'Cost proposals must not assume an unverified bus is cheaper');
  t.diagnostic(JSON.stringify({fixture:true,fast:{swaps:fast.swappedCount,mode:fast.recommendedTransportMode},budget:{swaps:budget.swappedCount,before:budget.before.totalCost,after:budget.after.totalCost},green:{swaps:res.swappedCount,beforeCrowded:res.before.crowdedStopCount,afterCrowded:res.after.crowdedStopCount}}));
  assert.ok(res.after.localBusinessExposurePct > res.before.localBusinessExposurePct);
  assert.equal(res.recommendedTransportMode, 'driving', 'Local proposals preserve the chosen transport');
  assert.ok(res.after.co2Grams < res.before.co2Grams, 'A shorter route reduces modeled emissions without changing mode');
  assert.strictEqual(res.after.crowdedStopCount, 0);

  // Crowded mass-tourism landmark with broad isLocalBusiness=true must not inflate community exposure
  const crowdedLandmark = { ...SAMPLE_POIS[0], id: 'dn-crowded-flag', isLocalBusiness: true, localBusinessType: 'attraction', popularityScore: 4.8 };
  const mixedMap = new Map([
    [crowdedLandmark.id, crowdedLandmark],
    [SAMPLE_POIS[1].id, SAMPLE_POIS[1]],
  ]);
  const mixedDays = [{
    ...days[0],
    stops: [
      { ...days[0].stops[0], poi_id: crowdedLandmark.id, title: crowdedLandmark.name },
      { ...days[0].stops[1], poi_id: SAMPLE_POIS[1].id, title: SAMPLE_POIS[1].name },
    ],
  }];
  const mixedMetrics = computeItineraryResearchMetrics(mixedDays, mixedMap, 'driving');
  assert.strictEqual(mixedMetrics.localBusinessExposurePct, 50);
});

test('Landing page removes OSRM/Copilot jargon and exposes direct /chat AI Assistant entry', async () => {
  const valueProps = await readFile(path.join(root, 'src/components/landing/ValuePropsSection.tsx'), 'utf8');
  const landing = await readFile(path.join(root, 'src/pages/LandingPage.tsx'), 'utf8');
  const navbar = await readFile(path.join(root, 'src/components/layout/Navbar.tsx'), 'utf8');

  assert.strictEqual(valueProps.includes('OSRM'), false, 'Landing ValuePropsSection must not expose OSRM jargon');
  assert.strictEqual(valueProps.includes('In-Planner Copilot'), false, 'Landing ValuePropsSection must not expose Copilot jargon');
  assert.ok(landing.includes('to="/chat"'), 'LandingPage must expose direct entry to /chat AI Assistant');
  assert.ok(navbar.includes("to: '/chat'"), 'Navbar must include Trợ Lý AI (/chat)');
});

test('Entity linking disambiguates Linh Ung pagodas, blocks cross-province pins, and sanitizes raw TikTok errors', async () => {
  const mdSource = await readFile(path.join(root, 'src/components/planner/copilotMessageMarkdown.tsx'), 'utf8');
  const pureHelpersSource = mdSource
    .replace("import { Calendar, CheckCircle2, MapPin, Wallet } from 'lucide-react';", 'const Calendar = () => null; const CheckCircle2 = () => null; const MapPin = () => null; const Wallet = () => null;')
    .replace(/export function FormattedCopilotMessage[\s\S]*$/m, '');
  const compiled = ts.transpileModule(pureHelpersSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

  const lookup = [
    { id: 'dn-muoi-bien', name: 'Nhà hàng Muối Biển Seafood', city: 'Đà Nẵng' },
    { id: 'dn-linh-ung-bn', name: 'Chùa Linh Ứng Bà Nà', city: 'Đà Nẵng' },
    { id: 'dn-linh-ung-st', name: 'Chùa Linh Ứng Bãi Bụt Sơn Trà', city: 'Đà Nẵng' },
    { id: 'hue-cf-muoi', name: 'Cà Phê Muối Nguyễn Lương Bằng', city: 'Huế' },
  ];

  // 1. Hue context must never match Da Nang seafood restaurant for "Cà phê muối"
  assert.strictEqual(mod.findMatchingPoiIdForLabel('Cà phê muối', lookup, 'Huế'), null);
  // 2. Linh Ung Son Tra must match Bai But Son Tra, NEVER Ba Na
  assert.strictEqual(mod.findMatchingPoiIdForLabel('Chùa Linh Ứng Sơn Trà', lookup, 'Đà Nẵng'), 'dn-linh-ung-st');
  assert.strictEqual(mod.findMatchingPoiIdForLabel('Chùa Linh Ứng Bà Nà', lookup, 'Đà Nẵng'), 'dn-linh-ung-bn');
  // 3. Raw Cloudflare/TikTok "Please wait..." must be converted to helpful Vietnamese guidance
  const sanitized = mod.sanitizeCopilotReplyText('Please wait...', 'https://vt.tiktok.com/ZSY9abc/');
  assert.strictEqual(sanitized.includes('Please wait'), false);
  assert.ok(sanitized.includes('tên địa điểm'));

  // 4. Both chat views expose clickable ExplanationModal ("Vì sao?") on POI cards
  const overviewSrc = await readFile(path.join(root, 'src/components/planner/TripOverviewView.tsx'), 'utf8');
  const ideationSrc = await readFile(path.join(root, 'src/components/planner/IdeationChatView.tsx'), 'utf8');
  assert.ok(overviewSrc.includes('Bấm để xem giải thích 4 trụ cột Điểm xanh'));
  assert.ok(ideationSrc.includes('ExplanationModal') && ideationSrc.includes('Bấm để xem giải thích 4 trụ cột Điểm xanh'));
});

test('Guest draft trips merge seamlessly on login, /planner hides duplicate empty CTAs, and map supports area search & mobile scroll lock', async () => {
  const accountSrc = await readFile(path.join(root, 'src/utils/accountTrips.ts'), 'utf8');
  const compiledAccount = ts.transpileModule(accountSrc, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const accountMod = await import(`data:text/javascript;base64,${Buffer.from(compiledAccount).toString('base64')}`);

  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
    removeItem: (k) => backing.delete(k),
  };

  accountMod.writeGuestTrips(mockStorage, [
    { id: 'trip-guest-1', title: 'Chuyến đi Huế 3 ngày', destination: 'Huế', daysCount: 3, startDate: '', peopleCount: 2, createdAt: '' },
    { id: 'sample-1', title: 'Sample', destination: 'Đà Nẵng', daysCount: 2, startDate: '', peopleCount: 2, createdAt: '' },
  ]);
  assert.strictEqual(accountMod.readGuestTrips(mockStorage).length, 1);

  const loaded = await accountMod.loadAccountTrips(mockStorage, 'user-42', async () => [
    { trip_id: 'trip-owned-1', title: 'Đà Nẵng', destination: 'Đà Nẵng', days_count: 2 },
  ], async () => 'saved', () => true, true);
  assert.deepStrictEqual(
    loaded.map((t) => t.id),
    ['trip-guest-1', 'trip-owned-1']
  );
  assert.strictEqual(accountMod.readGuestTrips(mockStorage).length, 0);

  const exploreSrc = await readFile(path.join(root, 'src/pages/ExplorePage.tsx'), 'utf8');
  const poiMapSrc = await readFile(path.join(root, 'src/components/poi/PoiMap.tsx'), 'utf8');
  const bannerSrc = await readFile(path.join(root, 'src/components/planner/CentralVietnamAdvisoryBanner.tsx'), 'utf8');

  assert.ok(exploreSrc.includes('userTrips.length > 0 ? ('));
  assert.ok(!exploreSrc.includes('tripsSubTab'));
  assert.ok(exploreSrc.includes('hasSavedForPlanner'));
  assert.ok(poiMapSrc.includes('onSearchInArea') && !poiMapSrc.includes('Bỏ lọc vùng'));
  assert.ok(poiMapSrc.includes('Chạm để di chuyển bản đồ') && poiMapSrc.includes('Khóa bản đồ để cuộn trang'));
  assert.ok(bannerSrc.includes('onSwapOutdoorForRain') && bannerSrc.includes('Đổi điểm trong nhà'));
});
