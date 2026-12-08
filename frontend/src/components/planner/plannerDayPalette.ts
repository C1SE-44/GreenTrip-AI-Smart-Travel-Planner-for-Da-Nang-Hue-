import type { Poi } from '@/data/pois';
import type { ItineraryStop, RouteTransportMode } from '@/services/itineraryService';
import type { TransportMode } from '@/services/transport';

export interface PlannerDayColor {
  hex: string;
  softBg: string;
  border: string;
  text: string;
  label: string;
}

/**
 * High-contrast WCAG AA palette (white text >= 4.5:1 on solid `hex`)
 * shared consistently across day pills, timeline badges, map pins, and polylines.
 */
export const PLANNER_DAY_PALETTE: readonly PlannerDayColor[] = [
  { hex: '#047857', softBg: '#ECFDF5', border: '#A7F3D0', text: '#065F46', label: 'Xanh lá' },
  { hex: '#0369A1', softBg: '#F0F9FF', border: '#BAE6FD', text: '#075985', label: 'Xanh biển' },
  { hex: '#B45309', softBg: '#FFFBEB', border: '#FDE68A', text: '#92400E', label: 'Hổ phách' },
  { hex: '#6D28D9', softBg: '#F5F3FF', border: '#DDD6FE', text: '#5B21B6', label: 'Tím' },
  { hex: '#BE123C', softBg: '#FFF1F2', border: '#FECDD3', text: '#9F1239', label: 'Đỏ hoa hồng' },
] as const;

export function getDayColor(dayNumber: number): PlannerDayColor {
  const safeDay = Number.isFinite(dayNumber) ? Math.max(1, Math.trunc(dayNumber)) : 1;
  return PLANNER_DAY_PALETTE[(safeDay - 1) % PLANNER_DAY_PALETTE.length];
}

function normalizeCityLabel(city?: string | null): string | null {
  if (!city) return null;
  const trimmed = city.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.includes('huế') || lower === 'hue' || lower.includes('thừa thiên')) return 'Huế';
  if (lower.includes('đà nẵng') || lower.includes('da nang')) return 'Đà Nẵng';
  return trimmed;
}

function normalizeThemeCategory(rawCategory?: string | null): string | null {
  if (!rawCategory) return null;
  const normalized = rawCategory.toLowerCase().replace(/[-_]/g, ' ').trim();
  if (!normalized) return null;
  if (normalized.includes('luu tru') || normalized.includes('lưu trú') || normalized.includes('hotel') || normalized.includes('homestay') || normalized.includes('resort')) {
    return 'Lưu trú';
  }
  if (normalized.includes('quan an') || normalized.includes('quán ăn') || normalized.includes('ẩm thực') || normalized.includes('am thuc') || normalized.includes('food') || normalized.includes('restaurant')) {
    return 'Ẩm thực';
  }
  if (normalized.includes('ca phe') || normalized.includes('cà phê') || normalized.includes('coffee')) {
    return 'Cà phê';
  }
  if (normalized.includes('di tich') || normalized.includes('di tích') || normalized.includes('lăng') || normalized.includes('đại nội')) {
    return 'Di tích';
  }
  if (normalized.includes('chua') || normalized.includes('chùa')) {
    return 'Chùa';
  }
  if (normalized.includes('lang nghe') || normalized.includes('làng nghề')) {
    return 'Làng nghề';
  }
  if (normalized.includes('bien') || normalized.includes('biển')) {
    return 'Biển';
  }
  if (normalized.includes('canh quan') || normalized.includes('cảnh quan')) {
    return 'Cảnh quan';
  }
  return null;
}

/**
 * Derives a short Vietnamese day subtitle strictly from real stops/POIs already in that day.
 */
export function buildAutoDayTheme(
  stops: ItineraryStop[],
  poiLookup: Map<string, Poi>,
): string | null {
  const activeStops = stops.filter((stop) => stop.stop_type !== 'rest');
  if (activeStops.length === 0) return null;

  const cities: string[] = [];
  const categoryCounts = new Map<string, number>();

  for (const stop of activeStops) {
    const matched = stop.poi_id ? poiLookup.get(stop.poi_id) : undefined;
    const cityLabel = normalizeCityLabel(matched?.city ?? stop.city);
    if (cityLabel && !cities.includes(cityLabel)) {
      cities.push(cityLabel);
    }

    const categoryLabel = normalizeThemeCategory(matched?.category ?? stop.category);
    if (categoryLabel && categoryLabel !== 'Lưu trú') {
      categoryCounts.set(categoryLabel, (categoryCounts.get(categoryLabel) ?? 0) + 1);
    }
  }

  if (cities.length >= 2) {
    return cities.slice(0, 2).join(' → ');
  }

  const topCategories = [...categoryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([label]) => label);

  const city = cities[0];
  if (topCategories.length > 0 && city) {
    return `${topCategories.join(' & ')} · ${city}`;
  }
  if (topCategories.length > 0) {
    return topCategories.join(' & ');
  }
  return city ?? null;
}

export interface GoogleMapsWaypointInput {
  name: string;
  lat?: number | null;
  lng?: number | null;
}

function formatGoogleMapsPoint(point: GoogleMapsWaypointInput): string {
  if (
    typeof point.lat === 'number' &&
    typeof point.lng === 'number' &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    (point.lat !== 0 || point.lng !== 0)
  ) {
    return `${point.lat},${point.lng}`;
  }
  return point.name.trim();
}

export function buildGoogleMapsLegUrl(
  origin: GoogleMapsWaypointInput,
  destination: GoogleMapsWaypointInput,
  mode: RouteTransportMode | TransportMode = 'motorcycle',
): string {
  const travelMode =
    mode === 'walking'
      ? 'walking'
      : mode === 'transit' || mode === 'TRAIN'
        ? 'transit'
        : 'driving';

  const originParam = encodeURIComponent(formatGoogleMapsPoint(origin));
  const destParam = encodeURIComponent(formatGoogleMapsPoint(destination));
  return `https://www.google.com/maps/dir/?api=1&origin=${originParam}&destination=${destParam}&travelmode=${travelMode}`;
}

export function buildGoogleMapsDestinationUrl(destination: GoogleMapsWaypointInput): string {
  const destParam = encodeURIComponent(formatGoogleMapsPoint(destination));
  return `https://www.google.com/maps/dir/?api=1&destination=${destParam}`;
}

export function stepPreviewStopIndex(currentIndex: number, delta: -1 | 1, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const safeTotal = Math.trunc(total);
  const safeCurrent = Number.isFinite(currentIndex) ? Math.trunc(currentIndex) : 0;
  return ((safeCurrent + delta) % safeTotal + safeTotal) % safeTotal;
}
