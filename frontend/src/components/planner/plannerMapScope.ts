import type { Poi } from '@/data/pois';

export function hasBothPlannerCities(points: ReadonlyArray<{ city: string }>): boolean {
  return points.some((point) => point.city === 'Đà Nẵng') && points.some((point) => point.city === 'Huế');
}

export function plannerScopeNeedsFit(previousScope: string, nextScope: string, previousSize: string, nextSize: string) {
  return Boolean(nextSize) && (previousScope !== nextScope || previousSize !== nextSize);
}

export function validPlannerPois(pois: Poi[]): Poi[] {
  const seen = new Set<string>();
  return pois.filter((poi) => {
    if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lng) || Math.abs(poi.lat) > 90 || Math.abs(poi.lng) > 180 || seen.has(String(poi.id))) return false;
    seen.add(String(poi.id));
    return true;
  });
}

/** Screen-space grouping for overview symbols only; underlying POIs stay intact. */
export function groupOverviewPoints<T extends { id: string; x: number; y: number }>(points: T[], radius = 64): T[][] {
  const groups: T[][] = [];
  for (const point of [...points].sort((a, b) => a.id.localeCompare(b.id))) {
    const group = groups.find(([anchor]) => Math.hypot(anchor.x - point.x, anchor.y - point.y) < radius);
    if (group) group.push(point); else groups.push([point]);
  }
  return groups;
}

export function groupPlannerMapPoints<T extends { id: string; x: number; y: number; city: string }>(points: T[], zoom: number): T[][] {
  if (zoom >= 15.5) return points.map((point) => [point]);
  if (zoom >= 11.5) return groupOverviewPoints(points, 44);
  const cities = new Map<string, T[]>();
  points.forEach((point) => { cities.set(point.city, [...(cities.get(point.city) || []), point]); });
  return [...cities.values()];
}
