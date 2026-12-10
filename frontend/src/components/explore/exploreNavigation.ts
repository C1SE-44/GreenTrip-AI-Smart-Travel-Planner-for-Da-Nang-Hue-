import type { ExploreTabId } from './exploreUtils';
import type { ExperienceGroupId } from '@/data/experienceGroups';

export interface ExploreSearchInput {
  city?: 'all' | 'Đà Nẵng' | 'Huế';
  query?: string;
}

export function buildExploreHref(tab: ExploreTabId = 'for-you', experienceGroup?: ExperienceGroupId, input: ExploreSearchInput = {}): string {
  const params = new URLSearchParams();
  if (experienceGroup) params.set('exp', experienceGroup);
  else if (tab !== 'for-you') params.set('tab', tab);
  if (input.city !== undefined) params.set('city', input.city);
  if (input.query !== undefined) params.set('q', input.query.trim());
  return '/explore' + (params.size ? '?' + params.toString() : '');
}

export function readExploreSearch(search: string): ExploreSearchInput {
  const params = new URLSearchParams(search);
  const city = params.get('city');
  return {
    ...(city === 'all' || city === 'Đà Nẵng' || city === 'Huế' ? { city } : {}),
    ...(params.has('q') ? { query: (params.get('q') || '').trim() } : {}),
  };
}

export type PlannerMode = 'itinerary' | 'ideas' | 'calendar';

export function buildPlannerHref(tripId: string, tab: PlannerMode = 'itinerary'): string {
  return '/planner?' + new URLSearchParams({ trip: tripId, tab }).toString();
}

export function readPlannerLocation(search: string): { tripId: string; tab: PlannerMode } | null {
  const params = new URLSearchParams(search);
  const tripId = params.get('trip');
  if (!tripId) return null;
  const tab = params.get('tab');
  return { tripId, tab: tab === 'ideas' || tab === 'calendar' ? tab : 'itinerary' };
}
