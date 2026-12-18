import { fetchJson } from '@/lib/api';
import type { Poi } from '@/data/pois';

const HOTSPOT_PEAK_PATTERNS: ReadonlyArray<{ pattern: RegExp; windows: ReadonlyArray<[number, number]> }> = [
  { pattern: /đại nội|hoàng thành/i, windows: [[540, 690], [870, 960]] },
  { pattern: /cầu rồng/i, windows: [[1170, 1290]] },
  { pattern: /bà nà|cầu vàng/i, windows: [[510, 870]] },
  { pattern: /linh ứng.*(?:sơn trà|bãi bụt)|bán đảo sơn trà/i, windows: [[570, 690], [930, 1050]] },
  { pattern: /thiên mụ/i, windows: [[570, 690], [960, 1050]] },
  { pattern: /mỹ khê|ngũ hành sơn|chợ hàn|chợ cồn|chợ đông ba/i, windows: [[570, 720], [990, 1110]] },
];

function isPoiCrowdedHotspot(poi: Pick<Poi, 'name' | 'popularityScore'>): boolean {
  if (HOTSPOT_PEAK_PATTERNS.some((rule) => rule.pattern.test(poi.name || ''))) return true;
  return typeof poi.popularityScore === 'number' && Number.isFinite(poi.popularityScore) && poi.popularityScore >= 3.85;
}

function isStopInCrowdPeak(startTime: string | null | undefined, poi: Pick<Poi, 'name' | 'popularityScore'>): boolean {
  if (!startTime) return false;
  const m = startTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return false;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  const rule = HOTSPOT_PEAK_PATTERNS.find((r) => r.pattern.test(poi.name || ''));
  const windows: ReadonlyArray<[number, number]> = rule ? rule.windows : isPoiCrowdedHotspot(poi) ? [[570, 690], [960, 1080]] : [];
  return windows.some(([s, e]) => mins >= s && mins <= e);
}

function evaluateStopLocalAuthentic(
  poi: Pick<Poi, 'city' | 'category' | 'lng' | 'ecoScore' | 'popularityScore' | 'localBusinessType'>
): { isLocalAuthentic: boolean; isCraftVillage: boolean; badgeLabel: string | null } {
  const isHue = /huế|hue/i.test(poi.city || '');
  const isWestHan =
    !isHue &&
    typeof poi.lng === 'number' &&
    Number.isFinite(poi.lng) &&
    poi.lng < 108.224 &&
    poi.category === 'quan-an';
  const isCraftVillage = poi.localBusinessType === 'craft_workshop';
  const pop = poi.popularityScore;
  const isCrowded = typeof pop === 'number' && Number.isFinite(pop) && pop >= 3.85;
  const isLowCrowd = typeof pop === 'number' && Number.isFinite(pop) && pop <= 3.65;
  const isLocalAuthentic =
    isCraftVillage || (!isCrowded && (isWestHan || (isLowCrowd && (poi.ecoScore || 0) >= 70)));
  const badgeLabel = isCraftVillage
    ? 'Làng nghề ít đông'
    : isWestHan
      ? 'Bản địa Tây sông Hàn'
      : isLocalAuthentic
        ? 'Bản địa ít đông'
        : null;
  return { isLocalAuthentic, isCraftVillage, badgeLabel };
}
import type { UserTrip } from '@/pages/ExplorePage';
import { canonicalIsoDate, dateAt, vietnamNow } from '@/utils/tripDates';
import { extractTripMetadata, guestClaimOwnerKey } from '@/utils/accountTrips';

export interface RouteStop {
  order: number;
  poi_id: string;
  name: string;
  latitude: number;
  longitude: number;
}

export interface RouteGeometry {
  type: 'LineString';
  coordinates: [number, number][]; // GeoJSON format: [longitude, latitude]
}

export interface TransportModeOption {
  mode: string;
  label: string;
  icon: string;
  duration_seconds: number;
  duration_text: string;
  transit_duration_seconds?: number;
  transfer_duration_seconds?: number;
  distance_meters: number;
  estimated_cost_vnd: number;
  carbon_g: number;
  carbon_kg: number;
  score: number;
  is_feasible: boolean;
  feasibility_note: string;
  recommendation_type: 'best_match' | 'cost_saving' | 'eco_friendly' | 'alternative';
  reason: string;
  is_verified_schedule?: boolean;
  is_estimated_cost?: boolean;
  fare_tier_note?: string;
  data_source?: string;
}

export interface RouteSegment {
  segment_index: number;
  from_stop: RouteStop;
  to_stop: RouteStop;
  distance_meters: number;
  duration_seconds: number;
  transit_duration_seconds?: number;
  transfer_duration_seconds?: number;
  is_intercity: boolean;
  recommended_mode: string;
  selected_mode: string;
  options: TransportModeOption[];
}

export type TransportPriorityProfile = 'balanced' | 'eco_priority' | 'budget_constrained' | 'fastest';

export interface DayRouteResponse {
  itinerary_id: string;
  day_number: number;
  total_days?: number;
  total_stops: number;
  stops: RouteStop[];
  route: RouteGeometry;
  distance_meters: number;
  duration_seconds: number;
  total_trip_duration_seconds?: number;
  is_fallback?: boolean;
  routing_provider?: string;
  segments?: RouteSegment[];
  day_total_cost_vnd?: number;
  day_total_carbon_kg?: number;
  priority_profile?: TransportPriorityProfile;
}

export function shouldFetchPersistedDayRoute(
  itineraryId: string,
  liveStopCount: number,
  hasExplicitDays: boolean
): boolean {
  if (liveStopCount > 0) return false;
  if (hasExplicitDays || isClientDraftTripId(itineraryId)) return false;
  return itineraryId.trim().length > 0;
}

/**
 * Fetch ordered route geometry and stops for a specific day of an itinerary.
 * Backend endpoint: GET /itineraries/{itinerary_id}/days/{day_number}/route
 */
export async function fetchDayRoute(
  itineraryId: string,
  dayNumber: number,
  signal?: AbortSignal,
  priorityProfile: TransportPriorityProfile = 'balanced'
): Promise<DayRouteResponse> {
  const cleanItinId = encodeURIComponent(itineraryId.trim());
  return fetchJson<DayRouteResponse>(
    `/itineraries/${cleanItinId}/days/${dayNumber}/route?profile=${encodeURIComponent(priorityProfile)}`,
    { signal }
  );
}

/**
 * Update transport mode for a specific segment on an itinerary day.
 * Backend endpoint: POST /itineraries/{itinerary_id}/days/{day_number}/segment-transport
 */
export async function updateSegmentTransport(
  itineraryId: string,
  dayNumber: number,
  segmentIndex: number,
  selectedMode: string,
  priorityProfile: TransportPriorityProfile = 'balanced'
): Promise<DayRouteResponse> {
  const cleanItinId = encodeURIComponent(itineraryId.trim());
  return fetchJson<DayRouteResponse>(
    `/itineraries/${cleanItinId}/days/${dayNumber}/segment-transport`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        segment_index: segmentIndex,
        selected_mode: selectedMode,
        priority_profile: priorityProfile,
      }),
    }
  );
}

/**
 * Compute day route geometry & per-leg transport recommendations for live itinerary stops.
 * Backend endpoint: POST /itineraries/compute
 */
async function fetchOsrmFallbackRoute(
  stops: RouteStop[],
  priorityProfile: TransportPriorityProfile,
  itineraryId?: string,
  dayNumber?: number,
  signal?: AbortSignal
): Promise<DayRouteResponse | null> {
  if (stops.length < 2 || signal?.aborted || typeof fetch !== 'function') return null;

  const coordStr = stops
    .map((s) => `${Number(s.longitude).toFixed(6)},${Number(s.latitude).toFixed(6)}`)
    .join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 5000);
  const onParentAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const res = await fetch(url, { signal: timeoutController.signal });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
      }>;
    };
    const primary = payload?.code === 'Ok' ? payload.routes?.[0] : undefined;
    const coordinates = primary?.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

    return {
      itinerary_id: itineraryId || 'dynamic',
      day_number: dayNumber || 1,
      total_stops: stops.length,
      stops,
      route: {
        type: 'LineString',
        coordinates,
      },
      distance_meters: Math.round(Number(primary?.distance) || 0),
      duration_seconds: Math.round(Number(primary?.duration) || 0),
      is_fallback: false,
      routing_provider: 'osrm_public',
      segments: [],
      priority_profile: priorityProfile,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function computeDynamicRoute(
  stops: RouteStop[],
  priorityProfile: TransportPriorityProfile = 'balanced',
  itineraryId?: string,
  dayNumber?: number,
  signal?: AbortSignal
): Promise<DayRouteResponse> {
  try {
    const result = await fetchJson<DayRouteResponse>('/itineraries/compute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        stops,
        priority_profile: priorityProfile,
        ...(itineraryId ? { itinerary_id: itineraryId } : {}),
        ...(dayNumber ? { day_number: dayNumber } : {}),
      }),
    });
    const isStraightFallback =
      Boolean(result?.is_fallback) &&
      (result?.route?.coordinates?.length ?? 0) <= stops.length &&
      stops.length >= 2;
    if (!isStraightFallback) {
      return result;
    }
    const osrm = await fetchOsrmFallbackRoute(stops, priorityProfile, itineraryId, dayNumber, signal);
    return osrm || result;
  } catch (err) {
    if (signal?.aborted) throw err;
    const osrm = await fetchOsrmFallbackRoute(stops, priorityProfile, itineraryId, dayNumber, signal);
    if (osrm) return osrm;
    throw err;
  }
}


export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0 phút';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours} giờ ${remMinutes}p` : `${hours} giờ`;
}

export function formatDistance(meters: number): string {
  if (meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km.toFixed(1)} km`;
}

export interface ComputedRouteResult {
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  durationText: string;
}

function calculateHaversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// High-fidelity road corridor waypoints [lat, lng] along QL1A hugging the land and coast, never crossing open water
export const HIGHWAY_QL1A_DANANG_HUE: [number, number][] = [
  [16.0685, 108.1835], // Cầu vượt Ngã Ba Huế (Trung tâm Đà Nẵng)
  [16.0780, 108.1750], // Bến xe Trung tâm Đà Nẵng
  [16.0900, 108.1680], // Đường Tôn Đức Thắng (Hòa Khánh Nam)
  [16.1150, 108.1550], // Đường Nguyễn Lương Bằng (Liên Chiểu)
  [16.1360, 108.1360], // Cầu Nam Ô / Ngã ba Nguyễn Tất Thành
  [16.1600, 108.1250], // Chân đèo Hải Vân / Kim Liên
  [16.1820, 108.1180], // Dốc đèo Hải Vân Nam
  [16.1950, 108.1150], // Đỉnh đèo / Hầm Hải Vân
  [16.2300, 108.0100], // Thị trấn Lăng Cô
  [16.2650, 107.9700], // Đèo Phú Gia
  [16.2880, 107.9150], // Đèo Phước Tượng
  [16.3050, 107.8650], // Thị trấn Phú Lộc / Cầu Hai
  [16.3250, 107.8200], // QL1A phía nam bờ Đầm Cầu Hai
  [16.3450, 107.7700], // QL1A ven chân núi Lộc Điền
  [16.3650, 107.7300], // Ga Nong
  [16.3880, 107.6950], // Thị xã Hương Thủy / Sân bay Phú Bài
  [16.4150, 107.6550], // Hương Thủy QL1A
  [16.4450, 107.6100], // Cửa ngõ An Cựu / TP Huế
  [16.4650, 107.5900], // Trung tâm TP Huế
];

// Đường tránh Vịnh Đà Nẵng: Tuyệt đối không vẽ đường thẳng cắt ngang mặt nước vịnh
export const DA_NANG_BAY_LAND_BYPASS: [number, number][] = [
  [16.1360, 108.1360], // Cầu Nam Ô
  [16.1150, 108.1550], // Nguyễn Lương Bằng
  [16.0900, 108.1680], // Tôn Đức Thắng
  [16.0780, 108.1750], // Bến xe Trung tâm Đà Nẵng
  [16.0685, 108.1835], // Cầu vượt Ngã Ba Huế
  [16.0650, 108.1980], // Đường Điện Biên Phủ
  [16.0620, 108.2120], // Trung tâm Hải Châu
];

export function buildRoadCorridor(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): [number, number][] {
  // Tuyến Đà Nẵng <-> Huế (vượt Đèo Hải Vân, Lăng Cô, vòng qua chân núi tránh Đầm Cầu Hai)
  const isFromDaNang = fromLat < 16.22 && fromLng > 108.0;
  const isToHue = toLat > 16.32 && toLng < 107.8;
  const isFromHue = fromLat > 16.32 && fromLng < 107.8;
  const isToDaNang = toLat < 16.22 && toLng > 108.0;

  if (isFromDaNang && isToHue) {
    return HIGHWAY_QL1A_DANANG_HUE.map(([lat, lng]) => [lat, lng]);
  }
  if (isFromHue && isToDaNang) {
    return HIGHWAY_QL1A_DANANG_HUE.slice().reverse().map(([lat, lng]) => [lat, lng]);
  }

  // Kết nối giữa Bắc Đà Nẵng (Nam Ô / Hải Vân) và Nam/Đông Đà Nẵng (Hải Châu / Thanh Khê / Sơn Trà)
  // Tuyệt đối không để đường cắt ngang mặt biển Vịnh Đà Nẵng
  const isNorthFrom = fromLat > 16.12 && fromLng < 108.15;
  const isSouthTo = toLat <= 16.10 && toLng >= 108.16;
  const isSouthFrom = fromLat <= 16.10 && fromLng >= 108.16;
  const isNorthTo = toLat > 16.12 && toLng < 108.15;

  if (isNorthFrom && isSouthTo) {
    return DA_NANG_BAY_LAND_BYPASS.map(([lat, lng]) => [lat, lng]);
  }
  if (isSouthFrom && isNorthTo) {
    return DA_NANG_BAY_LAND_BYPASS.slice().reverse().map(([lat, lng]) => [lat, lng]);
  }

  // Đi trong cùng thành phố / khu vực: tạo 2 điểm uốn cong tự nhiên theo đường phố
  const dLat = toLat - fromLat;
  const dLng = toLng - fromLng;
  const dist = Math.hypot(dLat, dLng);

  if (dist > 0.005) {
    const offset = Math.min(dist * 0.18, 0.005);
    const p1: [number, number] = [fromLat + dLat * 0.35 + offset, fromLng + dLng * 0.35 - offset * 0.5];
    const p2: [number, number] = [fromLat + dLat * 0.70 - offset * 0.5, fromLng + dLng * 0.70 + offset];
    return [p1, p2];
  }

  return [];
}

const SAMPLE_DAY_ROUTES: Record<number, { coords: [number, number][]; dist: number; dur: number }> = {
  1: {
    // Ngày 1: Cầu Rồng -> Chợ Hàn -> Chùa Linh Ứng Bãi Bụt
    coords: [
      [16.0611, 108.2270],
      [16.0645, 108.2250],
      [16.0678, 108.2208],
      [16.0750, 108.2280],
      [16.0850, 108.2350],
      [16.0950, 108.2550],
      [16.1005, 108.2778],
    ],
    dist: 13900,
    dur: 1105,
  },
  2: {
    // Ngày 2: Ngũ Hành Sơn -> Bãi biển Mỹ Khê
    coords: [
      [16.0044, 108.2635],
      [16.0200, 108.2580],
      [16.0350, 108.2500],
      [16.0500, 108.2450],
      [16.0592, 108.2435],
    ],
    dist: 8200,
    dur: 720,
  },
  3: {
    // Ngày 3: Bà Nà Hills
    coords: [
      [16.0680, 108.2220],
      [16.0500, 108.1500],
      [16.0200, 108.0800],
      [15.9988, 107.9960],
    ],
    dist: 36000,
    dur: 2700,
  },
  4: {
    // Ngày 4: Đại Nội Huế -> Chùa Thiên Mụ -> Chợ Đông Ba Huế
    coords: [
      [16.4699, 107.5779],
      [16.4600, 107.5600],
      [16.4533, 107.5451],
      [16.4620, 107.5680],
      [16.4719, 107.5878],
    ],
    dist: 9800,
    dur: 840,
  },
  5: {
    // Ngày 5: Lăng Khải Định -> Lăng Tự Đức
    coords: [
      [16.3989, 107.5904],
      [16.4150, 107.5800],
      [16.4331, 107.5658],
    ],
    dist: 7600,
    dur: 680,
  },
};

/**
 * Cache in-memory tuyến đường phía Frontend để chuyển ngày / chuyển tab tức thì (0ms)
 */
const routeMemoryCache = new Map<string, ComputedRouteResult>();

/**
 * Xây dựng lộ trình dự phòng tuân thủ nghiêm ngặt mạng lưới đường bộ trên đất liền,
 * tuyệt đối không vẽ đường thẳng bay ngang biển Vịnh Đà Nẵng hay Đầm Cầu Hai.
 */
export function buildFallbackRoadCorridor(
  stops: { latitude?: number | null; longitude?: number | null; [key: string]: unknown }[]
): ComputedRouteResult {
  const validStops = stops
    .filter((s) => s.latitude != null && s.longitude != null && Number.isFinite(s.latitude) && Number.isFinite(s.longitude))
    .map((s) => ({ latitude: Number(s.latitude), longitude: Number(s.longitude) }));

  if (validStops.length < 2) {
    return {
      coordinates: validStops.map((s) => [s.latitude, s.longitude]),
      distanceMeters: 0,
      durationSeconds: 0,
      durationText: '',
    };
  }

  const fullCoords: [number, number][] = [];
  let totalDistMeters = 0;

  for (let i = 0; i < validStops.length - 1; i++) {
    const from = validStops[i];
    const to = validStops[i + 1];

    if (i === 0) {
      fullCoords.push([from.latitude, from.longitude]);
    }

    const corridor = buildRoadCorridor(from.latitude, from.longitude, to.latitude, to.longitude);
    fullCoords.push(...corridor);
    fullCoords.push([to.latitude, to.longitude]);

    const legDist = calculateHaversineMeters(from.latitude, from.longitude, to.latitude, to.longitude) * 1.25;
    totalDistMeters += legDist;
  }

  const durationSec = Math.max(300, Math.round((totalDistMeters / 1000 / 45) * 3600));

  return {
    coordinates: fullCoords,
    distanceMeters: Math.round(totalDistMeters),
    durationSeconds: durationSec,
    durationText: `${formatDuration(durationSec)} (${formatDistance(totalDistMeters)})`,
  };
}

/**
 * Tính toán tọa độ đường đi (Leaflet [lat, lng]) từ danh sách điểm dừng qua GreenTrip BE hoặc OSRM
 */
export async function getRoutePositionsForStops(
  stops: { latitude?: number | null; longitude?: number | null; poi_id?: string | null; stop_id?: string; title?: string; name?: string }[],
  itineraryId?: string,
  dayNumber?: number
): Promise<ComputedRouteResult> {
  const validStops = stops
    .filter((s) => s.latitude != null && s.longitude != null && Number.isFinite(s.latitude) && Number.isFinite(s.longitude))
    .map((s, idx) => ({
      order: idx + 1,
      poi_id: s.poi_id || s.stop_id || `stop-${idx}`,
      name: s.title || s.name || `Điểm ${idx + 1}`,
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
    }));

  if (validStops.length < 2) {
    const singleCoords: [number, number][] = validStops.map((s) => [s.latitude, s.longitude]);
    return {
      coordinates: singleCoords,
      distanceMeters: 0,
      durationSeconds: 0,
      durationText: '',
    };
  }

  // 1. Kiểm tra cache phía Frontend để phản hồi tức thì
  const cacheKey = `${itineraryId || 'anon'}-${dayNumber || 0}-${validStops.map((s) => `${s.latitude.toFixed(5)},${s.longitude.toFixed(5)}`).join(';')}`;
  if (routeMemoryCache.has(cacheKey)) {
    return routeMemoryCache.get(cacheKey)!;
  }

  // 2. Thử gọi backend /api/itineraries/{id}/days/{day}/route nếu là chuyến đi mẫu có sẵn trong DB
  if (itineraryId && typeof dayNumber === 'number' && dayNumber >= 1 && (itineraryId.startsWith('sample-') || itineraryId.startsWith('trip-danang'))) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const resp = await fetchDayRoute(itineraryId, dayNumber, controller.signal);
      clearTimeout(timer);
      if (resp?.route?.coordinates && resp.route.coordinates.length >= 2) {
        const coords: [number, number][] = resp.route.coordinates.map(([lng, lat]) => [lat, lng]);
        const dist = resp.distance_meters || 0;
        const dur = resp.duration_seconds || 0;
        const result: ComputedRouteResult = {
          coordinates: coords,
          distanceMeters: dist,
          durationSeconds: dur,
          durationText: `${formatDuration(dur)} (${formatDistance(dist)})`,
        };
        routeMemoryCache.set(cacheKey, result);
        return result;
      }
    } catch {
      // Tiếp tục qua compute API
    }
  }

  // 3. Gọi backend /itineraries/compute với danh sách stops (timeout 9s để OSRM tính toán đầy đủ hàng nghìn điểm GPS)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const computed = await fetchJson<DayRouteResponse>('/itineraries/compute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stops: validStops }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (computed?.route?.coordinates && computed.route.coordinates.length >= 2) {
      const coords: [number, number][] = computed.route.coordinates.map(([lng, lat]) => [lat, lng]);
      const dist = computed.distance_meters || 0;
      const dur = computed.duration_seconds || 0;
      const result: ComputedRouteResult = {
        coordinates: coords,
        distanceMeters: dist,
        durationSeconds: dur,
        durationText: `${formatDuration(dur)} (${formatDistance(dist)})`,
      };
      routeMemoryCache.set(cacheKey, result);
      return result;
    }
  } catch {
    // Tiếp tục qua fallback
  }

  // 4. Nếu là chuyến đi mẫu Ngày 1 và không có tọa độ cá nhân đặc biệt, dùng lộ trình mẫu của Lợi
  if (typeof dayNumber === 'number' && SAMPLE_DAY_ROUTES[dayNumber]) {
    const tmpl = SAMPLE_DAY_ROUTES[dayNumber];
    const isSampleTrip = Boolean(itineraryId && (itineraryId.startsWith('sample-') || itineraryId.startsWith('trip-danang')));
    if (isSampleTrip && dayNumber === 1 && validStops.length <= 4) {
      const allInDaNang = validStops.every((s) => s.latitude < 16.2 && s.longitude > 108.0);
      if (allInDaNang) {
        const result: ComputedRouteResult = {
          coordinates: tmpl.coords,
          distanceMeters: tmpl.dist,
          durationSeconds: tmpl.dur,
          durationText: `${formatDuration(tmpl.dur)} (${formatDistance(tmpl.dist)})`,
        };
        routeMemoryCache.set(cacheKey, result);
        return result;
      }
    }
  }

  // 5. Fallback chuẩn: Tạo đường đi thực tế men theo các hành lang QL1A trên đất liền, tuyệt đối không ra biển
  const fallbackResult = buildFallbackRoadCorridor(validStops);
  routeMemoryCache.set(cacheKey, fallbackResult);
  return fallbackResult;
}

export type ItineraryStopType = 'poi' | 'rest' | 'custom';

export interface ItineraryStop {
  stop_id: string;
  poi_id: string | null;
  title: string;
  city: string | null;
  address: string | null;
  category: string | null;
  stop_type: ItineraryStopType;
  source: 'idea' | 'manual' | 'assistant';
  sequence: number;
  duration_minutes: number | null;
  start_time: string | null;
  end_time: string | null;
  comment: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface ItineraryDay {
  day_id: string;
  day_number: number;
  date: string | null;
  title: string;
  note?: string;
  stops: ItineraryStop[];
}

export interface TripItinerary {
  trip_id: string;
  title: string;
  destination: string;
  start_date: string | null;
  days_count: number;
  days: ItineraryDay[];
  metadata?: Record<string, unknown> | null;
  updated_at?: string | null;
  expected_updated_at?: string | null;
}

export function createEmptyItinerary(trip: UserTrip): TripItinerary {
  const count = Math.max(1, Math.min(31, trip.daysCount || 1));
  const start = canonicalIsoDate(trip.startDate);
  return {
    trip_id: trip.id,
    title: trip.title,
    destination: trip.destination,
    start_date: start,
    days_count: count,
    days: Array.from({ length: count }, (_, index) => ({
      day_id: `${trip.id}-day-${index + 1}`,
      day_number: index + 1,
      date: start ? dateAt(start, index) : null,
      title: '',
      note: '',
      stops: [],
    })),
  };
}

export function matchPoiForStop(
  rawId?: string | null,
  rawName?: string | null,
  allPois: Poi[] = []
): Poi | undefined {
  if (allPois.length === 0) return undefined;
  if (rawId) {
    const byId = allPois.find((p) => p.id === rawId);
    if (byId) return byId;
  }
  const key = (rawName || '').trim().toLowerCase();
  if (!key) return undefined;
  const exact = allPois.find((p) => p.name.trim().toLowerCase() === key);
  if (exact) return exact;

  const cleanTokens = [
    key,
    ...key
      .replace(/\([^)]*\)/g, '')
      .split(/[&–-]/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 5),
  ];

  return allPois.find((p) => {
    const pName = p.name.trim().toLowerCase();
    return cleanTokens.some((tok) => (tok.length >= 5 && pName.includes(tok)) || (pName.length >= 5 && tok.includes(pName)));
  });
}

export function hydrateItineraryWithPois(
  itinerary: TripItinerary,
  allPois: Poi[]
): { itinerary: TripItinerary; changed: boolean } {
  if (allPois.length === 0) return { itinerary, changed: false };
  let changed = false;
  const days = itinerary.days.map((day) => {
    const stops = day.stops.map((stop) => {
      if (stop.stop_type === 'rest') return stop;
      const hasValidId = Boolean(stop.poi_id && allPois.some((p) => p.id === stop.poi_id));
      const hasCoords = typeof stop.latitude === 'number' && typeof stop.longitude === 'number';
      if (hasValidId && hasCoords) return stop;

      const matched = matchPoiForStop(stop.poi_id, stop.title, allPois);
      if (!matched) return stop;
      changed = true;
      return {
        ...stop,
        poi_id: matched.id,
        address: stop.address || matched.address || null,
        city: matched.city || stop.city,
        latitude: stop.latitude ?? matched.lat,
        longitude: stop.longitude ?? matched.lng,
      };
    });
    return { ...day, stops };
  });
  return changed ? { itinerary: { ...itinerary, days }, changed: true } : { itinerary, changed: false };
}

export function buildItineraryFromOutline(trip: UserTrip, allPois: Poi[] = []): TripItinerary {
  const base = createEmptyItinerary(trip);
  const outline = trip.itineraryOutline;
  if (!Array.isArray(outline) || outline.length === 0) return base;

  const seenStopIds = new Set<string>();

  const padTime = (raw?: string | null): string | null => {
    if (!raw) return null;
    const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh > 23 || mm > 59) return null;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };

  const findPoi = (rawId?: string | null, rawName?: string | null): Poi | undefined =>
    matchPoiForStop(rawId, rawName, allPois);

  const days = base.days.map((day, idx) => {
    const oDay = outline.find((d) => Number(d?.day) === day.day_number) || outline[idx];
    if (!oDay || !Array.isArray(oDay.stops)) return day;

    const acceptedWindows: Array<{ start: number; end: number }> = [];

    const stops: ItineraryStop[] = oDay.stops.map((stopItem, sIdx: number) => {
      const rawStop = stopItem as unknown as Record<string, unknown>;
      const rawTitle = String(rawStop.name || rawStop.title || `Điểm dừng ${sIdx + 1}`);
      const rawPoiId = (rawStop.poiId || rawStop.poi_id) ? String(rawStop.poiId || rawStop.poi_id) : null;
      const isRest = rawStop.stop_type === 'rest';
      const matched = isRest ? undefined : findPoi(rawPoiId, rawTitle);

      const candidateStopId = rawStop.stop_id ? String(rawStop.stop_id) : '';
      const baseStopId = candidateStopId.startsWith(`${trip.id}-`)
        ? candidateStopId
        : `${day.day_id}-stop-${sIdx + 1}`;
      let stopId = baseStopId;
      let dupCounter = 1;
      while (seenStopIds.has(stopId)) {
        stopId =
          dupCounter === 1
            ? `${baseStopId}-d${day.day_number}-${sIdx + 1}`
            : `${baseStopId}-d${day.day_number}-${sIdx + 1}-${dupCounter}`;
        dupCounter += 1;
      }
      seenStopIds.add(stopId);

      const ts = typeof rawStop.timeSlot === 'string' ? rawStop.timeSlot : '';
      const tsMatch = ts.match(/(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})/);
      let startTime = padTime(typeof rawStop.start_time === 'string' ? rawStop.start_time : tsMatch?.[1]);
      let endTime = padTime(typeof rawStop.end_time === 'string' ? rawStop.end_time : tsMatch?.[2]);

      if (startTime && endTime) {
        const sMin = minutesFromTime(startTime);
        const eMin = minutesFromTime(endTime);
        const overlaps = acceptedWindows.some((w) => sMin < w.end && w.start < eMin);
        if (eMin > sMin && !overlaps) {
          acceptedWindows.push({ start: sMin, end: eMin });
        } else {
          startTime = null;
          endTime = null;
        }
      } else {
        startTime = null;
        endTime = null;
      }

      const computedDur = startTime && endTime ? durationBetween(startTime, endTime) : null;
      const duration =
        (typeof rawStop.duration_minutes === 'number' && rawStop.duration_minutes > 0 ? rawStop.duration_minutes : null) ??
        computedDur ??
        matched?.average_visit_minutes ??
        90;

      return {
        stop_id: stopId,
        poi_id: isRest ? null : (matched?.id ?? rawPoiId),
        title: matched?.name ?? rawTitle,
        city: matched?.city ?? (typeof rawStop.city === 'string' ? rawStop.city : (oDay.focus_city || trip.destination || null)),
        address: matched?.address ?? (typeof rawStop.address === 'string' ? rawStop.address : null),
        category: matched?.category ?? (typeof rawStop.category === 'string' ? rawStop.category : null),
        stop_type: isRest ? 'rest' : 'poi',
        source: 'assistant',
        sequence: sIdx,
        duration_minutes: duration,
        start_time: startTime,
        end_time: endTime,
        comment: null,
        latitude: isRest ? null : (matched?.lat ?? (typeof rawStop.latitude === 'number' ? rawStop.latitude : null)),
        longitude: isRest ? null : (matched?.lng ?? (typeof rawStop.longitude === 'number' ? rawStop.longitude : null)),
      };
    });

    return {
      ...day,
      title: typeof oDay.theme === 'string' ? oDay.theme : day.title,
      stops,
    };
  });

  return { ...base, days };
}

export function stopFromPoi(poi: Poi, source: 'idea' | 'manual' | 'assistant' = 'idea'): ItineraryStop {
  const isCustom = poi.id.startsWith('custom-');
  const durationText = poi.visitDuration || '';
  const durationRange = durationText.match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)/);
  const durationMatch = durationText.match(/\d+(?:\.\d+)?/);
  const amount = durationRange
    ? (Number(durationRange[1]) + Number(durationRange[2])) / 2
    : durationMatch ? Number(durationMatch[0]) : null;
  const unit = /phút/i.test(durationText) ? 1 : /giờ|hour/i.test(durationText) ? 60 : null;
  const duration = isCustom ? null : poi.average_visit_minutes ?? (amount !== null && unit ? Math.round(amount * unit) : null);
  return {
    stop_id: globalThis.crypto?.randomUUID?.() || `stop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    poi_id: isCustom ? null : poi.id,
    title: poi.name,
    city: poi.city || null,
    address: poi.address || null,
    category: isCustom ? 'Địa điểm tự thêm' : poi.category || null,
    stop_type: isCustom ? 'custom' : 'poi',
    source,
    sequence: 0,
    duration_minutes: duration,
    start_time: null,
    end_time: null,
    comment: null,
    latitude: isCustom ? null : Number.isFinite(poi.lat) ? poi.lat : null,
    longitude: isCustom ? null : Number.isFinite(poi.lng) ? poi.lng : null,
  };
}

export interface ItinerarySaveResult {
  itinerary: TripItinerary;
  syncStatus: 'synced' | 'local' | 'guest';
  syncMessage?: string;
}

export interface ConflictItineraryDraft {
  itinerary: TripItinerary;
  conflicted_at: string;
  expected_updated_at: string | null;
}

const itineraryWrites = new Map<string, Promise<unknown>>();
const itineraryReads = new Map<string, Promise<TripItinerary>>();
const syncedUpdatedAtByKey = new Map<string, string>();

/** Metadata and schedule writes share a revision; serialize both within this tab. */
export async function serializeTripWrite<T>(tripId: string, write: () => Promise<T>): Promise<T> {
  const context = storageContext(tripId);
  const previous = itineraryWrites.get(context.operationKey);
  const operation = (async () => {
    await previous?.catch(() => undefined);
    if (context.token !== readAccessToken()) throw Object.assign(new Error('Phiên đăng nhập đã thay đổi.'), { status: 401 });
    return write();
  })();
  itineraryWrites.set(context.operationKey, operation);
  try { return await operation; }
  finally { if (itineraryWrites.get(context.operationKey) === operation) itineraryWrites.delete(context.operationKey); }
}

/** Ignore response timestamps/order and absent nullable defaults, retaining all actual content. */
export function sameItineraryContent(left: TripItinerary, right: TripItinerary): boolean {
  const canonical = (value: unknown, root = false): unknown => {
    if (Array.isArray(value)) return value.map((item) => canonical(item));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
      .filter(([key, item]) => item != null && !(root && ['updated_at', 'expected_updated_at'].includes(key)))
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
    return value;
  };
  return JSON.stringify(canonical(left, true)) === JSON.stringify(canonical(right, true));
}

export function recordSyncedTripUpdatedAt(tripId: string, updatedAt?: string | null): void {
  const context = storageContext(tripId);
  if (context.token && updatedAt) {
    const known = syncedUpdatedAtByKey.get(context.operationKey) || readLocalValue(context.syncedAtKey);
    const preciseTime = (value: string) => [Date.parse(value), (value.match(/\.(\d+)/)?.[1] || '').padEnd(9, '0')];
    if (known) {
      const [oldMs, oldFraction] = preciseTime(known);
      const [nextMs, nextFraction] = preciseTime(updatedAt);
      if (Number(nextMs) < Number(oldMs) || (nextMs === oldMs && nextFraction < oldFraction)) return;
    }
    syncedUpdatedAtByKey.set(context.operationKey, updatedAt);
    if (context.syncedAtKey) {
      writeLocalValue(context.syncedAtKey, updatedAt);
    }
  }
}

export function getSyncedTripUpdatedAt(tripId: string): string | undefined {
  const context = storageContext(tripId);
  if (!context.token) return undefined;
  const cached = syncedUpdatedAtByKey.get(context.operationKey);
  if (cached) return cached;
  const stored = context.syncedAtKey ? readLocalValue(context.syncedAtKey) : null;
  if (stored) {
    syncedUpdatedAtByKey.set(context.operationKey, stored);
    return stored;
  }
  return undefined;
}

interface ItineraryStorageContext {
  token: string | null;
  scope: string;
  itineraryKey: string;
  pendingKey: string;
  syncedAtKey: string;
  conflictDraftKey: string;
  operationKey: string;
}

function readAccessToken(): string | null {
  try {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('access_token')) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('access_token')) || null;
  } catch {
    return null;
  }
}

function accountSubject(token: string): string | null {
  try {
    const encodedPayload = token.split('.')[1];
    if (encodedPayload && typeof atob === 'function') {
      const normalized = encodedPayload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encodedPayload.length / 4) * 4, '=');
      const payload = JSON.parse(atob(normalized)) as { sub?: unknown };
      if (typeof payload.sub === 'string' && payload.sub.trim()) return payload.sub.trim();
    }
  } catch {
    return null;
  }
  return null;
}

function accountStorageScope(token: string): string {
  const subject = accountSubject(token);
  if (subject) return `account-${encodeURIComponent(subject)}`;
  return `account-token-${stableStorageHash(token)}`;
}

function stableStorageHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function storageContext(tripId: string, token = readAccessToken()): ItineraryStorageContext {
  const scope = token ? accountStorageScope(token) : 'guest';
  const suffix = token ? `${scope}_${tripId}` : tripId;
  const itineraryKey = token
    ? `greentrip_itinerary_${suffix}`
    : `greentrip_itinerary_${tripId}`;
  const pendingKey = token
    ? `greentrip_itinerary_pending_${suffix}`
    : `greentrip_itinerary_pending_${tripId}`;
  const syncedAtKey = token ? `greentrip_itinerary_synced_at_${suffix}` : '';
  const conflictDraftKey = token
    ? `greentrip_itinerary_conflict_${suffix}`
    : `greentrip_itinerary_conflict_${tripId}`;
  return {
    token,
    scope,
    itineraryKey,
    pendingKey,
    syncedAtKey,
    conflictDraftKey,
    operationKey: `${scope}:${tripId}`,
  };
}

function readLocalValue(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeLocalValue(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeLocalValue(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    // A synced itinerary remains safe on the server if local cleanup is unavailable.
  }
}

export function clearLocalTripCaches(tripId: string, userId?: string | null): void {
  const cleanId = tripId.trim();
  if (!cleanId) return;
  const context = storageContext(cleanId);
  if (userId || context.token) {
    const scope = userId ? `account-${encodeURIComponent(userId)}` : context.scope;
    writeLocalValue(`greentrip_itinerary_deleted_${scope}_${cleanId}`, '1');
  }
  const ownerScope = userId ? `account-${encodeURIComponent(userId)}` : context.scope;
  syncedUpdatedAtByKey.delete(`${ownerScope}:${cleanId}`);
  if (ownerScope === context.scope) {
    removeLocalValue(context.itineraryKey);
    removeLocalValue(context.pendingKey);
    if (context.syncedAtKey) removeLocalValue(context.syncedAtKey);
    removeLocalValue(context.conflictDraftKey);
  }
  const legacyOwner = readLocalValue(`greentrip_guest_claim_owner_${cleanId}`);
  if (legacyOwner === (userId || accountSubject(context.token || '')) || (!userId && !context.token && !legacyOwner)) {
    removeLocalValue(`greentrip_itinerary_${cleanId}`);
    removeLocalValue(`greentrip_itinerary_pending_${cleanId}`);
    removeLocalValue(`greentrip_itinerary_conflict_${cleanId}`);
  }
  if (userId) {
    const scope = `account-${encodeURIComponent(userId)}`;
    removeLocalValue(`greentrip_itinerary_${scope}_${cleanId}`);
    removeLocalValue(`greentrip_itinerary_pending_${scope}_${cleanId}`);
    removeLocalValue(`greentrip_itinerary_synced_at_${scope}_${cleanId}`);
    removeLocalValue(`greentrip_itinerary_conflict_${scope}_${cleanId}`);
  }
}

function adoptLegacyPendingItinerary(tripId: string, context: ItineraryStorageContext): string | null {
  if (!context.token) return null;
  const subject = accountSubject(context.token);
  // A client-looking ID or an account cache entry is not evidence for a legacy draft.
  const belongsToCurrentAccount = Boolean(subject && readLocalValue(`greentrip_guest_claim_owner_${tripId}`) === subject);
  if (context.syncedAtKey && readLocalValue(context.syncedAtKey)) return null;
  if (!belongsToCurrentAccount) return null;

  const legacyKey = `greentrip_itinerary_pending_${tripId}`;
  const legacyRaw = readLocalValue(legacyKey);
  if (!legacyRaw) return null;
  try {
    const legacyItinerary = JSON.parse(legacyRaw) as TripItinerary;
    if (legacyItinerary.trip_id !== tripId) return null;
    writeLocalValue(context.itineraryKey, legacyRaw);
    writeLocalValue(context.pendingKey, legacyRaw);
    return legacyRaw;
  } catch {
    return null;
  }
}

function cachePendingItineraryFor(itinerary: TripItinerary, context: ItineraryStorageContext): boolean {
  const stored = writeLocalValue(context.pendingKey, JSON.stringify(itinerary));
  if (!stored) console.warn('Failed to cache pending itinerary locally');
  return stored;
}

export function cachePendingItinerary(itinerary: TripItinerary): boolean {
  return cachePendingItineraryFor(itinerary, storageContext(itinerary.trip_id));
}

const guestClaims = new Map<string, Promise<'saved' | 'owned'>>();

export async function claimGuestTrip(trip: UserTrip, userId: string): Promise<'saved' | 'owned'> {
  const context = storageContext(trip.id);
  const assertCurrent = () => {
    if (!context.token || context.token !== readAccessToken() || accountSubject(context.token) !== userId
        || readLocalValue(guestClaimOwnerKey(trip.id)) !== userId) {
      throw Object.assign(new Error('Phiên nhận chuyến khách đã thay đổi.'), { name: 'AbortError' });
    }
  };
  assertCurrent();
  const inFlight = guestClaims.get(context.operationKey);
  if (inFlight) return inFlight;
  const operation = (async (): Promise<'saved' | 'owned'> => {
    if (readLocalValue(`greentrip_itinerary_deleted_${context.scope}_${trip.id}`)) {
      throw Object.assign(new Error('Chuyến đi đã được xóa.'), { status: 410 });
    }
    const legacyKey = `greentrip_itinerary_pending_${trip.id}`;
    const planKey = `greentrip_itinerary_${trip.id}`;
    const raw = readLocalValue(legacyKey) || readLocalValue(planKey);
    const local = raw ? JSON.parse(raw) as TripItinerary : createEmptyItinerary(trip);
    if (local.trip_id !== trip.id || !Array.isArray(local.days)) throw new Error('Bản nháp lịch trình không hợp lệ; dữ liệu gốc vẫn được giữ.');
    let draft: TripItinerary = { ...local, metadata: { ...local.metadata, ...extractTripMetadata(trip) }, expected_updated_at: '__missing__' };
    const previousPending = readLocalValue(context.pendingKey);
    if (previousPending) {
      const pending = JSON.parse(previousPending) as TripItinerary;
      if (pending.trip_id === trip.id && pending.expected_updated_at === '__missing__') draft = pending;
    } else {
      cachePendingItineraryFor(draft, context);
    }
    const serialized = JSON.stringify(draft);
    const matches = (expected: unknown, actual: unknown): boolean => {
      if (Array.isArray(expected)) return Array.isArray(actual) && expected.length === actual.length
        && expected.every((value, index) => matches(value, actual[index]));
      if (expected && typeof expected === 'object') return Boolean(actual && typeof actual === 'object')
        && Object.entries(expected).every(([key, value]) => value === undefined || matches(value, (actual as Record<string, unknown>)[key]));
      return expected === actual;
    };
    const snapshot = Object.fromEntries(Object.entries(draft).filter(([key]) => key !== 'updated_at' && key !== 'expected_updated_at'));
    const readOwned = () => fetchJson<TripItinerary>(`/my-trips/${encodeURIComponent(trip.id)}`, {
      headers: { Authorization: `Bearer ${context.token}` },
      signal: AbortSignal.timeout(12000),
    });
    const acknowledge = (remote: TripItinerary, created: boolean): 'saved' | 'owned' => {
      assertCurrent();
      if (remote?.trip_id !== trip.id || !Array.isArray(remote.days)) throw new Error('Máy chủ chưa xác nhận chuyến đi hợp lệ.');
      const sameDraft = matches(snapshot, remote);
      if (created && !sameDraft) throw new Error('Máy chủ chưa xác nhận đầy đủ bản nháp; dữ liệu gốc vẫn được giữ.');
      if (readLocalValue(context.pendingKey) === serialized) removeLocalValue(context.pendingKey);
      if (!readLocalValue(context.pendingKey)) writeLocalValue(context.itineraryKey, JSON.stringify(remote));
      if (remote.updated_at) recordSyncedTripUpdatedAt(trip.id, remote.updated_at);
      if (created || sameDraft) {
        if (readLocalValue(legacyKey) === raw) removeLocalValue(legacyKey);
        if (readLocalValue(planKey) === raw) removeLocalValue(planKey);
      }
      return created || sameDraft ? 'saved' : 'owned';
    };
    try {
      return acknowledge(await readOwned(), false);
    } catch (error) {
      assertCurrent();
      if ((error as { status?: number }).status !== 404) throw error;
    }
    // A verified 404 permits a create-only write; never update a remotely owned plan.
    assertCurrent();
    try {
      const saved = await fetchJson<TripItinerary>('/my-trips', {
        method: 'POST', headers: { Authorization: `Bearer ${context.token}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(12000), body: serialized,
      });
      return acknowledge(saved, true);
    } catch (error) {
      assertCurrent();
      // The first response may have been lost, or another claim won. Read once; do not retry POST.
      if ((error as { status?: number }).status === 409) return acknowledge(await readOwned(), false);
      throw error;
    }
  })();
  guestClaims.set(context.operationKey, operation);
  try { return await operation; }
  finally { if (guestClaims.get(context.operationKey) === operation) guestClaims.delete(context.operationKey); }
}

export function hasPendingItinerarySync(tripId: string): boolean {
  return readLocalValue(storageContext(tripId).pendingKey) !== null;
}

export function getConflictItineraryDraft(tripId: string): ConflictItineraryDraft | null {
  const raw = readLocalValue(storageContext(tripId).conflictDraftKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ConflictItineraryDraft>;
    if (!parsed || !parsed.itinerary || parsed.itinerary.trip_id !== tripId) return null;
    return {
      itinerary: parsed.itinerary,
      conflicted_at: typeof parsed.conflicted_at === 'string' ? parsed.conflicted_at : '',
      expected_updated_at: typeof parsed.expected_updated_at === 'string' ? parsed.expected_updated_at : null,
    };
  } catch {
    return null;
  }
}

export function hasConflictItineraryDraft(tripId: string): boolean {
  return getConflictItineraryDraft(tripId) !== null;
}

export function clearConflictItineraryDraft(tripId: string): void {
  removeLocalValue(storageContext(tripId).conflictDraftKey);
}

export function isClientDraftTripId(tripId: string): boolean {
  return (
    tripId.startsWith('trip-quick-') ||
    tripId.startsWith('sample-') ||
    tripId.startsWith('trip_') ||
    tripId.startsWith('trip-saved-')
  );
}

export function hasItineraryAccountSession(): boolean {
  return Boolean(readAccessToken());
}

function saveItineraryLocally(
  itinerary: TripItinerary,
  storageKey: string
): { itinerary: TripItinerary; stored: boolean } {
  const localDraft = { ...itinerary, updated_at: new Date().toISOString() };
  let stored = false;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(storageKey, JSON.stringify(localDraft));
      stored = true;
    }
  } catch (error) {
    console.warn('Failed to save itinerary locally', error);
  }
  return { itinerary: localDraft, stored };
}

export function readCachedTripItinerary(tripId: string): TripItinerary | null {
  const context = storageContext(tripId);
  if (readLocalValue(`greentrip_itinerary_deleted_${context.scope}_${tripId}`)) {
    return null;
  }
  const candidates = [
    readLocalValue(context.pendingKey) || adoptLegacyPendingItinerary(tripId, context),
    readLocalValue(context.itineraryKey),
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as TripItinerary;
      if (parsed && parsed.trip_id === tripId && Array.isArray(parsed.days)) {
        return parsed;
      }
    } catch {
      // ignore malformed cache
    }
  }
  return null;
}

export async function getTripItinerary(tripId: string): Promise<TripItinerary> {
  const context = storageContext(tripId);
  if (readLocalValue(`greentrip_itinerary_deleted_${context.scope}_${tripId}`)) {
    throw Object.assign(new Error('Chuyến đi đã được xóa.'), { status: 410 });
  }
  const existingRead = itineraryReads.get(context.operationKey);
  if (existingRead) return existingRead;

  const fetchPromise = (async () => {
    await itineraryWrites.get(context.operationKey)?.catch(() => undefined);
    const pendingRaw = readLocalValue(context.pendingKey) || adoptLegacyPendingItinerary(tripId, context);
    if (pendingRaw) {
      try {
        const pending = JSON.parse(pendingRaw) as TripItinerary;
        if (!context.token || !getSyncedTripUpdatedAt(tripId)) return pending;
      } catch (e) {
        console.warn('Failed to parse pending itinerary draft', e);
      }
    }
    const cacheBeforeRead = readLocalValue(context.itineraryKey);
    if (!context.token) {
      if (cacheBeforeRead) {
        try {
          return JSON.parse(cacheBeforeRead) as TripItinerary;
        } catch (e) {
          console.warn('Failed to parse localStorage draft itinerary', e);
        }
      }
      throw Object.assign(new Error('Chưa có lịch trình được lưu.'), { status: 404 });
    }
    if (cacheBeforeRead && tripId.startsWith('trip_') && !getSyncedTripUpdatedAt(tripId)) {
      try {
        return JSON.parse(cacheBeforeRead) as TripItinerary;
      } catch (e) {
        console.warn('Failed to parse unsynced local trip draft', e);
      }
    }
    try {
      const remote = await fetchJson<TripItinerary>(`/my-trips/${encodeURIComponent(tripId)}`, {
        headers: { Authorization: `Bearer ${context.token}` },
        signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout(12000) : undefined,
      });
      if (remote && remote.trip_id) {
        // Keep the draft's original concurrency baseline; only verify it still exists.
        const pendingAfterRead = readLocalValue(context.pendingKey);
        if (pendingAfterRead) return JSON.parse(pendingAfterRead) as TripItinerary;
        if (remote.updated_at) {
          recordSyncedTripUpdatedAt(tripId, remote.updated_at);
        }
        const current = readLocalValue(context.itineraryKey);
        if (current && current !== cacheBeforeRead) return JSON.parse(current) as TripItinerary;
        writeLocalValue(context.itineraryKey, JSON.stringify(remote));
        const conflict = getConflictItineraryDraft(tripId);
        if (conflict && sameItineraryContent(conflict.itinerary, remote)) removeLocalValue(context.conflictDraftKey);
        return remote;
      }
    } catch (err) {
      const status = typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : null;
      const localRaw = status === 404 || status === 401 || status === 403
        ? null
        : pendingRaw || readLocalValue(context.itineraryKey);
      if (localRaw) {
        try {
          return JSON.parse(localRaw) as TripItinerary;
        } catch (e) {
          console.warn('Failed to parse localStorage itinerary', e);
        }
      }
      throw err;
    }
    const localRaw = readLocalValue(context.itineraryKey);
    if (localRaw) {
      return JSON.parse(localRaw) as TripItinerary;
    }
    throw new Error(`Itinerary not found for trip ${tripId}`);
  })();

  itineraryReads.set(context.operationKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    itineraryReads.delete(context.operationKey);
  }
}

export function scheduleError(next: TripItinerary, previous?: TripItinerary | null): string {
  const old = new Map(
    previous?.days.flatMap((day) =>
      day.stops.map((stop) => [
        stop.stop_id,
        {
          date: day.date || (previous.start_date ? dateAt(previous.start_date, day.day_number - 1) : null),
          time: stop.start_time,
          end: stop.end_time,
        },
      ] as const)
    )
  );
  const now = vietnamNow();
  const prevStart = canonicalIsoDate(previous?.start_date);
  const nextStart = canonicalIsoDate(next.start_date);
  const isTripShiftForward = Boolean(
    previous &&
      nextStart &&
      nextStart >= now.date &&
      (!prevStart || nextStart > prevStart)
  );

  for (const day of next.days) {
    const date = day.date || (next.start_date ? dateAt(next.start_date, day.day_number - 1) : null);
    for (const stop of day.stops) {
      if (!date || !stop.start_time) continue;
      const before = old.get(stop.stop_id);
      if (before?.date === date && before.time === stop.start_time && before.end === stop.end_time) continue;
      if (isTripShiftForward && before && before.time === stop.start_time && before.end === stop.end_time && date >= now.date) {
        continue;
      }
      if (
        prevStart &&
        nextStart === prevStart &&
        nextStart < now.date &&
        before &&
        before.time === stop.start_time &&
        before.end === stop.end_time
      ) {
        continue;
      }
      const [hour, minute] = stop.start_time.split(':').map(Number);
      if (date < now.date || (date === now.date && hour * 60 + minute < now.minutes)) {
        return 'Không thể thêm hoặc dời hoạt động vào quá khứ (giờ Việt Nam).';
      }
    }
  }
  return '';
}

function rekeyItineraryIds(itinerary: TripItinerary): TripItinerary {
  const uniqueSuffix = () =>
    globalThis.crypto?.randomUUID?.()?.slice(0, 8) ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const batch = uniqueSuffix();
  return {
    ...itinerary,
    days: itinerary.days.map((day, dIdx) => ({
      ...day,
      day_id: `${itinerary.trip_id}-d${day.day_number ?? dIdx + 1}-${batch}`,
      stops: day.stops.map((stop, sIdx) => ({
        ...stop,
        stop_id: `${itinerary.trip_id}-s${dIdx + 1}-${sIdx + 1}-${uniqueSuffix()}`,
      })),
    })),
  };
}

export async function saveTripItineraryWithStatus(itinerary: TripItinerary): Promise<ItinerarySaveResult> {
  const context = storageContext(itinerary.trip_id);
  return serializeTripWrite(itinerary.trip_id, async (): Promise<ItinerarySaveResult> => {
    if (readLocalValue(`greentrip_itinerary_deleted_${context.scope}_${itinerary.trip_id}`)) {
      throw Object.assign(new Error('Chuyến đi đã được xóa; không thể đồng bộ bản nháp cũ.'), { status: 410 });
    }
    let previous: TripItinerary | null = null;
    try {
      const raw = readLocalValue(context.itineraryKey);
      if (raw) previous = JSON.parse(raw) as TripItinerary;
    } catch {
      previous = null;
    }
    if (!previous && context.token) {
      try {
        previous = await fetchJson<TripItinerary>(`/my-trips/${encodeURIComponent(itinerary.trip_id)}`, {
          headers: { Authorization: `Bearer ${context.token}` },
          signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout(12000) : undefined,
        });
        if (previous?.updated_at) {
          recordSyncedTripUpdatedAt(itinerary.trip_id, previous.updated_at);
        }
      } catch {
        previous = null;
      }
    }

    const validationMessage = scheduleError(itinerary, previous);
    if (validationMessage) {
      throw new Error(validationMessage);
    }

    const hasLocalDraft = cachePendingItineraryFor(itinerary, context);

    if (!context.token) {
      const localResult = saveItineraryLocally(itinerary, context.itineraryKey);
      if (!hasLocalDraft && !localResult.stored) {
        throw new Error('Trình duyệt không hỗ trợ lưu nháp lịch trình trên thiết bị này.');
      }
      return { itinerary: localResult.itinerary, syncStatus: 'guest' };
    }

    const expectedUpdatedAt =
      itinerary.expected_updated_at ?? getSyncedTripUpdatedAt(itinerary.trip_id);
    const requestPayload = expectedUpdatedAt
      ? { ...itinerary, expected_updated_at: expectedUpdatedAt }
      : itinerary;

    try {
      const saved = await fetchJson<TripItinerary>('/my-trips', {
        method: 'POST',
        signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout(12000) : undefined,
        headers: {
          Authorization: `Bearer ${context.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestPayload),
      });
      if (saved?.updated_at) {
        recordSyncedTripUpdatedAt(itinerary.trip_id, saved.updated_at);
      }
      writeLocalValue(context.itineraryKey, JSON.stringify(saved));
      if (readLocalValue(context.pendingKey) === JSON.stringify(itinerary)) removeLocalValue(context.pendingKey);
      removeLocalValue(context.conflictDraftKey);
      if (context.token && readLocalValue(`greentrip_guest_claim_owner_${itinerary.trip_id}`) === accountSubject(context.token)) {
        removeLocalValue(`greentrip_itinerary_pending_${itinerary.trip_id}`);
        removeLocalValue(`greentrip_itinerary_${itinerary.trip_id}`);
        removeLocalValue(`greentrip_itinerary_conflict_${itinerary.trip_id}`);
      }
      return { itinerary: saved, syncStatus: 'synced' };
    } catch (err) {
      // Keep offline edits available locally, but do not hide server validation or
      // authorization errors: the UI needs to let travelers correct those cases.
      if (typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number') {
        const status = err.status;
        if (status >= 500) {
          const localResult = saveItineraryLocally(itinerary, context.itineraryKey);
          if (!hasLocalDraft && !localResult.stored) throw new Error('Máy chủ lỗi và không thể lưu bản nháp trên thiết bị này.');
          const message = status === 500
            ? 'Máy chủ gặp lỗi (500). Bản nháp đã được giữ trên thiết bị; bạn có thể thử đồng bộ lại.'
            : `Máy chủ tạm thời gặp lỗi (${status}). Bản nháp đã được giữ trên thiết bị; bạn có thể thử đồng bộ lại.`;
          return { itinerary: localResult.itinerary, syncStatus: 'local', syncMessage: message };
        }
        if (status === 409) {
          // A lost POST response can look like a conflict on retry. Acknowledge only identical content.
          try {
            const remote = await fetchJson<TripItinerary>(`/my-trips/${encodeURIComponent(itinerary.trip_id)}`, {
              headers: { Authorization: `Bearer ${context.token}` },
              signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout(12000) : undefined,
            });
            if (sameItineraryContent(itinerary, remote)) {
              recordSyncedTripUpdatedAt(itinerary.trip_id, remote.updated_at);
              writeLocalValue(context.itineraryKey, JSON.stringify(remote));
              if (readLocalValue(context.pendingKey) === JSON.stringify(itinerary)) removeLocalValue(context.pendingKey);
              const conflict = getConflictItineraryDraft(itinerary.trip_id);
              if (conflict && sameItineraryContent(conflict.itinerary, remote)) removeLocalValue(context.conflictDraftKey);
              return { itinerary: remote, syncStatus: 'synced' };
            }
          } catch { /* Preserve the original conflict and local draft if verification fails. */ }
          const backupSaved = writeLocalValue(
            context.conflictDraftKey,
            JSON.stringify({
              itinerary,
              conflicted_at: new Date().toISOString(),
              expected_updated_at: expectedUpdatedAt ?? null,
            }),
          );
          if (backupSaved && readLocalValue(context.pendingKey) === JSON.stringify(itinerary)) {
            removeLocalValue(context.pendingKey);
          }
          throw err;
        }
        if (
          status === 422 &&
          'detail' in err &&
          typeof err.detail === 'string' &&
          /Mã ngày hoặc hoạt động/i.test(err.detail)
        ) {
          const rekeyed = rekeyItineraryIds(itinerary);
          const rekeyedPayload = expectedUpdatedAt
            ? { ...rekeyed, expected_updated_at: expectedUpdatedAt }
            : rekeyed;
          const saved = await fetchJson<TripItinerary>('/my-trips', {
            method: 'POST',
            signal: typeof AbortSignal !== 'undefined' ? AbortSignal.timeout(12000) : undefined,
            headers: {
              Authorization: `Bearer ${context.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(rekeyedPayload),
          });
          if (saved?.updated_at) {
            recordSyncedTripUpdatedAt(itinerary.trip_id, saved.updated_at);
          }
          writeLocalValue(context.itineraryKey, JSON.stringify(saved));
          removeLocalValue(context.pendingKey);
          removeLocalValue(context.conflictDraftKey);
          return { itinerary: saved, syncStatus: 'synced' };
        }
        throw err;
      }
      console.warn('Backend saveTripItinerary failed, keeping local draft', err);
      const localResult = saveItineraryLocally(itinerary, context.itineraryKey);
      if (!hasLocalDraft && !localResult.stored) throw new Error('Không kết nối được máy chủ và không thể lưu bản nháp trên thiết bị này.');
      return {
        itinerary: localResult.itinerary,
        syncStatus: 'local',
        syncMessage: 'Chưa kết nối được máy chủ. Bản nháp đã được giữ trên thiết bị; bạn có thể thử đồng bộ lại.',
      };
    }
  });
}

export async function saveTripItinerary(itinerary: TripItinerary): Promise<TripItinerary> {
  const result = await saveTripItineraryWithStatus(itinerary);
  return result.itinerary;
}

// ─────────────────────────────────────────────────────────────
// THUẬT TOÁN TỐI ƯU HÀNH TRÌNH, PHÂN BỔ Ý TƯỞNG & NGHỈ TRƯA PB11
// ─────────────────────────────────────────────────────────────

export function minutesFor(stop: ItineraryStop): number {
  return stop.duration_minutes || 90;
}

export function pacingForTrip(trip: UserTrip): 'Relaxed' | 'Balanced' | 'Fast' {
  if (trip.pacingLevel === 'Relaxed' || trip.pacingLevel === 'Balanced' || trip.pacingLevel === 'Fast') return trip.pacingLevel;
  if (trip.pacingLabel?.includes('Thong thả')) return 'Relaxed';
  if (trip.pacingLabel?.includes('Dày đặc')) return 'Fast';
  return 'Balanced';
}

export function dailyVisitCapacity(level: 'Relaxed' | 'Balanced' | 'Fast'): number {
  if (level === 'Relaxed') return 210;
  if (level === 'Fast') return 330;
  return 270;
}

export function dailyVisitStopTarget(level: 'Relaxed' | 'Balanced' | 'Fast'): number {
  if (level === 'Relaxed') return 2;
  if (level === 'Fast') return 5;
  return 3;
}

type PlannerCity = string;

function normalizePlannerText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi-VN').replace(/\s+/g, ' ').trim();
}

function plannerCity(city?: string | null): PlannerCity | null {
  const value = city?.split(',')[0]?.trim();
  if (!value) return null;
  const normalized = normalizePlannerText(value);
  if (/^da\s*nang$/.test(normalized)) return 'da nang';
  if (/^hue$/.test(normalized)) return 'hue';
  return normalized;
}

/** Assigns each city one contiguous date range so the smart schedule never zig-zags. */
export function planDestinationCityBlocks(
  days: ItineraryDay[],
  candidates: Poi[],
  destination: string,
): Array<PlannerCity | null> | null {
  if (days.length === 0) return null;

  const candidateCounts = new Map<PlannerCity, number>();
  const cityOrder: PlannerCity[] = [];
  const registerCity = (city: PlannerCity | null, count = 1) => {
    if (!city) return;
    if (!candidateCounts.has(city)) cityOrder.push(city);
    candidateCounts.set(city, (candidateCounts.get(city) || 0) + count);
  };
  const candidateIds = new Set<string>();
  candidates.forEach((poi) => {
    const city = plannerCity(poi.city);
    if (city && !candidateIds.has(poi.id)) {
      registerCity(city);
      candidateIds.add(poi.id);
    }
  });
  // Previously auto-scheduled stops also guide the block split, even if the idea list is stale.
  days.flatMap((day) => day.stops)
    .filter((stop) => stop.stop_type !== 'rest' && stop.source === 'assistant' && (!stop.poi_id || !candidateIds.has(stop.poi_id)))
    .forEach((stop) => {
      registerCity(plannerCity(stop.city));
    });
  const existingCounts = new Map<PlannerCity, number>();
  days.flatMap((day) => day.stops)
    .filter((stop) => stop.stop_type !== 'rest')
    .forEach((stop) => {
      const city = plannerCity(stop.city);
      if (city) {
        if (!candidateCounts.has(city)) registerCity(city);
        existingCounts.set(city, (existingCounts.get(city) || 0) + 1);
      }
  });

  const representedCities = cityOrder.filter((city) => (candidateCounts.get(city) || 0) > 0);
  if (representedCities.length === 0) return null;

  const destinationText = normalizePlannerText(destination);
  const destinationPosition = (city: PlannerCity) => destinationText.indexOf(city);
  const destinationOrderedCities = [...representedCities].sort((a, b) => {
    const aIndex = destinationPosition(a);
    const bIndex = destinationPosition(b);
    if (aIndex >= 0 && bIndex >= 0) return aIndex - bIndex;
    if (aIndex >= 0) return -1;
    if (bIndex >= 0) return 1;
    return cityOrder.indexOf(a) - cityOrder.indexOf(b);
  });

  const existingStopCities = days.map((day) => day.stops
    .filter((stop) => stop.stop_type !== 'rest' && stop.source !== 'assistant')
    .map((stop) => plannerCity(stop.city))
    .filter((city): city is PlannerCity => Boolean(city)));
  const manualOrder: PlannerCity[] = [];
  existingStopCities.forEach((cities) => {
    cities.forEach((city) => {
      if (!manualOrder.includes(city)) manualOrder.push(city);
    });
  });
  const assistantOrder: PlannerCity[] = [];
  [...days]
    .sort((a, b) => a.day_number - b.day_number)
    .forEach((day) => [...day.stops]
      .filter((stop) => stop.stop_type !== 'rest' && stop.source === 'assistant')
      .sort((a, b) => a.sequence - b.sequence)
      .forEach((stop) => {
        const city = plannerCity(stop.city);
        if (city && !assistantOrder.includes(city)) assistantOrder.push(city);
      }));
  const preferredOrder = manualOrder.length ? manualOrder : assistantOrder;
  const routeOrder = preferredOrder.length
    ? [...preferredOrder, ...destinationOrderedCities.filter((city) => !preferredOrder.includes(city))]
    : destinationOrderedCities;
  const cityWeight = (city: PlannerCity) => Math.max(
    1,
    (candidateCounts.get(city) || 0) + (existingCounts.get(city) || 0) * 3,
  );
  const selectedCities = routeOrder.slice(0, days.length);
  if (selectedCities.length > days.length || selectedCities.length === 0) return null;

  if (days.length === 1) {
    const preferred = [...selectedCities].sort((a, b) => cityWeight(b) - cityWeight(a))[0];
    return [preferred || null];
  }

  const weights = selectedCities.map(cityWeight);
  const unallocatedDays = days.length - selectedCities.length;
  const weightTotal = weights.reduce((total, weight) => total + weight, 0);
  const exactExtras = weights.map((weight) => unallocatedDays * weight / weightTotal);
  const allocations = exactExtras.map((extra) => 1 + Math.floor(extra));
  let remaining = days.length - allocations.reduce((total, count) => total + count, 0);
  const fractionalOrder = exactExtras.map((extra, index) => ({ index, fraction: extra - Math.floor(extra) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let index = 0; remaining > 0; index += 1, remaining -= 1) {
    allocations[fractionalOrder[index % fractionalOrder.length].index] += 1;
  }

  return selectedCities.flatMap((city, index) => Array.from({ length: allocations[index] }, () => city));
}

export function excludeDismissedPois(pois: Poi[], dismissedIds: ReadonlySet<string>): Poi[] {
  return pois.filter((poi) => !dismissedIds.has(poi.id));
}

export interface AutomaticPoiSelection {
  selected: Poi[];
  added: Poi[];
  selectedCost: number;
  limits: { target: number; destination: number; time: number; budget: number; category: number };
  targetStops: number;
  budgetLimit: number;
}

/** Selects user ideas first, then fills the remaining pace-based capacity with ranked suggestions. */
export function selectAutomaticPois(
  days: ItineraryDay[],
  ideas: Poi[],
  recommendations: Poi[],
  trip: UserTrip,
  pacing: 'Relaxed' | 'Balanced' | 'Fast',
  dailyCapacity: number,
): AutomaticPoiSelection {
  const visitIdeas = ideas.filter((poi) => poi.category !== 'luu-tru');
  const visitRecommendations = recommendations.filter((poi) => poi.category !== 'luu-tru');
  const people = Math.max(1, trip.peopleCount || 1);
  const dayCount = Math.max(1, days.length);
  const targetPerDay = dailyVisitStopTarget(pacing);
  const targetStops = dayCount * targetPerDay;
  const activityBudget = trip.costBreakdown?.activities_and_tickets
    ?? (trip.totalBudget != null ? trip.totalBudget * 0.25 : Number.POSITIVE_INFINITY);
  const budgetLimit = Number.isFinite(activityBudget) ? activityBudget : Number.POSITIVE_INFINITY;
  const existingStops = days.flatMap((day) => day.stops.filter((stop) => stop.stop_type !== 'rest'));
  const placedIds = new Set(existingStops.map((stop) => stop.poi_id).filter((id): id is string => Boolean(id)));
  const placedCustomNames = new Set(existingStops
    .filter((stop) => stop.stop_type === 'custom')
    .map((stop) => stop.title.trim().toLocaleLowerCase('vi-VN')));
  const isAlreadyPlaced = (poi: Poi) => placedIds.has(poi.id)
    || (poi.id.startsWith('custom-') && placedCustomNames.has(poi.name.trim().toLocaleLowerCase('vi-VN')));
  const existingIdeaIds = new Set(visitIdeas.map((poi) => poi.id));
  const recommendationOnly = visitRecommendations.filter((poi) => !existingIdeaIds.has(poi.id));
  const placedPois = [...visitIdeas, ...recommendationOnly].filter(isAlreadyPlaced);
  const estimatedGroupCost = (poi: Poi) => Math.max(0, poi.estimatedCost || 0) * people;
  let selectedCost = [...visitIdeas, ...recommendationOnly.filter(isAlreadyPlaced)]
    .reduce((total, poi) => total + estimatedGroupCost(poi), 0);
  const selected = [...visitIdeas];
  const added: Poi[] = [];
  const seen = new Set([...placedIds, ...visitIdeas.map((poi) => poi.id)]);
  const baseMinutes = existingStops.reduce((total, stop) => total + minutesFor(stop), 0)
    + visitIdeas.filter((poi) => !isAlreadyPlaced(poi)).reduce((total, poi) => total + minutesFor(stopFromPoi(poi)), 0);
  let remainingMinutes = Math.max(0, dayCount * dailyCapacity - baseMinutes);
  let remainingSlots = Math.max(0, targetStops - existingStops.length - visitIdeas.filter((poi) => !isAlreadyPlaced(poi)).length);
  const limits = { target: 0, destination: 0, time: 0, budget: 0, category: 0 };
  const categoryCounts = new Map<string, number>();
  [...placedPois, ...visitIdeas.filter((poi) => !isAlreadyPlaced(poi))].forEach((poi) => {
    categoryCounts.set(poi.category, (categoryCounts.get(poi.category) || 0) + 1);
  });
  const categoryCount = Math.max(1, new Set([...visitIdeas, ...recommendationOnly].map((poi) => poi.category)).size);
  const categoryLimit = Math.max(2, Math.ceil(targetStops / categoryCount));
  const includesDaNang = /đà\s*nẵng|da\s*nang/i.test(trip.destination);
  const includesHue = /huế|hue/i.test(trip.destination);

  for (const poi of recommendationOnly) {
    if (seen.has(poi.id)) continue;
    if (remainingSlots <= 0) {
      limits.target += 1;
      continue;
    }
    const inDestination = (includesDaNang && /đà\s*nẵng|da\s*nang/i.test(poi.city))
      || (includesHue && /huế|hue/i.test(poi.city))
      || (!includesDaNang && !includesHue);
    if (!inDestination) {
      limits.destination += 1;
      continue;
    }
    const candidateMinutes = minutesFor(stopFromPoi(poi));
    const cost = estimatedGroupCost(poi);
    if (candidateMinutes > remainingMinutes) {
      limits.time += 1;
      continue;
    }
    if (selectedCost + cost > budgetLimit) {
      limits.budget += 1;
      continue;
    }
    if ((categoryCounts.get(poi.category) || 0) >= categoryLimit) {
      limits.category += 1;
      continue;
    }
    selected.push(poi);
    added.push(poi);
    seen.add(poi.id);
    selectedCost += cost;
    remainingMinutes -= candidateMinutes;
    remainingSlots -= 1;
    categoryCounts.set(poi.category, (categoryCounts.get(poi.category) || 0) + 1);
  }

  return { selected, added, selectedCost, limits, targetStops, budgetLimit };
}

export function durationBetween(start: string, end: string): number | null {
  const [startHour, startMinute] = start.split(':').map(Number);
  const [endHour, endMinute] = end.split(':').map(Number);
  const minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

export function clearOverlappingVisitTimes(plan: TripItinerary): { plan: TripItinerary; repairedCount: number } {
  let repairedCount = 0;
  const days = plan.days.map((day) => {
    const stops = day.stops.map((stop) => ({ ...stop }));
    // Keep explicit user appointments when possible. Clear only the conflicting
    // visit's time fields so its place and other edits stay intact.
    for (let pass = 0; pass < stops.length; pass += 1) {
      const timed = stops
        .map((stop, index) => ({ stop, index }))
        .filter(({ stop }) => stop.start_time && stop.end_time)
        .sort((a, b) => a.stop.start_time!.localeCompare(b.stop.start_time!));
      const conflict = timed.findIndex(({ stop }, index) => index > 0
        && stop.start_time! < timed[index - 1].stop.end_time!);
      if (conflict < 0) break;
      const previous = timed[conflict - 1];
      const current = timed[conflict];
      const victim = previous.stop.source === 'manual' && current.stop.source !== 'manual'
        ? current
        : current.stop.source === 'manual' && previous.stop.source !== 'manual'
          ? previous
          : current;
      stops[victim.index] = { ...victim.stop, start_time: null, end_time: null };
      repairedCount += 1;
    }
    return { ...day, stops };
  });
  return { plan: { ...plan, days }, repairedCount };
}

export interface SequentialOpeningConflict {
  dayNumber: number;
  stopId: string;
  title: string;
  warningMessage: string;
}

/**
 * Automatically shifts overlapping timed stops sequentially in chronological order
 * so stops never overlap (422) or split side-by-side on the calendar, and flags any
 * shifted stop whose new time conflicts with its POI opening hours.
 */
export function resolveSequentialVisitTimes(
  plan: TripItinerary,
  poiById?: Map<string, Poi>,
): { plan: TripItinerary; adjustedCount: number; overflowUnscheduledCount: number; reorderedCount: number; openingConflicts: SequentialOpeningConflict[] } {
  let adjustedCount = 0;
  let overflowUnscheduledCount = 0;
  let reorderedCount = 0;
  const openingConflicts: SequentialOpeningConflict[] = [];
  const MAX_DAY_MIN = 23 * 60 + 59;

  const days = plan.days.map((day) => {
    const timedIndices = day.stops
      .map((stop, index) => ({ stop, index }))
      .filter(({ stop }) => Boolean(stop.start_time && stop.end_time))
      .sort((a, b) => {
        const diff = minutesFromTime(a.stop.start_time!) - minutesFromTime(b.stop.start_time!);
        return diff !== 0 ? diff : a.stop.sequence - b.stop.sequence;
      });

    if (timedIndices.length < 2) {
      return day;
    }

    const isOutOfOrder = timedIndices.some(
      (entry, idx) => idx > 0 && entry.index < timedIndices[idx - 1].index,
    );
    const updatedStops = day.stops.map((stop) => ({ ...stop }));
    const restWindows = timedIndices
      .filter(({ stop }) => stop.stop_type === 'rest')
      .map(({ stop, index }) => ({
        index,
        start: minutesFromTime(stop.start_time!),
        end: minutesFromTime(stop.end_time!),
      }));

    let cursorEnd = minutesFromTime(timedIndices[0].stop.end_time!);
    let dayChanged = false;

    for (let i = 1; i < timedIndices.length; i += 1) {
      const entry = timedIndices[i];
      const stop = updatedStops[entry.index];
      const currStart = minutesFromTime(stop.start_time!);
      const currEnd = minutesFromTime(stop.end_time!);

      if (currStart >= cursorEnd) {
        cursorEnd = Math.max(cursorEnd, currEnd);
        continue;
      }

      if (cursorEnd >= MAX_DAY_MIN - 15) {
        updatedStops[entry.index] = {
          ...stop,
          start_time: null,
          end_time: null,
        };
        adjustedCount += 1;
        overflowUnscheduledCount += 1;
        dayChanged = true;
        continue;
      }

      const dur = Math.max(
        15,
        stop.duration_minutes || durationBetween(stop.start_time!, stop.end_time!) || 60,
      );
      let newStart = cursorEnd + 15;

      if (stop.stop_type !== 'rest') {
        for (const rw of restWindows) {
          if (rw.index !== entry.index && newStart < rw.end && newStart + dur > rw.start) {
            newStart = rw.end + 10;
          }
        }
      }

      if (newStart >= MAX_DAY_MIN - 15) {
        updatedStops[entry.index] = {
          ...stop,
          start_time: null,
          end_time: null,
        };
        adjustedCount += 1;
        overflowUnscheduledCount += 1;
        dayChanged = true;
        continue;
      }
      const newEnd = Math.min(MAX_DAY_MIN, Math.max(newStart + 15, newStart + dur));

      updatedStops[entry.index] = {
        ...stop,
        start_time: timeFromMinutes(newStart),
        end_time: timeFromMinutes(newEnd),
        duration_minutes: Math.max(15, newEnd - newStart),
      };
      adjustedCount += 1;
      dayChanged = true;
      cursorEnd = newEnd;

      const matchedPoi = stop.poi_id ? poiById?.get(stop.poi_id) : undefined;
      const oh = checkStopOpeningHours(updatedStops[entry.index], matchedPoi, day.date);
      if (oh.status === 'closed' || oh.status === 'outside_hours') {
        openingConflicts.push({
          dayNumber: day.day_number,
          stopId: stop.stop_id,
          title: stop.title,
          warningMessage: oh.warningMessage || 'Lệch giờ mở cửa sau khi tự dời lịch.',
        });
      }
    }

    if (!dayChanged && !isOutOfOrder) {
      return day;
    }

    if (isOutOfOrder) {
      reorderedCount += 1;
    }

    const untimed = updatedStops.filter((stop) => !(stop.start_time && stop.end_time));
    const reorderedTimed = updatedStops
      .filter((stop) => Boolean(stop.start_time && stop.end_time))
      .sort((a, b) => minutesFromTime(a.start_time!) - minutesFromTime(b.start_time!));
    const merged = [...reorderedTimed, ...untimed].map((stop, seq) => ({
      ...stop,
      sequence: seq,
    }));

    return { ...day, stops: merged };
  });

  return {
    plan: adjustedCount > 0 || reorderedCount > 0 ? { ...plan, days } : plan,
    adjustedCount,
    overflowUnscheduledCount,
    reorderedCount,
    openingConflicts,
  };
}

export function minutesFromTime(value: string): number {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export function timeFromMinutes(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

export function findRestSlot(day: ItineraryDay, timeRange: string, duration: number): { start: string; end: string } | null {
  const match = timeRange.match(/(\d{2}:\d{2})\s*[–—-]\s*(\d{2}:\d{2})/);
  if (!match) return null;
  const windowStart = minutesFromTime(match[1]);
  const windowEnd = minutesFromTime(match[2]);
  for (let start = windowStart; start + duration <= windowEnd; start += 15) {
    const end = start + duration;
    const overlaps = day.stops.some((stop) => {
      if (!stop.start_time || !stop.end_time) return false;
      return start < minutesFromTime(stop.end_time) && minutesFromTime(stop.start_time) < end;
    });
    if (!overlaps) return { start: timeFromMinutes(start), end: timeFromMinutes(end) };
  }
  return null;
}

export function restExistsInPeriod(day: ItineraryDay, timeRange: string): boolean {
  const match = timeRange.match(/(\d{2}:\d{2})\s*[–—-]\s*(\d{2}:\d{2})/);
  if (!match) return false;
  const start = minutesFromTime(match[1]);
  const end = minutesFromTime(match[2]);
  return day.stops.some((stop) => stop.stop_type === 'rest' && stop.start_time
    && minutesFromTime(stop.start_time) >= start && minutesFromTime(stop.start_time) < end);
}

export function insertRestInOrder(stops: ItineraryStop[], rest: ItineraryStop): void {
  const startMinute = rest.start_time ? minutesFromTime(rest.start_time) : 12 * 60;
  const laterTimedStop = stops.findIndex((stop) => stop.start_time && minutesFromTime(stop.start_time) >= startMinute);
  if (laterTimedStop >= 0) {
    stops.splice(laterTimedStop, 0, rest);
    return;
  }
  if (rest.start_time && stops.some((stop) => Boolean(stop.start_time))) {
    stops.push(rest);
    return;
  }
  const targetVisitMinutes = startMinute < 11 * 60 ? 90 : 180;
  let accumulated = 0;
  let insertAt = 0;
  while (insertAt < stops.length && accumulated < targetVisitMinutes) {
    if (stops[insertAt].stop_type !== 'rest') accumulated += minutesFor(stops[insertAt]);
    insertAt += 1;
  }
  stops.splice(insertAt, 0, rest);
}

export function distanceKm(a: { latitude?: number | null; longitude?: number | null }, b: { latitude?: number | null; longitude?: number | null }): number | null {
  if (a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null) return null;
  const radians = (value: number) => (value * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const originLat = radians(a.latitude);
  const targetLat = radians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(originLat) * Math.cos(targetLat) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function normalizeSequence(days: ItineraryDay[]): ItineraryDay[] {
  return days.map((day) => ({ ...day, stops: day.stops.map((stop, index) => ({ ...stop, sequence: index })) }));
}

export function alignItineraryToTrip(itinerary: TripItinerary, trip: UserTrip): { itinerary: TripItinerary; changed: boolean; warning: string } {
  const requestedDays = Math.max(1, Math.min(31, trip.daysCount || itinerary.days_count));
  const nextStart = canonicalIsoDate(trip.startDate);
  const days = [...itinerary.days].sort((a, b) => a.day_number - b.day_number);
  let warning = '';
  let changed =
    itinerary.title !== trip.title ||
    itinerary.destination !== trip.destination ||
    (itinerary.start_date || null) !== nextStart;

  if (requestedDays < days.length) {
    const overflowDays = days.slice(requestedDays);
    const overflowStops = overflowDays.reduce((total, day) => total + day.stops.length, 0);
    if (overflowStops > 0) {
      warning = `Chuyến đã rút còn ${requestedDays} ngày nhưng ${overflowStops} địa điểm vẫn nằm ở các ngày phía sau. Chuyển hoặc xóa các địa điểm đó; lịch giữ nguyên để tránh mất dữ liệu.`;
    } else {
      days.splice(requestedDays);
      changed = true;
    }
  } else if (requestedDays > days.length) {
    for (let dayNumber = days.length + 1; dayNumber <= requestedDays; dayNumber += 1) {
      days.push({
        day_id: `${itinerary.trip_id}-day-${dayNumber}`,
        day_number: dayNumber,
        date: nextStart ? dateAt(nextStart, dayNumber - 1) : null,
        title: '',
        note: '',
        stops: [],
      });
    }
    changed = true;
  }

  const alignedDays = normalizeSequence(
    days.map((day, index) => {
      const nextDate = nextStart ? dateAt(nextStart, index) : null;
      if ((day.date || null) !== nextDate) changed = true;
      return { ...day, day_number: index + 1, date: nextDate };
    })
  );
  const nextItinerary: TripItinerary = {
    ...itinerary,
    title: trip.title,
    destination: trip.destination,
    start_date: nextStart,
    days_count: alignedDays.length,
    days: alignedDays,
  };
  changed ||= nextItinerary.days_count !== itinerary.days_count;
  return { itinerary: nextItinerary, changed, warning };
}

/**
 * Redistributes stops from trailing days when the user shrinks trip duration,
 * packing them into remaining days (matching city & lightest load) or returning
 * excess POI IDs for Ideas so nothing is silently lost or left orphaned.
 */
export function reconcileDaysReduction(
  itinerary: TripItinerary,
  targetDaysCount: number,
  poiById?: Map<string, Poi>,
): { itinerary: TripItinerary; movedCount: number; overflowPoiIds: string[] } {
  const safeDays = Math.max(1, Math.min(31, targetDaysCount));
  if (itinerary.days.length <= safeDays) {
    return { itinerary, movedCount: 0, overflowPoiIds: [] };
  }

  const keptDays = itinerary.days.slice(0, safeDays).map((day) => ({
    ...day,
    stops: day.stops.map((stop) => ({ ...stop })),
  }));
  const trailingStops = itinerary.days
    .slice(safeDays)
    .flatMap((day) => day.stops)
    .filter((stop) => stop.stop_type !== 'rest');

  let movedCount = 0;
  const overflowPoiIds: string[] = [];
  const MAX_STOPS_PER_DAY = 6;

  for (const stop of trailingStops) {
    const matched = stop.poi_id ? poiById?.get(stop.poi_id) : undefined;
    const stopCity = (stop.city || matched?.city || '').trim().toLowerCase();
    const candidates = keptDays
      .filter((day) => day.stops.filter((s) => s.stop_type !== 'rest').length < MAX_STOPS_PER_DAY)
      .sort((a, b) => {
        const aCount = a.stops.filter((s) => s.stop_type !== 'rest').length;
        const bCount = b.stops.filter((s) => s.stop_type !== 'rest').length;
        if (aCount !== bCount) return aCount - bCount;
        const aCityMatch = stopCity && a.stops.some((s) => (s.city || '').trim().toLowerCase() === stopCity) ? 0 : 1;
        const bCityMatch = stopCity && b.stops.some((s) => (s.city || '').trim().toLowerCase() === stopCity) ? 0 : 1;
        return aCityMatch - bCityMatch;
      });

    if (candidates.length > 0) {
      candidates[0].stops.push({
        ...stop,
        start_time: null,
        end_time: null,
      });
      movedCount += 1;
    } else if (stop.poi_id) {
      overflowPoiIds.push(stop.poi_id);
    }
  }

  return {
    itinerary: {
      ...itinerary,
      days_count: keptDays.length,
      days: normalizeSequence(keptDays),
    },
    movedCount,
    overflowPoiIds,
  };
}

export function normalizeLegacyLunchBreaks(itinerary: TripItinerary): { itinerary: TripItinerary; changed: boolean } {
  let changed = false;
  const days = itinerary.days.map((day) => {
    const restIndex = day.stops.findIndex((stop) => stop.stop_type === 'rest' && stop.source === 'assistant');
    if (restIndex < 0) return day;

    const rest = day.stops[restIndex];
    if (rest.start_time && rest.end_time) return day;

    changed = true;
    const places = day.stops.filter((stop) => stop.stop_id !== rest.stop_id);
    const lunchBreak: ItineraryStop = {
      ...rest,
      title: 'Nghỉ trưa & phục hồi',
      duration_minutes: 90,
      start_time: rest.start_time || '12:00',
      end_time: rest.end_time || '13:30',
    };

    let morningMinutes = 0;
    let insertAt = 0;
    while (insertAt < places.length) {
      const nextDuration = minutesFor(places[insertAt]);
      if (insertAt > 0 && morningMinutes + nextDuration > 180) break;
      morningMinutes += nextDuration;
      insertAt += 1;
    }
    places.splice(insertAt, 0, lunchBreak);
    return { ...day, stops: places };
  });

  return { itinerary: { ...itinerary, days: normalizeSequence(days) }, changed };
}

function resolveStopCoordinates(
  stop: Pick<ItineraryStop, 'poi_id' | 'latitude' | 'longitude'>,
  poiById?: Map<string, Poi>
): { latitude: number; longitude: number } | null {
  if (
    stop.latitude != null &&
    stop.longitude != null &&
    Number.isFinite(stop.latitude) &&
    Number.isFinite(stop.longitude)
  ) {
    return { latitude: stop.latitude, longitude: stop.longitude };
  }
  const matched = stop.poi_id ? poiById?.get(stop.poi_id) : undefined;
  if (matched && Number.isFinite(matched.lat) && Number.isFinite(matched.lng)) {
    return { latitude: matched.lat, longitude: matched.lng };
  }
  return null;
}

// # ponytail: Heuristically scale Haversine legs by 1.18 to match buildRoadFallback urban detour ratio.
const ROAD_DETOUR_FACTOR = 1.18;

export function calculateStopsPathKm(
  stops: ItineraryStop[],
  poiById?: Map<string, Poi>,
  withRoadFactor = false
): number {
  const factor = withRoadFactor ? ROAD_DETOUR_FACTOR : 1;
  let totalKm = 0;
  let prevCoord: { latitude: number; longitude: number } | null = null;
  for (const stop of stops) {
    if (stop.stop_type === 'rest') continue;
    const coord = resolveStopCoordinates(stop, poiById);
    if (!coord) {
      prevCoord = null;
      continue;
    }
    if (prevCoord) {
      totalKm += (distanceKm(prevCoord, coord) ?? 0) * factor;
    }
    prevCoord = coord;
  }
  return Math.round(totalKm * 100) / 100;
}

export interface RouteCoordinateCoverage {
  totalStops: number;
  coordinateStops: number;
  measurableLegs: number;
  optimizableDays: number;
}

export function getRouteCoordinateCoverage(
  days: ItineraryDay[],
  poiById?: Map<string, Poi>
): RouteCoordinateCoverage {
  return days.reduce<RouteCoordinateCoverage>((coverage, day) => {
    const places = day.stops.filter((stop) => stop.stop_type !== 'rest');
    let coordinateCount = 0;
    let measurableLegs = 0;
    let previousStopHasCoordinates = false;
    places.forEach((stop) => {
      const hasCoordinates = resolveStopCoordinates(stop, poiById) !== null;
      if (hasCoordinates) coordinateCount += 1;
      if (hasCoordinates && previousStopHasCoordinates) measurableLegs += 1;
      previousStopHasCoordinates = hasCoordinates;
    });
    return {
      totalStops: coverage.totalStops + places.length,
      coordinateStops: coverage.coordinateStops + coordinateCount,
      measurableLegs: coverage.measurableLegs + measurableLegs,
      optimizableDays: coverage.optimizableDays + Number(
        places.length >= 3 && coordinateCount === places.length
      ),
    };
  }, { totalStops: 0, coordinateStops: 0, measurableLegs: 0, optimizableDays: 0 });
}

export function removePoiStopsFromItinerary(
  days: ItineraryDay[],
  poiId: string,
  poiName?: string
): { days: ItineraryDay[]; removedCount: number } {
  let removedCount = 0;
  const nextDays = days.map((day) => {
    const stops = day.stops.filter((stop) => {
      const shouldRemove = stop.poi_id === poiId
        || stop.stop_id === poiId
        || (stop.stop_type === 'custom' && Boolean(poiName) && stop.title.trim() === poiName?.trim());
      if (shouldRemove) removedCount += 1;
      return !shouldRemove;
    });
    return { ...day, stops: stops.map((stop, index) => ({ ...stop, sequence: index })) };
  });
  return { days: nextDays, removedCount };
}

export function mergeAssistantStopsIntoIdeas(
  ideaIds: string[],
  stops: ItineraryStop[]
): string[] {
  const merged = new Set(ideaIds);
  stops.forEach((stop) => {
    if (stop.source === 'assistant' && stop.stop_type !== 'rest' && stop.poi_id) {
      merged.add(stop.poi_id);
    }
  });
  return [...merged];
}

export function orderSegmentNearestAnd2Opt(
  places: ItineraryStop[],
  poiById?: Map<string, Poi>,
  preserveStartAnchor = false
): ItineraryStop[] {
  if (places.length < 3) return [...places];
  const coords = places.map((stop) => resolveStopCoordinates(stop, poiById));
  if (coords.some((c) => c === null)) return [...places];

  const route = places.map((stop, index) => ({ stop, coord: coords[index]! }));
  const routeDistance = (ordered: typeof route) => ordered.slice(1).reduce((total, item, index) => (
    total + (distanceKm(ordered[index].coord, item.coord) ?? 0)
  ), 0);
  const orderFromStart = (startIndex: number) => {
    const remaining = [...route];
    const ordered = [remaining.splice(startIndex, 1)[0]];
    while (remaining.length) {
      const current = ordered[ordered.length - 1];
      let closestIndex = 0;
      let closestDistance = Number.POSITIVE_INFINITY;
      remaining.forEach((candidate, index) => {
        const distance = distanceKm(current.coord, candidate.coord) ?? Number.POSITIVE_INFINITY;
        if (distance < closestDistance) {
          closestDistance = distance;
          closestIndex = index;
        }
      });
      ordered.push(remaining.splice(closestIndex, 1)[0]);
    }

    const legDist = (a: number, b: number) => distanceKm(ordered[a].coord, ordered[b].coord) ?? 0;
    // # ponytail: Cap 2-opt iterations to 16 passes on typical daily cluster sizes (< 15 stops).
    for (let pass = 0; pass < 16; pass += 1) {
      let improved = false;
      for (let i = 1; i < ordered.length - 1; i += 1) {
        for (let j = i + 1; j < ordered.length; j += 1) {
          const before =
            legDist(i - 1, i) + (j + 1 < ordered.length ? legDist(j, j + 1) : 0);
          const after =
            legDist(i - 1, j) + (j + 1 < ordered.length ? legDist(i, j + 1) : 0);
          if (before - after > 1e-6) {
            let left = i;
            let right = j;
            while (left < right) {
              const tmp = ordered[left];
              ordered[left] = ordered[right];
              ordered[right] = tmp;
              left += 1;
              right -= 1;
            }
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
    return ordered;
  };

  // Try each start when unanchored; preserve index 0 when optimizing an existing anchored day.
  let bestRoute = orderFromStart(0);
  if (!preserveStartAnchor) {
    let bestDistance = routeDistance(bestRoute);
    for (let startIndex = 1; startIndex < route.length; startIndex += 1) {
      const candidateRoute = orderFromStart(startIndex);
      const candidateDistance = routeDistance(candidateRoute);
      if (candidateDistance < bestDistance - 1e-6) {
        bestRoute = candidateRoute;
        bestDistance = candidateDistance;
      }
    }
  }

  return bestRoute.map((item) => item.stop);
}

export function reorderNearStops(stops: ItineraryStop[], poiById?: Map<string, Poi>): ItineraryStop[] {
  const places = stops.filter((stop) => stop.stop_type !== 'rest');
  return orderSegmentNearestAnd2Opt(places, poiById);
}

export interface DayRouteOptimizationResult {
  day: ItineraryDay;
  beforeKm: number;
  afterKm: number;
  savedKm: number;
  reordered: boolean;
}

export function optimizeDayRouteOrder(
  day: ItineraryDay,
  poiById?: Map<string, Poi>,
  transportMode: RouteTransportMode = 'motorcycle'
): DayRouteOptimizationResult {
  const places = day.stops.filter((stop) => stop.stop_type !== 'rest');
  const rests = day.stops.filter((stop) => stop.stop_type === 'rest');
  const beforeKm = calculateStopsPathKm(places, poiById, true);

  if (places.length < 3) {
    return { day, beforeKm, afterKm: beforeKm, savedKm: 0, reordered: false };
  }

  const optimizedPlaces = orderSegmentNearestAnd2Opt(places, poiById, true);
  const afterKm = calculateStopsPathKm(optimizedPlaces, poiById, true);
  const savedKm = Math.max(0, Math.round((beforeKm - afterKm) * 100) / 100);

  if (savedKm < 0.05) {
    return { day, beforeKm, afterKm: beforeKm, savedKm: 0, reordered: false };
  }

  const timedMinutes = places
    .map((s) => (s.start_time ? minutesFromTime(s.start_time) : null))
    .filter((v): v is number => v !== null && Number.isFinite(v));

  let timedPlaces = optimizedPlaces;
  if (timedMinutes.length > 0) {
    let cursor = Math.min(...timedMinutes);
    const restWindows = rests
      .filter((r) => r.start_time && r.end_time)
      .map((r) => ({ start: minutesFromTime(r.start_time!), end: minutesFromTime(r.end_time!) }))
      .sort((a, b) => a.start - b.start);

    let feasible = true;
    timedPlaces = optimizedPlaces.map((stop, index) => {
      if (!stop.start_time && !stop.end_time) return stop;
      if (index > 0) {
        const km = calculateStopsPathKm([optimizedPlaces[index - 1], stop], poiById, true);
        const speed = { driving: 30, motorcycle: 25, transit: 18, walking: 4.5 }[transportMode];
        cursor += Math.max(5, Math.ceil(km / speed * 60)) + (transportMode === 'transit' ? 10 : 0);
      }
      const dur =
        stop.duration_minutes ||
        (stop.start_time && stop.end_time ? durationBetween(stop.start_time, stop.end_time) : null) ||
        90;
      for (const rw of restWindows) {
        if (cursor < rw.end && cursor + dur > rw.start) {
          cursor = rw.end + 10;
        }
      }
      const clampedStart = cursor;
      const clampedEnd = cursor + dur;
      if (clampedEnd > 23 * 60) feasible = false;
      cursor = clampedEnd;
      return {
        ...stop,
        start_time: timeFromMinutes(clampedStart),
        end_time: timeFromMinutes(Math.max(clampedStart + 15, clampedEnd)),
      };
    });
    if (!feasible || timedPlaces.some((stop) => {
      const status = checkStopOpeningHours(stop, stop.poi_id ? poiById?.get(stop.poi_id) : undefined, day.date).status;
      return status === 'closed' || status === 'outside_hours';
    })) return { day, beforeKm, afterKm: beforeKm, savedKm: 0, reordered: false };
  }

  const merged = [...timedPlaces];
  rests.forEach((rest) => insertRestInOrder(merged, rest));
  const sequenced = merged.map((stop, idx) => ({ ...stop, sequence: idx }));

  return {
    day: { ...day, stops: sequenced },
    beforeKm,
    afterKm,
    savedKm,
    reordered: true,
  };
}

export interface ItineraryRouteOptimizationResult {
  days: ItineraryDay[];
  totalBeforeKm: number;
  totalAfterKm: number;
  totalSavedKm: number;
  reorderedDaysCount: number;
}

export function optimizeItineraryRouteOrder(
  days: ItineraryDay[],
  poiById?: Map<string, Poi>,
  transportMode: RouteTransportMode = 'motorcycle'
): ItineraryRouteOptimizationResult {
  let totalBeforeKm = 0;
  let totalAfterKm = 0;
  let totalSavedKm = 0;
  let reorderedDaysCount = 0;

  const optimizedDays = days.map((day) => {
    const res = optimizeDayRouteOrder(day, poiById, transportMode);
    totalBeforeKm += res.beforeKm;
    totalAfterKm += res.afterKm;
    totalSavedKm += res.savedKm;
    if (res.reordered) reorderedDaysCount += 1;
    return res.day;
  });

  return {
    days: optimizedDays,
    totalBeforeKm: Math.round(totalBeforeKm * 100) / 100,
    totalAfterKm: Math.round(totalAfterKm * 100) / 100,
    totalSavedKm: Math.round(totalSavedKm * 100) / 100,
    reorderedDaysCount,
  };
}

/**
 * Single-pass global route optimizer: evaluates all start anchors (preserveStartAnchor=false)
 * and picks the route direction (forward vs reverse) with fewer opening-hour conflicts,
 * assigning realistic travel-time gaps so a second pass is always a no-op.
 */
const SUN_SENSITIVE_OUTDOOR_RE =
  /chèo\s*sup|cheo\s*sup|\bsup\b|kayak|tắm\s*biển|tam\s*bien|bãi\s*biển|bai\s*bien|lặn\s*biển|lan\s*bien|snorkeling|surfing|leo\s*núi|leo\s*nui|trekking|hiking|đạp\s*xe|dap\s*xe|cycling|bán\s*đảo\s*sơn\s*trà|đèo\s*hải\s*vân/i;
const EVENING_PREFERRED_RE =
  /chợ\s*đêm|cho\s*dem|phun\s*lửa|phun\s*lua|du\s*thuyền|du\s*thuyen|night\s*market|rooftop|pub|\bbar\b|nhạc\s*sống|nhac\s*song|về\s*đêm|ve\s*dem/i;

export type StopTimeSuitability = 'avoid_midday' | 'evening_only' | 'any';

/**
 * Determine time-of-day constraints for a stop based on POI best_time metadata
 * and physical activity characteristics (e.g. SUP/kayak/beach avoid 11:00–14:30 heat;
 * night markets/cruises prefer >= 17:30).
 */
export function getStopTimeSuitability(stop: ItineraryStop, poi?: Poi): StopTimeSuitability {
  const haystack = `${stop.title || ''} ${poi?.name || ''} ${poi?.sub_category || ''}`;
  const bestTimes = (poi?.best_time ?? []).map((t) => String(t).toLowerCase());
  const prefersOnlyEvening =
    bestTimes.length > 0
    && bestTimes.every((t) => /evening|night|tối|đêm/.test(t));

  if (prefersOnlyEvening || EVENING_PREFERRED_RE.test(haystack)) {
    return 'evening_only';
  }
  if (SUN_SENSITIVE_OUTDOOR_RE.test(haystack)) {
    return 'avoid_midday';
  }
  return 'any';
}

/** Shift a proposed start minute out of unsuitable windows (e.g. midday 11:00–14:30 for SUP). */
export function adjustStartForTimeSuitability(
  proposedStart: number,
  durationMinutes: number,
  suitability: StopTimeSuitability,
): number {
  const MIDDAY_START = 11 * 60; // 11:00
  const MIDDAY_END = 14 * 60 + 30; // 14:30
  const AFTERNOON_COOL = 15 * 60; // 15:00
  const EVENING_START = 17 * 60 + 30; // 17:30

  if (suitability === 'evening_only' && proposedStart < EVENING_START) {
    return EVENING_START;
  }
  if (suitability === 'avoid_midday') {
    const proposedEnd = proposedStart + durationMinutes;
    if (proposedStart < MIDDAY_END && proposedEnd > MIDDAY_START) {
      return AFTERNOON_COOL;
    }
  }
  return proposedStart;
}

export function optimizeDayRouteSinglePass(
  day: ItineraryDay,
  poiById?: Map<string, Poi>,
  transportMode: RouteTransportMode = 'motorcycle'
): DayRouteOptimizationResult {
  const places = day.stops.filter((stop) => stop.stop_type !== 'rest');
  const rests = day.stops.filter((stop) => stop.stop_type === 'rest');
  const beforeKm = calculateStopsPathKm(places, poiById, true);

  if (places.length < 3) {
    return { day, beforeKm, afterKm: beforeKm, savedKm: 0, reordered: false };
  }

  const forwardOrder = orderSegmentNearestAnd2Opt(places, poiById, false);
  const afterKm = calculateStopsPathKm(forwardOrder, poiById, true);
  const savedKm = Math.max(0, Math.round((beforeKm - afterKm) * 100) / 100);

  if (savedKm < 0.3) {
    return { day, beforeKm, afterKm: beforeKm, savedKm: 0, reordered: false };
  }

  const timedStarts = places
    .map((s) => (s.start_time ? minutesFromTime(s.start_time) : null))
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const baseStart = timedStarts.length > 0 ? Math.min(...timedStarts) : 8 * 60 + 30;
  const speed = { driving: 30, motorcycle: 25, transit: 18, walking: 4.5 }[transportMode];
  const restWindows = rests
    .filter((r) => r.start_time && r.end_time)
    .map((r) => ({ start: minutesFromTime(r.start_time!), end: minutesFromTime(r.end_time!) }))
    .sort((a, b) => a.start - b.start);
  const MAX_DAY_MIN = 23 * 60 + 59;

  const assignTimes = (ordered: ItineraryStop[]) => {
    let cursor = baseStart;
    let conflicts = 0;
    const timed = ordered.map((stop, idx) => {
      if (idx > 0) {
        const legKm = calculateStopsPathKm([ordered[idx - 1], stop], poiById, true);
        cursor += Math.max(10, Math.ceil((legKm / speed) * 60)) + (transportMode === 'transit' ? 10 : 0);
      }
      const dur = Math.max(
        15,
        stop.duration_minutes || (stop.start_time && stop.end_time ? durationBetween(stop.start_time, stop.end_time) : null) || 60,
      );
      const poi = stop.poi_id ? poiById?.get(stop.poi_id) : undefined;
      const suitability = getStopTimeSuitability(stop, poi);
      const adjusted = adjustStartForTimeSuitability(cursor, dur, suitability);
      if (adjusted !== cursor) {
        conflicts += 0.5;
        cursor = adjusted;
      }
      for (const rw of restWindows) {
        if (cursor < rw.end && cursor + dur > rw.start) {
          cursor = rw.end + 10;
        }
      }
      if (cursor >= MAX_DAY_MIN - 15) {
        return { ...stop, duration_minutes: dur, start_time: null, end_time: null };
      }
      const start = Math.min(cursor, MAX_DAY_MIN - 15);
      const end = Math.min(MAX_DAY_MIN, Math.max(start + 15, start + dur));
      cursor = end;
      const candidate: ItineraryStop = {
        ...stop,
        duration_minutes: Math.max(15, end - start),
        start_time: timeFromMinutes(start),
        end_time: timeFromMinutes(end),
      };
      const status = checkStopOpeningHours(
        candidate,
        poi,
        day.date,
      ).status;
      if (status === 'closed' || status === 'outside_hours') {
        conflicts += 1;
      }
      return candidate;
    });
    return { timed, conflicts };
  };

  const forwardRes = assignTimes(forwardOrder);
  const reverseOrder = [...forwardOrder].reverse();
  const reverseRes = assignTimes(reverseOrder);
  const chosenTimed = reverseRes.conflicts < forwardRes.conflicts ? reverseRes.timed : forwardRes.timed;

  const merged = [...chosenTimed];
  rests.forEach((rest) => insertRestInOrder(merged, rest));
  const sequenced = merged.map((stop, idx) => ({ ...stop, sequence: idx }));

  return {
    day: { ...day, stops: sequenced },
    beforeKm,
    afterKm,
    savedKm,
    reordered: true,
  };
}

// ─────────────────────────────────────────────────────────────
// TÍNH TOÁN PHÁT THẢI CARBON (CO₂) THEO PHƯƠNG TIỆN DI CHUYỂN
// ─────────────────────────────────────────────────────────────

export type RouteTransportMode = 'driving' | 'motorcycle' | 'transit' | 'walking';

// # ponytail: Urban Vietnam passenger-km emissions baseline (g CO2e/km) aligned with DEFRA/IEA averages.
export const TRANSPORT_EMISSION_FACTORS_G_PER_KM: Record<RouteTransportMode, number> = {
  driving: 171,
  motorcycle: 72,
  transit: 25,
  walking: 0,
};

export const TRANSPORT_MODES_META: ReadonlyArray<{
  id: RouteTransportMode;
  label: string;
  gramsPerKm: number;
}> = [
  { id: 'driving', label: 'Ô tô', gramsPerKm: 171 },
  { id: 'motorcycle', label: 'Xe máy', gramsPerKm: 72 },
  { id: 'transit', label: 'Buýt xanh', gramsPerKm: 25 },
  { id: 'walking', label: 'Đi bộ', gramsPerKm: 0 },
];

export interface RouteCarbonEstimate {
  distanceKm: number;
  co2Grams: number;
  baselineCarGrams: number;
  savedGrams: number;
  savedPercent: number;
}

export function estimateCarbonFootprint(
  distanceMeters: number,
  mode: RouteTransportMode
): RouteCarbonEstimate {
  const safeKm = Math.max(0, Number.isFinite(distanceMeters) ? distanceMeters : 0) / 1000;
  const factor = TRANSPORT_EMISSION_FACTORS_G_PER_KM[mode] ?? TRANSPORT_EMISSION_FACTORS_G_PER_KM.driving;
  const co2Grams = Math.round(safeKm * factor);
  const baselineCarGrams = Math.round(safeKm * TRANSPORT_EMISSION_FACTORS_G_PER_KM.driving);
  const savedGrams = Math.max(0, baselineCarGrams - co2Grams);
  const savedPercent = baselineCarGrams > 0 ? Math.round((savedGrams / baselineCarGrams) * 100) : 0;

  return {
    distanceKm: Math.round(safeKm * 100) / 100,
    co2Grams,
    baselineCarGrams,
    savedGrams,
    savedPercent,
  };
}

export function formatCarbonAmount(grams: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(grams) ? grams : 0));
  if (safe < 1000) return `${safe} g CO₂`;
  return `${(safe / 1000).toFixed(2)} kg CO₂`;
}

/**
 * Quy đổi lượng CO₂ tiết kiệm sang mốc dễ hình dung:
 * 1 cây xanh trưởng thành hấp thụ ~22 kg CO₂/năm (~60 g CO₂/ngày).
 */
export function formatCarbonEquivalence(savedGrams: number, savedPercent: number): string | null {
  const safeGrams = Math.max(0, Number.isFinite(savedGrams) ? savedGrams : 0);
  const safePct = Math.max(0, Math.round(Number.isFinite(savedPercent) ? savedPercent : 0));
  if (safeGrams < 60 && safePct <= 0) return null;
  const treeDays = Math.max(1, Math.round(safeGrams / 60));
  return `Giảm ${safePct}% so với ô tô riêng · ≈ ${treeDays} ngày cây xanh hấp thụ`;
}

export function detectSameDayIntercityConflict(
  day: ItineraryDay,
  poiById?: Map<string, Poi>
): boolean {
  const activeStops = day.stops.filter((s) => s.stop_type !== 'rest');
  let hasDaNang = false;
  let hasHue = false;
  for (const stop of activeStops) {
    const matched = stop.poi_id ? poiById?.get(stop.poi_id) : undefined;
    const rawCity = (stop.city || matched?.city || '').trim();
    if (!rawCity) continue;
    if (/hu[eế]/i.test(rawCity)) {
      hasHue = true;
    } else if (/đà nẵng|da nang|danang/i.test(rawCity)) {
      hasDaNang = true;
    }
    if (hasDaNang && hasHue) return true;
  }
  return false;
}

// ─────────────────────────────────────────────────────────────
// KIỂM TRA RÀNG BUỘC GIỜ MỞ CỬA (OPENING HOURS VALIDATOR)
// ─────────────────────────────────────────────────────────────

export interface OpeningHoursCheckResult {
  status: 'ok' | 'closed' | 'outside_hours' | 'unknown';
  warningMessage: string | null;
  openRangeLabel: string | null;
}

const WEEKDAY_PREFIXES: { jsDay: number; prefixPatterns: RegExp[]; inlinePattern: RegExp; label: string }[] = [
  {
    jsDay: 0,
    prefixPatterns: [/^chủ\s*nhật(?=$|[\s:,.-])/i, /^cn(?=$|[\s:,.-])/i, /^sunday\b/i],
    inlinePattern: /(?:chủ\s*nhật|\bcn)(?=$|[\s:,.-])/i,
    label: 'Chủ Nhật',
  },
  {
    jsDay: 1,
    prefixPatterns: [/^thứ\s*(?:hai|2)(?=$|[\s:,.-])/i, /^t2(?=$|[\s:,.-])/i, /^monday\b/i],
    inlinePattern: /thứ\s*(?:hai|2)(?=$|[\s:,.-])/i,
    label: 'Thứ Hai',
  },
  {
    jsDay: 2,
    prefixPatterns: [/^thứ\s*(?:ba|3)(?=$|[\s:,.-])/i, /^t3(?=$|[\s:,.-])/i, /^tuesday\b/i],
    inlinePattern: /thứ\s*(?:ba|3)(?=$|[\s:,.-])/i,
    label: 'Thứ Ba',
  },
  {
    jsDay: 3,
    prefixPatterns: [/^thứ\s*(?:tư|tu|4)(?=$|[\s:,.-])/i, /^t4(?=$|[\s:,.-])/i, /^wednesday\b/i],
    inlinePattern: /thứ\s*(?:tư|tu|4)(?=$|[\s:,.-])/i,
    label: 'Thứ Tư',
  },
  {
    jsDay: 4,
    prefixPatterns: [/^thứ\s*(?:năm|nam|5)(?=$|[\s:,.-])/i, /^t5(?=$|[\s:,.-])/i, /^thursday\b/i],
    inlinePattern: /thứ\s*(?:năm|nam|5)(?=$|[\s:,.-])/i,
    label: 'Thứ Năm',
  },
  {
    jsDay: 5,
    prefixPatterns: [/^thứ\s*(?:sáu|sau|6)(?=$|[\s:,.-])/i, /^t6(?=$|[\s:,.-])/i, /^friday\b/i],
    inlinePattern: /thứ\s*(?:sáu|sau|6)(?=$|[\s:,.-])/i,
    label: 'Thứ Sáu',
  },
  {
    jsDay: 6,
    prefixPatterns: [/^thứ\s*(?:bảy|bay|7)(?=$|[\s:,.-])/i, /^t7(?=$|[\s:,.-])/i, /^saturday\b/i],
    inlinePattern: /thứ\s*(?:bảy|bay|7)(?=$|[\s:,.-])/i,
    label: 'Thứ Bảy',
  },
];

function extractJsDayFromDate(dayDate?: string | null): number | null {
  if (!dayDate || !/^\d{4}-\d{2}-\d{2}$/.test(dayDate)) return null;
  const d = new Date(`${dayDate}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.getDay();
}

function parseTimeWindowsFromText(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  const regex = /(\d{1,2})[:h](\d{2})\s*(am|pm)?\s*[–—-]\s*(\d{1,2})[:h](\d{2})\s*(am|pm)?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const toHour = (hour: number, period?: string) => period ? hour % 12 + (period.toLowerCase() === 'pm' ? 12 : 0) : hour;
    const startH = toHour(Number(match[1]), match[3]);
    const startM = Number(match[2]);
    const endH = toHour(Number(match[4]), match[6]);
    const endM = Number(match[5]);
    if (startH > 24 || startM >= 60 || endH > 24 || endM >= 60) continue;
    const start = startH * 60 + startM;
    let end = endH * 60 + endM;
    if (end <= start) end += 24 * 60;
    ranges.push({ start, end });
  }
  return ranges;
}

function extractAllowedWeekdaysFromStatus(text: string): number[] | null {
  if (!/(?:thứ|chủ\s*nhật)/i.test(text)) return null;
  const days = new Set<number>();
  WEEKDAY_PREFIXES.forEach((w) => {
    if (w.inlinePattern.test(text)) days.add(w.jsDay);
  });

  // Handle compact lists like "Thứ 4, 6, Chủ Nhật"
  const listMatch = text.match(/thứ\s*([2-7](?:\s*,\s*[2-7])+)/i);
  if (listMatch) {
    listMatch[1].split(',').forEach((tok) => {
      const n = Number(tok.trim());
      if (n >= 2 && n <= 7) days.add(n === 2 ? 1 : n === 3 ? 2 : n === 4 ? 3 : n === 5 ? 4 : n === 6 ? 5 : 6);
    });
  }
  return days.size > 0 ? [...days] : null;
}

export function checkStopOpeningHours(
  stop: Pick<ItineraryStop, 'stop_type' | 'start_time' | 'end_time' | 'duration_minutes'>,
  poi: Poi | undefined,
  dayDate?: string | null
): OpeningHoursCheckResult {
  if (stop.stop_type === 'rest') {
    return { status: 'ok', warningMessage: null, openRangeLabel: null };
  }
  const oh = poi?.opening_hours;
  if (oh?.is_temporarily_closed) {
    return {
      status: 'closed',
      warningMessage: 'Địa điểm hiện đang tạm đóng cửa theo dữ liệu cập nhật.',
      openRangeLabel: 'Tạm đóng cửa',
    };
  }

  const jsDay = extractJsDayFromDate(dayDate);
  const weekdayLines = Array.isArray(oh?.weekday_text) ? oh.weekday_text.map((l) => String(l).trim()) : [];
  let targetRuleText = '';
  let targetDayLabel = '';

  if (weekdayLines.length > 0 && jsDay !== null) {
    const dayMeta = WEEKDAY_PREFIXES.find((w) => w.jsDay === jsDay);
    const matchedLine = weekdayLines.find((line) => dayMeta?.prefixPatterns.some((p) => p.test(line)));
    if (matchedLine) {
      targetRuleText = matchedLine.replace(/^[^:]+:\s*/, '').trim();
      targetDayLabel = dayMeta?.label || '';
    }
  }

  const statusText = typeof oh?.status_text === 'string' ? oh.status_text.trim() : '';
  const hasScheduleInStatus =
    /\d{1,2}[:h]\d{2}/.test(statusText) || /cả ngày|24\/24|24\/7|24\s*hours/i.test(statusText) || /^(?:đóng cửa|closed)$/i.test(statusText);
  const dayRules = weekdayLines.map((line) => line.replace(/^[^:]+:\s*/, '').trim());
  const uniformWeek = weekdayLines.length === 7 && dayRules.every((rule) => rule === dayRules[0]);

  if (!targetRuleText) {
    if (uniformWeek) {
      targetRuleText = dayRules[0];
    } else if (weekdayLines.length > 0) {
      return { status: 'unknown', warningMessage: null, openRangeLabel: null };
    } else if (hasScheduleInStatus) {
      targetRuleText = statusText;
    } else if (poi?.openHours) {
      targetRuleText = poi.openHours.trim();
    }
  }

  if (!targetRuleText) {
    return { status: 'unknown', warningMessage: null, openRangeLabel: null };
  }

  if (/cả ngày|24\/24|24\/7|24\s*(giờ|hours)|lễ tân 24/i.test(targetRuleText) && !/đóng cửa/i.test(targetRuleText)) {
    return { status: 'ok', warningMessage: null, openRangeLabel: 'Mở cửa cả ngày' };
  }

  if (/^(?:đóng\s*cửa|closed)(?:\s*$|[.,;])/i.test(targetRuleText) && parseTimeWindowsFromText(targetRuleText).length === 0) {
    const dayInfo = targetDayLabel ? ` vào ${targetDayLabel}` : '';
    return {
      status: 'closed',
      warningMessage: `Địa điểm đóng cửa${dayInfo}. Hãy cân nhắc đổi sang ngày hoặc điểm khác.`,
      openRangeLabel: `Đóng cửa${dayInfo}`,
    };
  }

  const allowedWeekdays = extractAllowedWeekdaysFromStatus(targetRuleText);
  if (allowedWeekdays && jsDay === null) return { status: 'unknown', warningMessage: null, openRangeLabel: targetRuleText };
  if (allowedWeekdays && jsDay !== null && !allowedWeekdays.includes(jsDay)) {
    const dayMeta = WEEKDAY_PREFIXES.find((w) => w.jsDay === jsDay);
    return {
      status: 'closed',
      warningMessage: `Hoạt động này không mở vào ${dayMeta?.label || 'ngày đã chọn'} (${targetRuleText}).`,
      openRangeLabel: targetRuleText,
    };
  }

  const windows = parseTimeWindowsFromText(targetRuleText);
  if (windows.length === 0) {
    return { status: 'unknown', warningMessage: null, openRangeLabel: targetRuleText };
  }

  const openRangeLabel = windows
    .map((w) => `${timeFromMinutes(w.start % 1440)}–${timeFromMinutes(w.end === 1440 ? 0 : w.end % 1440)}`)
    .join(', ');

  if (!stop.start_time) {
    return { status: 'ok', warningMessage: null, openRangeLabel };
  }

  const visitStart = minutesFromTime(stop.start_time);
  let visitEnd = stop.end_time ? minutesFromTime(stop.end_time) : visitStart + (stop.duration_minutes || 60);
  if (!Number.isFinite(visitStart) || !Number.isFinite(visitEnd)) {
    return { status: 'ok', warningMessage: null, openRangeLabel };
  }
  if (visitEnd <= visitStart) visitEnd += 24 * 60;

  const fitsWindow = windows.some(
    (w) =>
      (visitStart >= w.start && visitEnd <= w.end) ||
      (w.end > 1440 && visitStart + 1440 >= w.start && visitEnd + 1440 <= w.end)
  );

  if (!fitsWindow) {
    const endLabel = stop.end_time || timeFromMinutes(visitEnd % 1440);
    return {
      status: 'outside_hours',
      warningMessage: `Khung ${stop.start_time}–${endLabel} ngoài giờ mở cửa (${openRangeLabel}).`,
      openRangeLabel,
    };
  }

  return { status: 'ok', warningMessage: null, openRangeLabel };
}

type VisitPeriod = 'morning' | 'afternoon' | 'evening';

function normalizeExperienceText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi-VN')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function experienceGroup(poi: Poi | undefined, stop: ItineraryStop): string {
  const details = normalizeExperienceText(
    `${poi?.sub_category || ''} ${poi?.name || ''} ${stop.title} ${poi?.category || stop.category || ''}`,
  );
  if (/cafe|coffee|ca\s*phe|roastery/.test(details)) return 'cafe';
  if (/quan an|nha hang|restaurant|food/.test(details)) return 'dining';
  return poi?.category || stop.category || 'other';
}

function preferredVisitPeriods(poi?: Poi): VisitPeriod[] {
  const hints = (poi?.best_time || []).map((hint) => hint.toLocaleLowerCase('vi-VN'));
  const recognized = hints.flatMap((hint): VisitPeriod[] => {
    if (/night|evening|tối|đêm|sunset/.test(hint)) return ['evening'];
    if (/afternoon|chiều/.test(hint)) return ['afternoon'];
    if (/morning|sáng|sunrise/.test(hint)) return ['morning'];
    const startHour = hint.match(/(?:^|\D)(\d{1,2}):\d{2}/)?.[1];
    if (startHour != null) {
      const hour = Number(startHour);
      return [hour >= 17 || hour < 5 ? 'evening' : hour >= 12 ? 'afternoon' : 'morning'];
    }
    return [];
  }).filter((period, index, periods) => periods.indexOf(period) === index);
  if (recognized.length) return recognized;

  const details = normalizeExperienceText(`${poi?.sub_category || ''} ${poi?.name || ''} ${poi?.category || ''}`);
  if (/cafe|coffee|caphe|roastery/.test(details)) return ['morning', 'afternoon', 'evening'];
  if (/quan an|nha hang|restaurant|food/.test(details)) return ['afternoon', 'evening', 'morning'];
  if (/nightlife|bar|pub|dem|night/.test(details)) return ['evening', 'afternoon', 'morning'];
  return ['morning', 'afternoon', 'evening'];
}

function setAssistantVisitTimes(
  stops: ItineraryStop[],
  poiById: Map<string, Poi>,
  restPeriods: Array<{ time_range: string; duration_minutes: number }>,
): ItineraryStop[] {
  const windows: Record<VisitPeriod, { start: number; end: number }> = {
    morning: { start: 8 * 60 + 30, end: 12 * 60 },
    afternoon: { start: 14 * 60, end: 17 * 60 + 30 },
    evening: { start: 18 * 60, end: 22 * 60 },
  };
  const booked: Array<{ start: number; end: number; gap: number }> = stops.flatMap((stop) => {
    if (!stop.start_time || !stop.end_time) return [];
    return [{ start: minutesFromTime(stop.start_time), end: minutesFromTime(stop.end_time), gap: stop.stop_type === 'rest' ? 0 : 30 }];
  });
  restPeriods.forEach((period) => {
    const range = period.time_range.match(/(\d{2}:\d{2})\s*[–—-]\s*(\d{2}:\d{2})/);
    if (range) booked.push({ start: minutesFromTime(range[1]), end: minutesFromTime(range[2]), gap: 0 });
  });

  return stops.map((stop) => {
    if (stop.stop_type === 'rest' || stop.start_time || stop.end_time) return stop;
    const duration = minutesFor(stop);
    const periods = preferredVisitPeriods(stop.poi_id ? poiById.get(stop.poi_id) : undefined);
    let slot: { start: number; end: number } | null = null;
    for (const period of periods) {
      const window = windows[period];
      for (let start = window.start; start + duration <= window.end; start += 15) {
        const end = start + duration;
        if (booked.every((range) => end <= range.start - range.gap || start >= range.end + range.gap)) {
          slot = { start, end };
          break;
        }
      }
      if (slot) break;
    }
    if (!slot) return stop;
    booked.push({ start: slot.start, end: slot.end, gap: 30 });
    return { ...stop, start_time: timeFromMinutes(slot.start), end_time: timeFromMinutes(slot.end) };
  });
}

export function optimizeDays(
  days: ItineraryDay[],
  ideas: Poi[],
  dailyCapacity: number,
  outlines: Array<{ day: number; focus_city?: string; rest_periods?: Array<{ time_range: string; activity: string; duration_minutes: number }> }> = [],
  dailyStopLimit = Number.POSITIVE_INFINITY,
  destination = '',
): { days: ItineraryDay[]; assignedCount: number; unassignedCount: number; restCount: number } {
  const next = days.map((day) => ({ ...day, stops: [...day.stops] }));
  const cityPlan = planDestinationCityBlocks(next, ideas, destination);
  const poiById = new Map(ideas.map((poi) => [poi.id, poi]));
  const displacedAssistantStops: Array<{ stop: ItineraryStop; dayIndex: number; stopIndex: number }> = [];
  const relocatedUserStops: Array<{ stop: ItineraryStop; dayIndex: number }> = [];
  if (cityPlan) {
    next.forEach((day, dayIndex) => {
      const plannedCity = cityPlan[dayIndex];
      if (!plannedCity) return;
      day.stops = day.stops.filter((stop, stopIndex) => {
        const stopCity = stop.stop_type === 'rest' ? null : plannerCity(stop.city);
        const hasMatchingDay = Boolean(stopCity && cityPlan.includes(stopCity));
        if (!stopCity || stopCity === plannedCity || !hasMatchingDay) return true;
        if (stop.source === 'assistant') {
          displacedAssistantStops.push({ stop, dayIndex, stopIndex });
          return false;
        }
        relocatedUserStops.push({ stop, dayIndex });
        return false;
      });
    });

    relocatedUserStops.forEach(({ stop, dayIndex }) => {
      const stopCity = plannerCity(stop.city);
      const matchingDays = cityPlan.flatMap((city, index) => city === stopCity ? [index] : []);
      matchingDays.sort((a, b) => {
        const load = (index: number) => next[index].stops
          .filter((item) => item.stop_type !== 'rest')
          .reduce((total, item) => total + minutesFor(item), 0);
        return load(a) - load(b) || Math.abs(a - dayIndex) - Math.abs(b - dayIndex);
      });
      const targetDay = matchingDays[0];
      if (targetDay !== undefined) next[targetDay].stops.push(stop);
      else next[dayIndex].stops.push(stop);
    });
  }

  const displacedAssistantStopIds = new Set(displacedAssistantStops.map(({ stop }) => stop.stop_id));
  next.forEach((day, dayIndex) => {
    day.stops = day.stops.filter((stop, stopIndex) => {
      if (stop.source !== 'assistant' || stop.stop_type === 'rest') return true;

      if (!displacedAssistantStopIds.has(stop.stop_id)) {
        displacedAssistantStops.push({
          stop,
          dayIndex,
          stopIndex,
        });
        displacedAssistantStopIds.add(stop.stop_id);
      }
      return false;
    });
  });

  const placed = new Set(next.flatMap((day) => day.stops.map((stop) => stop.poi_id).filter((id): id is string => Boolean(id))));
  const placedCustomNames = new Set(next.flatMap((day) => day.stops
    .filter((stop) => stop.stop_type === 'custom')
    .map((stop) => stop.title.trim().toLocaleLowerCase('vi-VN'))));
  const pending = ideas.filter((poi) => !placed.has(poi.id) && !(poi.id.startsWith('custom-') && placedCustomNames.has(poi.name.trim().toLocaleLowerCase('vi-VN'))));
  const displacedPoiIds = new Set(displacedAssistantStops
    .map(({ stop }) => stop.poi_id)
    .filter((id): id is string => Boolean(id)));
  const scheduleCandidates: Array<{
    poi: Poi | null;
    stop: ItineraryStop;
    original?: { dayIndex: number; stopIndex: number };
    rebalanceCafe?: boolean;
  }> = [
    ...displacedAssistantStops.map(({ stop, dayIndex, stopIndex }) => {
      const poi = stop.poi_id ? poiById.get(stop.poi_id) || null : null;
      return {
        poi,
        stop,
        original: { dayIndex, stopIndex },
        rebalanceCafe: experienceGroup(poi || undefined, stop) === 'cafe',
      };
    }),
    ...pending
      .filter((poi) => !displacedPoiIds.has(poi.id))
      .map((poi) => ({ poi, stop: stopFromPoi(poi, 'assistant') })),
  ];
  let assignedCount = 0;
  let unassignedCount = 0;

  scheduleCandidates.forEach(({ poi, stop: candidate, original, rebalanceCafe }) => {
    const candidateCity = plannerCity(candidate.city);
    const duration = minutesFor(candidate);
    let eligible = next
      .map((day, index) => ({ day, index, stops: day.stops.filter((stop) => stop.stop_type !== 'rest') }))
      .filter(({ stops }) => stops.length < dailyStopLimit
        && stops.reduce((total, stop) => total + minutesFor(stop), 0) + duration <= dailyCapacity)
      .filter(({ index, stops }) => {
        const plannedCity = cityPlan?.[index];
        if (cityPlan && (!candidateCity || !plannedCity || candidateCity !== plannedCity)) return false;
        if (!candidateCity) return !stops.some((stop) => plannerCity(stop.city));
        return stops.every((stop) => {
          const scheduledCity = plannerCity(stop.city);
          return !scheduledCity || scheduledCity === candidateCity;
        });
      });
    const candidatePoi = poi || (candidate.poi_id ? poiById.get(candidate.poi_id) : undefined);
    const isCafe = experienceGroup(candidatePoi || undefined, candidate) === 'cafe';
    if (isCafe) {
      eligible = eligible.filter(({ stops }) =>
        stops.filter((stop) => experienceGroup(stop.poi_id ? poiById.get(stop.poi_id) : undefined, stop) === 'cafe').length < 1);
    }
    if (!eligible.length) {
      if (rebalanceCafe) {
        unassignedCount += 1;
        return;
      }
      if (original) {
        const matchingDays = cityPlan?.flatMap((city, index) => city === candidateCity ? [index] : []) || [];
        matchingDays.sort((a, b) => {
          const load = (index: number) => next[index].stops
            .filter((item) => item.stop_type !== 'rest')
            .reduce((total, item) => total + minutesFor(item), 0);
          return load(a) - load(b) || Math.abs(a - original.dayIndex) - Math.abs(b - original.dayIndex);
        });
        const targetDay = matchingDays[0];
        if (targetDay !== undefined) {
          next[targetDay].stops.push(targetDay === original.dayIndex
            ? candidate
            : { ...candidate, start_time: null, end_time: null });
        }
        else {
          const sourceDay = next[original.dayIndex];
          sourceDay.stops.splice(Math.min(original.stopIndex, sourceDay.stops.length), 0, candidate);
        }
      } else {
        unassignedCount += 1;
      }
      return;
    }
    const canUseCafeFreeDay = isCafe && eligible.some(({ stops }) =>
      stops.every((stop) => experienceGroup(stop.poi_id ? poiById.get(stop.poi_id) : undefined, stop) !== 'cafe'));
    if (canUseCafeFreeDay) {
      const cafeFreeDays = eligible.filter(({ stops }) =>
        stops.every((stop) => experienceGroup(stop.poi_id ? poiById.get(stop.poi_id) : undefined, stop) !== 'cafe'));
      if (cafeFreeDays.length) eligible = cafeFreeDays;
    }
    eligible.sort((a, b) => {
      const cityPenalty = (stops: ItineraryStop[]) => stops.length && !stops.some((stop) => stop.city === candidate.city) ? 120 : 0;
      const routePenalty = (stops: ItineraryStop[]) => {
        const places = [...stops, candidate].filter((stop) => stop.stop_type !== 'rest');
        const coordinates = places.map((stop) => resolveStopCoordinates(stop, poiById));
        if (places.length < 2 || coordinates.some((coordinate) => coordinate === null)) return 0;

        const optimized = orderSegmentNearestAnd2Opt(places, poiById);
        const legs = optimized.slice(1).map((stop, index) => {
          const from = resolveStopCoordinates(optimized[index], poiById)!;
          const to = resolveStopCoordinates(stop, poiById)!;
          return (distanceKm(from, to) ?? 0) * ROAD_DETOUR_FACTOR;
        });
        const totalKm = legs.reduce((total, distance) => total + distance, 0);
        const longestLegKm = Math.max(0, ...legs);
        // A new day is preferable to making a traveler cross town for one stop.
        return totalKm * 18 + longestLegKm ** 2 * 5;
      };
      const load = (stops: ItineraryStop[]) => stops.reduce((total, stop) => total + minutesFor(stop), 0);
      const cafeCount = (stops: ItineraryStop[]) => stops.filter((stop) => experienceGroup(stop.poi_id ? poiById.get(stop.poi_id) : undefined, stop) === 'cafe').length;
      const score = (stops: ItineraryStop[]) => {
        const hasPlaces = stops.some((stop) => stop.stop_type !== 'rest');
        const openingDayPenalty = hasPlaces ? 0 : 120;
        return load(stops) * 0.5
          + cityPenalty(stops)
          + routePenalty(stops)
          + openingDayPenalty
          + cafeCount(stops) * 90;
      };
      return score(a.stops) - score(b.stops);
    });
    const selected = eligible[0].day;
    const selectedDayIndex = eligible[0].index;
    selected.stops.push(original && selectedDayIndex !== original.dayIndex
      ? { ...candidate, start_time: null, end_time: null }
      : candidate);
    assignedCount += 1;
  });

  let restCount = 0;
  const scheduled = next.map((day) => {
    const existingRests = day.stops.filter((stop) => stop.stop_type === 'rest');
    const outline = outlines.find((item) => item.day === day.day_number);
    const periods = outline?.rest_periods?.length ? outline.rest_periods : [{
      time_range: '12:00–14:00',
      activity: 'Ăn trưa chậm rãi và nghỉ tại nơi lưu trú hoặc quán cà phê yên tĩnh.',
      duration_minutes: 90,
    }];
    const proximityOrdered = reorderNearStops(day.stops, poiById);
    const timedPlaces = setAssistantVisitTimes(proximityOrdered, poiById, periods);
    const orderedPlaces = timedPlaces.sort((a, b) => {
      if (a.start_time && b.start_time) return minutesFromTime(a.start_time) - minutesFromTime(b.start_time);
      if (a.start_time) return -1;
      if (b.start_time) return 1;
      return a.sequence - b.sequence;
    });
    const ordered = [...orderedPlaces];
    existingRests.forEach((rest) => insertRestInOrder(ordered, rest));
    restCount += existingRests.length;
    return { ...day, stops: ordered };
  });
  return { days: normalizeSequence(scheduled), assignedCount, unassignedCount, restCount };
}

/**
 * Tự động phân tích ngày bắt đầu từ chuỗi ngày của UserTrip
 * Hỗ trợ các định dạng: "1 - 5 thg 11", "Ngày 1 – 5 tháng 11", "14 – 18 thg 11, 2026", "Từ 16 thg 11", ISO date "2026-11-14"
 */
export function parseStartDateFromTrip(startDateStr?: string | null): { day: number; month: number; year: number } {
  const defaultYear = 2026;
  if (!startDateStr || !startDateStr.trim()) {
    return { day: 1, month: 11, year: defaultYear };
  }

  const raw = startDateStr.trim();

  // 1. Dạng ISO: "2026-11-14"
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    return { day: d || 1, month: m || 11, year: y || defaultYear };
  }

  // 2. Dạng khoảng ngày: "Ngày 1 – 5 tháng 11", "1 - 5 thg 11", "14 – 17 thg 11, 2026"
  const rangeMatch = raw.match(/(?:Ngày\s*)?(\d+)\s*[–-]\s*\d+\s+(?:thg|tháng)\s+(\d+)(?:,?\s*(\d{4}))?/i);
  if (rangeMatch) {
    return {
      day: parseInt(rangeMatch[1], 10),
      month: parseInt(rangeMatch[2], 10),
      year: rangeMatch[3] ? parseInt(rangeMatch[3], 10) : defaultYear,
    };
  }

  // 3. Dạng "Từ 16 thg 11"
  const fromMatch = raw.match(/Từ\s+(\d+)\s+(?:thg|tháng)\s+(\d+)(?:,?\s*(\d{4}))?/i);
  if (fromMatch) {
    return {
      day: parseInt(fromMatch[1], 10),
      month: parseInt(fromMatch[2], 10),
      year: fromMatch[3] ? parseInt(fromMatch[3], 10) : defaultYear,
    };
  }

  // 4. Số đầu tiên trước thg/tháng
  const simpleMatch = raw.match(/(\d+)\s*(?:thg|tháng)\s*(\d+)/i);
  if (simpleMatch) {
    return {
      day: parseInt(simpleMatch[1], 10),
      month: parseInt(simpleMatch[2], 10),
      year: defaultYear,
    };
  }

  return { day: 1, month: 11, year: defaultYear };
}

/**
 * Tự động cập nhật chuỗi ngày khi số lượng ngày của chuyến đi thay đổi (ví dụ: du lịch từ 1-5, thêm 1 ngày thành 1-6)
 */
export function updateDateRangeWithDays(currentDateStr?: string | null, newDaysCount: number = 1): string {
  const safeDays = Math.max(1, newDaysCount);
  if (!currentDateStr || !currentDateStr.trim()) {
    return `Ngày 1 – ${safeDays} tháng 11`;
  }

  let raw = currentDateStr.trim();
  const hadParenthesisDays = /\(\d+\s*ngày\)/i.test(raw);
  if (hadParenthesisDays) {
    raw = raw.replace(/\s*\(\d+\s*ngày\)/gi, '').trim();
  }

  // 1. Dạng: "Ngày 1 – 5 tháng 11" hoặc "Ngày 1 - 5 tháng 11, 2026"
  const ngayPattern = /^Ngày\s+(\d+)\s*[–-]\s*(\d+)\s+tháng\s+(\d+)(.*)$/i;
  const matchNgay = raw.match(ngayPattern);
  if (matchNgay) {
    const startDay = parseInt(matchNgay[1], 10);
    const month = matchNgay[3];
    const tail = matchNgay[4] || '';
    const newEndDay = startDay + safeDays - 1;
    const res = `Ngày ${startDay} – ${newEndDay} tháng ${month}${tail}`;
    return hadParenthesisDays ? `${res} (${safeDays} ngày)` : res;
  }

  // 2. Dạng: "1 - 5 thg 11" hoặc "1 – 5 thg 11" hoặc "14 – 17 thg 11, 2026"
  const dashPattern = /^(\d+)\s*[–-]\s*(\d+)\s+(thg|tháng)\s+(\d+)(.*)$/i;
  const matchDash = raw.match(dashPattern);
  if (matchDash) {
    const startDay = parseInt(matchDash[1], 10);
    const unit = matchDash[3];
    const month = matchDash[4];
    const tail = matchDash[5] || '';
    const newEndDay = startDay + safeDays - 1;
    const res = `${startDay} – ${newEndDay} ${unit} ${month}${tail}`;
    return hadParenthesisDays ? `${res} (${safeDays} ngày)` : res;
  }

  // 3. Dạng: "Từ 16 thg 11" hoặc "Từ 2 thg 11"
  const tuPattern = /^Từ\s+(\d+)\s+(thg|tháng)\s+(\d+)(.*)$/i;
  const matchTu = raw.match(tuPattern);
  if (matchTu) {
    const startDay = parseInt(matchTu[1], 10);
    const unit = matchTu[2];
    const month = matchTu[3];
    const tail = matchTu[4] || '';
    const newEndDay = startDay + safeDays - 1;
    const res = `${startDay} – ${newEndDay} ${unit} ${month}${tail}`;
    return hadParenthesisDays ? `${res} (${safeDays} ngày)` : res;
  }

  // 4. Dạng: "4 ngày • Tháng 11" hoặc "4 ngày • Tháng 11, 2026"
  const flexPattern = /^(\d+)\s*ngày\s*•\s*(.*)$/i;
  const matchFlex = raw.match(flexPattern);
  if (matchFlex) {
    const rest = matchFlex[2];
    return `${safeDays} ngày • ${rest}`;
  }

  // 5. ISO Date string: "2026-11-14"
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [, m, d] = raw.split('-').map(Number);
    const newEndDay = d + safeDays - 1;
    const res = `Ngày ${d} – ${newEndDay} tháng ${m}`;
    return hadParenthesisDays ? `${res} (${safeDays} ngày)` : res;
  }

  const res = `${safeDays} ngày • ${raw}`;
  return hadParenthesisDays ? `${res} (${safeDays} ngày)` : res;
}

// ─────────────────────────────────────────────────────────────
// PHÂN LOẠI TRONG NHÀ / NGOÀI TRỜI, ĐỔI ĐIỂM GẦN, NGÂN SÁCH & ĐỘ MỆT MỎI
// ─────────────────────────────────────────────────────────────

const OUTDOOR_SUB_CATEGORIES = new Set([
  'beach',
  'beach_coastline',
  'mountain_pass_peninsula',
  'mountain',
  'waterfall',
  'waterfalls_hotsprings',
  'stream',
  'camping',
  'adventure',
  'snorkeling',
  'bay',
  'peninsula',
]);

const INDOOR_SUB_CATEGORIES = new Set([
  'museums_galleries',
  'museum',
  'art_space',
  'performance',
  'performing_arts_heritage',
  'workspace_study_cafe',
  'tea_herbal',
  'royal_herbal_tea',
  'cathedrals_heritage_churches',
  'historic_zen_temples',
  'pagoda',
  'market',
  'wellness',
  'royal_mausoleums',
]);

const OUTDOOR_KEYWORDS = [
  'bãi biển',
  'bán đảo',
  'ngũ hành sơn',
  'công viên',
  'cầu rồng',
  'cầu vàng',
  'bà nà',
  'đồi ',
  'thác ',
  'suối ',
  'vịnh ',
  'đèo ',
  'biển ',
];

function normalizeCityLabel(city?: string | null): 'Đà Nẵng' | 'Huế' {
  return /hu[eế]/i.test(city || '') ? 'Huế' : 'Đà Nẵng';
}

export function isPoiOutdoor(
  poi?: Poi | null,
  stop?: Pick<ItineraryStop, 'category' | 'title' | 'stop_type'> | null
): boolean {
  if (stop?.stop_type === 'rest') return false;
  if (!poi && !stop) return false;

  if (poi?.ai_metadata && typeof poi.ai_metadata.rainy_day_friendly === 'boolean') {
    return !poi.ai_metadata.rainy_day_friendly;
  }

  const sub = (poi?.sub_category || '').trim().toLowerCase();
  if (OUTDOOR_SUB_CATEGORIES.has(sub)) return true;
  if (INDOOR_SUB_CATEGORIES.has(sub)) return false;

  const cat = (poi?.category || stop?.category || '').trim().toLowerCase();
  if (cat === 'canh-quan' || cat.includes('thiên nhiên') || cat.includes('cảnh quan') || cat.includes('nature')) {
    return true;
  }

  const name = (poi?.name || stop?.title || '').trim().toLowerCase();
  return OUTDOOR_KEYWORDS.some((kw) => name.includes(kw));
}

export interface IndoorSwapSuggestion {
  originalStop: ItineraryStop;
  replacement: Poi;
  distanceKm: number;
  walkMinutes: number;
  reason: string;
}

export function suggestIndoorAlternativesForDay(
  day: ItineraryDay,
  allPois: Poi[],
  usedPoiIds: Set<string>,
  fallbackCity = 'Đà Nẵng'
): IndoorSwapSuggestion[] {
  const poiById = new Map(allPois.map((p) => [p.id, p]));
  const scheduledInDay = new Set(
    day.stops.map((s) => s.poi_id).filter((id): id is string => Boolean(id))
  );
  const chosenIds = new Set<string>();
  const swaps: IndoorSwapSuggestion[] = [];

  for (const stop of day.stops) {
    if (stop.stop_type === 'rest') continue;
    const matched = stop.poi_id ? poiById.get(stop.poi_id) : undefined;
    if (!isPoiOutdoor(matched, stop)) continue;

    const targetCity = normalizeCityLabel(stop.city || matched?.city || fallbackCity);
    const origin = resolveStopCoordinates(stop, poiById);

    const candidates = allPois.filter((cand) => {
      if (cand.category === 'luu-tru') return false;
      if (normalizeCityLabel(cand.city) !== targetCity) return false;
      if (cand.id === stop.poi_id || scheduledInDay.has(cand.id) || usedPoiIds.has(cand.id) || chosenIds.has(cand.id)) {
        return false;
      }
      return !isPoiOutdoor(cand);
    });

    if (candidates.length === 0) continue;

    const ranked = candidates
      .map((cand) => {
        const rawDist =
          origin && Number.isFinite(cand.lat) && Number.isFinite(cand.lng)
            ? distanceKm(origin, { latitude: cand.lat, longitude: cand.lng }) ?? 0
            : 0;
        return {
          cand,
          dist: Math.round(rawDist * 100) / 100,
        };
      })
      .sort((a, b) => {
        if (origin && Math.abs(a.dist - b.dist) > 1e-6) return a.dist - b.dist;
        const ecoDiff = (b.cand.ecoScore || 0) - (a.cand.ecoScore || 0);
        if (ecoDiff !== 0) return ecoDiff;
        return (b.cand.rating || 0) - (a.cand.rating || 0);
      });

    const best = ranked[0];
    chosenIds.add(best.cand.id);
    const walkMinutes = best.dist > 0 ? Math.max(1, Math.round((best.dist / 4.5) * 60)) : 0;
    const reason =
      best.dist > 0
        ? `Không gian trong nhà tại ${targetCity}, cách điểm cũ ${best.dist.toFixed(1)} km`
        : `Không gian trong nhà tại ${targetCity}, an toàn khi trời mưa`;

    swaps.push({
      originalStop: stop,
      replacement: best.cand,
      distanceKm: best.dist,
      walkMinutes,
      reason,
    });
  }

  return swaps;
}

export interface NearbyAlternativeSuggestion {
  poi: Poi;
  distanceKm: number;
  walkMinutes: number;
  reason: string;
}

export function suggestNearbyAlternativesForStop(
  targetStop: ItineraryStop,
  day: ItineraryDay,
  allPois: Poi[],
  usedPoiIds: Set<string>,
  limit = 3,
  options?: { preferLocalAuthentic?: boolean }
): NearbyAlternativeSuggestion[] {
  if (limit <= 0) return [];
  const preferLocalAuthentic = Boolean(options?.preferLocalAuthentic);
  const poiById = new Map(allPois.map((p) => [p.id, p]));
  const matched = targetStop.poi_id ? poiById.get(targetStop.poi_id) : undefined;
  const targetCity = normalizeCityLabel(targetStop.city || matched?.city || 'Đà Nẵng');
  const scheduledInDay = new Set(
    day.stops.map((s) => s.poi_id).filter((id): id is string => Boolean(id))
  );
  const origin = resolveStopCoordinates(targetStop, poiById);

  const candidates = allPois.filter((cand) => {
    if (normalizeCityLabel(cand.city) !== targetCity) return false;
    if (cand.id === targetStop.poi_id || scheduledInDay.has(cand.id) || usedPoiIds.has(cand.id)) {
      return false;
    }
    return true;
  });

  const localAuthenticCandidates = preferLocalAuthentic
    ? candidates.filter((cand) => evaluateStopLocalAuthentic(cand).isLocalAuthentic)
    : [];
  const pool =
    preferLocalAuthentic && localAuthenticCandidates.length > 0
      ? localAuthenticCandidates
      : candidates;

  return pool
    .map((poi) => {
      const rawDist =
        origin && Number.isFinite(poi.lat) && Number.isFinite(poi.lng)
          ? distanceKm(origin, { latitude: poi.lat, longitude: poi.lng }) ?? 0
          : 0;
      const dist = Math.round(rawDist * 100) / 100;
      const walkMinutes = dist > 0 ? Math.max(1, Math.round((dist / 4.5) * 60)) : 0;
      const ecoVal = poi.ecoScore || 85;
      const authStatus = evaluateStopLocalAuthentic(poi);
      const localPrefix =
        preferLocalAuthentic && authStatus.badgeLabel ? `${authStatus.badgeLabel} · ` : '';
      const reason =
        dist > 0
          ? `${localPrefix}Cách ${dist.toFixed(1)} km (~${walkMinutes} phút đi bộ) · Eco ${ecoVal}`
          : `${localPrefix}Cùng khu vực ${targetCity} · Eco ${ecoVal}`;
      return { poi, distanceKm: dist, walkMinutes, reason, authStatus };
    })
    .sort((a, b) => {
      if (preferLocalAuthentic) {
        if (a.authStatus.isCraftVillage !== b.authStatus.isCraftVillage) {
          return a.authStatus.isCraftVillage ? -1 : 1;
        }
        if (a.authStatus.isLocalAuthentic !== b.authStatus.isLocalAuthentic) {
          return a.authStatus.isLocalAuthentic ? -1 : 1;
        }
        const popA = a.poi.popularityScore ?? 3.0;
        const popB = b.poi.popularityScore ?? 3.0;
        if (Math.abs(popA - popB) > 0.25 && (!origin || Math.abs(a.distanceKm - b.distanceKm) < 1.5)) {
          return popA - popB;
        }
      }
      if (origin && Math.abs(a.distanceKm - b.distanceKm) > 1e-6) return a.distanceKm - b.distanceKm;
      const ecoDiff = (b.poi.ecoScore || 0) - (a.poi.ecoScore || 0);
      if (ecoDiff !== 0) return ecoDiff;
      return (b.poi.rating || 0) - (a.poi.rating || 0);
    })
    .slice(0, limit)
    .map(({ poi, distanceKm: dKm, walkMinutes, reason }) => ({
      poi,
      distanceKm: dKm,
      walkMinutes,
      reason,
    }));
}

export function getStopShortReason(
  stop: ItineraryStop,
  matchedPoi?: Poi | null,
  prevStop?: ItineraryStop | null
): string {
  if (stop.stop_type === 'rest') {
    return 'Khoảng nghỉ phục hồi giúp giữ nhịp đi thong thả, tránh quá tải.';
  }

  const prevLat = prevStop?.latitude ?? null;
  const prevLng = prevStop?.longitude ?? null;
  const curLat = stop.latitude ?? matchedPoi?.lat ?? null;
  const curLng = stop.longitude ?? matchedPoi?.lng ?? null;
  const straightKm =
    prevLat != null && prevLng != null && curLat != null && curLng != null
      ? distanceKm({ latitude: prevLat, longitude: prevLng }, { latitude: curLat, longitude: curLng })
      : null;
  const legKm =
    straightKm != null && Number.isFinite(straightKm)
      ? Math.round(straightKm * ROAD_DETOUR_FACTOR * 10) / 10
      : null;

  if (matchedPoi) {
    const tag = isPoiOutdoor(matchedPoi, stop)
      ? 'Không gian ngoài trời'
      : matchedPoi.ecoScore >= 85
        ? `Trong nhà · Eco ${matchedPoi.ecoScore}`
        : 'Không gian trong nhà';
    return legKm != null
      ? `${tag} · cách điểm trước ${legKm.toFixed(1)} km`
      : `${tag} · hợp nhịp tham quan tại ${matchedPoi.city}`;
  }

  const cityLabel = stop.city || 'địa phương';
  return legKm != null
    ? `Cách điểm trước ${legKm.toFixed(1)} km · điểm dừng tại ${cityLabel}`
    : `Điểm dừng phù hợp tại ${cityLabel}`;
}

export interface TripBudgetSummary {
  totalCost: number;
  maxBudget: number | null;
  remaining: number | null;
  isOverBudget: boolean;
  percentUsed: number;
}

export function computeTripBudgetSummary(
  days: ItineraryDay[],
  poiById: Map<string, Poi>,
  peopleCount: number,
  maxBudget?: number | null
): TripBudgetSummary {
  const safePeople = Math.max(1, Number.isFinite(peopleCount) ? peopleCount : 1);
  let totalCost = 0;

  for (const day of days) {
    for (const stop of day.stops) {
      if (stop.stop_type === 'rest') continue;
      const poi = stop.poi_id ? poiById.get(stop.poi_id) : undefined;
      const unitCost =
        poi?.estimatedCost != null && Number.isFinite(poi.estimatedCost)
          ? Math.max(0, poi.estimatedCost)
          : 0;
      totalCost += unitCost * safePeople;
    }
  }

  totalCost = Math.round(totalCost);
  if (maxBudget != null && Number.isFinite(maxBudget) && maxBudget >= 0) {
    const cleanMax = Math.round(maxBudget);
    return {
      totalCost,
      maxBudget: cleanMax,
      remaining: cleanMax - totalCost,
      isOverBudget: totalCost > cleanMax,
      percentUsed: cleanMax > 0 ? Math.round((totalCost / cleanMax) * 100) : totalCost > 0 ? 100 : 0,
    };
  }

  return {
    totalCost,
    maxBudget: null,
    remaining: null,
    isOverBudget: false,
    percentUsed: 0,
  };
}

export interface TripBudgetBreakdown {
  diningCost: number;
  activitiesCost: number;
  lodgingCost: number;
  combinedTotal: number;
  perDayCosts: Array<{ dayNumber: number; cost: number }>;
}

export function computeTripBudgetBreakdown(
  days: ItineraryDay[],
  poiById: Map<string, Poi>,
  peopleCount: number,
  accommodationGroups?: ReadonlyArray<{ status?: string; estimatedTotalCost?: number }>
): TripBudgetBreakdown {
  const safePeople = Math.max(1, Number.isFinite(peopleCount) ? peopleCount : 1);
  let diningCost = 0;
  let activitiesCost = 0;
  const perDayCosts: Array<{ dayNumber: number; cost: number }> = [];

  for (const day of days) {
    let dayCost = 0;
    for (const stop of day.stops) {
      if (stop.stop_type === 'rest') continue;
      const poi = stop.poi_id ? poiById.get(stop.poi_id) : undefined;
      const unitCost =
        poi?.estimatedCost != null && Number.isFinite(poi.estimatedCost)
          ? Math.max(0, poi.estimatedCost)
          : 0;
      const stopTotal = unitCost * safePeople;
      dayCost += stopTotal;
      if (poi?.category === 'quan-an') {
        diningCost += stopTotal;
      } else {
        activitiesCost += stopTotal;
      }
    }
    perDayCosts.push({ dayNumber: day.day_number, cost: Math.round(dayCost) });
  }

  let lodgingCost = 0;
  if (accommodationGroups) {
    for (const group of accommodationGroups) {
      if (
        group.status !== 'CHOOSE_LATER' &&
        typeof group.estimatedTotalCost === 'number' &&
        Number.isFinite(group.estimatedTotalCost) &&
        group.estimatedTotalCost > 0
      ) {
        lodgingCost += group.estimatedTotalCost;
      }
    }
  }

  const roundedDining = Math.round(diningCost);
  const roundedActivities = Math.round(activitiesCost);
  const roundedLodging = Math.round(lodgingCost);
  return {
    diningCost: roundedDining,
    activitiesCost: roundedActivities,
    lodgingCost: roundedLodging,
    combinedTotal: roundedDining + roundedActivities + roundedLodging,
    perDayCosts,
  };
}

export interface DayFatigueSummary {
  activeCount: number;
  outdoorCount: number;
  durationHours: number;
  fatigueHours: number;
  hasRestBlock: boolean;
  needsRest: boolean;
  level: 'light' | 'moderate' | 'heavy';
}

export function computeDayFatigue(day: ItineraryDay, poiById?: Map<string, Poi>): DayFatigueSummary {
  const hasRestBlock = day.stops.some((s) => s.stop_type === 'rest');
  const activeStops = day.stops.filter((s) => s.stop_type !== 'rest');
  const activeCount = activeStops.length;

  let totalMinutes = 0;
  let outdoorCount = 0;

  for (const stop of activeStops) {
    const matched = stop.poi_id ? poiById?.get(stop.poi_id) : undefined;
    const dur =
      (stop.duration_minutes && stop.duration_minutes > 0 ? stop.duration_minutes : null) ??
      (stop.start_time && stop.end_time ? durationBetween(stop.start_time, stop.end_time) : null) ??
      (matched?.average_visit_minutes && matched.average_visit_minutes > 0 ? matched.average_visit_minutes : null) ??
      90;
    totalMinutes += dur;
    if (isPoiOutdoor(matched, stop)) {
      outdoorCount += 1;
    }
  }

  const durationHours = Math.round((totalMinutes / 60) * 100) / 100;
  const fatigueHours = Math.round((durationHours + 0.5 * outdoorCount) * 100) / 100;
  const needsRest = activeCount >= 4 || fatigueHours >= 6.0;
  const level: 'light' | 'moderate' | 'heavy' = needsRest
    ? 'heavy'
    : activeCount >= 3 || fatigueHours >= 4.0
      ? 'moderate'
      : 'light';

  return {
    activeCount,
    outdoorCount,
    durationHours,
    fatigueHours,
    hasRestBlock,
    needsRest,
    level,
  };
}

// ─────────────────────────────────────────────────────────────
// TỐI ƯU ĐA MỤC TIÊU (TRADE-OFF) & 5 CHỈ SỐ NGHIÊN CỨU ĐỀ TÀI
// ─────────────────────────────────────────────────────────────

export type OptimizationTradeoffMode = 'fast' | 'budget' | 'green_local';

export interface ItineraryResearchMetrics {
  routeFeasibilityPct: number;
  userSatisfactionScore: number;
  diversityPct: number;
  emissionReductionPct: number;
  localBusinessExposurePct: number;
  crowdedStopCount: number;
  peakHourConflictCount: number;
  totalRoadKm: number;
  co2Grams: number;
}

const COMMUNITY_BUSINESS_TYPES = new Set([
  'craft_workshop',
  'community_tourism',
  'organic_farm',
  'eco_lodge',
  'eco_camping',
  'homestay',
  'traditional_market',
]);

/**
 * Counts genuine community/craft venues or non-hotspot local businesses rather than
 * crowded mass-tourism landmarks that carry a broad `is_local_business = true` flag.
 */
export function isCommunityLocalStop(poi: Poi): boolean {
  const btype = (poi.localBusinessType || '').trim().toLowerCase();
  if (btype && COMMUNITY_BUSINESS_TYPES.has(btype)) return true;
  return Boolean(poi.isLocalBusiness) && !isPoiCrowdedHotspot(poi);
}

export function computeItineraryResearchMetrics(
  days: ItineraryDay[],
  poiById: Map<string, Poi>,
  transportMode: RouteTransportMode
): ItineraryResearchMetrics {
  let totalRoadKm = 0;
  let activeStopsCount = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  let localCount = 0;
  let crowdedStopCount = 0;
  let peakHourConflictCount = 0;
  let openingConflictCount = 0;
  let intercityDays = 0;
  const categories = new Set<string>();

  for (const day of days) {
    totalRoadKm += calculateStopsPathKm(day.stops, poiById, true);
    if (detectSameDayIntercityConflict(day, poiById)) {
      intercityDays += 1;
    }
    for (const stop of day.stops) {
      if (stop.stop_type === 'rest') continue;
      activeStopsCount += 1;
      const matched = stop.poi_id ? poiById.get(stop.poi_id) : undefined;
      if (matched) {
        if (Number.isFinite(matched.rating) && matched.rating > 0) {
          ratingSum += matched.rating;
          ratingCount += 1;
        }
        if (isCommunityLocalStop(matched)) {
          localCount += 1;
        }
        categories.add(matched.category);
        if (isPoiCrowdedHotspot(matched)) {
          crowdedStopCount += 1;
          if (isStopInCrowdPeak(stop.start_time, matched)) {
            peakHourConflictCount += 1;
          }
        }
      } else if (stop.category) {
        categories.add(stop.category);
      }
      const ohCheck = checkStopOpeningHours(stop, matched, day.date);
      if (ohCheck.status === 'closed' || ohCheck.status === 'outside_hours') {
        openingConflictCount += 1;
      }
    }
  }

  const penalty = intercityDays * 30 + openingConflictCount * 12 + peakHourConflictCount * 5;
  const routeFeasibilityPct = activeStopsCount === 0 ? 100 : Math.max(0, Math.min(100, 100 - penalty));
  const userSatisfactionScore = ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : 4.6;
  const diversityPct = activeStopsCount === 0 ? 0 : Math.min(100, Math.round((categories.size / 4) * 100));
  const carbon = estimateCarbonFootprint(totalRoadKm * 1000, transportMode);
  const localBusinessExposurePct = activeStopsCount > 0 ? Math.round((localCount / activeStopsCount) * 100) : 0;

  return {
    routeFeasibilityPct,
    userSatisfactionScore,
    diversityPct,
    emissionReductionPct: carbon.savedPercent,
    localBusinessExposurePct,
    crowdedStopCount,
    peakHourConflictCount,
    totalRoadKm: Math.round(totalRoadKm * 10) / 10,
    co2Grams: carbon.co2Grams,
  };
}

export interface TradeoffOptimizationResult {
  mode: OptimizationTradeoffMode;
  days: ItineraryDay[];
  recommendedTransportMode: RouteTransportMode;
  before: ItineraryResearchMetrics & { totalCost: number };
  after: ItineraryResearchMetrics & { totalCost: number };
  swappedCount: number;
  summaryText: string;
}

export function optimizeItineraryWithTradeoff(
  days: ItineraryDay[],
  allPois: Poi[],
  mode: OptimizationTradeoffMode,
  currentTransportMode: RouteTransportMode,
  peopleCount = 2
): TradeoffOptimizationResult {
  const poiById = new Map(allPois.map((p) => [p.id, p]));
  const beforeMetrics = computeItineraryResearchMetrics(days, poiById, currentTransportMode);
  const beforeBudget = computeTripBudgetSummary(days, poiById, peopleCount);

  // Step 1: Always eliminate zig-zag ordering first
  const routeRes = optimizeItineraryRouteOrder(days, poiById, currentTransportMode);
  let nextDays: ItineraryDay[] = routeRes.days.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s })) }));
  const recommendedTransportMode: RouteTransportMode = currentTransportMode;
  let swappedCount = 0;

  const usedPoiIds = new Set(
    nextDays.flatMap((d) => d.stops.map((s) => s.poi_id).filter((id): id is string => Boolean(id)))
  );
  const fitsAlternative = (poi: Poi, stop: ItineraryStop, day: ItineraryDay): boolean => {
    if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lng)
      || ['closed', 'outside_hours'].includes(checkStopOpeningHours(stop, poi, day.date).status)) return false;
    const places = day.stops.filter((item) => item.stop_type !== 'rest');
    const index = places.findIndex((item) => item.stop_id === stop.stop_id);
    const replacement = { ...stop, poi_id: poi.id, latitude: poi.lat, longitude: poi.lng };
    const speed = { driving: 30, motorcycle: 25, transit: 18, walking: 4.5 }[currentTransportMode];
    return [[places[index - 1], replacement], [replacement, places[index + 1]]].every(([from, to]) => {
      if (!from || !to || !from.end_time || !to.start_time) return true;
      const gap = minutesFromTime(to.start_time) - minutesFromTime(from.end_time);
      const km = calculateStopsPathKm([from, to], poiById, true);
      return gap >= Math.ceil(km / speed * 60) + (currentTransportMode === 'transit' ? 10 : 0);
    });
  };

  if (mode === 'green_local') {
    nextDays = nextDays.map((day) => {
      let daySwapped = false;
      const updatedStops = day.stops.map((stop) => {
        if (daySwapped || stop.stop_type === 'rest') return stop;
        const matched = stop.poi_id ? poiById.get(stop.poi_id) : undefined;
        if (!matched || !isPoiCrowdedHotspot(matched)) return stop;
        const alts = suggestNearbyAlternativesForStop(stop, day, allPois, usedPoiIds, allPois.length, {
          preferLocalAuthentic: true,
        });
        const bestAlt = alts.find((a) => !isPoiCrowdedHotspot(a.poi) && isCommunityLocalStop(a.poi)
          && fitsAlternative(a.poi, stop, day));
        if (!bestAlt) return stop;
        usedPoiIds.add(bestAlt.poi.id);
        daySwapped = true;
        swappedCount += 1;
        return {
          ...stop,
          poi_id: bestAlt.poi.id,
          title: bestAlt.poi.name,
          city: bestAlt.poi.city,
          address: bestAlt.poi.address ?? stop.address,
          category: bestAlt.poi.category,
          latitude: bestAlt.poi.lat,
          longitude: bestAlt.poi.lng,
          comment: `Đổi tránh đông sang cơ sở bản địa gần đó (${bestAlt.reason})`,
        };
      });
      return { ...day, stops: updatedStops };
    });
  } else if (mode === 'budget') {
    nextDays = nextDays.map((day) => {
      let daySwapped = false;
      const updatedStops = day.stops.map((stop) => {
        if (daySwapped || stop.stop_type === 'rest') return stop;
        const matched = stop.poi_id ? poiById.get(stop.poi_id) : undefined;
        const curCost = matched?.estimatedCost;
        if (!matched || curCost == null || !Number.isFinite(curCost) || curCost <= 0) return stop;
        const alts = suggestNearbyAlternativesForStop(stop, day, allPois, usedPoiIds, allPois.length);
        const cheaper = alts.find((a) => a.poi.category === matched.category
          && a.poi.estimatedCost != null && Number.isFinite(a.poi.estimatedCost) && a.poi.estimatedCost >= 0
          && a.poi.estimatedCost < curCost && fitsAlternative(a.poi, stop, day));
        if (!cheaper) return stop;
        usedPoiIds.add(cheaper.poi.id);
        daySwapped = true;
        swappedCount += 1;
        return {
          ...stop,
          poi_id: cheaper.poi.id,
          title: cheaper.poi.name,
          city: cheaper.poi.city,
          address: cheaper.poi.address ?? stop.address,
          category: cheaper.poi.category,
          latitude: cheaper.poi.lat,
          longitude: cheaper.poi.lng,
          comment: `Đổi sang điểm tiết kiệm hơn cùng khu vực (${cheaper.reason})`,
        };
      });
      return { ...day, stops: updatedStops };
    });
  }

  // Re-order routes after swaps
  if (swappedCount > 0) {
    nextDays = optimizeItineraryRouteOrder(nextDays, poiById, currentTransportMode).days;
  }

  const afterMetrics = computeItineraryResearchMetrics(nextDays, poiById, recommendedTransportMode);
  const afterBudget = computeTripBudgetSummary(nextDays, poiById, peopleCount);

  const kmDelta = Math.round((afterMetrics.totalRoadKm - beforeMetrics.totalRoadKm) * 10) / 10;
  const localDelta = afterMetrics.localBusinessExposurePct - beforeMetrics.localBusinessExposurePct;
  const crowdDelta = afterMetrics.crowdedStopCount - beforeMetrics.crowdedStopCount;

  const modeLabel =
    mode === 'green_local' ? 'Bản địa ít đông' : mode === 'budget' ? 'Giảm chi phí' : 'Gọn tuyến';
  const parts: string[] = [];
  if (kmDelta !== 0) parts.push(`${kmDelta > 0 ? '+' : ''}${kmDelta.toFixed(1)} km`);
  if (crowdDelta < 0) parts.push(`giảm ${Math.abs(crowdDelta)} điểm đông`);
  if (localDelta > 0) parts.push(`+${localDelta}% điểm cộng đồng`);
  if (afterBudget.totalCost < beforeBudget.totalCost) {
    parts.push(`tiết kiệm ${new Intl.NumberFormat('vi-VN').format(beforeBudget.totalCost - afterBudget.totalCost)} ₫`);
  }

  const summaryText =
    parts.length > 0
      ? `Đề xuất ${modeLabel} (dữ liệu tham khảo): ${parts.join(' · ')}.`
      : `Chế độ ${modeLabel}: Chưa tìm thấy phương án cải thiện từ dữ liệu hiện có.`;

  return {
    mode,
    days: nextDays,
    recommendedTransportMode,
    before: { ...beforeMetrics, totalCost: beforeBudget.totalCost },
    after: { ...afterMetrics, totalCost: afterBudget.totalCost },
    swappedCount,
    summaryText,
  };
}
