import { TransportContext, useTransportState } from './transportContext';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Car, Bike, Bus, Footprints, Check, Info, RefreshCw, Train, X } from 'lucide-react';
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
import type { TripItinerary } from '@/services/itineraryService';
import type { UserTrip } from '@/pages/ExplorePage';
import InfoDisclosure from '@/components/ui/InfoDisclosure';
import { comparisonTransportLegs, reconcileEstimatedTransportChoices, transportLegKey } from './transportEstimates';

interface Props {
  trip: UserTrip;
  itinerary: TripItinerary;
  disabled?: boolean;
  onTripUpdate?: (updatedTrip: UserTrip) => void;
}

const modeLabel = transportModeLabel;

function formatDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return 'Chưa có quãng đường';
  return meters < 1000 ? String(Math.round(meters)) + ' m' : (meters / 1000).toFixed(1) + ' km';
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return 'Chưa có thời lượng';
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? String(minutes) + ' phút' : String(Math.floor(minutes / 60)) + ' giờ ' + String(minutes % 60) + ' phút';
}

function mileSourceLabel(status: TransportRouteOption['first_mile_route_status']): string {
  if (status === 'ROUTED') return 'Đường bộ';
  if (status === 'HEURISTIC') return 'ước tính tọa độ';
  return 'chưa định tuyến';
}

function qualityLabel(option: TransportRouteOption): string {
  if (option.mode === 'TRAIN' && option.train_departure_at) return 'Theo lịch tàu hỏa';
  if (option.route_status === 'ROUTED') return 'Tuyến đường bộ · chưa tính giao thông thực tế';
  if (option.route_status === 'HEURISTIC') return 'Ước tính từ tọa độ · chưa xác minh tuyến';
  return option.availability === 'USER_PROVIDED' ? 'Lịch trình bạn cung cấp' : 'Chưa có dữ liệu tuyến';
}

function RouteOptionCard({
  leg,
  option,
  selected,
  confirmed = false,
  legWarnings = [],
}: {
  leg: TransportLeg;
  option: TransportRouteOption;
  selected: boolean;
  confirmed?: boolean;
  legWarnings?: string[];
}) {
  const Icon = option.mode === 'TRAIN' ? Train : option.mode === 'MOTORCYCLE' ? Bike : option.mode === 'BUS' ? Bus : option.mode === 'WALKING' ? Footprints : Car;
  const fare = option.estimated_fare !== null
    && (option.fare_status === 'ESTIMATED' || option.fare_status === 'PARTIAL' || option.fare_status === 'USER_PROVIDED')
    ? new Intl.NumberFormat('vi-VN').format(option.estimated_fare)
      + ' ' + (option.fare_currency || '')
      + (option.fare_status === 'USER_PROVIDED' ? ' (bạn nhập)' : option.fare_status === 'PARTIAL' ? ' (ước tính)' : '')
    : null;
  const carbon = option.estimated_co2e_kg !== null && option.emissions_status !== 'UNAVAILABLE'
    ? String(option.estimated_co2e_kg) + ' ' + (option.emissions_unit || 'kg CO₂e')
    : null;
  const allWarnings = [...option.warnings, ...legWarnings];

  return (
    <div className="rounded-2xl bg-[#F5F5F7]/75 p-3 ring-1 ring-black/[0.04]">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-semibold text-sm text-[#1D1D1F]">
            <Icon size={15} aria-hidden="true" className="shrink-0 text-[#047857]" />
            <span className="truncate">{modeLabel(option.mode)}</span>
            <span className="text-[11px] font-medium text-[#047857]">· {confirmed ? 'Đã lưu' : selected ? 'Đang chọn' : 'Tham khảo'}</span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#6E6E73] truncate">{qualityLabel(option)}</p>
        </div>
        {(allWarnings.length > 0 || option.provider) && (
          <InfoDisclosure label={`Lưu ý ước tính ${modeLabel(option.mode)} chặng ${leg.sequence}`}>
            <span className="block">Nguồn: {option.provider} · {option.data_source}</span>
            {allWarnings.map((warning, index) => <span className="mt-1.5 block" key={index}>{warning}</span>)}
          </InfoDisclosure>
        )}
      </div>
      {option.mode === 'TRAIN' && option.train_departure_at && option.train_arrival_at && (
        <p className="mt-2 text-xs text-[#6E6E73]">{option.train_service_name || 'Chuyến tàu'} · {option.train_departure_at} → {option.train_arrival_at}</p>
      )}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-black/[0.04]">
          <span className="block text-[11px] font-medium text-[#86868B]">Quãng đường</span>
          <strong className="mt-0.5 block text-xs font-semibold text-[#1D1D1F] tabular-nums">{formatDistance(option.distance_meters)}</strong>
        </div>
        <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-black/[0.04]">
          <span className="block text-[11px] font-medium text-[#86868B]">{option.mode === 'TRAIN' ? 'Tổng thời gian' : 'Thời gian'}</span>
          <strong className="mt-0.5 block text-xs font-semibold text-[#1D1D1F] tabular-nums">{formatDuration(option.duration_seconds)}</strong>
        </div>
        {option.mode === 'TRAIN' && <>
          <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-black/[0.04]">
            <span className="block text-[11px] font-medium text-[#86868B]">Ra ga ({mileSourceLabel(option.first_mile_route_status)})</span>
            <strong className="mt-0.5 block text-xs font-semibold text-[#1D1D1F] tabular-nums">{formatDistance(option.first_mile_distance_meters)}</strong>
          </div>
          <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-black/[0.04]">
            <span className="block text-[11px] font-medium text-[#86868B]">Từ ga ({mileSourceLabel(option.last_mile_route_status)})</span>
            <strong className="mt-0.5 block text-xs font-semibold text-[#1D1D1F] tabular-nums">{formatDistance(option.last_mile_distance_meters)}</strong>
          </div>
        </>}
        {fare && (
          <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-black/[0.04]">
            <span className="block text-[11px] font-medium text-[#86868B]">Giá tham khảo</span>
            <strong className="mt-0.5 block text-xs font-semibold text-[#1D1D1F] tabular-nums">{fare}</strong>
          </div>
        )}
        {carbon && (
          <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-black/[0.04]">
            <span className="block text-[11px] font-medium text-[#86868B]">Phát thải CO₂e</span>
            <strong className="mt-0.5 block text-xs font-semibold text-[#047857] tabular-nums">{carbon}</strong>
          </div>
        )}
      </div>
    </div>
  );
}

function sameSelections(left: Record<string, TransportMode>, right: Record<string, TransportMode>) {
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  return keys.every((key) => left[key] === right[key]);
}

function useTransportWorkspace({ trip, itinerary, disabled = false, onTripUpdate }: Props) {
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
      // PostgreSQL/parent owns trip metadata; hydrate only the workspace's transport fields.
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
  useEffect(() => {
    if (!response) return;
    const reconciled = reconcileEstimatedTransportChoices(response, estimateChoicesRef.current, confirmed);
    setDraft(reconciled.selections);
    setEstimatedDraft({ scope: estimateScope, choices: reconciled.remaining });
  }, [confirmed, response, estimateScope]);

  const selectForComparison = (leg: TransportLeg, option: TransportRouteOption) => {
    if (!canSelectTransportOption(option) || saving) return;
    const key = transportLegKey(leg);
    const canonical = response?.legs.find(item => item.leg_id === leg.leg_id)?.options
      .some(item => item.mode === option.mode && canSelectTransportOption(item));
    const choices = { ...estimates };
    if (canonical) { delete choices[key]; setDraft(current => ({ ...current, [leg.leg_id]: option.mode })); }
    else choices[key] = option.mode;
    setEstimatedDraft({ scope: estimateScope, choices });
    setSaveError(''); setSaveMessage('');
  };
  const retryPreview = () => {
    const choices = { ...estimates };
    comparisonLegs.forEach(leg => { if (draft[leg.leg_id]) choices[transportLegKey(leg)] = draft[leg.leg_id]; });
    setEstimatedDraft({ scope: estimateScope, choices });
    setRetry(value => value + 1);
  };

  const staleSelection = Boolean(response && workspaceReady === scopeKey && storedPlan?.confirmedAlternatives.some((item) =>
    item.alternativeId === response.alternative_id && item.itineraryFingerprint !== response.itinerary_fingerprint,
  ));
  const pending = !sameSelections(draft, confirmed);
  const canApply = Boolean(response && workspaceReady === scopeKey && pending && !Object.keys(estimates).length && !disabled && !loading && !saving);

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
      onTripUpdate?.({ ...latestTrip.current, transportPlan: savedTrip.transportPlan, workspaceRevision: savedTrip.workspaceRevision });
      setSaveMessage('Đã lưu lựa chọn phương tiện cho lịch trình hiện tại.');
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

  return { workspaceLoaded: workspaceReady === scopeKey, readyToSave: workspaceReady === scopeKey && !disabled && !loading && !saving, response, comparisonLegs, estimates, selectForComparison, retryPreview, loading, error, guestLocked, setRetry, draft, setDraft, saving, saveError, setSaveError, saveMessage, setSaveMessage, confirmed, staleSelection, canApply, applySelections };
}
export type TransportWorkspaceState = ReturnType<typeof useTransportWorkspace>;
export function TransportWorkspaceProvider({ children, ...props }: Props & { children: ReactNode }) {
  const value = useTransportWorkspace(props);
  return <TransportContext.Provider value={value}>{children}</TransportContext.Provider>;
}
export default function TransportOptionsPanel({ disabled = false, legId }: Props & { legId?: string }) {
  const { response, comparisonLegs, estimates, selectForComparison, retryPreview, loading, error, guestLocked, draft, confirmed, saving, saveError, saveMessage, staleSelection, canApply, applySelections } = useTransportState();
  const legs = comparisonLegs.filter(leg => !legId || leg.leg_id === legId);
  return <section className={legId ? 'mt-2 space-y-3' : 'my-4 space-y-3 rounded-[18px] bg-[#F5F5F7] p-3 sm:p-4'} aria-label="Di chuyển giữa các điểm">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-neutral-950">Di chuyển giữa các điểm</h2>
        <p className="mt-1 text-xs text-neutral-600">So sánh từng chặng, rồi xác nhận để lưu; không thay đổi thứ tự hay giờ tham quan.</p>
      </div>
      {!guestLocked && <button type="button" onClick={retryPreview} disabled={loading || saving}
        className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-[#1D1D1F] ring-1 ring-black/[0.06] hover:bg-neutral-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-50">
        <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />{loading ? 'Đang tải' : error ? 'Thử lại' : 'Làm mới'}
      </button>}
    </div>
    {loading && <p role="status" aria-label="Đang tải chặng di chuyển" className="text-xs text-neutral-600">Đang tải tuyến. Có thể so sánh bằng ước tính tọa độ trước.</p>}
    {guestLocked && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 text-xs text-neutral-600">
      <span className="inline-flex items-center gap-1.5"><Info size={14} aria-hidden="true" />Ước tính tọa độ để so sánh. Đăng nhập để tải tuyến và lưu lựa chọn.</span>
      <a href="/login" className="rounded-full px-3 py-2 font-semibold text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">Đăng nhập</a>
    </div>}
    {error && <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900"><AlertCircle size={15} className="shrink-0" aria-hidden="true" />{error} Đang hiển thị ước tính tọa độ.</p>}
    {!legs.length ? <p role="status" className="rounded-[18px] bg-white p-4 text-sm text-neutral-600">Chưa có chặng đủ hai điểm để tính. Hãy thêm POI có vị trí hoặc chọn nơi lưu trú có tọa độ.</p> : legs.map(leg => {
      const chosenMode = estimates[transportLegKey(leg)] || draft[leg.leg_id];
      const active = leg.options.find(option => option.mode === chosenMode) || leg.options[0];
      return <article key={leg.leg_id} className="space-y-3 rounded-[20px] bg-white p-4 ring-1 ring-black/[0.05] shadow-[0_1px_2px_rgba(0,0,0,0.03)]" aria-label={`Chặng ngày ${leg.day_number}: ${leg.origin.name} đến ${leg.destination.name}`}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 text-sm font-semibold leading-snug text-[#1D1D1F]">Ngày {leg.day_number} · {leg.origin.name} → {leg.destination.name}</h3>
          <span className="shrink-0 rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73]">{leg.scope === 'INTERCITY' ? 'Liên tỉnh' : leg.scope === 'INTRACITY' ? 'Nội thành' : 'Chưa rõ phạm vi'}</span>
        </div>
        <div role="group" aria-label={`Phương tiện chặng ${leg.sequence}, ngày ${leg.day_number}`} className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-[#F5F5F7] p-1">
          {leg.options.map(option => {
            const Icon = option.mode === 'TRAIN' ? Train : option.mode === 'MOTORCYCLE' ? Bike : option.mode === 'BUS' ? Bus : option.mode === 'WALKING' ? Footprints : Car;
            return <button key={option.mode} type="button" aria-pressed={chosenMode === option.mode} disabled={saving || !canSelectTransportOption(option)}
              onClick={() => selectForComparison(leg, option)} title={canSelectTransportOption(option) ? modeLabel(option.mode) : option.mode === 'TRAIN' ? 'Cần lịch tàu và dữ liệu ga' : 'Cần tọa độ hai điểm'}
              className={`inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-40 ${chosenMode === option.mode ? 'bg-white text-[#1D1D1F] shadow-xs' : 'text-[#6E6E73] hover:bg-white/70'}`}>
              <Icon size={13} aria-hidden="true" /><span className="truncate">{option.mode === 'PRIVATE_CAR' ? 'Ô tô' : modeLabel(option.mode)}</span>
            </button>;
          })}
        </div>
        {active && <RouteOptionCard leg={leg} option={active} selected={Boolean(chosenMode)} confirmed={Boolean(response && confirmed[leg.leg_id] === active.mode && !estimates[transportLegKey(leg)])} legWarnings={leg.warnings} />}
      </article>;
    })}
    {staleSelection && <p role="status" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Lịch trình hoặc nơi lưu trú đã đổi. Hãy xem lại trước khi xác nhận.</p>}
    {legs.length > 0 && <div className="rounded-[18px] bg-white p-3.5 ring-1 ring-black/[0.045]">
      <p className="text-sm font-semibold text-neutral-950">Xác nhận phương tiện</p>
      <p className="mt-1 text-xs text-neutral-600">{Object.keys(estimates).length ? `Có ${Object.keys(estimates).length} lựa chọn tạm từ tọa độ. Tải lại tuyến để kiểm tra trước khi lưu.` : Object.keys(draft).length ? `Đã chọn ${Object.keys(draft).length} chặng. Chỉ lưu phương tiện cho lịch hiện tại.` : 'Chọn phương tiện cho các chặng ở trên.'}</p>
      <button type="button" disabled={!canApply} onClick={() => void applySelections(legId)}
        className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">
        {saving ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}{saving ? 'Đang lưu…' : 'Xác nhận & lưu phương tiện'}
      </button>
      {saveError && <p role="alert" className="mt-2 flex items-start gap-2 text-xs text-red-800"><X size={14} className="shrink-0" />{saveError}</p>}
      {saveMessage && <p role="status" className="mt-2 text-xs text-emerald-800">{saveMessage}</p>}
      {disabled && <p className="mt-2 text-xs text-neutral-600">Hoàn tất lưu lịch trình trước khi xác nhận phương tiện.</p>}
    </div>}
    {!legId && response && (response.uncomputed_endpoints.length > 0 || response.limitations.length > 0) && <div className="flex items-center gap-2 text-xs text-neutral-600">
      <span>{response.uncomputed_endpoints.length + response.limitations.length} dữ liệu cần kiểm tra</span>
      <InfoDisclosure label="Giới hạn dữ liệu di chuyển" align="left"><ul className="space-y-2">
        {response.uncomputed_endpoints.map((endpoint, index) => <li key={`endpoint-${index}`}>Ngày {endpoint.day_number}: {endpoint.endpoint === 'FIRST_MILE' ? 'chặng đến điểm đầu' : 'chặng rời điểm cuối'} — {endpoint.reason}</li>)}
        {response.limitations.map((limitation, index) => <li key={`limit-${index}`}>{limitation}</li>)}
      </ul></InfoDisclosure>
    </div>}
  </section>;
}
