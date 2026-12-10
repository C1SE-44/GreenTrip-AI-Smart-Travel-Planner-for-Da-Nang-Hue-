import { distanceKm, estimateCarbonFootprint } from '@/services/itineraryService';
import { canSelectTransportOption, transportRouteMode, type TransportLeg, type TransportMode, type TransportPoint, type TransportPreviewRequest, type TransportPreviewResponse, type TransportRouteOption } from '@/services/transport';

export const transportLegKey = (leg: TransportLeg) => JSON.stringify([leg.day_number, leg.origin.point_type, leg.origin.point_id, leg.destination.point_type, leg.destination.point_id]);

export function coordinateTransportOption(leg: TransportLeg, mode: TransportMode): TransportRouteOption {
  const km = distanceKm(leg.origin, leg.destination);
  const distance = km == null ? null : Math.round(km * 1250);
  const modeled = distance !== null && mode !== 'TRAIN';
  const speed = mode === 'WALKING' ? 4.5 : mode === 'BUS' ? 20 : mode === 'MOTORCYCLE' ? 30 : 35;
  return {
    mode, availability: modeled ? 'ESTIMATE_UNVERIFIED' : 'UNAVAILABLE', route_status: modeled ? 'HEURISTIC' : 'UNKNOWN',
    provider: 'LOCAL_COORDINATE_ESTIMATE', route_profile: 'coordinate_estimate', distance_meters: modeled ? distance : null,
    duration_seconds: modeled ? Math.round(distance / 1000 / speed * 3600) : null, traffic_aware: false, departure_time_supported: false,
    fare_status: 'UNAVAILABLE', estimated_fare: null, fare_currency: null, fare_unit: null, fare_source: null, fare_source_url: null, fare_region: null,
    emissions_status: modeled ? 'ESTIMATED' : 'UNAVAILABLE',
    estimated_co2e_kg: modeled ? estimateCarbonFootprint(distance, transportRouteMode(mode)).co2Grams / 1000 : null,
    emissions_unit: 'kg CO₂/khách', emissions_source: modeled ? 'Mô hình mặc định GreenTrip' : null,
    emissions_source_url: null, emissions_region: null, emissions_scope: 'PER_PERSON',
    train_service_name: null, train_departure_at: null, train_arrival_at: null, train_door_to_door_seconds: null,
    first_mile_distance_meters: null, first_mile_duration_seconds: null, first_mile_route_status: null,
    last_mile_distance_meters: null, last_mile_duration_seconds: null, last_mile_route_status: null, train_ticket_status: null,
    data_source: 'Ước tính từ tọa độ · chưa xác minh tuyến',
    warnings: [mode === 'TRAIN' ? 'Cần dữ liệu ga và lịch tàu; không suy ra tuyến tàu từ khoảng cách đường bộ.'
      : distance === null ? 'Thiếu tọa độ một trong hai điểm; chưa thể tính khoảng cách và CO₂.'
        : 'Khoảng cách chim bay × 1,25; tốc độ và CO₂ theo mô hình mỗi khách. Không có giao thông, lịch buýt hoặc giá vé trực tiếp. Chỉ để so sánh; cần tải lựa chọn máy chủ trước khi xác nhận.'],
  };
}

export function completeTransportLeg(leg: TransportLeg): TransportLeg {
  const car: TransportMode = leg.options.some(option => option.mode === 'PRIVATE_CAR') ? 'PRIVATE_CAR' : 'CAR';
  const modes: TransportMode[] = [car, 'MOTORCYCLE', 'BUS', 'WALKING', ...(leg.scope === 'INTERCITY' ? ['TRAIN' as const] : [])];
  return { ...leg, options: modes.map(mode => {
    const option = leg.options.find(candidate => candidate.mode === mode);
    // Keep canonical selectable data; local estimates never become a confirmation payload.
    return option && (canSelectTransportOption(option) || mode === 'TRAIN') ? option : coordinateTransportOption(leg, mode);
  }) };
}

export function buildCoordinateTransportLegs(request: TransportPreviewRequest): TransportLeg[] {
  const result: TransportLeg[] = [];
  for (const day of request.itinerary.days) {
    const points: TransportPoint[] = day.stops.map((stop, index) => ({
      point_id: stop.stop_id || stop.poi_id || `day-${day.day_number}-stop-${index + 1}`, point_type: 'POI', poi_id: stop.poi_id || null,
      name: stop.title, city: stop.city || null, latitude: stop.latitude ?? null, longitude: stop.longitude ?? null,
    }));
    const stayFor = (city: string | null) => request.accommodation_groups.find(group => group.day_numbers.includes(day.day_number)
      && group.city === city && (group.status === 'SELECTED' || group.status === 'BOOKED_BY_USER'));
    const pointFor = (group: TransportPreviewRequest['accommodation_groups'][number]): TransportPoint => ({
      point_id: group.stay_id || group.group_id, point_type: 'ACCOMMODATION', poi_id: null, name: group.name || 'Nơi lưu trú đã chọn',
      city: group.city, latitude: group.latitude ?? null, longitude: group.longitude ?? null,
    });
    const firstStay = points.length ? stayFor(points[0].city) : undefined;
    const lastStay = points.length ? stayFor(points[points.length - 1].city) : undefined;
    if (firstStay) points.unshift(pointFor(firstStay));
    if (lastStay) points.push(pointFor(lastStay));
    for (let index = 1; index < points.length; index++) {
      const origin = points[index - 1], destination = points[index];
      const leg: TransportLeg = { leg_id: `estimate:${day.day_number}:${index}:${origin.point_id}:${destination.point_id}`,
        alternative_id: request.alternative_id, day_number: day.day_number, sequence: index, date: day.date || null,
        origin, destination, scope: origin.city && destination.city ? origin.city === destination.city ? 'INTRACITY' : 'INTERCITY' : 'UNKNOWN', options: [], warnings: [] };
      result.push(completeTransportLeg(leg));
    }
  }
  return result;
}

export function comparisonTransportLegs(response: TransportPreviewResponse | null, request: TransportPreviewRequest): TransportLeg[] {
  const canonical = response?.legs || [];
  const keys = new Set(canonical.map(transportLegKey));
  return [...canonical.map(completeTransportLeg), ...buildCoordinateTransportLegs(request).filter(leg => !keys.has(transportLegKey(leg)))];
}

export function reconcileEstimatedTransportChoices(response: TransportPreviewResponse, estimates: Record<string, TransportMode>, confirmed: Record<string, TransportMode>) {
  const selections = { ...confirmed };
  const remaining = { ...estimates };
  for (const leg of response.legs) {
    const key = transportLegKey(leg), mode = estimates[key];
    if (mode && leg.options.some(option => option.mode === mode && canSelectTransportOption(option))) {
      selections[leg.leg_id] = mode;
      delete remaining[key];
    }
  }
  return { selections, remaining };
}
