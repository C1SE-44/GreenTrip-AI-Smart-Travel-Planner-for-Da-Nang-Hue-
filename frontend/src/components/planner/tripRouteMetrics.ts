import type { Poi } from '@/data/pois';
import {
  calculateStopsPathKm,
  estimateCarbonFootprint,
  type ItineraryDay,
  type RouteCarbonEstimate,
  type RouteTransportMode,
} from '@/services/itineraryService';
import {
  resolveTransportLeg,
  type TransportMode,
  type TransportPreviewResponse,
} from '@/services/transport';

export interface DayMeasuredRoute {
  distanceKm: number;
  durationSec: number;
  stopsCount: number;
  isFallback?: boolean;
  segmentDistancesKm?: number[];
}

export interface ResolvedLegMetric {
  originId: string;
  destinationId: string;
  distanceKm: number | null;
  durationSec: number | null;
  co2Grams: number | null;
  source: 'saved_leg' | 'measured_route' | 'heuristic';
}

export interface ResolvedDayMetrics {
  dayNumber: number;
  totalRoadKm: number;
  totalDurationSec: number;
  co2Grams: number;
  baselineCarGrams: number;
  savedGrams: number;
  savedPercent: number;
  hasSavedLegOverrides: boolean;
  hasUnavailableLegEmissions: boolean;
  isEstimated: boolean;
  legs: ResolvedLegMetric[];
}

export interface ResolvedTripMetrics {
  perDay: Record<number, ResolvedDayMetrics>;
  totalRoadKm: number;
  carbon: RouteCarbonEstimate;
  hasSavedLegOverrides: boolean;
  hasUnavailableLegEmissions: boolean;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function estimateFallbackDurationSec(distanceKm: number, mode: RouteTransportMode): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 0;
  const distanceMeters = distanceKm * 1000;
  if (mode === 'walking') return Math.max(60, Math.round(distanceMeters / 1.25));
  const avgSpeedKmh = mode === 'transit' ? 20 : mode === 'motorcycle' ? 30 : 28;
  return Math.max(60, Math.round((distanceKm / avgSpeedKmh) * 3600));
}

/**
 * Reconciles day distance, duration, and CO2 across header summary, map pill,
 * segment connectors, and transport drawer using one deterministic priority chain.
 */
export function computeDayHybridMetrics(
  day: ItineraryDay,
  poiById: Map<string, Poi>,
  transportMode: RouteTransportMode,
  measuredRoute: DayMeasuredRoute | undefined,
  transportResponse: TransportPreviewResponse | null,
  confirmedSelections: Record<string, TransportMode>,
  peopleCount = 1,
): ResolvedDayMetrics {
  const safePeople = Math.max(1, Number.isFinite(peopleCount) ? Math.round(peopleCount) : 1);
  const activeStops = day.stops.filter((stop) => stop.stop_type !== 'rest');
  const useMeasuredRoute = Boolean(
    measuredRoute && !measuredRoute.isFallback && Number.isFinite(measuredRoute.distanceKm) && measuredRoute.distanceKm > 0,
  );

  const legs: ResolvedLegMetric[] = [];
  let hasSavedLegOverrides = false;
  let hasUnavailableLegEmissions = false;

  for (let i = 0; i < activeStops.length - 1; i += 1) {
    const origin = activeStops[i];
    const destination = activeStops[i + 1];
    const originId = origin.stop_id || origin.poi_id || '';
    const destinationId = destination.stop_id || destination.poi_id || '';

    const { option } = resolveTransportLeg(
      transportResponse,
      confirmedSelections,
      day.day_number,
      originId,
      destinationId,
    );

    const measuredLegKm =
      useMeasuredRoute && measuredRoute?.segmentDistancesKm?.[i] != null && measuredRoute.segmentDistancesKm[i] > 0
        ? measuredRoute.segmentDistancesKm[i]
        : null;
    const heuristicLegKm = calculateStopsPathKm([origin, destination], poiById, true);

    if (option) {
      hasSavedLegOverrides = true;
      const legDistanceKm =
        option.distance_meters != null && Number.isFinite(option.distance_meters) && option.distance_meters > 0
          ? round1(option.distance_meters / 1000)
          : measuredLegKm != null
            ? round1(measuredLegKm)
            : heuristicLegKm > 0
              ? round1(heuristicLegKm)
              : null;

      let co2Grams: number | null = null;
      if (
        option.emissions_status !== 'UNAVAILABLE' &&
        option.estimated_co2e_kg != null &&
        Number.isFinite(option.estimated_co2e_kg)
      ) {
        co2Grams = Math.round(option.estimated_co2e_kg * 1000 * safePeople);
      } else {
        hasUnavailableLegEmissions = true;
      }

      legs.push({
        originId,
        destinationId,
        distanceKm: legDistanceKm,
        durationSec:
          option.duration_seconds != null && Number.isFinite(option.duration_seconds) && option.duration_seconds > 0
            ? option.duration_seconds
            : legDistanceKm != null
              ? estimateFallbackDurationSec(legDistanceKm, transportMode)
              : null,
        co2Grams,
        source: 'saved_leg',
      });
    } else if (measuredLegKm != null) {
      const roundedLegKm = round1(measuredLegKm);
      legs.push({
        originId,
        destinationId,
        distanceKm: roundedLegKm,
        durationSec: estimateFallbackDurationSec(roundedLegKm, transportMode),
        co2Grams: estimateCarbonFootprint(roundedLegKm * 1000, transportMode, safePeople).co2Grams,
        source: 'measured_route',
      });
    } else {
      const roundedLegKm = heuristicLegKm > 0 ? round1(heuristicLegKm) : null;
      legs.push({
        originId,
        destinationId,
        distanceKm: roundedLegKm,
        durationSec: roundedLegKm != null ? estimateFallbackDurationSec(roundedLegKm, transportMode) : null,
        co2Grams:
          roundedLegKm != null ? estimateCarbonFootprint(roundedLegKm * 1000, transportMode, safePeople).co2Grams : null,
        source: 'heuristic',
      });
    }
  }

  const heuristicDayKm = round1(calculateStopsPathKm(day.stops, poiById, true));

  let totalRoadKm = 0;
  let co2Grams = 0;
  let baselineCarGrams = 0;
  let totalDurationSec = 0;
  let isEstimated = true;

  if (!hasSavedLegOverrides && useMeasuredRoute && measuredRoute) {
    totalRoadKm = round1(measuredRoute.distanceKm);
    const carbon = estimateCarbonFootprint(totalRoadKm * 1000, transportMode, safePeople);
    co2Grams = carbon.co2Grams;
    baselineCarGrams = carbon.baselineCarGrams;
    totalDurationSec =
      measuredRoute.durationSec > 0
        ? measuredRoute.durationSec
        : estimateFallbackDurationSec(totalRoadKm, transportMode);
    isEstimated = false;
  } else if (hasSavedLegOverrides) {
    const legDistanceSum = round1(legs.reduce((sum, leg) => sum + (leg.distanceKm ?? 0), 0));
    totalRoadKm = legDistanceSum > 0 ? legDistanceSum : heuristicDayKm;
    co2Grams = legs.reduce((sum, leg) => sum + (leg.co2Grams ?? 0), 0);
    baselineCarGrams = legs.reduce(
      (sum, leg) =>
        sum +
        (leg.distanceKm != null && leg.co2Grams != null
          ? estimateCarbonFootprint(leg.distanceKm * 1000, 'driving', safePeople).co2Grams
          : 0),
      0,
    );
    totalDurationSec = legs.reduce((sum, leg) => sum + (leg.durationSec ?? 0), 0);
    isEstimated = legs.some((leg) => leg.source === 'heuristic');
  } else {
    totalRoadKm = heuristicDayKm;
    const carbon = estimateCarbonFootprint(totalRoadKm * 1000, transportMode, safePeople);
    co2Grams = carbon.co2Grams;
    baselineCarGrams = carbon.baselineCarGrams;
    totalDurationSec = estimateFallbackDurationSec(totalRoadKm, transportMode);
    isEstimated = true;
  }

  const savedGrams = Math.max(0, baselineCarGrams - co2Grams);
  const savedPercent = baselineCarGrams > 0 ? Math.round((savedGrams / baselineCarGrams) * 100) : 0;

  return {
    dayNumber: day.day_number,
    totalRoadKm,
    totalDurationSec,
    co2Grams,
    baselineCarGrams,
    savedGrams,
    savedPercent,
    hasSavedLegOverrides,
    hasUnavailableLegEmissions,
    isEstimated,
    legs,
  };
}

/**
 * Aggregates day-level Hybrid SSOT metrics across all itinerary days.
 */
export function computeTripHybridMetrics(
  days: ItineraryDay[],
  poiById: Map<string, Poi>,
  transportMode: RouteTransportMode,
  dayRouteMetrics: Record<number, DayMeasuredRoute>,
  transportResponse: TransportPreviewResponse | null,
  confirmedSelections: Record<string, TransportMode>,
  peopleCount = 1,
): ResolvedTripMetrics {
  const perDay: Record<number, ResolvedDayMetrics> = {};
  let totalRoadKm = 0;
  let totalCo2Grams = 0;
  let totalBaselineGrams = 0;
  let hasSavedLegOverrides = false;
  let hasUnavailableLegEmissions = false;

  for (const day of days) {
    const dayMetrics = computeDayHybridMetrics(
      day,
      poiById,
      transportMode,
      dayRouteMetrics[day.day_number],
      transportResponse,
      confirmedSelections,
      peopleCount,
    );
    perDay[day.day_number] = dayMetrics;
    totalRoadKm += dayMetrics.totalRoadKm;
    totalCo2Grams += dayMetrics.co2Grams;
    totalBaselineGrams += dayMetrics.baselineCarGrams;
    hasSavedLegOverrides ||= dayMetrics.hasSavedLegOverrides;
    hasUnavailableLegEmissions ||= dayMetrics.hasUnavailableLegEmissions;
  }

  const roundedTotalKm = round1(totalRoadKm);
  const savedGrams = Math.max(0, totalBaselineGrams - totalCo2Grams);
  const savedPercent = totalBaselineGrams > 0 ? Math.round((savedGrams / totalBaselineGrams) * 100) : 0;

  return {
    perDay,
    totalRoadKm: roundedTotalKm,
    carbon: {
      distanceKm: Math.round(roundedTotalKm * 100) / 100,
      co2Grams: totalCo2Grams,
      baselineCarGrams: totalBaselineGrams,
      savedGrams,
      savedPercent,
    },
    hasSavedLegOverrides,
    hasUnavailableLegEmissions,
  };
}
