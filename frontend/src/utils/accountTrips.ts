import type { UserTrip } from '@/components/explore/exploreUtils';

export const tripStorageKey = (userId: string) => `greentrip_user_trips:${userId}`;
export const GUEST_TRIPS_STORAGE_KEY = 'greentrip_guest_trips';
export const guestClaimOwnerKey = (tripId: string) => `greentrip_guest_claim_owner_${tripId}`;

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

const _VALID_CATEGORY_TIERS = new Set(['any', '$', '$$', '$$$']);

function _normalizeCategoryBudgetsObject(raw: unknown): { dining: string; lodging: string; activities: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const pick = (value: unknown) => (typeof value === 'string' && _VALID_CATEGORY_TIERS.has(value) ? value : 'any');
  return {
    dining: pick(obj.dining),
    lodging: pick(obj.lodging),
    activities: pick(obj.activities),
  };
}

function _parseCategoryBudgetsFromTier(raw: string): { dining: string; lodging: string; activities: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes('dining:') || trimmed.includes('lodging:') || trimmed.includes('activities:')) {
    const out = { dining: 'any', lodging: 'any', activities: 'any' };
    for (const part of trimmed.split(';')) {
      const [k, v] = part.split(':');
      const clean = v && _VALID_CATEGORY_TIERS.has(v) ? v : 'any';
      if (k === 'dining') out.dining = clean;
      if (k === 'lodging') out.lodging = clean;
      if (k === 'activities') out.activities = clean;
    }
    return out;
  }
  if (trimmed === '$' || trimmed === 'budget') return { dining: '$', lodging: '$', activities: '$' };
  if (trimmed === '$$' || trimmed === 'standard') return { dining: '$$', lodging: '$$', activities: '$$' };
  if (trimmed === '$$$' || trimmed === 'luxury' || trimmed === 'upgrade') return { dining: '$$$', lodging: '$$$', activities: '$$$' };
  return null;
}

export function extractTripMetadata(trip: Partial<UserTrip>): Record<string, unknown> {
  const metadata: Record<string, unknown> = {};
  if (typeof trip.peopleCount === 'number' && Number.isFinite(trip.peopleCount)) {
    metadata.peopleCount = trip.peopleCount;
  }
  if (trip.totalBudget === null) {
    metadata.totalBudget = null;
  } else if (typeof trip.totalBudget === 'number' && Number.isFinite(trip.totalBudget) && trip.totalBudget >= 0) {
    metadata.totalBudget = trip.totalBudget;
  }
  if (trip.budgetInputAmount === null) {
    metadata.budgetInputAmount = null;
  } else if (typeof trip.budgetInputAmount === 'number' && Number.isFinite(trip.budgetInputAmount) && trip.budgetInputAmount >= 0) {
    metadata.budgetInputAmount = trip.budgetInputAmount;
  }
  if (trip.budgetScope === null) {
    metadata.budgetScope = null;
  } else if (trip.budgetScope === 'PER_PERSON' || trip.budgetScope === 'TOTAL_GROUP') {
    metadata.budgetScope = trip.budgetScope;
  }
  const normalizedCategories = _normalizeCategoryBudgetsObject(trip.categoryBudgets);
  if (normalizedCategories) {
    metadata.categoryBudgets = normalizedCategories;
    metadata.budgetTier = `dining:${normalizedCategories.dining};lodging:${normalizedCategories.lodging};activities:${normalizedCategories.activities}`;
  } else if (typeof trip.budgetTier === 'string' && trip.budgetTier.trim()) {
    metadata.budgetTier = trip.budgetTier.trim();
    const parsed = _parseCategoryBudgetsFromTier(trip.budgetTier);
    if (parsed) metadata.categoryBudgets = parsed;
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
  if (trip.dateMode === 'dates' || trip.dateMode === 'flex') {
    metadata.dateMode = trip.dateMode;
  }
  if (typeof trip.flexibleDays === 'number' && Number.isInteger(trip.flexibleDays) && trip.flexibleDays >= 1 && trip.flexibleDays <= 31) {
    metadata.flexibleDays = trip.flexibleDays;
  }
  if (typeof trip.flexibleMonth === 'string' && trip.flexibleMonth.trim()) {
    metadata.flexibleMonth = trip.flexibleMonth.trim();
  }
  if (typeof trip.hasExplicitWhen === 'boolean') {
    metadata.hasExplicitWhen = trip.hasExplicitWhen;
  }
  if (typeof trip.notes === 'string') {
    metadata.notes = trip.notes;
  }
  if (typeof trip.byCar === 'boolean') {
    metadata.byCar = trip.byCar;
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
  if ('totalBudget' in remoteMetadata) {
    if (remoteMetadata.totalBudget === null) {
      hydrated.totalBudget = undefined;
    } else if (
      typeof remoteMetadata.totalBudget === 'number' &&
      Number.isFinite(remoteMetadata.totalBudget) &&
      remoteMetadata.totalBudget >= 0
    ) {
      hydrated.totalBudget = remoteMetadata.totalBudget;
    }
  }
  if ('budgetInputAmount' in remoteMetadata) {
    if (remoteMetadata.budgetInputAmount === null) {
      hydrated.budgetInputAmount = undefined;
    } else if (
      typeof remoteMetadata.budgetInputAmount === 'number' &&
      Number.isFinite(remoteMetadata.budgetInputAmount) &&
      remoteMetadata.budgetInputAmount >= 0
    ) {
      hydrated.budgetInputAmount = remoteMetadata.budgetInputAmount;
    }
  }
  if ('budgetScope' in remoteMetadata) {
    if (remoteMetadata.budgetScope === null) {
      hydrated.budgetScope = undefined;
    } else if (remoteMetadata.budgetScope === 'PER_PERSON' || remoteMetadata.budgetScope === 'TOTAL_GROUP') {
      hydrated.budgetScope = remoteMetadata.budgetScope;
    }
  }
  if ('categoryBudgets' in remoteMetadata || 'budgetTier' in remoteMetadata) {
    const categoriesFromObj = _normalizeCategoryBudgetsObject(remoteMetadata.categoryBudgets);
    const tierRaw = typeof remoteMetadata.budgetTier === 'string' ? remoteMetadata.budgetTier.trim() : '';
    const categoriesFromTier = tierRaw ? _parseCategoryBudgetsFromTier(tierRaw) : null;
    const canonicalCategories = categoriesFromObj || categoriesFromTier;
    if (canonicalCategories) {
      hydrated.categoryBudgets = canonicalCategories;
      hydrated.budgetTier = `dining:${canonicalCategories.dining};lodging:${canonicalCategories.lodging};activities:${canonicalCategories.activities}`;
    } else if (remoteMetadata.categoryBudgets === null || remoteMetadata.budgetTier === null) {
      hydrated.categoryBudgets = undefined;
      hydrated.budgetTier = tierRaw || undefined;
    } else if (tierRaw) {
      hydrated.budgetTier = tierRaw;
    }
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
  if (remoteMetadata.dateMode === 'dates' || remoteMetadata.dateMode === 'flex') {
    hydrated.dateMode = remoteMetadata.dateMode;
  }
  if (
    typeof remoteMetadata.flexibleDays === 'number' &&
    Number.isInteger(remoteMetadata.flexibleDays) &&
    remoteMetadata.flexibleDays >= 1 &&
    remoteMetadata.flexibleDays <= 31
  ) {
    hydrated.flexibleDays = remoteMetadata.flexibleDays;
  }
  if (typeof remoteMetadata.flexibleMonth === 'string' && remoteMetadata.flexibleMonth.trim()) {
    hydrated.flexibleMonth = remoteMetadata.flexibleMonth.trim();
  }
  if (typeof remoteMetadata.hasExplicitWhen === 'boolean') {
    hydrated.hasExplicitWhen = remoteMetadata.hasExplicitWhen;
  }
  if (typeof remoteMetadata.notes === 'string') {
    hydrated.notes = remoteMetadata.notes;
  }
  if (typeof remoteMetadata.byCar === 'boolean') {
    hydrated.byCar = remoteMetadata.byCar;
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

export function readGuestTrips(storage: Storage, userId?: string): UserTrip[] {
  return (readTrips(storage, GUEST_TRIPS_STORAGE_KEY) || []).filter((trip) => {
    try {
      const owner = storage.getItem(guestClaimOwnerKey(trip.id));
      return userId ? (!owner || owner === userId) : !owner;
    } catch { return false; }
  });
}

export function loadGuestTrips(storage: Storage): UserTrip[] {
  return readGuestTrips(storage).slice(0, 1);
}

export function writeGuestTrips(storage: Storage, trips: UserTrip[]): void {
  saveGuestTrips(storage, trips);
}

export function saveGuestTrips(storage: Storage, trips: UserTrip[]): boolean {
  try {
    // A logout/guest render must not erase another account's unfinished claim.
    const raw = storage.getItem(GUEST_TRIPS_STORAGE_KEY);
    const existing = readTrips(storage, GUEST_TRIPS_STORAGE_KEY);
    if (raw !== null && !existing) return false;
    const reserved = (existing || [])
      .filter((trip) => storage.getItem(guestClaimOwnerKey(trip.id)));
    const unownedExisting = (existing || [])
      .filter((trip) => !storage.getItem(guestClaimOwnerKey(trip.id)));
    const ids = new Set(reserved.map((trip) => trip.id));
    const incomingGuest = trips.filter((trip) => !trip.id.startsWith('sample-') && !ids.has(trip.id));
    // Updating/deleting the current guest draft is allowed; silently replacing it is not.
    if (unownedExisting.length && incomingGuest.some((trip) => !unownedExisting.some((draft) => draft.id === trip.id))) return false;
    if (incomingGuest.length > 1) return false;
    const guestTrips = [...reserved, ...incomingGuest];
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
  const cached = mergePendingDrafts(storage, userId, readTrips(storage, tripStorageKey(userId)) || []);
  return mergeGuestTripsIntoOwned(cached, readGuestTrips(storage, userId).filter((trip) => {
    try { return storage.getItem(guestClaimOwnerKey(trip.id)) === userId && !storage.getItem(`greentrip_itinerary_deleted_account-${encodeURIComponent(userId)}_${trip.id}`); }
    catch { return false; }
  })).merged;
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
          metadata?: Record<string, unknown> | null;
        };
        if (typeof itinerary.trip_id === 'string' && storage.getItem(`greentrip_itinerary_deleted_account-${encodeURIComponent(userId)}_${itinerary.trip_id}`)) continue;
        if (
          typeof itinerary.trip_id !== 'string' || itinerary.trip_id.startsWith('sample-') ||
          key !== `${prefix}${itinerary.trip_id}` || typeof itinerary.title !== 'string' ||
          typeof itinerary.destination !== 'string' || typeof itinerary.days_count !== 'number' ||
          !Number.isInteger(itinerary.days_count) || itinerary.days_count < 1 || itinerary.days_count > 31
        ) continue;
        const cachedTrip = cachedById.get(itinerary.trip_id);
        const metadata = applyRemoteTripMetadata(itinerary.metadata, cachedTrip);
        pending.push({
          ...cachedTrip,
          ...metadata,
          id: itinerary.trip_id,
          title: itinerary.title,
          destination: itinerary.destination,
          daysCount: itinerary.days_count,
          startDate: typeof itinerary.start_date === 'string' ? itinerary.start_date : cachedTrip?.startDate,
          peopleCount: metadata.peopleCount ?? cachedTrip?.peopleCount ?? 2,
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
  claim?: (trip: UserTrip) => Promise<'saved' | 'owned'>,
  isCurrent: () => boolean = () => true,
  claimConsent = false,
): Promise<UserTrip[]> {
  // If storage is temporarily inaccessible, stop before assigning or submitting a claim.
  storage.getItem(GUEST_TRIPS_STORAGE_KEY);
  // Cache is a migration backup, never proof of ownership or the source of current server data.
  const cached = (readTrips(storage, tripStorageKey(userId)) || []).filter((trip) => {
    try { return !storage.getItem(`greentrip_itinerary_deleted_account-${encodeURIComponent(userId)}_${trip.id}`); }
    catch { return true; }
  });
  const legacy = readTrips(storage, 'greentrip_user_trips') || [];
  const guestDrafts = readGuestTrips(storage, userId).filter((trip) => {
    if (!isCurrent()) return false;
    if (!claimConsent && storage.getItem(guestClaimOwnerKey(trip.id)) !== userId) return false;
    if (storage.getItem(`greentrip_itinerary_deleted_account-${encodeURIComponent(userId)}_${trip.id}`)) return false;
    // Record assignment before any network request; keep the original guest backup.
    storage.setItem(guestClaimOwnerKey(trip.id), userId);
    if (storage.getItem(guestClaimOwnerKey(trip.id)) !== userId) throw new Error('Không thể bảo toàn bản nháp khi đăng nhập.');
    return true;
  });
  const owned = await getOwned();
  if (!isCurrent()) throw Object.assign(new Error('Phiên tải chuyến đi đã thay đổi.'), { name: 'AbortError' });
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
    result.push(trip);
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
  for (const draft of guestDrafts) {
    if (!isCurrent()) throw Object.assign(new Error('Phiên tải chuyến đi đã thay đổi.'), { name: 'AbortError' });
    const alreadyOwned = result.some((trip) => trip.id === draft.id);
    if (!alreadyOwned) result.unshift(draft);
    if (claim) {
      const saved = await claim(draft);
      if (!isCurrent()) throw Object.assign(new Error('Phiên tải chuyến đi đã thay đổi.'), { name: 'AbortError' });
      if (saved === 'saved') {
        const current = readTrips(storage, GUEST_TRIPS_STORAGE_KEY);
        if (!current) throw new Error('Không đọc được bản sao chuyến khách; chưa dọn dữ liệu cục bộ.');
        const remaining = current
          .filter((trip) => trip.id !== draft.id || JSON.stringify(trip) !== JSON.stringify(draft));
        if (remaining.length === 0) storage.removeItem(GUEST_TRIPS_STORAGE_KEY);
        else storage.setItem(GUEST_TRIPS_STORAGE_KEY, JSON.stringify(remaining));
        if (!remaining.some((trip) => trip.id === draft.id)) {
          storage.removeItem(guestClaimOwnerKey(draft.id));
        }
      }
    }
  }

  return result;
}
