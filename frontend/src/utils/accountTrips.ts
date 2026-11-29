import type { UserTrip } from '@/components/explore/exploreUtils';

export const tripStorageKey = (userId: string) => `greentrip_user_trips:${userId}`;
export const GUEST_TRIPS_STORAGE_KEY = 'greentrip_guest_trips';

export interface OwnedTripSummary {
  trip_id: string;
  title: string;
  destination: string;
  days_count: number;
  start_date?: string | null;
  total_stops?: number;
  updated_at?: string | null;
  metadata?: Record<string, unknown> | null;
}

export function extractTripMetadata(trip: Partial<UserTrip>): Record<string, unknown> {
  const metadata: Record<string, unknown> = {};
  if (typeof trip.peopleCount === 'number' && Number.isFinite(trip.peopleCount)) {
    metadata.peopleCount = trip.peopleCount;
  }
  if (typeof trip.totalBudget === 'number' && Number.isFinite(trip.totalBudget)) {
    metadata.totalBudget = trip.totalBudget;
  }
  if (trip.budgetScope === 'PER_PERSON' || trip.budgetScope === 'TOTAL_GROUP') {
    metadata.budgetScope = trip.budgetScope;
  }
  if (Array.isArray(trip.ideas)) {
    metadata.ideas = trip.ideas;
  }
  if (trip.pacingLevel === 'Relaxed' || trip.pacingLevel === 'Balanced' || trip.pacingLevel === 'Fast') {
    metadata.pacingLevel = trip.pacingLevel;
  }
  if (Array.isArray(trip.preferences)) {
    metadata.preferences = trip.preferences;
  }
  if (trip.transportPlan && typeof trip.transportPlan === 'object') {
    metadata.transportPlan = trip.transportPlan;
  }
  if (typeof trip.coverImage === 'string' && trip.coverImage.trim()) {
    metadata.coverImage = trip.coverImage;
  }
  if (typeof trip.notes === 'string') {
    metadata.notes = trip.notes;
  }
  return metadata;
}

export function applyRemoteTripMetadata(
  remoteMetadata: Record<string, unknown> | null | undefined,
  previous?: Partial<UserTrip>
): Partial<UserTrip> {
  if (!remoteMetadata || typeof remoteMetadata !== 'object') {
    return {};
  }
  const hydrated: Partial<UserTrip> = {};
  if (typeof remoteMetadata.peopleCount === 'number' && Number.isFinite(remoteMetadata.peopleCount)) {
    hydrated.peopleCount = remoteMetadata.peopleCount;
  }
  if (typeof remoteMetadata.totalBudget === 'number' && Number.isFinite(remoteMetadata.totalBudget)) {
    hydrated.totalBudget = remoteMetadata.totalBudget;
  }
  if (remoteMetadata.budgetScope === 'PER_PERSON' || remoteMetadata.budgetScope === 'TOTAL_GROUP') {
    hydrated.budgetScope = remoteMetadata.budgetScope;
  }
  if (Array.isArray(remoteMetadata.ideas)) {
    hydrated.ideas = remoteMetadata.ideas.filter((id): id is string => typeof id === 'string');
  }
  if (
    remoteMetadata.pacingLevel === 'Relaxed' ||
    remoteMetadata.pacingLevel === 'Balanced' ||
    remoteMetadata.pacingLevel === 'Fast'
  ) {
    hydrated.pacingLevel = remoteMetadata.pacingLevel;
  }
  if (Array.isArray(remoteMetadata.preferences)) {
    hydrated.preferences = remoteMetadata.preferences.filter((pref): pref is string => typeof pref === 'string');
  }
  if (remoteMetadata.transportPlan && typeof remoteMetadata.transportPlan === 'object') {
    hydrated.transportPlan = remoteMetadata.transportPlan as UserTrip['transportPlan'];
  }
  if (typeof remoteMetadata.coverImage === 'string' && remoteMetadata.coverImage.trim()) {
    hydrated.coverImage = remoteMetadata.coverImage;
  }
  if (typeof remoteMetadata.notes === 'string') {
    hydrated.notes = remoteMetadata.notes;
  }
  return {
    ...previous,
    ...hydrated,
  };
}

function readTrips(storage: Storage, key: string): UserTrip[] | null {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((trip): trip is UserTrip => Boolean(trip && typeof trip.id === 'string' && !trip.id.startsWith('sample-')))
      : null;
  } catch {
    return null;
  }
}

export function readGuestTrips(storage: Storage): UserTrip[] {
  return readTrips(storage, GUEST_TRIPS_STORAGE_KEY) || [];
}

export function loadGuestTrips(storage: Storage): UserTrip[] {
  return readGuestTrips(storage);
}

export function writeGuestTrips(storage: Storage, trips: UserTrip[]): void {
  const privateGuestTrips = trips.filter((trip) => !trip.id.startsWith('sample-'));
  try {
    if (privateGuestTrips.length === 0) {
      storage.removeItem(GUEST_TRIPS_STORAGE_KEY);
    } else {
      storage.setItem(GUEST_TRIPS_STORAGE_KEY, JSON.stringify(privateGuestTrips));
    }
  } catch {
    // Ignore storage quota errors.
  }
}

export function saveGuestTrips(storage: Storage, trips: UserTrip[]): boolean {
  try {
    const guestTrips = trips.filter((trip) => !trip.id.startsWith('sample-'));
    if (guestTrips.length === 0) storage.removeItem(GUEST_TRIPS_STORAGE_KEY);
    else storage.setItem(GUEST_TRIPS_STORAGE_KEY, JSON.stringify(guestTrips));
    return true;
  } catch {
    return false;
  }
}

export function clearGuestTrips(storage: Storage): void {
  try {
    storage.removeItem(GUEST_TRIPS_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

export function mergeGuestTripsIntoOwned(
  owned: UserTrip[],
  guestTrips: UserTrip[]
): { merged: UserTrip[]; newlyMerged: UserTrip[] } {
  const ownedIds = new Set(owned.map((trip) => trip.id));
  const newlyMerged: UserTrip[] = [];
  for (const guestTrip of guestTrips) {
    if (!guestTrip.id.startsWith('sample-') && !ownedIds.has(guestTrip.id)) {
      ownedIds.add(guestTrip.id);
      newlyMerged.push(guestTrip);
    }
  }
  return { merged: [...newlyMerged, ...owned], newlyMerged };
}

export function loadCachedAccountTrips(storage: Storage, userId: string): UserTrip[] {
  return mergePendingDrafts(storage, userId, readTrips(storage, tripStorageKey(userId)) || []);
}

function pendingItineraryKeyPrefix(userId: string): string {
  return `greentrip_itinerary_pending_account-${encodeURIComponent(userId)}_`;
}

function loadPendingAccountTrips(storage: Storage, userId: string, cached: UserTrip[]): UserTrip[] {
  const prefix = pendingItineraryKeyPrefix(userId);
  const cachedById = new Map(cached.map((trip) => [trip.id, trip]));
  const pending: UserTrip[] = [];

  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      try {
        const raw = storage.getItem(key);
        if (!raw) continue;
        const value: unknown = JSON.parse(raw);
        if (!value || typeof value !== 'object') continue;
        const itinerary = value as {
          trip_id?: unknown;
          title?: unknown;
          destination?: unknown;
          days_count?: unknown;
          start_date?: unknown;
        };
        if (typeof itinerary.trip_id === 'string' && storage.getItem(`greentrip_itinerary_deleted_account-${encodeURIComponent(userId)}_${itinerary.trip_id}`)) continue;
        if (
          typeof itinerary.trip_id !== 'string' || itinerary.trip_id.startsWith('sample-') ||
          key !== `${prefix}${itinerary.trip_id}` || typeof itinerary.title !== 'string' ||
          typeof itinerary.destination !== 'string' || typeof itinerary.days_count !== 'number' ||
          !Number.isInteger(itinerary.days_count) || itinerary.days_count < 1 || itinerary.days_count > 31
        ) continue;
        const cachedTrip = cachedById.get(itinerary.trip_id);
        pending.push({
          ...cachedTrip,
          id: itinerary.trip_id,
          title: itinerary.title,
          destination: itinerary.destination,
          daysCount: itinerary.days_count,
          startDate: typeof itinerary.start_date === 'string' ? itinerary.start_date : cachedTrip?.startDate,
          peopleCount: cachedTrip?.peopleCount || 2,
          createdAt: cachedTrip?.createdAt || '',
        });
      } catch {
        // Ignore one malformed draft and continue loading the rest.
      }
    }
  } catch {
    // Keep the account list usable when browser storage is unavailable.
  }
  return pending;
}

function mergePendingDrafts(storage: Storage, userId: string, trips: UserTrip[]): UserTrip[] {
  const merged = [...trips];
  const knownIds = new Set(merged.map((trip) => trip.id));
  for (const pending of loadPendingAccountTrips(storage, userId, trips)) {
    if (knownIds.has(pending.id)) continue;
    knownIds.add(pending.id);
    merged.push(pending);
  }
  return merged;
}

export async function loadAccountTrips(
  storage: Storage,
  userId: string,
  getOwned: () => Promise<(OwnedTripSummary | UserTrip)[]>,
  migrate?: (trip: UserTrip) => Promise<UserTrip>
): Promise<UserTrip[]> {
  // Cache is a migration backup, never proof of ownership or the source of current server data.
  const cached = (readTrips(storage, tripStorageKey(userId)) || []).filter((trip) => {
    try { return !storage.getItem(`greentrip_itinerary_deleted_account-${encodeURIComponent(userId)}_${trip.id}`); }
    catch { return true; }
  });
  const legacy = readTrips(storage, 'greentrip_user_trips') || [];
  const guestDrafts = readGuestTrips(storage);
  const owned = await getOwned();
  const result: UserTrip[] = [];
  for (const remote of owned) {
    if ('id' in remote) {
      result.push(remote);
      continue;
    }
    const previous =
      cached.find((t) => t.id === remote.trip_id) ||
      guestDrafts.find((t) => t.id === remote.trip_id) ||
      legacy.find((t) => t.id === remote.trip_id);
    const remoteMeta = applyRemoteTripMetadata(remote.metadata, previous);
    const trip: UserTrip = {
      ...previous,
      ...remoteMeta,
      id: remote.trip_id,
      title: remote.title,
      destination: remote.destination,
      daysCount: remote.days_count,
      startDate: remote.start_date || '',
      peopleCount:
        typeof remoteMeta.peopleCount === 'number'
          ? remoteMeta.peopleCount
          : previous?.peopleCount || 2,
      createdAt: previous?.createdAt || '',
    };
    result.push(migrate ? await migrate(trip) : trip);
  }
  for (const pending of loadPendingAccountTrips(storage, userId, cached)) {
    // A draft of a previously synced trip missing from the server is not a new trip.
    if (!owned.some((trip) => ('id' in trip ? trip.id : trip.trip_id) === pending.id)) {
      try {
        if (storage.getItem(`greentrip_itinerary_synced_at_account-${encodeURIComponent(userId)}_${pending.id}`)) continue;
      } catch { /* The draft remains available when storage access recovers. */ }
    }
    if (!result.some((trip) => trip.id === pending.id)) result.push(pending);
  }
  if (migrate) {
    for (const trip of cached) {
      if (result.some((t) => t.id === trip.id)) continue;
      try {
        result.push(await migrate(trip));
      } catch (error) {
        if (![403, 410].includes((error as { status?: number }).status || 0)) throw error;
      }
    }
  }

  if (guestDrafts.length > 0) {
    const { newlyMerged } = mergeGuestTripsIntoOwned(result, guestDrafts);
    for (const draft of newlyMerged) {
      if (migrate) {
        try {
          result.unshift(await migrate(draft));
        } catch {
          result.unshift(draft);
        }
      } else {
        result.unshift(draft);
      }
    }
    clearGuestTrips(storage);
  }

  return result;
}
