/* eslint-disable react-refresh/only-export-components -- Static AST tests inspect useTransportWorkspace inside this module. */
import { TransportContext, useTransportState } from './transportContext';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Car, Check, Info, RefreshCw, Train, X } from 'lucide-react';
import type { ApiError } from '@/lib/api';
import { loadTripWorkspace, saveTripWorkspace, tokenNow } from '@/services/tripWorkspace';
import {
  buildConfirmedTransportPlan,
  buildTransportPreviewRequest,
  canSelectTransportOption,
  currentTransportSelections,
  previewTransport,
  type TransportLeg,
  type TransportMode,
  type TransportPreviewResponse,
  type TransportRouteOption,
  type TripTransportPlan,
} from '@/services/transport';
import type { TripItinerary } from '@/services/itineraryService';
import type { UserTrip } from '@/pages/ExplorePage';

interface Props {
  trip: UserTrip;
  itinerary: TripItinerary;
  disabled?: boolean;
  onTripUpdate?: (updatedTrip: UserTrip) => void;
}

const modeLabel = (mode: TransportMode) =>
  mode === 'PRIVATE_CAR' ? 'Ô tô liên tỉnh' : mode === 'TRAIN' ? 'Tàu hỏa' : 'Ô tô';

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
  if (option.route_status === 'HEURISTIC') return 'Ước tính khoảng cách đường chim bay';
  return option.availability === 'USER_PROVIDED' ? 'Lịch trình bạn cung cấp' : 'Chưa có dữ liệu tuyến';
}

function RouteOptionCard({
  leg,
  option,
  selected,
  onSelect,
}: {
  leg: TransportLeg;
  option: TransportRouteOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const selectable = canSelectTransportOption(option);
  const Icon = option.mode === 'TRAIN' ? Train : Car;
  const fare = option.estimated_fare !== null
    && (option.fare_status === 'ESTIMATED' || option.fare_status === 'PARTIAL' || option.fare_status === 'USER_PROVIDED')
    ? new Intl.NumberFormat('vi-VN').format(option.estimated_fare)
      + ' ' + (option.fare_currency || '')
      + (option.fare_status === 'USER_PROVIDED' ? ' (bạn nhập)' : option.fare_status === 'PARTIAL' ? ' (ước tính)' : '')
    : 'Chưa có dữ liệu';
  const carbon = option.estimated_co2e_kg !== null && option.emissions_status !== 'UNAVAILABLE'
    ? String(option.estimated_co2e_kg) + ' ' + (option.emissions_unit || 'kg CO₂e')
    : 'Chưa có dữ liệu';

  return (
    <div className={['rounded-xl border p-3', selected ? 'border-emerald-700 bg-emerald-50/50' : 'border-neutral-200 bg-white'].join(' ')}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-semibold text-sm text-neutral-900">
            <Icon size={16} aria-hidden="true" className="shrink-0 text-emerald-800" />
            <span className="truncate">{modeLabel(option.mode)}</span>
            {selected && <span className="text-xs font-semibold text-emerald-800">· Đã chọn</span>}
          </div>
          <p className="mt-0.5 text-xs text-neutral-500 truncate">{qualityLabel(option)}</p>
        </div>
        <button
          type="button"
          disabled={!selectable}
          aria-pressed={selected}
          onClick={onSelect}
          className={`shrink-0 min-h-9 rounded-full border px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500 ${
            selected
              ? 'border-emerald-800 bg-emerald-800 text-white hover:bg-emerald-900'
              : 'border-neutral-300 bg-white text-neutral-900 hover:border-neutral-950 hover:bg-neutral-50'
          }`}
        >
          {selectable ? (selected ? 'Đang chọn' : 'Chọn') : 'Chưa khả dụng'}
        </button>
      </div>
      {option.mode === 'TRAIN' && option.train_departure_at && option.train_arrival_at && (
        <p className="mt-2 text-xs text-neutral-700">{option.train_service_name || 'Chuyến tàu'} · {option.train_departure_at} → {option.train_arrival_at}</p>
      )}
      <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-neutral-700">
        <p>Quãng đường: <strong className="font-semibold text-neutral-950">{formatDistance(option.distance_meters)}</strong></p>
        <p>{option.mode === 'TRAIN' ? 'Tổng: ' : 'Thời gian: '}<strong className="font-semibold text-neutral-950">{formatDuration(option.duration_seconds)}</strong></p>
        {option.mode === 'TRAIN' && <>
          <p>Ra ga ({mileSourceLabel(option.first_mile_route_status)}): {formatDistance(option.first_mile_distance_meters)}</p>
          <p>Từ ga ({mileSourceLabel(option.last_mile_route_status)}): {formatDistance(option.last_mile_distance_meters)}</p>
        </>}
        <p>Giá: <span className="font-medium text-neutral-900">{fare}</span></p>
        <p>CO₂e: <span className="font-medium text-neutral-900">{carbon}</span></p>
      </div>
      <details className="mt-2 text-xs text-neutral-500">
        <summary className="cursor-pointer font-medium text-neutral-600 hover:text-neutral-900">
          Lưu ý ước tính{option.warnings.length > 0 ? ` (${option.warnings.length})` : ''}
        </summary>
        <div className="mt-1.5 space-y-1 border-t border-neutral-100 pt-1.5 text-xs text-neutral-600">
          <p>Nguồn: {option.provider} · {option.data_source}</p>
          {option.warnings.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-neutral-600">
              {option.warnings.map((warning, index) => <li key={leg.leg_id + '-option-' + index}>{warning}</li>)}
            </ul>
          )}
        </div>
      </details>
    </div>
  );
}

function sameSelections(left: Record<string, TransportMode>, right: Record<string, TransportMode>) {
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  return keys.every((key) => left[key] === right[key]);
}

export function useTransportWorkspace({ trip, itinerary, disabled = false, onTripUpdate }: Props) {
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
    if (response) setDraft(confirmed);
  }, [response?.itinerary_fingerprint, confirmed, response]);

  const staleSelection = Boolean(response && workspaceReady === scopeKey && storedPlan?.confirmedAlternatives.some((item) =>
    item.alternativeId === response.alternative_id && item.itineraryFingerprint !== response.itinerary_fingerprint,
  ));
  const pending = !sameSelections(draft, confirmed);
  const canApply = Boolean(response && workspaceReady === scopeKey && pending && !disabled && !loading && !saving);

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

  return { readyToSave: workspaceReady === scopeKey && !disabled && !loading && !saving, response, loading, error, guestLocked, setRetry, draft, setDraft, saving, saveError, setSaveError, saveMessage, setSaveMessage, confirmed, staleSelection, canApply, applySelections };
}
export type TransportWorkspaceState = ReturnType<typeof useTransportWorkspace>;
export function TransportWorkspaceProvider({ children, ...props }: Props & { children: ReactNode }) {
  const value = useTransportWorkspace(props);
  return <TransportContext.Provider value={value}>{children}</TransportContext.Provider>;
}
export default function TransportOptionsPanel({ disabled = false, legId }: Props & { legId?: string }) {
  const { response, loading, error, guestLocked, setRetry, draft, setDraft, saving, saveError, setSaveError, saveMessage, setSaveMessage, staleSelection, canApply, applySelections } = useTransportState();
  return (
    <section className={legId ? "mt-2 space-y-2" : "my-5 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5"} aria-label="Di chuyển giữa các điểm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2  className="text-lg font-semibold text-neutral-950">Di chuyển giữa các điểm</h2>
          <p className="mt-1 text-sm text-neutral-600">Chọn phương tiện cho từng chặng, sau đó bấm xác nhận để lưu.</p>
        </div>
        {!guestLocked && (
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            disabled={loading || saving}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-neutral-300 px-3 text-sm font-semibold text-neutral-900 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
          >
            <RefreshCw size={15} aria-hidden="true" /> Thử lại
          </button>
        )}
      </div>

      {disabled && <p className="mt-3 rounded-lg bg-neutral-100 p-3 text-sm text-neutral-800">Đang lưu itinerary; bạn có thể xác nhận phương tiện sau khi lịch trình được lưu.</p>}
      {loading && <div className="mt-4 space-y-3" aria-live="polite" aria-label="Đang tải chặng di chuyển"><div className="h-5 w-56 animate-pulse rounded bg-neutral-200" /><div className="h-28 animate-pulse rounded-xl bg-neutral-100" /></div>}
      {!loading && guestLocked && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-sm text-neutral-800" role="status">
          <p className="flex items-start gap-2">
            <Info size={17} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>Đăng nhập để xem ước tính phương tiện theo chặng (ô tô, ô tô liên tỉnh, tàu hỏa) và lưu lựa chọn cho lịch trình.</span>
          </p>
          <a
            href="/login"
            className="inline-flex min-h-10 items-center rounded-full bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            Đăng nhập
          </a>
        </div>
      )}
      {!loading && error && <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert"><AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />{error}</div>}

      {!loading && !error && response && (
        <>
          {response.legs.length === 0 ? (
            <div className="mt-4 rounded-xl bg-neutral-50 p-4 text-sm text-neutral-800" role="status">Chưa có chặng đủ hai điểm để tính. Hãy thêm POI có vị trí hoặc chọn nơi lưu trú có tọa độ.</div>
          ) : (
            <div className="mt-4 space-y-4">
              {response.legs.filter((leg) => !legId || leg.leg_id === legId).map((leg) => (
                <details open={Boolean(legId)} key={leg.leg_id} className="rounded-xl border border-neutral-200 p-3">
                  <summary className="mb-3 cursor-pointer flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-neutral-950">
                    <span>Ngày {leg.day_number}</span><span aria-hidden="true">·</span>
                    <span className="break-words">{leg.origin.name} → {leg.destination.name}</span>
                    <span className="rounded-full bg-neutral-100 px-2 py-1 text-xs font-medium text-neutral-700">{leg.scope === 'INTERCITY' ? 'Liên tỉnh' : leg.scope === 'INTRACITY' ? 'Nội thành' : 'Chưa rõ phạm vi'}</span>
                  </summary>
                  {leg.options.length ? (
                    <div className="space-y-3">
                      {leg.options.map((option) => (
                        <RouteOptionCard
                          key={leg.leg_id + '-' + option.mode + '-' + (option.train_service_name || '')}
                          leg={leg}
                          option={option}
                          selected={draft[leg.leg_id] === option.mode}
                          onSelect={() => {
                            setDraft((current) => ({ ...current, [leg.leg_id]: option.mode }));
                            setSaveError('');
                            setSaveMessage('');
                          }}
                        />
                      ))}
                    </div>
                  ) : <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-950">Chưa thể định tuyến chặng này. Kiểm tra tọa độ của hai điểm.</p>}
                  {(() => {
                    const optionWarningSet = new Set(leg.options.flatMap((opt) => opt.warnings));
                    const uniqueLegWarnings = leg.warnings.filter((w) => !optionWarningSet.has(w));
                    return uniqueLegWarnings.map((warning, index) => (
                      <p key={leg.leg_id + '-warning-' + index} className="mt-2 text-xs text-neutral-600">{warning}</p>
                    ));
                  })()}
                </details>
              ))}
            </div>
          )}

          {staleSelection && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950" role="status">Lịch trình hoặc nơi lưu trú đã đổi. Hãy xem lại trước khi xác nhận.</p>}
          <div className="mt-4 rounded-2xl bg-[#F5F5F7] p-3.5">
            <p className="text-sm font-semibold text-[#1D1D1F]">Xác nhận phương tiện</p>
            <p className="mt-1 text-xs text-[#6E6E73]">{Object.keys(draft).length ? `Đã chọn ${Object.keys(draft).length} chặng. Chỉ lưu lựa chọn phương tiện, không thay đổi thứ tự hay giờ tham quan.` : 'Chọn phương tiện cho các chặng ở trên để lưu vào chuyến đi.'}</p>
            <button
              type="button"
              disabled={!canApply}
              onClick={() => void applySelections(legId)}
              className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-neutral-400"
            >
              {saving ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
              {saving ? 'Đang lưu…' : 'Xác nhận & lưu phương tiện'}
            </button>
            {saveError && <p className="mt-2 flex items-start gap-2 text-xs text-red-800" role="alert"><X size={14} className="mt-0.5 shrink-0" />{saveError}</p>}
            {saveMessage && <p className="mt-2 text-xs text-emerald-800" role="status">{saveMessage}</p>}
            {disabled && <p className="mt-2 text-xs text-neutral-600">Hoàn tất lưu lịch trình trước khi xác nhận phương tiện.</p>}
          </div>
          {!legId && (response.uncomputed_endpoints.length > 0 || response.limitations.length > 0) && (
            <details className="mt-3 text-xs text-[#6E6E73]">
              <summary className="cursor-pointer font-medium text-[#6E6E73] hover:text-[#1D1D1F]">
                {response.uncomputed_endpoints.length + response.limitations.length} chặng hoặc dữ liệu chưa thể tính chính xác · Xem chi tiết
              </summary>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#6E6E73]">
                <li className="font-semibold list-none">Tọa độ nơi lưu trú / điểm đầu cuối</li>{response.uncomputed_endpoints.map((endpoint, index) => (
                  <li key={endpoint.day_number + '-' + endpoint.endpoint + '-' + index}>
                    Ngày {endpoint.day_number}: chưa tính {endpoint.endpoint === 'FIRST_MILE' ? 'chặng đến điểm đầu' : 'chặng rời điểm cuối'}{endpoint.city ? ' tại ' + endpoint.city : ''} — {endpoint.reason}
                  </li>
                ))}
                <li className="font-semibold list-none">Giới hạn tuyến, giá vé và phát thải</li>{response.limitations.map((limitation, index) => <li key={'limit-' + index}>{limitation}</li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
