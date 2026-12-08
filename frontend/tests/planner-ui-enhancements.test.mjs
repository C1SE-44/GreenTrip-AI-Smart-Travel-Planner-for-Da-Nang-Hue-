import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
let cachedModulesPromise = null;
let viteServer = null;

async function loadModules() {
  if (!cachedModulesPromise) {
    cachedModulesPromise = (async () => {
      viteServer = await createServer({
        configFile: false,
        root,
        logLevel: 'silent',
        server: { middlewareMode: true, watch: { ignored: ['**/*'] } },
        resolve: {
          alias: {
            '@': path.join(root, 'src'),
          },
        },
        optimizeDeps: { noDiscovery: true },
      });
      const paletteMod = await viteServer.ssrLoadModule('/src/components/planner/plannerDayPalette.ts');
      const nudgesMod = await viteServer.ssrLoadModule('/src/components/planner/plannerProactiveNudges.ts');
      return { paletteMod, nudgesMod };
    })();
  }
  return cachedModulesPromise;
}

after(async () => {
  await viteServer?.close();
});

function makePoi(id, name, city, category, lat = 16.06, lng = 108.22) {
  return {
    id,
    name,
    city,
    category,
    image: '',
    address: city,
    description: '',
    lat,
    lng,
    rating: 4.5,
    visitDuration: '1 giờ',
    ecoScore: 80,
    isGreen: true,
  };
}

function makeStop(stopId, poiId, title, city, category, stopType = 'poi') {
  return {
    stop_id: stopId,
    poi_id: poiId,
    title,
    city,
    address: null,
    category,
    stop_type: stopType,
    source: 'manual',
    sequence: 0,
    duration_minutes: 60,
    start_time: '08:00',
    end_time: '09:00',
    comment: null,
    latitude: null,
    longitude: null,
  };
}

test('getDayColor cycles deterministically across 5 WCAG AA colors for days 1..7', async () => {
  const { paletteMod } = await loadModules();
  const c1 = paletteMod.getDayColor(1);
  const c2 = paletteMod.getDayColor(2);
  const c5 = paletteMod.getDayColor(5);
  const c6 = paletteMod.getDayColor(6);
  const c0 = paletteMod.getDayColor(0);

  assert.match(c1.hex, /^#[0-9A-F]{6}$/i);
  assert.notEqual(c1.hex, c2.hex);
  assert.notEqual(c2.hex, c5.hex);
  assert.equal(c6.hex, c1.hex);
  assert.equal(c0.hex, c1.hex);
});

test('buildAutoDayTheme derives themes strictly from real stops and returns null when empty/rest-only', async () => {
  const { paletteMod } = await loadModules();
  const poiMap = new Map([
    ['p1', makePoi('p1', 'Đại Nội Huế', 'Huế', 'di-tich')],
    ['p2', makePoi('p2', 'Bún bò Huế', 'Huế', 'quan-an')],
    ['p3', makePoi('p3', 'Biển Mỹ Khê', 'Đà Nẵng', 'canh-quan')],
  ]);

  assert.equal(paletteMod.buildAutoDayTheme([], poiMap), null);
  assert.equal(
    paletteMod.buildAutoDayTheme([makeStop('r1', null, 'Nghỉ trưa', null, null, 'rest')], poiMap),
    null,
  );

  const hueTheme = paletteMod.buildAutoDayTheme(
    [
      makeStop('s1', 'p1', 'Đại Nội Huế', 'Huế', 'di-tich'),
      makeStop('s2', 'p2', 'Bún bò Huế', 'Huế', 'quan-an'),
    ],
    poiMap,
  );
  assert.equal(hueTheme, 'Di tích & Ẩm thực · Huế');

  const intercityTheme = paletteMod.buildAutoDayTheme(
    [
      makeStop('s1', 'p3', 'Biển Mỹ Khê', 'Đà Nẵng', 'canh-quan'),
      makeStop('s2', 'p1', 'Đại Nội Huế', 'Huế', 'di-tich'),
    ],
    poiMap,
  );
  assert.equal(intercityTheme, 'Đà Nẵng → Huế');
});

test('buildGoogleMapsLegUrl builds coordinates URL when available and falls back to names', async () => {
  const { paletteMod } = await loadModules();
  const coordUrl = paletteMod.buildGoogleMapsLegUrl(
    { name: 'Cầu Rồng', lat: 16.0611, lng: 108.2277 },
    { name: 'Biển Mỹ Khê', lat: 16.0595, lng: 108.2465 },
    'walking',
  );
  assert.ok(coordUrl.startsWith('https://www.google.com/maps/dir/?api=1&'));
  assert.ok(coordUrl.includes('origin=16.0611%2C108.2277'));
  assert.ok(coordUrl.includes('destination=16.0595%2C108.2465'));
  assert.ok(coordUrl.includes('travelmode=walking'));

  const nameUrl = paletteMod.buildGoogleMapsLegUrl(
    { name: 'Chợ Hàn' },
    { name: 'Ngũ Hành Sơn', lat: 0, lng: 0 },
    'TRAIN',
  );
  assert.ok(nameUrl.includes('origin=Ch%E1%BB%A3%20H%C3%A0n'));
  assert.ok(nameUrl.includes('destination=Ng%C5%A9%20H%C3%A0nh%20S%C6%A1n'));
  assert.ok(nameUrl.includes('travelmode=transit'));
});

test('stepPreviewStopIndex wraps cleanly forward and backward', async () => {
  const { paletteMod } = await loadModules();
  assert.equal(paletteMod.stepPreviewStopIndex(0, 1, 4), 1);
  assert.equal(paletteMod.stepPreviewStopIndex(3, 1, 4), 0);
  assert.equal(paletteMod.stepPreviewStopIndex(0, -1, 4), 3);
  assert.equal(paletteMod.stepPreviewStopIndex(2, -1, 4), 1);
  assert.equal(paletteMod.stepPreviewStopIndex(0, 1, 0), 0);
});

test('buildPlannerProactiveNudges reports heavy pace days, rainy window, and eco angle', async () => {
  const { nudgesMod } = await loadModules();
  const trip = {
    id: 'trip-1',
    title: 'Đà Nẵng & Huế',
    destination: 'Đà Nẵng & Huế',
    startDate: 'Ngày 10 - 13 tháng 12',
    daysCount: 4,
    peopleCount: 2,
    budgetTier: 'mid',
  };
  const denseStops = Array.from({ length: 5 }, (_, idx) =>
    makeStop(`s-${idx}`, `p-${idx}`, `Điểm ${idx + 1}`, 'Đà Nẵng', 'canh-quan'),
  );
  const plan = {
    trip_id: 'trip-1',
    days: [
      { day_number: 1, title: '', stops: denseStops },
      { day_number: 2, title: '', stops: [makeStop('s-9', 'p-9', 'Đại Nội', 'Huế', 'di-tich')] },
    ],
  };

  const nudges = nudgesMod.buildPlannerProactiveNudges(trip, plan, 12);
  assert.equal(nudges.length, 3);
  assert.equal(nudges[0].tone, 'pace');
  assert.ok(nudges[0].summary.includes('Ngày 1'));
  assert.equal(nudges[1].tone, 'rain');
  assert.equal(nudges[2].tone, 'eco');

  const drySummerTrip = { ...trip, startDate: 'Ngày 10 - 13 tháng 6' };
  const dryNudges = nudgesMod.buildPlannerProactiveNudges(drySummerTrip, { trip_id: 'trip-1', days: [] }, 6);
  assert.equal(dryNudges.length, 1);
  assert.equal(dryNudges[0].tone, 'eco');
});
