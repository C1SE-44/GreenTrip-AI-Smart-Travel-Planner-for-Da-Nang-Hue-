/* eslint-disable react-refresh/only-export-components -- This module exports the shared provider and hook. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Poi } from '@/data/pois';
import SaveToCollectionModal from '@/components/saved/SaveToCollectionModal';
import { beginGuestSaveIntent, cancelGuestSaveIntent, claimGuestSaveIntent, finishGuestSaveIntent, readGuestSaveIntent, savedIntentAccount } from '@/services/guestSaveIntent';
import {
  createSavedRequestScope,
  getSavedAccessToken,
  getSavedCollections,
  getSavedPlaces,
  removeSavedPlace,
  savePlace,
  type SavedPlaceCollection,
  type SavedPlace,
} from '@/services/savedPlaces';

interface SavedPlacesContextValue {
  places: SavedPlace[];
  collections: SavedPlaceCollection[];
  savedIds: Set<string>;
  pendingIds: Set<string>;
  loading: boolean;
  error: string | null;
  feedback: { message: string; isError: boolean } | null;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  refreshCollections: () => Promise<void>;
  toggleSaved: (poiId: string, poi?: Poi) => Promise<void>;
  openCollectionPicker: (poi: Poi) => void;
}

const SavedPlacesContext = createContext<SavedPlacesContextValue | null>(null);

function getAccessToken(): string | null {
  return getSavedAccessToken();
}

function errorStatus(error: unknown): number | undefined {
  return typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : undefined;
}

export function SavedPlacesProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  const location = useLocation();
  const locationRef = useRef(location);
  const requests = useRef(createSavedRequestScope());
  const mutations = useRef(new Map<string, ReturnType<typeof requests.current.start>>());
  const requestIdRef = useRef(0);
  const collectionRequestIdRef = useRef(0);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const [collections, setCollections] = useState<SavedPlaceCollection[]>([]);
  const [collectionPoi, setCollectionPoi] = useState<Poi | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(() => Boolean(getAccessToken()));
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; isError: boolean } | null>(null);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    locationRef.current = location;
    if (!getAccessToken() && !['/login', '/register'].includes(location.pathname)) cancelGuestSaveIntent();
  }, [location]);

  const showFeedback = useCallback((message: string, isError = false) => {
    if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    setFeedback({ message, isError });
    feedbackTimeoutRef.current = setTimeout(() => setFeedback(null), isError ? 5000 : 2600);
  }, []);

  const goToLogin = useCallback((poiId?: string) => {
    const current = locationRef.current;
    const returnTo = ['/login', '/register'].includes(current.pathname)
      ? readGuestSaveIntent()?.returnTo || '/explore' : `${current.pathname}${current.search}${current.hash}`;
    if (poiId && !beginGuestSaveIntent(poiId, returnTo)) {
      showFeedback('Trình duyệt chưa giữ được yêu cầu lưu. Hãy đăng nhập rồi thử lưu lại.', true);
      return;
    }
    navigateRef.current('/login', { state: { returnTo }, replace: current.pathname === '/saved' });
  }, [showFeedback]);

  const expireSession = useCallback(() => {
    localStorage.removeItem('access_token');
    sessionStorage.removeItem('access_token');
    setPlaces([]);
    setCollections([]);
    setCollectionPoi(null);
    setError(null);
    window.dispatchEvent(new Event('auth-change'));
    goToLogin();
  }, [goToLogin]);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const requestId = ++requestIdRef.current;
    const request = requests.current.start('refresh');
    const collectionRequestId = ++collectionRequestIdRef.current;
    if (!getAccessToken()) {
      setPlaces([]);
      setCollections([]);
      setError(null);
      setLoading(false);
      request.finish();
      return;
    }

    if (!options?.silent) { setLoading(true); setError(null); }
    try {
      const [placesResponse, collectionsResponse] = await Promise.all([
        getSavedPlaces(request.signal),
        getSavedCollections(undefined, request.signal),
      ]);
      if (!request.isCurrent() || requestId !== requestIdRef.current) return;
      setPlaces(placesResponse.items ?? []);
      if (collectionRequestId === collectionRequestIdRef.current) setCollections(collectionsResponse.items ?? []);
      setLoading(false);
    } catch (loadError) {
      if (!request.isCurrent() || requestId !== requestIdRef.current) return;
      setLoading(false);
      if (errorStatus(loadError) === 401) {
        expireSession();
        return;
      }
      if (!options?.silent) setError('Chưa thể tải địa điểm đã lưu. Vui lòng thử lại.');
    } finally { request.finish(); }
  }, [expireSession]);

  const refreshCollections = useCallback(async () => {
    const accountToken = getAccessToken();
    const requestId = ++collectionRequestIdRef.current;
    const request = requests.current.start('collections');
    if (!accountToken) {
      setCollections([]);
      request.finish();
      return;
    }
    try {
      const response = await getSavedCollections(undefined, request.signal);
      if (!request.isCurrent() || getAccessToken() !== accountToken || requestId !== collectionRequestIdRef.current) return;
      setCollections(response.items ?? []);
    } catch (loadError) {
      if (!request.isCurrent() || getAccessToken() !== accountToken || requestId !== collectionRequestIdRef.current) return;
      if (errorStatus(loadError) === 401) expireSession();
    } finally { request.finish(); }
  }, [expireSession]);

  const resumeGuestSave = useCallback(async () => {
    const token = getAccessToken();
    if (!token || !readGuestSaveIntent()) return;
    const request = requests.current.start('guest-save-intent');
    let poiId: string | undefined;
    try {
      // Let StrictMode's discarded setup cancel before claiming a durable mutation.
      await Promise.resolve();
      if (!request.isCurrent() || getAccessToken() !== token) return;
      const claimed = claimGuestSaveIntent(token);
      if (!claimed) return;
      const { intent, send } = claimed;
      poiId = intent.poiId;
      if (mutations.current.get(poiId)?.isCurrent()) return;
      mutations.current.set(poiId, request);
      setPendingIds((previous) => new Set(previous).add(intent.poiId));
      if (send) {
        const result = await savePlace(intent.poiId, request.signal);
        if (result.saved !== true || String(result.poi_id) !== intent.poiId) throw new Error('Save was not confirmed.');
      } else {
        const result = await getSavedPlaces(request.signal);
        if (!result.items.some((place) => String(place.id) === intent.poiId)) throw new Error('Save needs explicit retry.');
      }
      if (!request.isCurrent() || getAccessToken() !== token) return;
      finishGuestSaveIntent(intent.id);
      await refresh();
      if (request.isCurrent()) showFeedback('Đã lưu địa điểm vào danh sách yêu thích.');
    } catch {
      if (request.isCurrent() && getAccessToken() === token) {
        showFeedback('Chưa xác nhận lưu địa điểm. Hãy kiểm tra danh sách và bấm lưu để thử lại.', true);
      }
    } finally {
      if (poiId && request.isCurrent()) {
        const finishedPoiId = poiId;
        setPendingIds((previous) => { const next = new Set(previous); next.delete(finishedPoiId); return next; });
      }
      if (poiId && mutations.current.get(poiId) === request) mutations.current.delete(poiId);
      request.finish();
    }
  }, [refresh, showFeedback]);

  useEffect(() => {
    const scope = requests.current, pending = mutations.current;
    let accountToken = getAccessToken();
    scope.reset(); pending.clear(); setPendingIds(new Set()); setFeedback(null);
    void refresh();
    void resumeGuestSave();
    const onAuthChange = () => {
      accountToken = getAccessToken();
      scope.reset();
      pending.clear();
      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
      setFeedback(null);
      requestIdRef.current += 1;
      collectionRequestIdRef.current += 1;
      setPlaces([]);
      setCollections([]);
      setCollectionPoi(null);
      setPendingIds(new Set());
      setError(null);
      void refresh();
      void resumeGuestSave();
    };
    const onStorage = () => { if (getAccessToken() !== accountToken) onAuthChange(); };
    window.addEventListener('auth-change', onAuthChange);
    window.addEventListener('storage', onStorage);
    return () => {
      requestIdRef.current += 1;
      scope.reset();
      pending.clear();
      window.removeEventListener('auth-change', onAuthChange);
      window.removeEventListener('storage', onStorage);
      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    };
  }, [refresh, resumeGuestSave]);

  const savedIds = useMemo(() => new Set(places.map((place) => String(place.id))), [places]);

  const toggleSaved = useCallback(async (poiId: string, poi?: Poi) => {
    void poi;
    const accountToken = getAccessToken();
    if (!accountToken) {
      goToLogin(poiId);
      return;
    }
    if (mutations.current.get(poiId)?.isCurrent()) return;
    const request = requests.current.start(`toggle:${poiId}`);
    mutations.current.set(poiId, request);

    const wasSaved = savedIds.has(poiId);
    setPendingIds((previous) => new Set(previous).add(poiId));
    setError(null);

    try {
      let savedResult: Awaited<ReturnType<typeof savePlace>> | undefined;
      if (wasSaved) {
        await removeSavedPlace(poiId, request.signal);
      } else {
        savedResult = await savePlace(poiId, request.signal);
      }
      if (!request.isCurrent() || getAccessToken() !== accountToken) return;
      const intent = readGuestSaveIntent();
      if (!wasSaved && intent?.poiId === poiId && intent.ownerId === savedIntentAccount(accountToken)) {
        if (savedResult?.saved !== true || String(savedResult.poi_id) !== poiId) throw new Error('Save was not confirmed.');
        finishGuestSaveIntent(intent.id);
      }
      if (wasSaved) {
        setPlaces((prev) => prev.filter((item) => String(item.id) !== poiId));
        showFeedback('Đã xóa địa điểm khỏi danh sách đã lưu.');
      } else {
        if (poi) {
          const nowIso = new Date().toISOString();
          setPlaces((prev) => (prev.some((item) => String(item.id) === poiId) ? prev : [{ ...poi, id: poiId, saved_at: nowIso, savedAt: nowIso }, ...prev]));
        }
        showFeedback('Đã lưu địa điểm vào danh sách yêu thích.');
      }
      void refresh();
    } catch (mutationError) {
      if (!request.isCurrent() || getAccessToken() !== accountToken) return;
      if (mutationError instanceof Error && mutationError.name === 'AbortError') return;
      if (errorStatus(mutationError) === 401) {
        expireSession();
      } else {
        showFeedback('Không thể cập nhật địa điểm đã lưu. Vui lòng thử lại.', true);
      }
    } finally {
      if (request.isCurrent()) setPendingIds((previous) => {
        const next = new Set(previous);
        next.delete(poiId);
        return next;
      });
      if (mutations.current.get(poiId) === request) mutations.current.delete(poiId);
      request.finish();
    }
  }, [expireSession, goToLogin, refresh, savedIds, showFeedback]);

  const openCollectionPicker = useCallback((poi: Poi) => {
    if (!getAccessToken()) {
      goToLogin(poi.id);
      return;
    }
    focusReturnRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setCollectionPoi(poi);
  }, [goToLogin]);

  const closeCollectionPicker = useCallback(() => {
    setCollectionPoi(null);
    window.requestAnimationFrame(() => focusReturnRef.current?.focus());
  }, []);

  const contextValue = useMemo<SavedPlacesContextValue>(() => ({
    places,
    collections,
    savedIds,
    pendingIds,
    loading,
    error,
    feedback,
    refresh,
    refreshCollections,
    toggleSaved,
    openCollectionPicker,
  }), [places, collections, savedIds, pendingIds, loading, error, feedback, refresh, refreshCollections, toggleSaved, openCollectionPicker]);

  return (
    <SavedPlacesContext.Provider value={contextValue}>
      {children}
      {feedback && (
        <div
          className={`fixed bottom-5 left-1/2 z-[100] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl px-4 py-3 text-sm font-medium shadow-card ${
            feedback.isError ? 'bg-red-50 text-red-800 ring-1 ring-red-200' : 'bg-emerald-900 text-white'
          }`}
          role={feedback.isError ? 'alert' : 'status'}
          aria-live={feedback.isError ? 'assertive' : 'polite'}
        >
          {feedback.message}
        </div>
      )}
      {collectionPoi && (
        <SaveToCollectionModal
          poi={collectionPoi}
          onClose={closeCollectionPicker}
          onChanged={() => refresh({ silent: true })}
        />
      )}
    </SavedPlacesContext.Provider>
  );
}

export function useSavedPlaces(): SavedPlacesContextValue {
  const context = useContext(SavedPlacesContext);
  if (!context) {
    throw new Error('useSavedPlaces must be used within SavedPlacesProvider');
  }
  return context;
}
