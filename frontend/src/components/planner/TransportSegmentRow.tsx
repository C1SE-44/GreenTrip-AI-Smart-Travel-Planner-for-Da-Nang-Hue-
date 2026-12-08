import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bike, Bus, Car, ExternalLink, Footprints } from 'lucide-react';
import type { RouteTransportMode } from '@/services/itineraryService';
import { canSelectTransportOption, resolveTransportLeg, type TransportMode } from '@/services/transport';
import { buildGoogleMapsLegUrl } from './plannerDayPalette';
import { useTransportState } from './transportContext';

const modeLabel = (mode: TransportMode) => mode === 'TRAIN' ? 'Tàu hỏa' : mode === 'PRIVATE_CAR' ? 'Ô tô liên tỉnh' : 'Ô tô';

function SegmentModeIcon({ optionMode, defaultMode }: { optionMode?: TransportMode; defaultMode: RouteTransportMode }) {
  if (optionMode === 'TRAIN' || (!optionMode && defaultMode === 'transit')) {
    return <Bus size={12} className="shrink-0 text-neutral-500" aria-hidden="true" />;
  }
  if (optionMode === 'PRIVATE_CAR' || optionMode === 'CAR' || (!optionMode && defaultMode === 'driving')) {
    return <Car size={12} className="shrink-0 text-neutral-500" aria-hidden="true" />;
  }
  if (defaultMode === 'walking') {
    return <Footprints size={12} className="shrink-0 text-neutral-500" aria-hidden="true" />;
  }
  return <Bike size={12} className="shrink-0 text-neutral-500" aria-hidden="true" />;
}

export default function TransportSegmentRow({
  day,
  originId,
  destinationId,
  originName,
  destinationName,
  originLat,
  originLng,
  destinationLat,
  destinationLng,
  distanceKm,
  defaultMode,
}: {
  day: number;
  originId: string;
  destinationId: string;
  originName: string;
  destinationName: string;
  originLat?: number;
  originLng?: number;
  destinationLat?: number;
  destinationLng?: number;
  distanceKm: number | null;
  defaultMode: RouteTransportMode;
}) {
  const state = useTransportState();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<TransportMode | undefined>();
  const [position, setPosition] = useState({ left: 12, top: 80 });
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const { leg, option } = resolveTransportLeg(state.response, state.confirmed, day, originId, destinationId);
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
    const observer = new ResizeObserver(place);
    if (dialog.current) observer.observe(dialog.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [open]);
  const mode = option ? modeLabel(option.mode) : defaultMode === 'driving' ? 'Ô tô' : defaultMode === 'motorcycle' ? 'Xe máy' : defaultMode === 'walking' ? 'Đi bộ' : 'Xe buýt';
  const km = option ? option.distance_meters == null ? null : option.distance_meters / 1000 : distanceKm;
  const preview = leg?.options.find((item) => item.mode === choice);
  const dirty = Boolean(choice && choice !== option?.mode);
  const legMapsUrl = buildGoogleMapsLegUrl(
    { name: originName, lat: originLat, lng: originLng },
    { name: destinationName, lat: destinationLat, lng: destinationLng },
    option?.mode ?? defaultMode,
  );
  return <div className="planner-travel-connector ml-[46px] my-0.5 border-l-2 border-emerald-200/80 pl-5 py-2 text-xs text-neutral-700" onClick={(event) => event.stopPropagation()}>
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
      <SegmentModeIcon optionMode={option?.mode} defaultMode={defaultMode} />
      <span className="min-w-0 truncate" title={option ? 'Lựa chọn đã lưu cho chặng này' : 'Mặc định của mô hình ước tính'}>{state.staleSelection ? 'Cần chọn lại phương tiện' : `${mode}${km == null ? ' · Ước tính chặng' : ` · ~${km.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km${option ? '' : ' (ước tính)'}`}${option?.duration_seconds != null ? ` · ~${Math.round(option.duration_seconds / 60)} phút` : ''}`}</span>
      <span aria-hidden="true" className="text-neutral-300">·</span>
      <button ref={trigger} type="button" className="planner-leg-trigger min-h-8 px-1.5 shrink-0 font-semibold text-emerald-800 rounded-md hover:bg-emerald-50/80 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700" aria-haspopup="dialog" aria-expanded={open} aria-label={`Thay đổi phương tiện chặng ${day} ${originId}`} onClick={() => { setChoice(option?.mode); state.setSaveError(''); setOpen(true); }}>Thay đổi</button>
      <span aria-hidden="true" className="text-neutral-300">·</span>
      <a
        href={legMapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Chỉ đường từ ${originName} đến ${destinationName} trên Google Maps`}
        title="Mở chỉ đường chặng này trên Google Maps"
        className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-1.5 font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
      >
        <span>Chỉ đường</span>
        <ExternalLink size={11} aria-hidden="true" />
      </a>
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
          {state.guestLocked ? <p className="text-sm text-neutral-700">Đăng nhập để chọn và lưu phương tiện theo chặng. <a className="underline text-emerald-800" href="/login">Đăng nhập</a></p> : state.loading ? <p role="status">Đang tải lựa chọn…</p> : state.error ? <p role="alert">{state.error}<button className="min-h-10 px-2 underline" onClick={() => state.setRetry((n) => n + 1)}>Thử lại</button></p> : !leg ? <p role="status">Chưa có dữ liệu cho chặng này. <button className="min-h-10 underline" onClick={() => state.setRetry((n) => n + 1)}>Thử lại</button></p> : <fieldset className="space-y-1"><legend className="sr-only">Chọn phương tiện</legend>{leg.options.map((item) => <label key={item.mode} className="flex items-center gap-3 min-h-11 text-sm"><input type="radio" name={`leg-${leg.leg_id}`} value={item.mode} checked={choice === item.mode} disabled={!canSelectTransportOption(item) || state.saving} onChange={() => setChoice(item.mode)} /><span>{modeLabel(item.mode)}{!canSelectTransportOption(item) ? ' · Chưa khả dụng' : ''}</span></label>)}</fieldset>}
          {preview && <p className="text-xs text-neutral-600 mt-2">{preview.distance_meters == null ? 'Chưa có quãng đường' : `~${(preview.distance_meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`}{preview.duration_seconds == null ? '' : ` · ~${Math.round(preview.duration_seconds / 60)} phút`}{preview.emissions_status !== 'UNAVAILABLE' && preview.estimated_co2e_kg != null ? ` · ~${preview.estimated_co2e_kg} kg CO₂e` : ''}</p>}
          {state.staleSelection && <p role="status" className="text-xs mt-2">Cần chọn lại phương tiện</p>}
          <details className="text-xs text-neutral-600 mt-3"><summary className="cursor-pointer min-h-8">Về ước tính và dữ liệu còn thiếu</summary><p>Chỉ lưu chặng này. Xe máy, buýt, đi bộ thuộc mặc định ước tính trong phiên, chưa được hỗ trợ lưu theo chặng. CO₂/giá vé thiếu dữ liệu không được tính là 0. Map dùng mô hình mặc định.</p>{preview && <p className="mt-2">{preview.route_status === 'ROUTED' ? 'Tuyến đường bộ, chưa tính giao thông thực tế.' : preview.route_status === 'HEURISTIC' ? 'Khoảng cách ước tính từ tọa độ.' : 'Chưa có dữ liệu tuyến.'} {preview.warnings.join(' ')}</p>}</details>
          {state.saveError && <p role="alert" className="text-sm text-red-800 mt-2">{state.saveError}</p>}
        </div>
        <footer className="flex justify-end gap-2 pt-3"><button type="button" className="min-h-10 px-3" disabled={state.saving} onClick={close}>Hủy</button><button type="button" className="min-h-10 px-4 rounded-lg bg-emerald-800 text-white disabled:opacity-40" disabled={!leg || !dirty || !state.readyToSave || state.saving || state.loading || state.guestLocked} onClick={async () => { if (leg && choice && await state.applySelections(leg.leg_id, choice)) close(); }}>{state.saving ? 'Đang lưu…' : 'Lưu lựa chọn'}</button></footer>
      </div>
    </div>, document.body)}
  </div>;
}
