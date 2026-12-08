import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
      const metricsMod = await viteServer.ssrLoadModule('/src/components/planner/tripRouteMetrics.ts');
      const itineraryMod = await viteServer.ssrLoadModule('/src/services/itineraryService.ts');
      return { metricsMod, itineraryMod, close: async () => {} };
    })();
  }
  return cachedModulesPromise;
}

after(async () => {
  await viteServer?.close();
});

function makeStop(stopId, poiId, title, lat, lng, stopType = 'poi') {
  return {
    stop_id: stopId,
    poi_id: poiId,
    title,
    city: 'Đà Nẵng',
    address: null,
    category: 'di-tich',
    stop_type: stopType,
    source: 'manual',
    sequence: 0,
    duration_minutes: 90,
    start_time: '08:00',
    end_time: '09:30',
    comment: null,
    latitude: lat,
    longitude: lng,
  };
}

function makeDaNangDay() {
  return {
    day_id: 'day-1',
    day_number: 1,
    date: '2026-12-10',
    title: 'Khám phá trung tâm',
    stops: [
      makeStop('s1', 'poi-1', 'Cầu Rồng', 16.0611, 108.227),
      makeStop('s-rest', null, 'Nghỉ trưa', null, null, 'rest'),
      makeStop('s2', 'poi-2', 'Chợ Hàn', 16.0678, 108.2208),
      makeStop('s3', 'poi-3', 'Biển Mỹ Khê', 16.0592, 108.2435),
    ],
  };
}

test('Guest/default mode: day total km and per-leg distances reconcile without 0m gap', async () => {
  const { metricsMod, itineraryMod, close } = await loadModules();
  try {
    const day = makeDaNangDay();
    const res = metricsMod.computeDayHybridMetrics(day, new Map(), 'motorcycle', undefined, null, {});
    const expectedDayKm = itineraryMod.calculateStopsPathKm(day.stops, new Map(), true);
    const expectedCarbon = itineraryMod.estimateCarbonFootprint(res.totalRoadKm * 1000, 'motorcycle');

    assert.equal(res.dayNumber, 1);
    assert.equal(res.legs.length, 2);
    assert.ok(res.totalRoadKm > 0, 'Total road km must be > 0 when >=2 stops have coordinates');
    assert.equal(res.totalRoadKm, Math.round(expectedDayKm * 10) / 10);
    assert.equal(res.co2Grams, expectedCarbon.co2Grams);
    assert.equal(res.hasSavedLegOverrides, false);
    assert.equal(res.hasUnavailableLegEmissions, false);
    assert.equal(res.isEstimated, true);
  } finally {
    await close();
  }
});

test('OSRM/BE measured route overrides heuristic day km and populates per-leg OSRM distances', async () => {
  const { metricsMod, itineraryMod, close } = await loadModules();
  try {
    const day = makeDaNangDay();
    const measured = {
      distanceKm: 12.4,
      durationSec: 1500,
      stopsCount: 3,
      isFallback: false,
      segmentDistancesKm: [4.2, 8.2],
    };
    const res = metricsMod.computeDayHybridMetrics(day, new Map(), 'driving', measured, null, {});
    const expectedCarbon = itineraryMod.estimateCarbonFootprint(12400, 'driving');

    assert.equal(res.totalRoadKm, 12.4);
    assert.equal(res.totalDurationSec, 1500);
    assert.equal(res.co2Grams, expectedCarbon.co2Grams);
    assert.equal(res.legs[0].distanceKm, 4.2);
    assert.equal(res.legs[1].distanceKm, 8.2);
    assert.equal(res.legs[0].source, 'measured_route');
    assert.equal(res.isEstimated, false);
  } finally {
    await close();
  }
});

test('Fallback route error never forces 0 km when stops have coordinates', async () => {
  const { metricsMod, itineraryMod, close } = await loadModules();
  try {
    const day = makeDaNangDay();
    const fallbackMeasured = {
      distanceKm: 0,
      durationSec: 0,
      stopsCount: 3,
      isFallback: true,
    };
    const res = metricsMod.computeDayHybridMetrics(day, new Map(), 'driving', fallbackMeasured, null, {});
    const expectedKm = Math.round(itineraryMod.calculateStopsPathKm(day.stops, new Map(), true) * 10) / 10;

    assert.equal(res.totalRoadKm, expectedKm);
    assert.ok(res.totalRoadKm > 0);
    assert.equal(res.isEstimated, true);
  } finally {
    await close();
  }
});

test('Hybrid SSOT merges saved per-leg transport emissions with default mode for remaining legs', async () => {
  const { metricsMod, itineraryMod, close } = await loadModules();
  try {
    const day = makeDaNangDay();
    const transportResponse = {
      status: 'success',
      trip_id: 't1',
      alternative_id: 'confirmed',
      itinerary_fingerprint: 'a'.repeat(64),
      provider_capabilities: {
        provider: 'test',
        route_profile: 'driving',
        supported_modes: ['CAR', 'TRAIN'],
        route_matrix: true,
        departure_time_supported: false,
        traffic_aware: false,
      },
      legs: [
        {
          leg_id: 'leg-1',
          alternative_id: 'confirmed',
          day_number: 1,
          sequence: 0,
          date: null,
          scope: 'INTERCITY',
          origin: { point_id: 's1', point_type: 'POI', poi_id: 'poi-1', name: 'Cầu Rồng', city: 'Đà Nẵng', latitude: 16.0611, longitude: 108.227 },
          destination: { point_id: 's2', point_type: 'POI', poi_id: 'poi-2', name: 'Chợ Hàn', city: 'Đà Nẵng', latitude: 16.0678, longitude: 108.2208 },
          options: [
            {
              mode: 'TRAIN',
              availability: 'AVAILABLE',
              route_status: 'ROUTED',
              provider: 'dsvn',
              route_profile: 'rail',
              distance_meters: 105000,
              duration_seconds: 9000,
              traffic_aware: false,
              departure_time_supported: true,
              fare_status: 'ESTIMATED',
              estimated_fare: 90000,
              fare_currency: 'VND',
              fare_unit: 'ticket',
              fare_source: null,
              fare_source_url: null,
              fare_region: 'VN',
              emissions_status: 'ESTIMATED',
              estimated_co2e_kg: 3.1,
              emissions_unit: 'kg',
              emissions_source: null,
              emissions_source_url: null,
              emissions_region: 'VN',
              emissions_scope: 'TTW',
              train_service_name: 'SE2',
              train_departure_at: null,
              train_arrival_at: null,
              train_door_to_door_seconds: 9000,
              first_mile_distance_meters: null,
              first_mile_duration_seconds: null,
              first_mile_route_status: null,
              last_mile_distance_meters: null,
              last_mile_duration_seconds: null,
              last_mile_route_status: null,
              train_ticket_status: null,
              data_source: 'test',
              warnings: [],
            },
          ],
          warnings: [],
        },
      ],
      uncomputed_endpoints: [],
      limitations: [],
    };
    const confirmed = { 'leg-1': 'TRAIN' };
    const measured = { distanceKm: 5.0, durationSec: 900, stopsCount: 3, isFallback: false, segmentDistancesKm: [1.5, 3.5] };
    const res = metricsMod.computeDayHybridMetrics(day, new Map(), 'driving', measured, transportResponse, confirmed);
    const secondLegCarbon = itineraryMod.estimateCarbonFootprint(3500, 'driving').co2Grams;

    assert.equal(res.hasSavedLegOverrides, true);
    assert.equal(res.hasUnavailableLegEmissions, false);
    assert.equal(res.legs[0].source, 'saved_leg');
    assert.equal(res.legs[0].distanceKm, 105);
    assert.equal(res.legs[0].co2Grams, 3100);
    assert.equal(res.legs[1].distanceKm, 3.5);
    assert.equal(res.legs[1].co2Grams, secondLegCarbon);
    assert.equal(res.totalRoadKm, 108.5);
    assert.equal(res.co2Grams, 3100 + secondLegCarbon);
  } finally {
    await close();
  }
});

test('Unavailable saved leg emissions stay null instead of coercing to zero', async () => {
  const { metricsMod, close } = await loadModules();
  try {
    const day = makeDaNangDay();
    const transportResponse = {
      status: 'partial',
      trip_id: 't1',
      alternative_id: 'confirmed',
      itinerary_fingerprint: 'b'.repeat(64),
      provider_capabilities: {
        provider: 'test',
        route_profile: 'driving',
        supported_modes: ['CAR'],
        route_matrix: true,
        departure_time_supported: false,
        traffic_aware: false,
      },
      legs: [
        {
          leg_id: 'leg-u',
          alternative_id: 'confirmed',
          day_number: 1,
          sequence: 0,
          date: null,
          scope: 'INTRACITY',
          origin: { point_id: 's1', point_type: 'POI', poi_id: 'poi-1', name: 'Cầu Rồng', city: 'Đà Nẵng', latitude: 16.0611, longitude: 108.227 },
          destination: { point_id: 's2', point_type: 'POI', poi_id: 'poi-2', name: 'Chợ Hàn', city: 'Đà Nẵng', latitude: 16.0678, longitude: 108.2208 },
          options: [
            {
              mode: 'CAR',
              availability: 'AVAILABLE',
              route_status: 'ROUTED',
              provider: 'osrm',
              route_profile: 'car',
              distance_meters: 2000,
              duration_seconds: 420,
              traffic_aware: false,
              departure_time_supported: false,
              fare_status: 'UNAVAILABLE',
              estimated_fare: null,
              fare_currency: null,
              fare_unit: null,
              fare_source: null,
              fare_source_url: null,
              fare_region: null,
              emissions_status: 'UNAVAILABLE',
              estimated_co2e_kg: null,
              emissions_unit: null,
              emissions_source: null,
              emissions_source_url: null,
              emissions_region: null,
              emissions_scope: null,
              train_service_name: null,
              train_departure_at: null,
              train_arrival_at: null,
              train_door_to_door_seconds: null,
              first_mile_distance_meters: null,
              first_mile_duration_seconds: null,
              first_mile_route_status: null,
              last_mile_distance_meters: null,
              last_mile_duration_seconds: null,
              last_mile_route_status: null,
              train_ticket_status: null,
              data_source: 'test',
              warnings: [],
            },
          ],
          warnings: [],
        },
      ],
      uncomputed_endpoints: [],
      limitations: [],
    };
    const res = metricsMod.computeDayHybridMetrics(day, new Map(), 'motorcycle', undefined, transportResponse, { 'leg-u': 'CAR' });

    assert.equal(res.hasSavedLegOverrides, true);
    assert.equal(res.hasUnavailableLegEmissions, true);
    assert.equal(res.legs[0].co2Grams, null);
  } finally {
    await close();
  }
});

test('Trip aggregation summarizes days and preserves UI contracts without brittle CSS hacks', async () => {
  const { metricsMod, close } = await loadModules();
  try {
    const day1 = makeDaNangDay();
    const day2 = {
      day_id: 'day-2',
      day_number: 2,
      date: '2026-12-11',
      title: 'Ngũ Hành Sơn',
      stops: [
        makeStop('s4', 'poi-4', 'Ngũ Hành Sơn', 16.0044, 108.2635),
        makeStop('s5', 'poi-5', 'Non Nước', 16.0031, 108.2672),
      ],
    };
    const tripSummary = metricsMod.computeTripHybridMetrics([day1, day2], new Map(), 'motorcycle', {}, null, {});
    assert.equal(Object.keys(tripSummary.perDay).length, 2);
    assert.equal(
      tripSummary.totalRoadKm,
      Math.round((tripSummary.perDay[1].totalRoadKm + tripSummary.perDay[2].totalRoadKm) * 10) / 10,
    );
    assert.equal(
      tripSummary.carbon.co2Grams,
      tripSummary.perDay[1].co2Grams + tripSummary.perDay[2].co2Grams,
    );
  } finally {
    await close();
  }

  const routeMapSource = fs.readFileSync(path.join(root, 'src/components/planner/ItineraryRouteMap.tsx'), 'utf8');
  const cssSource = fs.readFileSync(path.join(root, 'src/components/planner/plannerVisual.css'), 'utf8');
  assert.ok(routeMapSource.includes('embeddedSummaryMode'), 'ItineraryRouteMap must accept embeddedSummaryMode prop');
  assert.ok(routeMapSource.includes('planner-route-summary-pill'), 'ItineraryRouteMap must expose explicit planner-route-summary-pill class');
  assert.ok(!cssSource.includes(".xl\\:hidden:has(.tabular-nums)"), 'plannerVisual.css must remove brittle :has(.tabular-nums) hack');
  assert.ok(!cssSource.includes("button[aria-label='Ngày trước trên bản đồ']"), 'plannerVisual.css must remove aria-label :has hack');
});
