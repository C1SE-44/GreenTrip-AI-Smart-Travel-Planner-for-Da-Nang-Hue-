import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bike, Bus, Car, Footprints, Navigation, TrainFront } from 'lucide-react';
import type { RouteTransportMode } from '@/services/itineraryService';
import { canSelectTransportOption, resolveTransportLeg, transportModeLabel, type TransportMode } from '@/services/transport';
import { transportLegKey } from './transportEstimates';
import { useTransportState } from './transportContext';

const modeLabel = transportModeLabel;

function ModeGlyph({ mode, defaultMode }: { mode?: TransportMode; defaultMode: RouteTransportMode }) {
  const cls = 'shrink-0 text-current';
  if (mode === 'MOTORCYCLE') return <Bike size={12} className={cls} aria-hidden="true" />;
  if (mode === 'BUS') return <Bus size={12} className={cls} aria-hidden="true" />;
  if (mode === 'WALKING') return <Footprints size={12} className={cls} aria-hidden="true" />;
  if (mode === 'TRAIN') return <TrainFront size={12} className={cls} aria-hidden="true" />;
  if (mode === 'CAR' || mode === 'PRIVATE_CAR' || defaultMode === 'driving') return <Car size={12} className={cls} aria-hidden="true" />;
  if (defaultMode === 'walking') return <Footprints size={12} className={cls} aria-hidden="true" />;
  if (defaultMode === 'transit') return <Bus size={12} className={cls} aria-hidden="true" />;
  return <Bike size={12} className={cls} aria-hidden="true" />;
}
export default function TransportSegmentRow({ day, originId, destinationId, originName, destinationName, distanceKm, defaultMode, onViewOnMap, onLogin, isFocusedOnMap = false }: {
  day: number; originId: string; destinationId: string; originName: string; destinationName: string;
  distanceKm: number | null; defaultMode: RouteTransportMode;
  onViewOnMap?: () => void; isFocusedOnMap?: boolean;
  onLogin?: () => void;
}) {
  const state = useTransportState();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<TransportMode | undefined>();
  const [position, setPosition] = useState({ left: 12, top: 80 });
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const { leg: directResponseLeg, option } = resolveTransportLeg(state.response, state.confirmed, day, originId, destinationId);
  const matchesPoint = (pt: { point_type: string; point_id: string; poi_id?: string | null }, id: string) =>
    pt.point_type === 'POI' && (pt.point_id === id || pt.poi_id === id);
  const responseLeg =
    directResponseLeg ||
    state.response?.legs.find(
      (item) =>
        item.day_number === day &&
        matchesPoint(item.origin, originId) &&
        matchesPoint(item.destination, destinationId),
    );
  const fallbackLeg = state.comparisonLegs?.find(
    (item) =>
      item.day_number === day &&
      matchesPoint(item.origin, originId) &&
      matchesPoint(item.destination, destinationId),
  );
  const responseHasSelectable = Boolean(responseLeg?.options.some((item) => canSelectTransportOption(item)));
  const leg = responseHasSelectable ? responseLeg : (fallbackLeg || responseLeg);
  const legKey = leg ? transportLegKey(leg) : '';
  const workspaceMode = (leg ? state.draft[leg.leg_id] : undefined) || (legKey ? state.estimates[legKey] : undefined);
  const activeOption =
    (workspaceMode ? leg?.options.find((item) => item.mode === workspaceMode && canSelectTransportOption(item)) : undefined) ||
    option ||
    (workspaceMode ? leg?.options.find((item) => item.mode === workspaceMode) : undefined);
  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); };
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = trigger.current?.getBoundingClientRect();
      if (!anchor) return;
      const height = dialog.current?.offsetHeight || 320;
      setPosition({ left: Math.max(12, Math.min(anchor.left, window.innerWidth - 372)), top: Math.max(12, Math.min(anchor.bottom + 8, window.innerHeight - height - 12)) });
    };
    place();
    let rafId = 0;
    const schedulePlace = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        place();
      });
    };
    const observer = new ResizeObserver(place);
    if (dialog.current) observer.observe(dialog.current);
    window.addEventListener('resize', schedulePlace);
    window.addEventListener('scroll', schedulePlace, { capture: true, passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', schedulePlace);
      window.removeEventListener('scroll', schedulePlace, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [open]);
  const activeOptionMode = activeOption?.mode;
  const resolvedMode = activeOptionMode || workspaceMode;
  const modeText = resolvedMode ? modeLabel(resolvedMode) : defaultMode === 'driving' ? 'Ô tô' : defaultMode === 'motorcycle' ? 'Xe máy' : defaultMode === 'walking' ? 'Đi bộ' : 'Xe buýt';
  const km = activeOption?.distance_meters != null ? activeOption.distance_meters / 1000 : distanceKm;
  const preview = leg?.options.find((item) => item.mode === choice);
  const dirty = Boolean(choice && choice !== (resolvedMode || option?.mode));
  const revealActions = open || isFocusedOnMap;
  return <div className="planner-travel-connector group/leg ml-4 border-l border-black/[0.09] pl-3.5 py-1 text-xs text-[#6E6E73]" onClick={(event) => event.stopPropagation()}>
    <div className="inline-flex items-center gap-2 min-w-0 max-w-full py-0.5">
      <button
        ref={trigger}
        type="button"
        className="planner-leg-trigger inline-flex items-center gap-1.5 min-h-6 px-0 text-[#6E6E73] hover:text-[#1D1D1F] group-hover/leg:text-[#1D1D1F] group-hover/leg:underline underline-offset-2 decoration-neutral-400 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-sm tabular-nums"
        title={option ? `${modeText} · Bấm để đổi phương tiện` : `${modeText} · Bấm để chọn phương tiện`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Thay đổi phương tiện chặng ${day} ${originId}`}
        onClick={() => { setChoice(resolvedMode || option?.mode); state.setSaveError(''); setOpen(true); }}
      >
        <ModeGlyph mode={resolvedMode} defaultMode={defaultMode} />
        {km != null ? <span>{`${km.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`}</span> : null}
        <span className={`font-medium text-[#1D1D1F] transition-opacity duration-150 ${
          revealActions ? 'opacity-100' : 'lg:opacity-0 lg:group-hover/leg:opacity-100 focus-visible:opacity-100'
        }`}>
          Thay đổi
        </span>
      </button>
      {onViewOnMap && (
        <button
          type="button"
          onClick={() => onViewOnMap()}
          aria-label={`Xem chặng ${originName} đến ${destinationName} trên bản đồ`}
          aria-pressed={isFocusedOnMap}
          className={`inline-flex items-center gap-1 min-h-6 px-1.5 rounded-sm font-medium transition-[opacity,color] duration-150 cursor-pointer hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
            isFocusedOnMap
              ? 'opacity-100 text-[#047857]'
              : revealActions
                ? 'opacity-100 text-[#6E6E73] hover:text-[#1D1D1F]'
                : 'lg:opacity-0 lg:group-hover/leg:opacity-100 text-[#6E6E73] hover:text-[#1D1D1F] focus-visible:opacity-100'
          }`}
          title="Xem chặng di chuyển này trên bản đồ"
        >
          <Navigation size={11} aria-hidden="true" />
          <span>Xem tuyến</span>
        </button>
      )}
    </div>
    {open && createPortal(<div className="planner-leg-overlay" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => { if (event.target === event.currentTarget && !state.saving) close(); }}>
      <div ref={dialog} className="planner-leg-editor" role="dialog" aria-modal="true" aria-label="Phương tiện cho chặng này" style={{ left: position.left, top: position.top }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !state.saving) { event.stopPropagation(); close(); }
          if (event.key === 'Tab') {
            const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),summary')];
            const first = items[0], last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }
        }}>
        <p className="text-xs text-neutral-600 leading-5 break-words">{originName} → {destinationName}</p>
        <h2 className="mt-1 text-base font-semibold text-neutral-950">Phương tiện cho chặng này</h2>
        <div className="planner-leg-editor-body">
          {state.guestLocked ? <p className="text-sm text-neutral-700">Đăng nhập để chọn và lưu phương tiện theo chặng. {onLogin && <button type="button" className="ml-1 min-h-10 underline text-emerald-800" onClick={() => { close(); onLogin(); }}>Đăng nhập</button>}</p> : (state.loading && !leg) ? <p role="status">Đang khôi phục lựa chọn phương tiện…</p> : (state.error && !leg) ? <p role="alert">{state.error}<button className="min-h-10 px-2 underline" onClick={() => state.setRetry((n) => n + 1)}>Thử lại</button></p> : !leg ? <p role="status">Chưa có dữ liệu cho chặng này. <button className="min-h-10 underline" onClick={() => state.setRetry((n) => n + 1)}>Thử lại</button></p> : <div className="grid grid-cols-2 gap-2 py-3" role="group" aria-label="Chọn phương tiện">{(['CAR', 'MOTORCYCLE', 'BUS', 'WALKING', ...leg.options.filter(item => item.mode === 'TRAIN' || item.mode === 'PRIVATE_CAR').map(item => item.mode)] as TransportMode[]).map(mode => { const item = leg.options.find(item => item.mode === mode); const available = item && canSelectTransportOption(item); return <button key={mode} type="button" aria-pressed={choice === mode} disabled={!available || state.saving} onClick={() => setChoice(mode)} className={'flex min-h-11 items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-40 ' + (choice === mode ? 'bg-emerald-800 text-white' : 'bg-[#F5F5F7] text-neutral-800 hover:bg-neutral-200')}><ModeGlyph mode={mode} defaultMode={defaultMode} /><span>{modeLabel(mode)}{!available && <span className="block text-xs font-normal">Chưa khả dụng</span>}</span></button>; })}</div>}
          {preview && <p className="text-xs text-neutral-600 mt-2">{preview.distance_meters == null ? 'Chưa có quãng đường' : `~${(preview.distance_meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`}{preview.duration_seconds == null ? '' : ` · ~${Math.round(preview.duration_seconds / 60)} phút`}{preview.emissions_status !== 'UNAVAILABLE' && preview.estimated_co2e_kg != null ? ` · ~${preview.estimated_co2e_kg} kg CO₂e` : ''}</p>}
          {state.staleSelection && <p role="status" className="text-xs mt-2">Cần chọn lại phương tiện</p>}
          <details className="text-xs text-neutral-600 mt-3"><summary className="cursor-pointer min-h-8">Về ước tính và dữ liệu còn thiếu</summary><p>Chỉ lưu chặng này. Xe máy, buýt và đi bộ dùng mô hình ước tính trên hành lang đường bộ tham khảo; chưa xác minh tuyến buýt hay lối đi. CO₂/giá vé thiếu dữ liệu không được tính là 0.</p>{preview && <p className="mt-2">{preview.warnings.join(' ')}</p>}</details>
          {state.saveError && <p role="alert" className="text-sm text-red-800 mt-2">{state.saveError}{!state.workspaceLoaded && <button type="button" className="ml-2 min-h-10 underline" onClick={() => state.setRetry(n => n + 1)}>Thử tải lại</button>}</p>}
        </div>
        <footer className="flex justify-end gap-2 pt-3"><button type="button" className="min-h-10 px-3" disabled={state.saving} onClick={close}>Hủy</button><button type="button" className="min-h-10 px-4 rounded-lg bg-emerald-800 text-white disabled:opacity-40" disabled={!leg || !dirty || state.saving || state.guestLocked} onClick={async () => { if (!leg || !choice) return; const canSaveBackend = Boolean(responseLeg?.options.some((opt) => opt.mode === choice && canSelectTransportOption(opt))); if (canSaveBackend && state.readyToSave) { if (await state.applySelections(leg.leg_id, choice)) close(); } else { state.selectEstimatedLegMode(leg, choice); close(); } }}>{state.saving ? 'Đang lưu…' : 'Lưu lựa chọn'}</button></footer>
      </div>
    </div>, document.body)}
  </div>;
}
