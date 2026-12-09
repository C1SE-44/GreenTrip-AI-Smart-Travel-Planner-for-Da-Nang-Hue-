import { distanceKm, type DayRouteResponse, type ItineraryDay, type RouteTransportMode } from '@/services/itineraryService';
import { resolveTransportLeg, transportRouteMode, type TransportMode, type TransportPreviewResponse } from '@/services/transport';

export const LEG_COLORS = ['#047857', '#0284C7', '#D97706', '#7C3AED', '#E11D48'];
export function legStyle(mode: RouteTransportMode, index: number) {
  return { color: LEG_COLORS[index % LEG_COLORS.length], weight: mode === 'driving' ? 5.5 : mode === 'transit' ? 4.5 : 4, dashArray: mode === 'walking' ? '3, 7' : mode === 'transit' ? '10, 6' : undefined };
}
export function estimateFallbackRoute(stops: DayRouteResponse['stops']) {
  const meters = stops.slice(1).reduce((sum, stop, index) => sum + (distanceKm(stops[index], stop) || 0) * 1250, 0);
  return { distance_meters: Math.round(meters), duration_seconds: Math.round(meters / 8.33) };
}

/** Slice the existing provider geometry in travel order; never invent a different routing engine. */
export function presentRouteLegs(route: DayRouteResponse | null, day: ItineraryDay | undefined, response: TransportPreviewResponse | null, confirmed: Record<string, TransportMode>, defaultMode: RouteTransportMode) {
  if (!route) return [];
  const positions = route.route.coordinates.map(([lng, lat]): [number, number] => [lat, lng]);
  const source = day?.stops.filter(stop => stop.stop_type !== 'rest') || [];
  let sourceCursor = -1;
  const stopIds = route.stops.map(stop => {
    const index = source.findIndex((item, i) => i > sourceCursor && (item.poi_id === stop.poi_id || item.title === stop.name));
    if (index < 0) return stop.poi_id;
    sourceCursor = index; return source[index].stop_id;
  });
  let routeCursor = 0;
  return route.stops.slice(1).map((destination, index) => {
    const origin = route.stops[index];
    const { option } = resolveTransportLeg(response, confirmed, route.day_number, stopIds[index], stopIds[index + 1]);
    const nearest = (lat: number, lng: number, from: number) => {
      let best = from, distance = Infinity;
      positions.forEach((point, i) => { if (i < from) return; const d = (point[0] - lat) ** 2 + (point[1] - lng) ** 2; if (d < distance) { distance = d; best = i; } });
      return best;
    };
    const start = nearest(origin.latitude, origin.longitude, routeCursor);
    const end = nearest(destination.latitude, destination.longitude, start);
    routeCursor = end;
    const geometry: [number, number][] = end > start ? positions.slice(start, end + 1) : [[origin.latitude, origin.longitude], [destination.latitude, destination.longitude]];
    const estimated = estimateFallbackRoute([origin, destination]);
    return { index, geometry, option, distance: option?.distance_meters ?? route.segments?.[index]?.distance_meters ?? estimated.distance_meters, originId: stopIds[index], destinationId: stopIds[index + 1], mode: option ? transportRouteMode(option.mode) : defaultMode };
  });
}
