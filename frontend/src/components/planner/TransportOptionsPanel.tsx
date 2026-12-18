import { TransportContext, useTransportState } from './transportContext';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Car, Bike, Bus, ChevronDown, ChevronUp, Footprints, Check, Info, RefreshCw, Train, X } from 'lucide-react';
import type { ApiError } from '@/lib/api';
import { loadTripWorkspace, saveTripWorkspace, tokenNow } from '@/services/tripWorkspace';
import {
  buildConfirmedTransportPlan,
  buildTransportPreviewRequest,
  canSelectTransportOption,
  currentTransportSelections,
  previewTransport,
  transportModeLabel,
  type TransportLeg,
  type TransportMode,
  type TransportPreviewResponse,
  type TransportRouteOption,
  type TripTransportPlan,
} from '@/services/transport';
import type { RouteTransportMode, TripItinerary } from '@/services/itineraryService';
import type { UserTrip } from '@/pages/ExplorePage';
import { comparisonTransportLegs, reconcileEstimatedTransportChoices, transportLegKey } from './transportEstimates';

interface Props {
  trip: UserTrip;
  itinerary: TripItinerary;
  disabled?: boolean;
  tripTransportMode?: RouteTransportMode;
  onTripUpdate?: (updatedTrip: UserTrip) => void;
}

const modeLabel = transportModeLabel;

function formatDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return '—';
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—';
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)}g ${minutes % 60}p`;
}

function mileSourceLabel(status: TransportRouteOption['first_mile_route_status']): string {
  if (status === 'ROUTED') return 'Đường bộ';
  if (status === 'HEURISTIC') return 'ước tính';
  return 'chưa định tuyến';
}

function ModeIcon({ mode, size = 13 }: { mode: TransportMode; size?: number }) {
  if (mode === 'TRAIN') return <Train size={size} aria-hidden="true" />;
  if (mode === 'MOTORCYCLE') return <Bike size={size} aria-hidden="true" />;
  if (mode === 'BUS') return <Bus size={size} aria-hidden="true" />;
  if (mode === 'WALKING') return <Footprints size={size} aria-hidden="true" />;
  return <Car size={size} aria-hidden="true" />;
}

function shortModeLabel(mode: TransportMode): string {
  if (mode === 'PRIVATE_CAR' || mode === 'CAR') return 'Ô tô';
  return modeLabel(mode);
}

function RouteOptionMetrics({ option }: { option: TransportRouteOption }) {
  const fare = option.estimated_fare !== null
    && (option.fare_status === 'ESTIMATED' || option.fare_status === 'PARTIAL' || option.fare_status === 'USER_PROVIDED')
    ? `${new Intl.NumberFormat('vi-VN').format(option.estimated_fare)} ${option.fare_currency || ''}`.trim()
    : null;
  const carbon = option.estimated_co2e_kg !== null && option.emissions_status !== 'UNAVAILABLE'
    ? `${option.estimated_co2e_kg.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ${option.emissions_unit || 'kg CO₂e'}`
    : null;

  return (
    <div className="space-y-1.5">
      {option.mode === 'TRAIN' && option.train_departure_at && option.train_arrival_at && (
        <p className="text-[11px] text-[#6E6E73]">
          {option.train_service_name || 'Chuyến tàu'} · {option.train_departure_at} → {option.train_arrival_at}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[#6E6E73] tabular-nums">
        <span><strong className="font-semibold text-[#1D1D1F]">{formatDistance(option.distance_meters)}</strong></span>
        <span>·</span>
        <span><strong className="font-semibold text-[#1D1D1F]">{formatDuration(option.duration_seconds)}</strong></span>
        {carbon ? (
          <>
            <span>·</span>
            <span className="font-semibold text-[#047857]">{carbon}</span>
          </>
        ) : <span className="text-neutral-500">· Chưa có CO₂</span>}
        {fare && (
          <>
            <span>·</span>
            <span>{fare}</span>
          </>
        )}
      </div>
      {option.mode === 'TRAIN' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#86868B] tabular-nums">
          <span>Ra ga ({mileSourceLabel(option.first_mile_route_status)}): {formatDistance(option.first_mile_distance_meters)}</span>
          <span>Từ ga ({mileSourceLabel(option.last_mile_route_status)}): {formatDistance(option.last_mile_distance_meters)}</span>
        </div>
      )}
    </div>
  );
}

function sameSelections(left: Record<string, TransportMode>, right: Record<string, TransportMode>) {
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  return keys.every((key) => left[key] === right[key]);
}

function mapRouteModeToTransportMode(mode?: RouteTransportMode): TransportMode | null {
  if (!mode) return null;
  if (mode === 'driving') return 'CAR';
  if (mode === 'motorcycle') return 'MOTORCYCLE';
  if (mode === 'transit') return 'BUS';
  if (mode === 'walking') return 'WALKING';
  return null;
}

function useTransportWorkspace({ trip, itinerary, disabled = false, tripTransportMode, onTripUpdate }: Props) {
  const requestKey = useMemo(
    () => JSON.stringify(buildTransportPreviewRequest(trip, itinerary)),
    [trip, itinerary],
  );
  const [loadedResponse, setResponse] = useState<TransportPreviewResponse | null>(null);
  const [responseScope, setResponseScope] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [guestLocked, setGuestLocked] = useState(false);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<Record<string, TransportMode>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [storedPlan, setStoredPlan] = useState<TripTransportPlan | undefined>();
  const [workspaceReady, setWorkspaceReady] = useState('');
  const [workspaceRevision, setWorkspaceRevision] = useState<number | undefined>();
  const token = tokenNow();
  const scopeKey = JSON.stringify([trip.id, token, requestKey, retry]);
  const response = responseScope === scopeKey ? loadedResponse : null;
  const estimateScope = JSON.stringify([trip.id, token, requestKey]);
  const [estimatedDraft, setEstimatedDraft] = useState<{ scope: string; choices: Record<string, TransportMode> }>({ scope: '', choices: {} });
  const estimates = estimatedDraft.scope === estimateScope ? estimatedDraft.choices : {};
  const estimateChoicesRef = useRef(estimates);
  estimateChoicesRef.current = estimates;
  const comparisonLegs = useMemo(() => comparisonTransportLegs(response, JSON.parse(requestKey)), [response, requestKey]);
  const currentScope = useRef(scopeKey);
  const latestTrip = useRef(trip);
  currentScope.current = scopeKey;
  latestTrip.current = trip;
  const saveInFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setWorkspaceReady('');
    if (!token) return () => controller.abort();
    setStoredPlan(undefined);
    setWorkspaceRevision(undefined);
    void loadTripWorkspace(trip.id, controller.signal).then((workspace) => {
      if (controller.signal.aborted || currentScope.current !== scopeKey || token !== tokenNow()) return;
      setStoredPlan(workspace?.transportPlan);
      setWorkspaceRevision(workspace?.workspaceRevision);
      setWorkspaceReady(scopeKey);
    }).catch(() => {
      if (!controller.signal.aborted && currentScope.current === scopeKey && token === tokenNow()) {
        setSaveError('Chưa tải được phương tiện đã lưu. Bấm Thử lại trước khi lưu thay đổi.');
      }
    });
    return () => controller.abort();
  }, [trip.id, token, retry, requestKey, scopeKey]);

  useEffect(() => {
    currentScope.current = scopeKey;
    setSaving(false);
    saveInFlight.current = false;
    setSaveMessage('');
    return () => { currentScope.current = ''; };
  }, [scopeKey]);

  useEffect(() => {
    const controller = new AbortController();
    const hasToken = typeof window !== 'undefined'
      && Boolean(localStorage.getItem('access_token') || sessionStorage.getItem('access_token'));
    setError('');
    setResponse(null);
    setSaveError('');
    if (!hasToken) {
      setGuestLocked(true);
      setLoading(false);
      return () => controller.abort();
    }
    setGuestLocked(false);
    setLoading(true);
    void previewTransport(JSON.parse(requestKey), controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          if (result.trip_id !== trip.id) throw new Error('Transport preview belongs to another trip.');
          setResponse(result);
          setResponseScope(scopeKey);
        }
      })
      .catch((cause: ApiError) => {
        if (!controller.signal.aborted && cause.name !== 'AbortError') {
          if (cause.status === 401) {
            setGuestLocked(true);
          } else {
            setError('Chưa tải được lựa chọn di chuyển. Lịch trình và POI đã lưu vẫn được giữ nguyên.');
          }
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestKey, retry, token, trip.id, scopeKey]);

  const confirmed = useMemo(
    () => workspaceReady === scopeKey
      ? currentTransportSelections(storedPlan, 'confirmed', response?.itinerary_fingerprint || '', response?.legs) : {},
    [storedPlan, response, workspaceReady, scopeKey],
  );
  const hydratedPreview = useRef<TransportPreviewResponse | null>(null);
  useEffect(() => {
    if (!response || workspaceReady !== scopeKey || hydratedPreview.current === response) return;
    hydratedPreview.current = response;
    const reconciled = reconcileEstimatedTransportChoices(response, estimateChoicesRef.current, confirmed);
    setDraft(reconciled.selections);
    setEstimatedDraft({ scope: estimateScope, choices: reconciled.remaining });
  }, [confirmed, response, estimateScope, scopeKey, workspaceReady]);

  const prevTripTransportModeRef = useRef<RouteTransportMode | undefined>(tripTransportMode);
  useEffect(() => {
    if (prevTripTransportModeRef.current === tripTransportMode) return;
    prevTripTransportModeRef.current = tripTransportMode;
    const mapped = mapRouteModeToTransportMode(tripTransportMode);
    if (!mapped || !comparisonLegs.length) return;
    const nextDraft: Record<string, TransportMode> = {};
    const nextChoices: Record<string, TransportMode> = {};
    for (const leg of comparisonLegs) {
      const opt = leg.options.find((item) => item.mode === mapped && canSelectTransportOption(item));
      if (!opt) continue;
      const key = transportLegKey(leg);
      const canonicalLeg = response?.legs.find((item) => item.leg_id === leg.leg_id || transportLegKey(item) === key);
      if (canonicalLeg && canonicalLeg.options.some((item) => item.mode === mapped && canSelectTransportOption(item))) {
        nextDraft[canonicalLeg.leg_id] = mapped;
      } else {
        nextChoices[key] = mapped;
        nextDraft[leg.leg_id] = mapped;
      }
    }
    setDraft((prev) => ({ ...prev, ...nextDraft }));
    setEstimatedDraft({ scope: estimateScope, choices: nextChoices });
    setSaveError('');
    setSaveMessage('');
  }, [tripTransportMode, comparisonLegs, response, estimateScope]);

  const selectDayMode = (dayNumber: number, mode: TransportMode) => {
    if (saving) return;
    const dayLegs = comparisonLegs.filter((leg) => leg.day_number === dayNumber);
    if (!dayLegs.length) return;
    const nextDraft = { ...draft };
    const nextChoices = { ...estimates };
    for (const leg of dayLegs) {
      const opt = leg.options.find((item) => item.mode === mode && canSelectTransportOption(item));
      if (!opt) continue;
      const key = transportLegKey(leg);
      const canonicalLeg = response?.legs.find((item) => item.leg_id === leg.leg_id || transportLegKey(item) === key);
      if (canonicalLeg && canonicalLeg.options.some((item) => item.mode === mode && canSelectTransportOption(item))) {
        delete nextChoices[key];
        nextDraft[canonicalLeg.leg_id] = mode;
      } else {
        nextChoices[key] = mode;
        nextDraft[leg.leg_id] = mode;
      }
    }
    setDraft(nextDraft);
    setEstimatedDraft({ scope: estimateScope, choices: nextChoices });
    setSaveError('');
    setSaveMessage('');
  };

  const selectEstimatedLegMode = (leg: TransportLeg, mode: TransportMode) => {
    const key = transportLegKey(leg);
    setDraft((prev) => ({ ...prev, [leg.leg_id]: mode }));
    setEstimatedDraft({ scope: estimateScope, choices: { ...estimates, [key]: mode } });
    setSaveError('');
    setSaveMessage('');
  };

  const retryPreview = () => {
    const choices = { ...estimates };
    comparisonLegs.forEach((leg) => { if (draft[leg.leg_id]) choices[transportLegKey(leg)] = draft[leg.leg_id]; });
    setEstimatedDraft({ scope: estimateScope, choices });
    setRetry((value) => value + 1);
  };

  const staleSelection = Boolean(response && workspaceReady === scopeKey && storedPlan?.confirmedAlternatives.some((item) =>
    item.alternativeId === response.alternative_id && item.itineraryFingerprint !== response.itinerary_fingerprint,
  ));
  const pending = !sameSelections(draft, confirmed);
  const canApply = Boolean(
    response &&
    workspaceReady === scopeKey &&
    (pending || Object.keys(estimates).length > 0) &&
    !disabled &&
    !loading &&
    !saving,
  );

  const applySelections = async (onlyLegId?: string, choice?: TransportMode) => {
    const directEdit = Boolean(onlyLegId && choice);
    if (!response || (directEdit ? workspaceReady !== scopeKey || disabled || loading || saving : !canApply) || saveInFlight.current) return false;
    if (directEdit && !response.legs.some((leg) => leg.leg_id === onlyLegId && leg.options.some((option) => option.mode === choice && canSelectTransportOption(option)))) return false;
    saveInFlight.current = true;
    const requestScope = scopeKey;
    const isCurrent = () => currentScope.current === requestScope && token === tokenNow();
    setSaving(true);
    setSaveError('');
    setSaveMessage('');

    const selections = Object.fromEntries(Object.entries(onlyLegId ? { ...confirmed, [onlyLegId]: choice || draft[onlyLegId] } : draft).filter(([legId, mode]) => response.legs.some((leg) =>
      leg.leg_id === legId && leg.options.some((option) => option.mode === mode && canSelectTransportOption(option)))));
    const transportPlan = buildConfirmedTransportPlan(
      storedPlan,
      response.alternative_id,
      response.itinerary_fingerprint,
      selections,
      new Date().toISOString(),
    );
    try {
      const savedTrip = await saveTripWorkspace({ ...trip, transportPlan, workspaceRevision }, { transportOnly: true });
      if (!isCurrent()) return;
      setStoredPlan(savedTrip.transportPlan);
      setWorkspaceRevision(savedTrip.workspaceRevision);
      if (onlyLegId) {
        const savedLeg = response.legs.find((leg) => leg.leg_id === onlyLegId);
        if (savedLeg && selections[onlyLegId]) {
          setDraft((current) => ({ ...current, [onlyLegId]: selections[onlyLegId] }));
          setEstimatedDraft((current) => {
            const choices = { ...current.choices };
            delete choices[transportLegKey(savedLeg)];
            return { ...current, choices };
          });
        }
      } else {
        setDraft(selections);
      }
      onTripUpdate?.({ ...latestTrip.current, transportPlan: savedTrip.transportPlan, workspaceRevision: savedTrip.workspaceRevision });
      setSaveMessage('Đã lưu lựa chọn phương tiện.');
      return true;
    } catch (cause) {
      if (!isCurrent()) return;
      setSaveError(cause instanceof Error ? cause.message : 'Chưa lưu được lựa chọn phương tiện.');
      return false;
    } finally {
      if (isCurrent()) {
        saveInFlight.current = false;
        setSaving(false);
      }
    }
  };

  return {
    workspaceLoaded: workspaceReady === scopeKey,
    readyToSave: workspaceReady === scopeKey && !disabled && !loading && !saving,
    response,
    comparisonLegs,
    estimates,
    selectDayMode,
    selectEstimatedLegMode,
    retryPreview,
    loading,
    error,
    guestLocked,
    setRetry,
    draft,
    saving,
    saveError,
    setSaveError,
    saveMessage,
    setSaveMessage,
    confirmed,
    staleSelection,
    canApply,
    applySelections,
  };
}

export type TransportWorkspaceState = ReturnType<typeof useTransportWorkspace>;

export function TransportWorkspaceProvider({ children, ...props }: Props & { children: ReactNode }) {
  const value = useTransportWorkspace(props);
  return <TransportContext.Provider value={value}>{children}</TransportContext.Provider>;
}

export default function TransportOptionsPanel({ disabled = false, legId }: Props & { legId?: string }) {
  const {
    comparisonLegs,
    estimates,
    readyToSave,
    response,
    selectDayMode,
    retryPreview,
    loading,
    error,
    guestLocked,
    draft,
    saving,
    saveError,
    saveMessage,
    staleSelection,
    canApply,
    applySelections,
  } = useTransportState();

  const [expandedDays, setExpandedDays] = useState<Record<number, boolean>>({});
  const legs = useMemo(
    () => comparisonLegs.filter((leg) => !legId || leg.leg_id === legId),
    [comparisonLegs, legId],
  );

  const groupedByDay = useMemo(() => {
    const map = new Map<number, TransportLeg[]>();
    for (const leg of legs) {
      const list = map.get(leg.day_number) ?? [];
      list.push(leg);
      map.set(leg.day_number, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [legs]);

  const toggleDay = (dayNumber: number) => {
    setExpandedDays((prev) => ({ ...prev, [dayNumber]: !prev[dayNumber] }));
  };

  return (
    <section
      className={legId ? 'mt-2 space-y-3' : 'space-y-3'}
      aria-label="Di chuyển giữa các điểm"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#1D1D1F]">Di chuyển theo ngày</h2>
          <p className="mt-0.5 text-xs text-[#6E6E73]" title="Đổi phương tiện không thay đổi thứ tự hay giờ tham quan.">
            Chọn phương tiện cho ngày hoặc từng chặng.
          </p>
        </div>
        {!guestLocked && (
          <button
            type="button"
            onClick={retryPreview}
            disabled={loading || saving}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-[#1D1D1F] ring-1 ring-black/[0.06] hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{loading ? 'Đang tải' : 'Làm mới'}</span>
          </button>
        )}
      </div>

      {loading && (
        <p role="status" aria-label="Đang tải chặng di chuyển" className="text-xs text-[#6E6E73]">
          Đang cập nhật tuyến đường…
        </p>
      )}

      {guestLocked && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-xs text-[#6E6E73] ring-1 ring-black/[0.04]">
          <span className="inline-flex items-center gap-1.5">
            <Info size={14} aria-hidden="true" />
            Đăng nhập để lưu phương tiện cho chuyến đi.
          </span>
          <a href="/login" className="font-semibold text-[#047857] hover:underline">
            Đăng nhập
          </a>
        </div>
      )}

      {error && (
        <p role="status" className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      {!legs.length ? (
        <p role="status" className="rounded-2xl bg-white p-4 text-xs text-[#6E6E73] ring-1 ring-black/[0.04]">
          Chưa có chặng đủ hai điểm để tính.
        </p>
      ) : (
        <div className="space-y-3">
          {groupedByDay.map(([dayNumber, dayLegs]) => {
            const isExpanded = Boolean(legId) || Boolean(expandedDays[dayNumber]);
            const dayModes = dayLegs.map((leg) => {
              const mode = estimates[transportLegKey(leg)] || draft[leg.leg_id] || leg.options[0]?.mode;
              return mode;
            });
            const uniformMode = dayModes.length > 0 && dayModes.every((m) => m === dayModes[0]) ? dayModes[0] : null;

            const availableModes: TransportMode[] = [];
            for (const leg of dayLegs) {
              for (const opt of leg.options) {
                if (canSelectTransportOption(opt) && !availableModes.includes(opt.mode)) {
                  availableModes.push(opt.mode);
                }
              }
            }

            let totalMeters = 0;
            let totalSeconds = 0;
            let totalCo2 = 0;
            let hasDist = false;
            let hasDur = false;
            let hasCo2 = false;
            let missingCo2 = 0;
            for (const leg of dayLegs) {
              const chosenMode = estimates[transportLegKey(leg)] || draft[leg.leg_id];
              const opt = leg.options.find((o) => o.mode === chosenMode) || leg.options[0];
              if (opt?.distance_meters !== null && opt?.distance_meters !== undefined && Number.isFinite(opt.distance_meters)) {
                totalMeters += opt.distance_meters;
                hasDist = true;
              }
              if (opt?.duration_seconds !== null && opt?.duration_seconds !== undefined && Number.isFinite(opt.duration_seconds)) {
                totalSeconds += opt.duration_seconds;
                hasDur = true;
              }
              if (opt?.estimated_co2e_kg !== null && opt?.estimated_co2e_kg !== undefined && opt.emissions_status !== 'UNAVAILABLE') {
                totalCo2 += opt.estimated_co2e_kg;
                hasCo2 = true;
              } else {
                missingCo2 += 1;
              }
            }

            return (
              <div
                key={dayNumber}
                className="rounded-2xl bg-white p-3.5 border border-black/[0.07] space-y-3"
              >
                {/* Day Header & Quick Metrics */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-[#1D1D1F]">Ngày {dayNumber}</h3>
                      <span className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-xs font-medium text-[#6E6E73]">
                        {dayLegs.length} chặng
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-[#6E6E73] tabular-nums">
                      <span><strong className="font-semibold text-[#1D1D1F]">{hasDist ? formatDistance(totalMeters) : '—'}</strong></span>
                      <span>·</span>
                      <span>{hasDur ? formatDuration(totalSeconds) : '—'}</span>
                      {hasCo2 && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-[#047857]">{totalCo2.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg CO₂e</span>
                        </>
                      )}
                      {missingCo2 > 0 && <span className="text-amber-800">· {missingCo2} chặng thiếu CO₂</span>}
                    </div>
                  </div>

                  {!legId && (
                    <button
                      type="button"
                      onClick={() => toggleDay(dayNumber)}
                      aria-expanded={isExpanded}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-[#F5F5F7] hover:bg-neutral-200/70 px-3 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer"
                    >
                      <span>{isExpanded ? 'Thu gọn' : 'Chi tiết chặng'}</span>
                      {isExpanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                    </button>
                  )}
                </div>

                {/* Day-wide Mode Selector */}
                {!legId && availableModes.length > 0 && (
                  <div
                    role="group"
                    aria-label={`Chọn phương tiện cho cả Ngày ${dayNumber}`}
                    className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
                  >
                    {availableModes.map((mode) => {
                      const active = uniformMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          disabled={saving}
                          onClick={() => selectDayMode(dayNumber, mode)}
                          className={`inline-flex min-h-8 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                            active
                              ? 'bg-emerald-50 text-emerald-950 ring-1.5 ring-emerald-700/45'
                              : 'bg-[#F7F7F9] text-neutral-700 hover:bg-neutral-100'
                          }`}
                        >
                          <ModeIcon mode={mode} size={13} />
                          <span className="truncate">{shortModeLabel(mode)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Expanded Per-Leg Details */}
                {isExpanded && (
                  <div className="space-y-3 border-t border-black/[0.06] pt-3">
                    {dayLegs.map((leg) => {
                      const chosenMode = estimates[transportLegKey(leg)] || draft[leg.leg_id];
                      const active = leg.options.find((option) => option.mode === chosenMode) || leg.options[0];
                      const serverLeg = response?.legs.find((entry) => entry.leg_id === leg.leg_id);
                      return (
                        <article
                          key={leg.leg_id}
                          className="space-y-2 border-b border-black/[0.05] pb-3 last:border-b-0 last:pb-0"
                          aria-label={`Chặng ngày ${leg.day_number}: ${leg.origin.name} đến ${leg.destination.name}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="min-w-0 text-xs font-semibold leading-snug text-[#1D1D1F]">
                              {leg.origin.name} → {leg.destination.name}
                            </h4>
                            <span className="shrink-0 rounded-full bg-[#F7F7F9] px-2 py-0.5 text-[10.5px] font-medium text-[#6E6E73]">
                              {leg.scope === 'INTERCITY' ? 'Liên tỉnh' : 'Nội thành'}
                            </span>
                          </div>

                          <div
                            role="group"
                            aria-label={`Phương tiện chặng ${leg.sequence}, ngày ${leg.day_number}`}
                            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
                          >
                            {leg.options.map((option) => {
                              const isSelected = (chosenMode || active?.mode) === option.mode;
                              const canSaveOption = serverLeg?.options.some((entry) => entry.mode === option.mode && canSelectTransportOption(entry));
                              return (
                                <button
                                  key={option.mode}
                                  type="button"
                                  aria-pressed={isSelected}
                                  disabled={guestLocked || !readyToSave || !canSaveOption}
                                  onClick={() => void applySelections(leg.leg_id, option.mode)}
                                  className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                                    isSelected
                                      ? 'bg-emerald-50 text-emerald-950 ring-1.5 ring-emerald-700/45'
                                      : 'bg-[#F7F7F9] text-[#6E6E73] hover:bg-neutral-100 hover:text-[#1D1D1F]'
                                  }`}
                                >
                                  <ModeIcon mode={option.mode} size={12} />
                                  <span className="truncate">{shortModeLabel(option.mode)}</span>
                                </button>
                              );
                            })}
                          </div>

                          {active && <RouteOptionMetrics option={active} />}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {staleSelection && (
        <p role="status" className="rounded-2xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          Lịch trình vừa thay đổi. Bấm lưu để cập nhật phương tiện mới.
        </p>
      )}

      {legs.length > 0 && !guestLocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F7F7F9] px-4 py-3 border border-black/[0.05]">
          <div className="min-w-0">
            {saveError ? (
              <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-rose-700">
                <X size={13} className="shrink-0" />
                <span>{saveError}</span>
              </p>
            ) : saveMessage ? (
              <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-[#047857]">
                <Check size={13} className="shrink-0" />
                <span>{saveMessage}</span>
              </p>
            ) : disabled ? (
              <p className="text-[11px] text-[#6E6E73]">Đang lưu lịch trình…</p>
            ) : (
              <p className="text-xs font-medium text-[#6E6E73]">
                {canApply ? 'Có thay đổi chưa lưu' : 'Đã lưu phương tiện'}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => void applySelections(legId)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#047857] hover:bg-[#065F46] px-4 text-xs font-semibold text-white transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? <RefreshCw size={13} className="animate-spin" aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}
            <span>{saving ? 'Đang lưu…' : 'Lưu phương tiện'}</span>
          </button>
        </div>
      )}
    </section>
  );
}
