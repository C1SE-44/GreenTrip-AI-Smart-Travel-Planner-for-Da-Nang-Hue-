// T079: a Copilot proposal may only reference POIs that exist in the active catalog.
// Pure helpers (no imports) so they can be unit-tested in isolation.

export interface CatalogPoiRef {
  id: string;
  city?: string | null;
}

export interface ProposalStopRef {
  stop_type?: string | null;
  poi_id?: string | null;
  title?: string | null;
}

export interface ProposalPlanRef {
  days: Array<{ stops: ProposalStopRef[] }>;
}

function cityGroups(text: unknown): Set<string> {
  const folded = String(text ?? '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const groups = new Set<string>();
  if (/\b(da\s*nang|danang|hoi\s*an|hoian|quang\s*nam)\b/.test(folded)) groups.add('danang');
  if (/\b(hue|thua\s*thien)\b/.test(folded)) groups.add('hue');
  return groups;
}

export function keepVerifiedCatalogPois<T extends { id: string }>(
  suggested: T[] | null | undefined,
  catalog: CatalogPoiRef[],
): T[] {
  const ids = new Set(catalog.map((poi) => poi.id));
  return (suggested ?? []).filter((poi) => ids.has(poi.id));
}

/**
 * Returns the titles of NEW poi stops (not already in the current plan) whose poi_id is not in the
 * active catalog or is outside the trip's city scope. Custom/rest stops and stops without poi_id
 * are never reported. An empty catalog cannot verify anything, so every new reference is reported.
 */
export function findInvalidProposalStops(
  proposed: ProposalPlanRef,
  current: ProposalPlanRef | null | undefined,
  catalog: CatalogPoiRef[],
  tripDestination: string,
): string[] {
  const existing = new Set<string>();
  for (const day of current?.days ?? []) {
    for (const stop of day.stops) if (stop.poi_id) existing.add(String(stop.poi_id));
  }
  const byId = new Map(catalog.map((poi) => [poi.id, poi]));
  const scope = cityGroups(tripDestination);
  const invalid: string[] = [];
  for (const day of proposed.days) {
    for (const stop of day.stops) {
      const ref = stop.poi_id ? String(stop.poi_id) : '';
      if (!ref || stop.stop_type === 'rest' || stop.stop_type === 'custom' || existing.has(ref)) continue;
      const poi = byId.get(ref);
      const poiGroups = cityGroups(poi?.city);
      const outOfScope = scope.size > 0 && poiGroups.size > 0 && ![...poiGroups].some((g) => scope.has(g));
      if (!poi || outOfScope) invalid.push(String(stop.title || ref));
    }
  }
  return invalid;
}

export function proposalRejectionMessage(invalidTitles: string[]): string {
  const shown = invalidTitles.slice(0, 3).join(', ');
  return `Đề xuất bị từ chối vì chứa địa điểm không xác minh được trong danh mục hoặc ngoài phạm vi chuyến đi (${shown}). Lịch trình hiện tại được giữ nguyên.`;
}
