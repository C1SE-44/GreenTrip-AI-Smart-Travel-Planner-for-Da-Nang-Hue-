import type { DayRouteResponse, ItineraryDay, RouteTransportMode } from '@/services/itineraryService';
import { resolveTransportLeg, transportRouteMode, type TransportMode, type TransportPreviewResponse } from '@/services/transport';

export const LEG_COLORS = ['#047857', '#0284C7', '#D97706', '#7C3AED', '#E11D48'];

export function legStyle(mode: RouteTransportMode, index: number) {
  return {
    color: LEG_COLORS[index % LEG_COLORS.length],
    weight: mode === 'driving' ? 5.5 : mode === 'transit' ? 4.5 : 4,
    dashArray: mode === 'walking' ? '3, 7' : mode === 'transit' ? '10, 6' : undefined,
  };
}

/** Use exact Google Routes leg geometry and metrics without inventing fallback numbers. */
export function presentRouteLegs(
  route: DayRouteResponse | null,
  day: ItineraryDay | undefined,
  response: TransportPreviewResponse | null,
  confirmed: Record<string, TransportMode>,
  defaultMode: RouteTransportMode
) {
  if (!route) return [];
  const positions = route.route.coordinates.map(([lng, lat]): [number, number] => [lat, lng]);
  const source = day?.stops.filter((stop) => stop.stop_type !== 'rest') || [];
  let sourceCursor = -1;
  const stopIds = route.stops.map((stop) => {
    const index = source.findIndex((item, i) => i > sourceCursor && (item.poi_id === stop.poi_id || item.title === stop.name));
    if (index < 0) return stop.poi_id;
    sourceCursor = index;
    return source[index].stop_id;
  });
  let routeCursor = 0;

  return route.stops.slice(1).map((destination, index) => {
    const origin = route.stops[index];
    const seg = route.segments?.[index];
    const { option } = resolveTransportLeg(response, confirmed, route.day_number, stopIds[index], stopIds[index + 1]);

    let geometry: [number, number][] = [];
    if (seg?.coordinates && seg.coordinates.length >= 2) {
      geometry = seg.coordinates.map(([lng, lat]): [number, number] => [lat, lng]);
    } else if (seg?.status !== 'error' && positions.length >= 2) {
      const nearest = (lat: number, lng: number, from: number) => {
        let best = from;
        let distance = Infinity;
        positions.forEach((point, i) => {
          if (i < from) return;
          const d = (point[0] - lat) ** 2 + (point[1] - lng) ** 2;
          if (d < distance) {
            distance = d;
            best = i;
          }
        });
        return best;
      };
      const start = nearest(origin.latitude, origin.longitude, routeCursor);
      const end = nearest(destination.latitude, destination.longitude, start);
      routeCursor = end;
      if (end > start) {
        geometry = positions.slice(start, end + 1);
      }
    }

    return {
      index,
      geometry,
      option,
      distance: seg?.distance_meters ?? null,
      duration: seg?.duration_seconds ?? null,
      status: seg?.status ?? 'ok',
      errorMessage: seg?.error_message ?? null,
      originId: stopIds[index],
      destinationId: stopIds[index + 1],
      mode: option ? transportRouteMode(option.mode) : defaultMode,
    };
  });
}
