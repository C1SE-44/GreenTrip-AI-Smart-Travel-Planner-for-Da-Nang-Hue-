import { Fragment, useEffect, useState } from 'react';
import { BedDouble, Coffee, Compass, GripVertical, Landmark, Leaf, Route as RouteIcon, Trash2, Utensils } from 'lucide-react';
import { AppModalShell, AppPillButton } from '@/components/ui';
import InfoDisclosure from '@/components/ui/InfoDisclosure';
import {
  calculateStopsPathKm,
  checkStopOpeningHours,
  computeTripBudgetSummary,
  estimateCarbonFootprint,
  formatCarbonAmount,
  optimizeDayRouteSinglePass,
  stopFromPoi,
  type ItineraryDay,
  type ItineraryStop,
  type RouteTransportMode,
} from '@/services/itineraryService';
import type { Poi } from '@/data/pois';
import {
  findPreviewStop,
  insertOrMovePreviewStop,
  removePreviewStop,
  reorderPreviewStop,
} from './optimizationPreviewDraft';

export interface OptimizationPreview {
  title: string;
  description: string;
  reviewNotes?: string;
  before: ItineraryDay[];
  after: ItineraryDay[];
  pacing?: 'Relaxed' | 'Balanced' | 'Fast';
  singleColumnProposal?: boolean;
  overflowIdeas?: Poi[];
  ideasOnlyMode?: boolean;
  pacingOnlyMode?: boolean;
}

export default function OptimizationPreviewModal({
  preview,
  pois,
  peopleCount,
  stale,
  onClose,
  onApply,
  onChangePacing,
  pacingUnavailable,
  preferLocalAuthentic: _preferLocalAuthentic = false,
  transportMode = 'driving',
}: {
  preview: OptimizationPreview;
  pois: Map<string, Poi>;
  peopleCount: number;
  stale: boolean;
  onClose: () => void;
  onApply: (days: ItineraryDay[]) => void;
  onChangePacing?: (level: 'Relaxed' | 'Balanced' | 'Fast') => void;
  pacingUnavailable?: (level: 'Relaxed' | 'Balanced' | 'Fast') => string | undefined;
  preferLocalAuthentic?: boolean;
  transportMode?: RouteTransportMode;
}) {
  const [draftCurrent, setDraftCurrent] = useState(preview.before);
  const [hasCustomCurrent, setHasCustomCurrent] = useState(false);
  const [draftAfter, setDraftAfter] = useState(preview.after);
  const [dragItem, setDragItem] = useState<{ column: 'current' | 'proposal' | 'overflow'; dayNumber: number; index: number; stop: ItineraryStop } | null>(null);
  const [dropTarget, setDropTarget] = useState<{ column: 'current' | 'proposal'; dayNumber: number; index: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [routeOptimizeNote, setRouteOptimizeNote] = useState('');
  const [lockedHint, setLockedHint] = useState('');
  useEffect(() => {
    setDraftCurrent(preview.before);
    setHasCustomCurrent(false);
    setDraftAfter(preview.after);
    setRouteOptimizeNote('');
    setLockedHint('');
    setDragItem(null);
    setDropTarget(null);
  }, [preview]);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.getElementById('optimization-preview-title')?.closest('section');
    const controls = () => Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), summary, [href], [tabindex="0"]') ?? []);
    controls()[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = controls();
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => { document.removeEventListener('keydown', trap); previous?.focus(); };
  }, []);
  const effectiveResultDays = hasCustomCurrent ? draftCurrent : draftAfter;
  const changedDays = effectiveResultDays.filter(day => JSON.stringify(day) !== JSON.stringify(preview.before.find(old => old.day_number === day.day_number)));
  const beforeKm = preview.before.reduce((sum, day) => sum + calculateStopsPathKm(day.stops, pois, true), 0);
  const afterKm = effectiveResultDays.reduce((sum, day) => sum + calculateStopsPathKm(day.stops, pois, true), 0);
  const beforeCo2 = estimateCarbonFootprint(beforeKm * 1000, transportMode).co2Grams;
  const afterCo2 = estimateCarbonFootprint(afterKm * 1000, transportMode).co2Grams;
  const savedKm = Math.max(0, beforeKm - afterKm);
  const savedCo2 = Math.max(0, beforeCo2 - afterCo2);
  const modeLabel = transportMode === 'walking' ? 'Đi bộ' : transportMode === 'transit' ? 'Buýt xanh' : transportMode === 'motorcycle' ? 'Xe máy' : 'Ô tô';
  const beforeCost = computeTripBudgetSummary(preview.before, pois, peopleCount).totalCost;
  const afterCost = computeTripBudgetSummary(effectiveResultDays, pois, peopleCount).totalCost;
  const beforeStops = preview.before.flatMap(day => day.stops).filter(stop => stop.stop_type !== 'rest');
  const afterStops = effectiveResultDays.flatMap(day => day.stops).filter(stop => stop.stop_type !== 'rest');
  const missingCosts = afterStops.filter(stop => (stop.poi_id ? pois.get(stop.poi_id)?.estimatedCost : null) == null).length;
  const openingWarnings = effectiveResultDays.flatMap(day => day.stops.map(stop => ({ day: day.day_number, title: stop.title,
    check: checkStopOpeningHours(stop, stop.poi_id ? pois.get(stop.poi_id) : undefined, day.date),
  }))).filter(({ check }) => check.warningMessage);
  const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + ' ₫';
  const STOP_COLOR_PALETTE = [
    { box: 'bg-emerald-50/90 hover:bg-emerald-100/80 border-emerald-200/85', accent: 'text-emerald-800' },
    { box: 'bg-sky-50/90 hover:bg-sky-100/80 border-sky-200/85', accent: 'text-sky-800' },
    { box: 'bg-amber-50/90 hover:bg-amber-100/80 border-amber-200/85', accent: 'text-amber-800' },
    { box: 'bg-violet-50/90 hover:bg-violet-100/80 border-violet-200/85', accent: 'text-violet-800' },
    { box: 'bg-rose-50/90 hover:bg-rose-100/80 border-rose-200/85', accent: 'text-rose-800' },
    { box: 'bg-indigo-50/90 hover:bg-indigo-100/80 border-indigo-200/85', accent: 'text-indigo-800' },
  ] as const;

  const cardTheme = (category: string | null, stopType?: string | null, title?: string | null, colorKey?: string | null) => {
    const cat = (category || '').toLowerCase();
    const name = (title || '').toLowerCase();
    const Icon = stopType === 'rest'
      ? Coffee
      : cat.includes('luu-tru') || cat.includes('lưu trú') || cat.includes('nghỉ dưỡng') || cat.includes('homestay') || cat.includes('resort') || cat.includes('hotel')
        ? BedDouble
        : cat.includes('quan-an') || cat.includes('ẩm thực') || cat.includes('ăn') || cat.includes('cafe') || name.includes('pizza') || name.includes('hải sản') || name.includes('mỳ') || name.includes('chè')
          ? Utensils
          : cat.includes('chua') || cat.includes('chùa') || cat.includes('tam-linh') || name.includes('chùa') || name.includes('nhà thờ') || name.includes('đền')
            ? Landmark
            : cat.includes('canh-quan') || cat.includes('thien-nhien') || cat.includes('xanh') || name.includes('rạn') || name.includes('biển') || name.includes('bãi') || name.includes('đèo')
              ? Leaf
              : cat.includes('di-tich') || cat.includes('bao-tang') || cat.includes('văn hóa') || name.includes('bảo tàng') || name.includes('di chỉ')
                ? Landmark
                : Compass;
    const seed = (colorKey || name || cat || '0').trim();
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
    const palette = STOP_COLOR_PALETTE[hash % STOP_COLOR_PALETTE.length];
    return { box: palette.box, accent: palette.accent, Icon };
  };
  const isSingleColumn = Boolean(preview.singleColumnProposal);
  const effectivePoiIds = new Set(
    effectiveResultDays.flatMap((day) => day.stops.map((stop) => stop.poi_id).filter((id): id is string => Boolean(id)))
  );
  const remainingOverflow = (preview.overflowIdeas ?? []).filter((poi) => !effectivePoiIds.has(poi.id));
  const draftSourceDays = hasCustomCurrent && !isSingleColumn ? draftCurrent : draftAfter;
  const draftRouteEval = (() => {
    if (!preview.pacing) return { canOptimize: false, reorderedDays: 0, totalSavedKm: 0, optimizedDays: draftSourceDays };
    let totalSavedKm = 0;
    let reorderedDays = 0;
    const optimizedDays = draftSourceDays.map((day) => {
      const res = optimizeDayRouteSinglePass(day, pois, transportMode);
      if (res.reordered) {
        totalSavedKm += res.savedKm;
        reorderedDays += 1;
        return res.day;
      }
      return day;
    });
    return { canOptimize: reorderedDays > 0, reorderedDays, totalSavedKm, optimizedDays };
  })();
  const canOptimizeDraftRoutes = Boolean(
    preview.pacing &&
    draftSourceDays.some((day) => day.stops.filter((stop) => stop.stop_type !== 'rest').length >= 3)
  );
  const handleOptimizeDraftRoutes = () => {
    if (stale) return;
    if (draftRouteEval.canOptimize) {
      if (hasCustomCurrent && !isSingleColumn) {
        setDraftCurrent(draftRouteEval.optimizedDays);
      } else {
        setDraftAfter(draftRouteEval.optimizedDays);
      }
      setRouteOptimizeNote(`Đã tối ưu đường đi cho ${draftRouteEval.reorderedDays} ngày (giảm ~${draftRouteEval.totalSavedKm.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km).`);
    } else {
      setRouteOptimizeNote('Các ngày hiện đã ở thứ tự quãng đường gọn nhất.');
    }
  };
  const pacingOptions: Array<{ id: 'Relaxed' | 'Balanced' | 'Fast'; label: string; hint: string; target: number }> = [
    { id: 'Relaxed', label: 'Thong thả', hint: '2 điểm/ngày', target: 2 },
    { id: 'Balanced', label: 'Cân bằng', hint: '3 điểm/ngày', target: 3 },
    { id: 'Fast', label: 'Dày đặc', hint: '5 điểm/ngày', target: 5 },
  ];
  const showCo2Stat = Math.abs(beforeCo2 - afterCo2) >= 10 || savedKm >= 0.1;
  const showCostStat = Math.abs(afterCost - beforeCost) >= 1000;
  const showStopCountStat = beforeStops.length !== afterStops.length;
  const showKmArrow = Math.abs(beforeKm - afterKm) >= 0.05;
  return <AppModalShell title={preview.title} titleId="optimization-preview-title"
    maxWidthClass="max-w-3xl" onClose={onClose}
    footer={<><AppPillButton onClick={onClose}>Hủy</AppPillButton><AppPillButton variant="primary" disabled={stale || !changedDays.length} onClick={() => (hasCustomCurrent && !isSingleColumn ? onApply(draftCurrent) : onApply(draftAfter))}>Lưu thay đổi</AppPillButton></>}>
    <div className="space-y-4 text-sm text-neutral-800">
      {onChangePacing && preview.pacing && (
        <div className="space-y-2">
          <div role="radiogroup" aria-label="Chọn chế độ xếp lịch" className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F5F5F7] p-1.5">
            {pacingOptions.map((opt) => {
              const active = preview.pacing === opt.id;
              const unavailable = pacingUnavailable?.(opt.id);
              const saturated =
                !isSingleColumn &&
                preview.before.length > 0 &&
                preview.before.every((day) => day.stops.filter((stop) => stop.stop_type !== 'rest').length >= opt.target);
              const optionTitle = saturated
                ? `Các ngày hiện tại đã đạt mức ${opt.label} (${opt.hint})`
                : `Xếp theo mức ${opt.label} (${opt.hint})`;
              const tooltipAlign =
                opt.id === 'Fast'
                  ? 'right-0'
                  : opt.id === 'Relaxed'
                    ? 'left-0'
                    : 'left-1/2 -translate-x-1/2';
              return (
                <div key={opt.id} className="group/pacebtn relative">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={stale}
                    title={unavailable || optionTitle}
                    aria-label={`${opt.label}: ${unavailable || opt.hint}`}
                    aria-disabled={Boolean(unavailable)}
                    onClick={() => {
                      if (unavailable) {
                        setLockedHint(`${opt.label}: ${unavailable}`);
                        return;
                      }
                      setLockedHint('');
                      onChangePacing(opt.id);
                    }}
                    className={`w-full rounded-xl px-3 py-2 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      unavailable
                        ? 'cursor-not-allowed bg-black/[0.025] text-neutral-400'
                        : active
                          ? 'cursor-pointer bg-white text-neutral-950 shadow-xs ring-1 ring-black/[0.06]'
                          : saturated
                            ? 'cursor-pointer text-neutral-400 hover:text-neutral-700'
                            : 'cursor-pointer text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <span className="block text-xs font-semibold">{opt.label}</span>
                    <span className="block text-[11px] text-neutral-500">
                      {unavailable ? 'Chưa đủ điều kiện' : saturated && !active ? `${opt.hint} · Đã đủ` : opt.hint}
                    </span>
                  </button>
                  {unavailable && (
                    <div
                      role="tooltip"
                      className={`pointer-events-none invisible absolute top-[calc(100%+8px)] ${tooltipAlign} z-40 w-56 rounded-xl bg-neutral-900 px-3 py-2 text-left text-[11px] leading-relaxed text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/pacebtn:visible group-hover/pacebtn:opacity-100 group-focus-within/pacebtn:visible group-focus-within/pacebtn:opacity-100`}
                    >
                      {unavailable}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {lockedHint ? (
            <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
              {lockedHint}
            </p>
          ) : preview.ideasOnlyMode ? (
            <p className="px-1 text-[11.5px] text-neutral-600">
              {(() => {
                const activeOpt = pacingOptions.find((opt) => opt.id === preview.pacing) ?? pacingOptions[1];
                return `Thêm vào ngày còn chỗ · ${activeOpt.hint}.`;
              })()}
            </p>
          ) : null}
        </div>
      )}
      <div className="flex items-start gap-3 rounded-[20px] bg-[#F5F5F7]/85 p-4 ring-1 ring-black/[0.05]">
        <div className="flex flex-1 flex-wrap gap-x-6 gap-y-3 tabular-nums">
          {beforeKm <= 0 && afterKm <= 0 && !showCo2Stat && !showCostStat && !showStopCountStat && (
            <p className="text-xs text-neutral-500">Chưa có thay đổi để so sánh.</p>
          )}
          {(beforeKm > 0 || afterKm > 0) && (
            <p>
              <span className="block text-[11px] font-medium text-neutral-500">Quãng đường tham khảo</span>
              <strong className="text-[#1D1D1F]">
                {showKmArrow ? `${beforeKm.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} → ${afterKm.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km` : `${afterKm.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`}
              </strong>
              {savedKm >= 0.1 && <span className="ml-1.5 inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">-{savedKm.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km</span>}
            </p>
          )}
          {showCo2Stat && (
            <p>
              <span className="block text-[11px] font-medium text-neutral-500">Phát thải CO₂ ({modeLabel})</span>
              <strong className="text-[#1D1D1F]">{formatCarbonAmount(beforeCo2)} → {formatCarbonAmount(afterCo2)}</strong>
              {savedCo2 > 0 && <span className="ml-1.5 inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">-{formatCarbonAmount(savedCo2)}</span>}
            </p>
          )}
          {showCostStat && (
            <p>
              <span className="block text-[11px] font-medium text-neutral-500">Dự trù · {peopleCount} khách</span>
              <strong className="text-[#1D1D1F]">{money(beforeCost)} → {money(afterCost)}</strong>
            </p>
          )}
          {showStopCountStat && (
            <p>
              <span className="block text-[11px] font-medium text-neutral-500">Địa điểm trong lịch</span>
              <strong className="text-[#1D1D1F]">{beforeStops.length} → {afterStops.length} điểm</strong>
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canOptimizeDraftRoutes && (
            <button
              type="button"
              disabled={stale || !draftRouteEval.canOptimize}
              onClick={handleOptimizeDraftRoutes}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 px-3.5 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-700/20 transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title={
                draftRouteEval.canOptimize
                  ? `Sắp xếp lại thứ tự các điểm gần nhau (giảm ~${draftRouteEval.totalSavedKm.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km)`
                  : 'Tuyến đường hiện tại đã tối ưu'
              }
            >
              <RouteIcon size={13} aria-hidden="true" />
              <span>{draftRouteEval.canOptimize ? 'Tối ưu đường đi' : 'Đã tối ưu tuyến'}</span>
            </button>
          )}
          <InfoDisclosure label="Hướng dẫn chỉnh bản xem trước"><span className="block">Kéo thả các thẻ để đổi thứ tự, kéo thẻ từ Đề xuất sang Hiện tại, hoặc trỏ chuột vào thẻ Hiện tại để xóa bằng nút thùng rác.</span><span className="mt-2 block">{preview.description} {preview.reviewNotes}</span><span className="mt-2 block">Quãng đường, CO₂ và chi phí là số liệu ước tính theo phương tiện đang chọn.</span></InfoDisclosure>
        </div>
      </div>
      {routeOptimizeNote && (
        <p role="status" className="text-xs font-medium text-emerald-800 px-1">
          {routeOptimizeNote}
        </p>
      )}
      {showCostStat && missingCosts > 0 && <p className="text-xs text-neutral-600">{missingCosts} điểm chưa có giá; dự trù chỉ cộng giá đã biết.</p>}
      {openingWarnings.length > 0 && <div role="status" className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <span>{openingWarnings.length} điểm cần kiểm tra giờ mở cửa</span><InfoDisclosure label="Chi tiết cảnh báo giờ mở cửa" align="left"><ul className="space-y-2">{openingWarnings.map((warning, index) => <li key={index}>Ngày {warning.day} · {warning.title}: {warning.check.warningMessage}</li>)}</ul></InfoDisclosure>
      </div>}
      {stale && <p role="alert" className="text-rose-800">Lịch đã thay đổi trong lúc xem. Đóng và tạo lại phương án từ lịch mới.</p>}
      {remainingOverflow.length > 0 && (
        <div className="rounded-2xl bg-[#F5F5F7] p-3.5 ring-1 ring-black/[0.05] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-neutral-950">
                Chưa xếp ({remainingOverflow.length})
              </p>
              <p className="text-[11px] text-neutral-600 mt-0.5">
                Kéo vào lịch bên dưới
              </p>
            </div>
            {onChangePacing && preview.pacing !== 'Fast' && !pacingUnavailable?.('Fast') && (
              <button
                type="button"
                disabled={Boolean(pacingUnavailable?.('Fast'))}
                title={pacingUnavailable?.('Fast')}
                onClick={() => onChangePacing('Fast')}
                className="rounded-full bg-[#1D1D1F] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-neutral-800 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Thử Dày đặc
              </button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {remainingOverflow.map((poi, idx) => {
              const theme = cardTheme(poi.category, 'visit', poi.name, poi.id);
              const OverflowIcon = theme.Icon;
              const overflowStop = stopFromPoi(poi, 'manual');
              return (
                <div
                  key={poi.id}
                  draggable={!stale}
                  onDragStart={(event) => {
                    if (stale) return;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', poi.id);
                    setDragItem({ column: 'overflow', dayNumber: 0, index: idx, stop: overflowStop });
                  }}
                  onDragEnd={() => {
                    setDragItem(null);
                    setDropTarget(null);
                  }}
                  className={`rounded-xl border px-3 py-2 flex items-center gap-2 cursor-grab active:cursor-grabbing shadow-2xs transition ${theme.box}`}
                >
                  <GripVertical size={13} className="shrink-0 opacity-50" aria-hidden="true" />
                  <OverflowIcon size={13} className={`shrink-0 ${theme.accent}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-neutral-900">{poi.name}</p>
                    {poi.city && <p className="truncate text-[10.5px] text-neutral-600">{poi.city}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {(changedDays.length > 0 && !remainingOverflow.length && !isSingleColumn && !preview.pacing
        ? draftAfter.filter((day) => {
            const beforeDay = preview.before.find((old) => old.day_number === day.day_number);
            const currentDay = draftCurrent.find((cur) => cur.day_number === day.day_number);
            return (
              JSON.stringify(day) !== JSON.stringify(beforeDay) ||
              JSON.stringify(currentDay) !== JSON.stringify(beforeDay)
            );
          })
        : draftAfter
      ).map(day => {
        const currentDay = draftCurrent.find(old => old.day_number === day.day_number);
        const handleDropOnColumn = (column: 'current' | 'proposal', insertIndex: number) => {
          if (!dragItem || stale) return;
          if (dragItem.column !== 'overflow' && dragItem.dayNumber !== day.day_number) return;
          if (column === 'current') {
            if (dragItem.column === 'current') {
              const targetIdx = dragItem.index < insertIndex ? Math.max(0, insertIndex - 1) : insertIndex;
              setDraftCurrent((prev) => reorderPreviewStop(prev, day.day_number, dragItem.index, Math.min(targetIdx, (currentDay?.stops.length || 1) - 1)));
            } else if (dragItem.column === 'overflow') {
              setDraftCurrent((prev) => insertOrMovePreviewStop(prev, day.day_number, dragItem.stop, insertIndex));
            } else {
              setDraftCurrent((prev) => insertOrMovePreviewStop(prev, day.day_number, dragItem.stop, insertIndex));
              setDraftAfter((prev) => removePreviewStop(prev, day.day_number, dragItem.stop.stop_id));
            }
            setHasCustomCurrent(true);
          } else if (dragItem.column === 'proposal') {
            const targetIdx = dragItem.index < insertIndex ? Math.max(0, insertIndex - 1) : insertIndex;
            setDraftAfter((prev) => reorderPreviewStop(prev, day.day_number, dragItem.index, Math.min(targetIdx, Math.max(0, day.stops.length - 1))));
          } else if (dragItem.column === 'overflow') {
            setDraftAfter((prev) => insertOrMovePreviewStop(prev, day.day_number, dragItem.stop, insertIndex));
          }
          setDragItem(null);
          setDropTarget(null);
        };
        const columns = isSingleColumn
          ? [{ column: 'proposal' as const, label: 'Đề xuất', day }]
          : [{ column: 'current' as const, label: 'Hiện tại', day: currentDay }, { column: 'proposal' as const, label: 'Đề xuất', day }];
        return <section key={day.day_id} className="space-y-3">
          <h4 className="font-semibold text-neutral-950">{day.title?.startsWith(`Ngày ${day.day_number}`) ? day.title : `Ngày ${day.day_number}${day.title ? ` · ${day.title}` : ''}`}</h4>
          <div className={isSingleColumn ? 'grid gap-4 grid-cols-1' : 'grid gap-4 sm:grid-cols-2'}>
            {columns.map(({ column, label, day: version }) => {
              const stops = version?.stops || [];
              const activeDropIndex =
                dropTarget?.column === column && dropTarget?.dayNumber === day.day_number
                  ? dropTarget.index
                  : null;
              const isSameColumnNoOp =
                activeDropIndex !== null &&
                dragItem?.column === column &&
                dragItem?.dayNumber === day.day_number &&
                (activeDropIndex === dragItem.index || activeDropIndex === dragItem.index + 1);
              const showSlotAt = (slotIdx: number) =>
                activeDropIndex === slotIdx && !isSameColumnNoOp;
              const canAcceptDrag = Boolean(
                dragItem &&
                (dragItem.column === 'overflow' || dragItem.dayNumber === day.day_number) &&
                (column === 'current' || dragItem.column === 'proposal' || dragItem.column === 'overflow')
              );
              const dropSlot = (slotIdx: number) => (
                <li
                  key={`drop-slot-${column}-${slotIdx}`}
                  aria-hidden="true"
                  onDragOver={(event) => {
                    if (!canAcceptDrag) return;
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    handleDropOnColumn(column, slotIdx);
                  }}
                  className="h-11 rounded-xl border-2 border-dashed border-emerald-600 bg-emerald-50/95 px-3 flex items-center justify-center text-xs font-semibold text-emerald-800 transition-all duration-150 animate-fadeIn"
                >
                  Thả vào vị trí #{dragItem && dragItem.column === column && dragItem.index < slotIdx ? slotIdx : slotIdx + 1}
                </li>
              );
              return <div
                key={label}
                className={`rounded-2xl p-2 transition-colors duration-150 ${
                  canAcceptDrag && activeDropIndex !== null
                    ? 'bg-emerald-50/35 ring-1 ring-emerald-300/80'
                    : ''
                }`}
                onDragOver={(event) => {
                  if (!canAcceptDrag) return;
                  event.preventDefault();
                  setDropTarget({ column, dayNumber: day.day_number, index: stops.length });
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  handleDropOnColumn(column, stops.length);
                }}
              >
                {!isSingleColumn && (
                  <p className="mb-2 px-0.5 text-xs font-semibold text-[#6E6E73]">
                    {label} <span className="font-normal text-[#86868B]">({stops.length})</span>
                  </p>
                )}
                <ol className="space-y-2">
                  {stops.map((stop, index) => {
                    const original = findPreviewStop(preview.before, stop);
                    const identity = original?.stop.stop_id || stop.stop_id;
                    const target = findPreviewStop(draftAfter, stop);
                    const highlighted = identity === hoveredId;
                    const moved = original && target && (original.index !== target.index || original.day.day_number !== target.day.day_number);
                    const isBeingDragged = dragItem?.column === column && dragItem?.dayNumber === day.day_number && dragItem?.index === index;
                    const theme = cardTheme(stop.category, stop.stop_type, stop.title, stop.poi_id || stop.title);
                    const StopIcon = theme.Icon;
                    const computeInsertIndex = (event: React.DragEvent<HTMLLIElement>) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      return event.clientY < rect.top + rect.height / 2 ? index : index + 1;
                    };
                    return (
                      <Fragment key={`${column}-${stop.stop_id}`}>
                        {showSlotAt(index) && dropSlot(index)}
                        <li
                          data-preview-stop={identity}
                          data-highlighted={highlighted}
                          draggable={!stale}
                          onDragStart={() => setDragItem({ column, dayNumber: day.day_number, index, stop })}
                          onDragEnd={() => { setDragItem(null); setDropTarget(null); }}
                          onDragOver={(event) => {
                            if (!canAcceptDrag) return;
                            event.preventDefault();
                            event.stopPropagation();
                            setDropTarget({ column, dayNumber: day.day_number, index: computeInsertIndex(event) });
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            handleDropOnColumn(column, computeInsertIndex(event));
                          }}
                          onMouseEnter={() => setHoveredId(identity)} onMouseLeave={() => setHoveredId(null)} onFocus={() => setHoveredId(identity)} onBlur={() => setHoveredId(null)}
                          className={`group/pcard relative rounded-xl border px-3 py-2.5 transition-all duration-150 cursor-grab active:cursor-grabbing ${theme.box} ${
                            isBeingDragged
                              ? 'opacity-40 scale-[0.97]'
                              : highlighted
                                ? 'ring-2 ring-emerald-700/75 shadow-sm'
                                : 'shadow-[0_1px_2px_rgba(0,0,0,0.025)]'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2 min-h-[22px]">
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap ${theme.accent}`}>
                              <GripVertical size={12} className="opacity-45 shrink-0" aria-hidden="true" />
                              <StopIcon size={12} className="opacity-80 shrink-0" aria-hidden="true" />
                              <span>#{index + 1}</span>
                              <span className="text-[#86868B]">·</span>
                              <span className="tabular-nums text-[#6E6E73]">
                                {stop.start_time && stop.end_time ? `${stop.start_time}–${stop.end_time}` : 'Linh hoạt'}
                              </span>
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {moved && (
                                <span className="rounded-full bg-white/85 px-2 py-0.5 text-[10.5px] font-semibold text-[#047857] whitespace-nowrap">
                                  {original.day.day_number !== target.day.day_number ? `N${original.day.day_number}→N${target.day.day_number} · ` : ''}#{original.index + 1}→#{target.index + 1}
                                </span>
                              )}
                              {(column === 'current' || isSingleColumn) && !stale && (
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    if (column === 'current') {
                                      setDraftCurrent((prev) => removePreviewStop(prev, day.day_number, stop.stop_id));
                                      setHasCustomCurrent(true);
                                    } else {
                                      setDraftAfter((prev) => removePreviewStop(prev, day.day_number, stop.stop_id));
                                    }
                                  }}
                                  aria-label={`Xóa ${stop.title} khỏi ngày ${day.day_number}`}
                                  title="Xóa khỏi danh sách"
                                  className="inline-flex h-5.5 w-5.5 items-center justify-center rounded-full text-[#86868B] hover:bg-rose-50 hover:text-rose-600 opacity-0 group-hover/pcard:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                                >
                                  <Trash2 size={12} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="truncate text-[13px] font-semibold text-[#1D1D1F] leading-snug">
                            {stop.title}
                          </p>
                        </li>
                      </Fragment>
                    );
                  })}
                  {showSlotAt(stops.length) && dropSlot(stops.length)}
                  {stops.length === 0 && !showSlotAt(0) && (
                    <li className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 px-3 py-5 text-center text-xs text-neutral-500">
                      {column === 'proposal' ? 'Chưa có địa điểm được xếp' : 'Kéo địa điểm từ Đề xuất thả vào đây'}
                    </li>
                  )}
                </ol>
              </div>;
            })}
          </div>
        </section>;
      })}
    </div>
  </AppModalShell>;
}
