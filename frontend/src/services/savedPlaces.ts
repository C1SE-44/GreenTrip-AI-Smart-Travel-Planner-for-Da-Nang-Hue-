import type { BackendPoiItem } from '@/data/pois';
import { fetchJson } from '@/lib/api';

export const SAVED_REQUEST_TIMEOUT_MS = 12000;
const requestTokens = new WeakMap<AbortSignal, string | null>();

export function getSavedAccessToken(): string | null {
  try { return localStorage.getItem('access_token') || sessionStorage.getItem('access_token'); }
  catch { return null; }
}

async function savedRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const currentToken = getSavedAccessToken();
  const token = init.signal && requestTokens.has(init.signal) ? requestTokens.get(init.signal) : currentToken;
  if (token !== currentToken) throw Object.assign(new Error('Phiên yêu cầu đã thay đổi.'), { name: 'AbortError' });
  if (!token) throw Object.assign(new Error('Vui lòng đăng nhập để quản lý địa điểm đã lưu.'), { status: 401 });
  const controller = new AbortController();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const abort = () => controller.abort(init.signal?.reason ?? Object.assign(new Error('Đã hủy yêu cầu.'), { name: 'AbortError' }));
  init.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(Object.assign(
    new Error('Yêu cầu địa điểm đã lưu quá thời gian chờ. Hãy tải lại để kiểm tra rồi thử lại.'), { name: 'TimeoutError' },
  )), SAVED_REQUEST_TIMEOUT_MS);
  let onAbort: () => void = () => {};
  try {
    if (init.signal?.aborted) abort();
    if (controller.signal.aborted) throw controller.signal.reason;
    const interrupted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(controller.signal.reason);
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    // Bound even a response/body reader that ignores AbortSignal; never retry a mutation here.
    const response = await Promise.race([fetchJson<T>(path, { ...init, headers, signal: controller.signal }), interrupted]);
    if (token !== getSavedAccessToken()) throw Object.assign(new Error('Phiên yêu cầu đã thay đổi.'), { name: 'AbortError' });
    return response;
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', abort);
    controller.signal.removeEventListener('abort', onAbort);
  }
}

/** Local request identity only. Backend remains the authority for ownership. */
export function createSavedRequestScope(identity: () => string = () => '') {
  let epoch = 0;
  const requests = new Map<string, AbortController>();
  const cancel = (key: string) => { requests.get(key)?.abort(); requests.delete(key); };
  return {
    cancel,
    reset() { epoch++; for (const controller of requests.values()) controller.abort(); requests.clear(); },
    start(key: string, relevant: () => boolean = () => true) {
      cancel(key);
      const token = getSavedAccessToken(), resource = identity(), generation = epoch;
      const controller = new AbortController();
      requestTokens.set(controller.signal, token);
      requests.set(key, controller);
      return {
        signal: controller.signal,
        isCurrent: () => !controller.signal.aborted && generation === epoch && requests.get(key) === controller
          && getSavedAccessToken() === token && identity() === resource && relevant(),
        finish: () => { if (requests.get(key) === controller) requests.delete(key); controller.abort(); },
      };
    },
  };
}

export interface SavedPlace extends BackendPoiItem {
  id: string;
  saved_at: string;
}

export interface SavedPlacesResponse {
  items: SavedPlace[];
}

export interface SavedPlaceMutationResponse {
  poi_id: string;
  saved: boolean;
  changed: boolean;
}

export interface SavedPlaceCollection {
  collection_id: string;
  name: string;
  is_default: boolean;
  created_at: string;
  place_count: number;
  cover_images: string[];
  contains_poi: boolean;
}

export interface SavedPlaceCollectionsResponse {
  items: SavedPlaceCollection[];
}

export interface CollectionMutationResponse {
  collection_id: string;
  changed: boolean;
}

export interface CollectionPlaceMutationResponse {
  collection_id: string;
  poi_id: string;
  saved: boolean;
  changed: boolean;
}

export function getSavedPlaces(signal?: AbortSignal): Promise<SavedPlacesResponse> {
  return savedRequest<SavedPlacesResponse>('/saved-places', { signal });
}

export function getCollectionPlaces(collectionId: string, signal?: AbortSignal): Promise<SavedPlacesResponse> {
  return savedRequest<SavedPlacesResponse>(
    `/saved-places/collections/${encodeURIComponent(collectionId)}/places`, { signal },
  );
}

export function getSavedCollections(poiId?: string, signal?: AbortSignal): Promise<SavedPlaceCollectionsResponse> {
  const query = poiId ? `?poi_id=${encodeURIComponent(poiId)}` : '';
  return savedRequest<SavedPlaceCollectionsResponse>(`/saved-places/collections${query}`, { signal });
}

export function createSavedCollection(name: string, signal?: AbortSignal): Promise<CollectionMutationResponse> {
  return savedRequest<CollectionMutationResponse>('/saved-places/collections', {
    signal, method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
}

export function renameSavedCollection(
  collectionId: string,
  name: string,
  signal?: AbortSignal,
): Promise<CollectionMutationResponse> {
  return savedRequest<CollectionMutationResponse>(
    `/saved-places/collections/${encodeURIComponent(collectionId)}`,
    {
      signal, method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    },
  );
}

export function deleteSavedCollection(collectionId: string, signal?: AbortSignal): Promise<CollectionMutationResponse> {
  return savedRequest<CollectionMutationResponse>(
    `/saved-places/collections/${encodeURIComponent(collectionId)}`,
    { signal, method: 'DELETE' },
  );
}

export function addPlaceToCollection(
  collectionId: string,
  poiId: string,
  signal?: AbortSignal,
): Promise<CollectionPlaceMutationResponse> {
  return savedRequest<CollectionPlaceMutationResponse>(
    `/saved-places/collections/${encodeURIComponent(collectionId)}/places/${encodeURIComponent(poiId)}`,
    { signal, method: 'POST' },
  );
}

export function removePlaceFromCollection(
  collectionId: string,
  poiId: string,
  signal?: AbortSignal,
): Promise<CollectionPlaceMutationResponse> {
  return savedRequest<CollectionPlaceMutationResponse>(
    `/saved-places/collections/${encodeURIComponent(collectionId)}/places/${encodeURIComponent(poiId)}`,
    { signal, method: 'DELETE' },
  );
}

export function savePlace(poiId: string, signal?: AbortSignal): Promise<SavedPlaceMutationResponse> {
  return savedRequest<SavedPlaceMutationResponse>('/saved-places', {
    signal, method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ poi_id: poiId }),
  });
}

export function removeSavedPlace(poiId: string, signal?: AbortSignal): Promise<SavedPlaceMutationResponse> {
  return savedRequest<SavedPlaceMutationResponse>(`/saved-places/${encodeURIComponent(poiId)}`, {
    signal, method: 'DELETE',
  });
}
