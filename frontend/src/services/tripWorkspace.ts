import { fetchJson } from '@/lib/api';
import type { UserTrip } from '@/pages/ExplorePage';
import { applyRemoteTripMetadata, type OwnedTripSummary } from '@/utils/accountTrips';
import { normalizeTransportPlan } from '@/services/transport';

export const tokenNow = () => localStorage.getItem('access_token') || sessionStorage.getItem('access_token') || '';
const writes = new Map<string, Promise<UserTrip>>();
const saved = new Map<string, UserTrip>();
const generations = new Map<string, number>();
const deleting = new Map<string, {path: string; promise: Promise<void>}>();
const deleted = new Set<string>();
const missingWorkspaces = new Set<string>();
const generation = (key: string) => generations.get(key) || 0;
const invalidate = (key: string) => { generations.set(key, generation(key) + 1); saved.delete(key); missingWorkspaces.delete(key); };
function assertWorkspaceScope(token: string, key: string, version: number) {
  if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
  if (deleting.has(key) || deleted.has(key) || generation(key) !== version) {
    throw new Error('Bản lưu chuyến đi đang được xóa hoặc đã thay đổi. Hãy tải lại danh sách chuyến đi.');
  }
}
const bodyOf = (trip: UserTrip) => {
  const { workspaceRevision: _revision, copilotChatHistory: _chat, ...data } = trip;
  void _revision; void _chat;
  return data;
};

export async function loadTripWorkspace(id: string, signal?: AbortSignal): Promise<UserTrip | undefined> {
  const token = tokenNow();
  if (!token) throw new Error('Đăng nhập để tải phương tiện đã lưu.');
  const key = `${token}:${id}`;
  const version = generation(key);
  await writes.get(key)?.catch(() => undefined);
  assertWorkspaceScope(token, key, version);
  if (missingWorkspaces.has(key)) return undefined;
  try {
    const trip = await fetchJson<UserTrip>(`/trip-workspaces/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.any([AbortSignal.timeout(12000), ...(signal ? [signal] : [])]),
    });
    assertWorkspaceScope(token, key, version);
    signal?.throwIfAborted();
    if (trip.id !== id || !Number.isInteger(trip.workspaceRevision) || (trip.workspaceRevision || 0) < 1) {
      throw new Error('Bản lưu phương tiện không khớp chuyến đi.');
    }
    missingWorkspaces.delete(key);
    const result = { ...trip, transportPlan: normalizeTransportPlan(trip.transportPlan) };
    saved.set(key, result);
    return result;
  } catch (error) {
    assertWorkspaceScope(token, key, version);
    signal?.throwIfAborted();
    const status = (error as { status?: number }).status;
    if (status !== 404 && status !== 410) throw error;
    if (status === 410) { deleted.add(key); invalidate(key); }
    else { missingWorkspaces.add(key); }
    saved.delete(key);
    return undefined;
  }
}

export async function listTripWorkspaces() {
  const token = tokenNow();
  if (!token) throw new Error('Đăng nhập để tải chuyến đi.');
  const versions = new Map(generations);
  await Promise.all([...writes].filter(([key])=>key.startsWith(`${token}:`)).map(([,pending])=>pending));
  if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
  const [workspaces, legacy] = await Promise.all([
    fetchJson<{items: UserTrip[]; deleted_ids: string[]}>('/trip-workspaces', {signal: AbortSignal.timeout(12000)}),
    fetchJson<OwnedTripSummary[]>('/my-trips', {signal: AbortSignal.timeout(12000)}),
  ]);
  if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
  const current = (trip: UserTrip) => {
    const key = `${token}:${trip.id}`;
    return !deleting.has(key) && !deleted.has(key) && generation(key) === (versions.get(key) || 0);
  };
  for (const id of workspaces.deleted_ids) { const key = `${token}:${id}`; deleted.add(key); invalidate(key); }
  for (const trip of workspaces.items.filter(current)) {
    const key = `${token}:${trip.id}`;
    missingWorkspaces.delete(key);
    saved.set(key, trip);
  }
  const known = new Set([...workspaces.items.map(t => t.id), ...workspaces.deleted_ids]);
  const legacyTrips: UserTrip[] = legacy
    .filter((trip) => !known.has(trip.trip_id))
    .map((trip) => {
      missingWorkspaces.add(`${token}:${trip.trip_id}`);
      const meta = applyRemoteTripMetadata(trip.metadata);
      return {
        ...meta,
        id: trip.trip_id,
        title: trip.title,
        destination: trip.destination,
        startDate: trip.start_date || undefined,
        daysCount: trip.days_count,
        peopleCount: typeof meta.peopleCount === 'number' ? meta.peopleCount : 2,
        createdAt: '',
      };
    });
  return [...workspaces.items, ...legacyTrips].filter(current);
}

export function saveTripWorkspace(trip: UserTrip, options: { transportOnly?: boolean } = {}): Promise<UserTrip> {
  const token = tokenNow();
  if (!token) return Promise.reject(new Error('Đăng nhập để lưu chuyến đi.'));
  const key = `${token}:${trip.id}`;
  const version = generation(key);
  try { assertWorkspaceScope(token, key, version); } catch (error) { return Promise.reject(error); }
  const preceding = writes.get(key);
  const pending = (async () => {
    await preceding?.catch(() => undefined);
    assertWorkspaceScope(token, key, version);
    const previous = saved.get(key);
    // Transport apply must retain workspace-only fields such as existing progress.
    const data = options.transportOnly && previous
      ? { ...bodyOf(previous), transportPlan: trip.transportPlan } : bodyOf(trip);
    // Even unchanged data needs server confirmation: a remote DELETE may have tombstoned it.
    const revision = Math.max(trip.workspaceRevision || 0, previous?.workspaceRevision || 0) || null;
    const result = await fetchJson<UserTrip>(`/trip-workspaces/${encodeURIComponent(trip.id)}`, {
      method: 'PUT', headers: {'Content-Type':'application/json', Authorization:`Bearer ${token}`},
      body: JSON.stringify({data, expected_revision: revision}),
      signal: AbortSignal.timeout(12000),
    });
    assertWorkspaceScope(token, key, version);
    if (result.id !== trip.id || !Number.isInteger(result.workspaceRevision) || (result.workspaceRevision || 0) < 1
      || (trip.transportPlan && JSON.stringify(normalizeTransportPlan(result.transportPlan)) !== JSON.stringify(normalizeTransportPlan(trip.transportPlan)))) {
      throw new Error('Máy chủ chưa xác nhận đúng phương tiện của chuyến đi.');
    }
    missingWorkspaces.delete(key);
    const normalized = { ...result, transportPlan: normalizeTransportPlan(result.transportPlan) };
    saved.set(key, normalized);
    return normalized;
  })();
  writes.set(key,pending);
  void pending.finally(() => { if (writes.get(key) === pending) writes.delete(key); }).catch(() => undefined);
  return pending;
}

function deleteWorkspaceScope(id: string, path: '/my-trips' | '/trip-workspaces'): Promise<void> {
  const token=tokenNow();
  if (!token) return Promise.reject(new Error('Đăng nhập để xóa chuyến đi.'));
  const key = `${token}:${id}`;
  const existing = deleting.get(key);
  if (existing) return existing.path === path || existing.path === '/my-trips'
    ? existing.promise : existing.promise.then(() => deleteWorkspaceScope(id, path));
  invalidate(key);
  const pending = (async () => {
    await writes.get(key)?.catch(() => undefined);
    if(token!==tokenNow())throw new Error('Tài khoản đã thay đổi.');
    try {
      const result = await fetchJson<{success?: boolean; trip_id?: string; deleted?: boolean}>(`${path}/${encodeURIComponent(id)}`, {
        method:'DELETE', headers:{Authorization:`Bearer ${token}`}, signal: AbortSignal.timeout(12000),
      });
      if (path === '/my-trips' ? result?.success !== true || result.trip_id !== id : result?.deleted !== true) {
        throw new Error('Máy chủ chưa xác nhận xóa xong chuyến đi và bản lưu riêng.');
      }
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status !== 404 && status !== 410) throw error;
    }
    deleted.add(key);
    invalidate(key);
    if(token!==tokenNow())throw new Error('Tài khoản đã thay đổi; tải lại danh sách chuyến đi.');
  })();
  deleting.set(key,{path, promise: pending});
  void pending.finally(() => { if (deleting.get(key)?.promise === pending) deleting.delete(key); }).catch(() => undefined);
  return pending;
}

export const deleteTripWorkspace = (id: string): Promise<void> => deleteWorkspaceScope(id, '/trip-workspaces');
export const deleteTripAndWorkspace = (id: string): Promise<void> => deleteWorkspaceScope(id, '/my-trips');
