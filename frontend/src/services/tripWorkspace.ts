import { fetchJson } from '@/lib/api';
import type { UserTrip } from '@/pages/ExplorePage';
import { applyRemoteTripMetadata, type OwnedTripSummary } from '@/utils/accountTrips';
import { normalizeTransportPlan } from '@/services/transport';

export const tokenNow = () => localStorage.getItem('access_token') || sessionStorage.getItem('access_token') || '';
const writes = new Map<string, Promise<UserTrip>>();
const saved = new Map<string, UserTrip>();
const bodyOf = (trip: UserTrip) => {
  const { workspaceRevision: _revision, copilotChatHistory: _chat, ...data } = trip;
  void _revision; void _chat;
  return data;
};

export async function loadTripWorkspace(id: string, signal?: AbortSignal): Promise<UserTrip | undefined> {
  const token = tokenNow();
  if (!token) throw new Error('Đăng nhập để tải phương tiện đã lưu.');
  const key = `${token}:${id}`;
  await writes.get(key)?.catch(() => undefined);
  if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
  try {
    const trip = await fetchJson<UserTrip>(`/trip-workspaces/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.any([AbortSignal.timeout(12000), ...(signal ? [signal] : [])]),
    });
    if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
    signal?.throwIfAborted();
    if (trip.id !== id || !Number.isInteger(trip.workspaceRevision) || (trip.workspaceRevision || 0) < 1) {
      throw new Error('Bản lưu phương tiện không khớp chuyến đi.');
    }
    const result = { ...trip, transportPlan: normalizeTransportPlan(trip.transportPlan) };
    saved.set(key, result);
    return result;
  } catch (error) {
    if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
    signal?.throwIfAborted();
    if ((error as { status?: number }).status !== 404) throw error;
    saved.delete(key);
    return undefined;
  }
}

export async function listTripWorkspaces() {
  const token = tokenNow();
  await Promise.all([...writes].filter(([key])=>key.startsWith(`${token}:`)).map(([,pending])=>pending));
  if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
  const [workspaces, legacy] = await Promise.all([
    fetchJson<{items: UserTrip[]; deleted_ids: string[]}>('/trip-workspaces', {signal: AbortSignal.timeout(12000)}),
    fetchJson<OwnedTripSummary[]>('/my-trips', {signal: AbortSignal.timeout(12000)}),
  ]);
  if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi.');
  for (const trip of workspaces.items) saved.set(`${token}:${trip.id}`, trip);
  const known = new Set([...workspaces.items.map(t => t.id), ...workspaces.deleted_ids]);
  const legacyTrips: UserTrip[] = legacy
    .filter((trip) => !known.has(trip.trip_id))
    .map((trip) => {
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
  return [...workspaces.items, ...legacyTrips];
}

export function saveTripWorkspace(trip: UserTrip, options: { transportOnly?: boolean } = {}): Promise<UserTrip> {
  const token = tokenNow();
  if (!token) return Promise.reject(new Error('Đăng nhập để lưu chuyến đi.'));
  const key = `${token}:${trip.id}`;
  const preceding = writes.get(key);
  const pending = (async () => {
    await preceding?.catch(() => undefined);
    if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi; chưa lưu thay đổi này.');
    const previous = saved.get(key);
    // Transport apply must retain workspace-only fields such as existing progress.
    const data = options.transportOnly && previous
      ? { ...bodyOf(previous), transportPlan: trip.transportPlan } : bodyOf(trip);
    if (previous && JSON.stringify(bodyOf(previous)) === JSON.stringify(data) && (previous.workspaceRevision || 0) >= (trip.workspaceRevision || 0)) return previous;
    const revision = Math.max(trip.workspaceRevision || 0, previous?.workspaceRevision || 0) || null;
    const result = await fetchJson<UserTrip>(`/trip-workspaces/${encodeURIComponent(trip.id)}`, {
      method: 'PUT', headers: {'Content-Type':'application/json', Authorization:`Bearer ${token}`},
      body: JSON.stringify({data, expected_revision: revision}),
      signal: AbortSignal.timeout(12000),
    });
    if (token !== tokenNow()) throw new Error('Tài khoản đã thay đổi; tải lại chuyến đi để kiểm tra bản lưu.');
    if (result.id !== trip.id || !Number.isInteger(result.workspaceRevision) || (result.workspaceRevision || 0) < 1
      || (trip.transportPlan && JSON.stringify(normalizeTransportPlan(result.transportPlan)) !== JSON.stringify(normalizeTransportPlan(trip.transportPlan)))) {
      throw new Error('Máy chủ chưa xác nhận đúng phương tiện của chuyến đi.');
    }
    const normalized = { ...result, transportPlan: normalizeTransportPlan(result.transportPlan) };
    saved.set(key, normalized);
    return normalized;
  })();
  writes.set(key,pending);
  void pending.finally(() => { if (writes.get(key) === pending) writes.delete(key); }).catch(() => undefined);
  return pending;
}

export async function deleteTripWorkspace(id: string) {
  const token=tokenNow();
  if (!token) throw new Error('Đăng nhập để xóa chuyến đi.');
  await writes.get(`${token}:${id}`)?.catch(() => undefined);
  if(token!==tokenNow())throw new Error('Tài khoản đã thay đổi.');
  await fetchJson(`/trip-workspaces/${encodeURIComponent(id)}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});
  saved.delete(`${token}:${id}`);
}
