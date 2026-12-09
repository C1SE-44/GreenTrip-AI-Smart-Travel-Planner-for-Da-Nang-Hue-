import { transportModeLabel, type TransportRouteOption, type TransportPreviewResponse, type TransportMode } from '@/services/transport';

export function confirmedCarbonTotals(response: TransportPreviewResponse | null, confirmed: Record<string, TransportMode>, day?: number) {
  const legs = response?.legs.filter(leg => (day === undefined || leg.day_number === day) && leg.origin.point_type === 'POI' && leg.destination.point_type === 'POI') || [];
  const chosen = legs.map(leg => leg.options.find(option => option.mode === confirmed[leg.leg_id]));
  const known = chosen.filter(option => option && option.emissions_status !== 'UNAVAILABLE' && option.estimated_co2e_kg != null && Number.isFinite(option.estimated_co2e_kg) && option.estimated_co2e_kg >= 0);
  return { selected: chosen.some(Boolean), known: known.length, kg: known.reduce((sum, option) => sum + (option?.estimated_co2e_kg || 0), 0), missing: legs.length - known.length };
}

/** Only a confirmed option may be presented as the traveler's selected leg. */
export function confirmedLegSummary(option?: TransportRouteOption): string {
  if (!option) return 'Chưa xác nhận phương tiện cho chặng này';
  const parts = [transportModeLabel(option.mode)];
  if (option.distance_meters != null && Number.isFinite(option.distance_meters)) parts.push((option.distance_meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' km');
  if (option.duration_seconds != null && Number.isFinite(option.duration_seconds)) parts.push(Math.round(option.duration_seconds / 60) + ' phút');
  if (option.emissions_status !== 'UNAVAILABLE' && option.estimated_co2e_kg != null && Number.isFinite(option.estimated_co2e_kg)) parts.push('~' + option.estimated_co2e_kg.toLocaleString('vi-VN', { maximumFractionDigits: 3 }) + ' kg CO₂e');
  return parts.join(' · ');
}

export function routeMetricsAvailable(route: { routing_provider?: string } | null | undefined): boolean {
  return Boolean(route && route.routing_provider !== 'client_unavailable');
}
