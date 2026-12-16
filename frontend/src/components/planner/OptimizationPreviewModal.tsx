import { Fragment, useEffect, useState } from 'react';
import { BedDouble, Coffee, Compass, GripVertical, Landmark, Leaf, Route as RouteIcon, Sparkles, Trash2, Utensils } from 'lucide-react';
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
  suggestNearbyAlternativesForStop,
  type ItineraryDay,
  type ItineraryStop,
  type RouteTransportMode,
} from '@/services/itineraryService';
import type { Poi } from '@/data/pois';
import {
  editPreviewStop,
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
}

export default function OptimizationPreviewModal({
  preview,
  pois,
  peopleCount,
  stale,
  onClose,
  onApply,
  onChangePacing,
  preferLocalAuthentic = false,
  transportMode = 'driving',
}: {
  preview: OptimizationPreview;
  pois: Map<string, Poi>;
  peopleCount: number;
  stale: boolean;
  onClose: () => void;
  onApply: (days: ItineraryDay[]) => void;
  onChangePacing?: (level: 'Relaxed' | 'Balanced' | 'Fast') => void;
  preferLocalAuthentic?: boolean;
  transportMode?: RouteTransportMode;
}) {
  const [draftCurrent, setDraftCurrent] = useState(preview.before);
  const [hasCustomCurrent, setHasCustomCurrent] = useState(false);
  const [draftAfter, setDraftAfter] = useState(preview.after);
  const [dragItem, setDragItem] = useState<{ column: 'current' | 'proposal' | 'overflow'; dayNumber: number; index: number; stop: ItineraryStop } | null>(null);
  const [dropTarget, setDropTarget] = useState<{ column: 'current' | 'proposal'; dayNumber: number; index: number } | null>(null);
  const [editor, setEditor] = useState<{ day: number; stopId: string; action: 'time' | 'place' } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [search, setSearch] = useState('');
  const [editError, setEditError] = useState('');
  const [routeOptimizeNote, setRouteOptimizeNote] = useState('');
  useEffect(() => {
    setDraftCurrent(preview.before);
    setHasCustomCurrent(false);
    setDraftAfter(preview.after);
    setEditor(null);
    setEditError('');
    setRouteOptimizeNote('');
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
  const cardTheme = (category: string | null, stopType?: string | null, title?: string | null) => {
    const cat = (category || '').toLowerCase();
    const name = (title || '').toLowerCase();
    const baseBox = 'bg-white border-black/[0.08] hover:border-black/[0.16]';
    const baseAccent = 'text-[#6E6E73]';
    if (stopType === 'rest') return { box: baseBox, accent: baseAccent, Icon: Coffee };
    if (cat.includes('luu-tru') || cat.includes('lưu trú') || cat.includes('nghỉ dưỡng') || cat.includes('homestay') || cat.includes('resort') || cat.includes('hotel')) {
      return { box: baseBox, accent: baseAccent, Icon: BedDouble };
    }
    if (cat.includes('quan-an') || cat.includes('ẩm thực') || cat.includes('ăn') || cat.includes('cafe') || name.includes('pizza') || name.includes('hải sản') || name.includes('mỳ') || name.includes('chè')) {
      return { box: baseBox, accent: baseAccent, Icon: Utensils };
    }
    if (cat.includes('chua') || cat.includes('chùa') || cat.includes('tam-linh') || name.includes('chùa') || name.includes('nhà thờ') || name.includes('đền')) {
      return { box: baseBox, accent: baseAccent, Icon: Sparkles };
    }
    if (cat.includes('canh-quan') || cat.includes('thien-nhien') || cat.includes('xanh') || name.includes('rạn') || name.includes('biển') || name.includes('bãi') || name.includes('đèo')) {
      return { box: baseBox, accent: 'text-[#047857]', Icon: Leaf };
    }
    if (cat.includes('di-tich') || cat.includes('bao-tang') || cat.includes('văn hóa') || name.includes('bảo tàng') || name.includes('di chỉ')) {
      return { box: baseBox, accent: baseAccent, Icon: Landmark };
    }
    return { box: baseBox, accent: baseAccent, Icon: Compass };
  };
  const activate = (stop: ItineraryStop, action: 'time' | 'place') => {
    const target = findPreviewStop(draftAfter, stop);
    if (!target || stale) return;
    setSelectedId(stop.stop_id);
    setEditor({ day: target.day.day_number, stopId: target.stop.stop_id, action });
    setStart(target.stop.start_time || '08:00'); setEnd(target.stop.end_time || '09:00');
    setSearch(''); setEditError('');
  };
  const update = (change: { start: string; end: string } | { poi: Poi }) => {
    if (!editor || stale) return;
    try {
      setDraftAfter(editPreviewStop(draftAfter, editor.day, editor.stopId, change));
      setEditor(null); setEditError('');
    } catch (cause) { setEditError(cause instanceof Error ? cause.message : 'Chưa sửa được điểm này.'); }
  };
  const inlineEditor = (source: ItineraryStop) => {
    const target = findPreviewStop(draftAfter, source);
    if (!editor || !target || editor.day !== target.day.day_number || editor.stopId !== target.stop.stop_id) return null;
    const usedIds = new Set(afterStops.map(stop => stop.poi_id).filter((id): id is string => Boolean(id)));
    const catalogue = Array.from(pois.values());
    const candidates = search.trim()
      ? catalogue.filter(poi => poi.city === target.stop.city && poi.category !== 'luu-tru' && !usedIds.has(poi.id)
        && poi.name.toLocaleLowerCase('vi-VN').includes(search.trim().toLocaleLowerCase('vi-VN'))).slice(0, 6)
      : suggestNearbyAlternativesForStop(target.stop, target.day, catalogue, usedIds, 5, { preferLocalAuthentic }).map(item => item.poi);
    return <div className="mt-3 border-t border-emerald-200/70 pt-3" aria-label={`Chỉnh đề xuất cho ${source.title}`}>
      {editor.action === 'time' ? <>
        <p className="mb-2 text-xs font-medium text-neutral-600">Giờ trong đề xuất</p>
        <div className="flex flex-wrap items-center gap-2">
          <input autoFocus type="time" aria-label="Giờ bắt đầu đề xuất" value={start} onChange={event => setStart(event.target.value)} className="min-w-0 rounded-lg border border-neutral-300 bg-white p-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700" />
          <span aria-hidden="true">–</span>
          <input type="time" aria-label="Giờ kết thúc đề xuất" value={end} onChange={event => setEnd(event.target.value)} className="min-w-0 rounded-lg border border-neutral-300 bg-white p-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700" />
          <AppPillButton size="sm" disabled={stale} onClick={() => update({ start, end })}>Lưu giờ vào đề xuất</AppPillButton>
        </div>
      </> : <>
        <input autoFocus type="search" aria-label={`Tìm điểm thay thế ${source.title}`} placeholder="Tìm địa điểm cùng thành phố…" value={search} onChange={event => setSearch(event.target.value)} className="mb-2 w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700" />
        <ul className="space-y-1">{candidates.map(poi => <li key={poi.id} className="flex items-center justify-between gap-2 rounded-lg bg-white p-2 text-xs">
          <span className="min-w-0">{poi.name}</span><AppPillButton size="sm" disabled={stale} onClick={() => update({ poi })} aria-label={`Đổi sang ${poi.name}`}>Đổi</AppPillButton>
        </li>)}</ul>
        {!candidates.length && <p className="text-xs text-neutral-600">Chưa có điểm phù hợp. Thử tên khác hoặc giữ điểm hiện tại.</p>}
      </>}
      {editError && <p role="alert" className="mt-2 text-xs text-rose-800">{editError}</p>}
      <button type="button" onClick={() => setEditor(null)} className="mt-2 min-h-8 rounded-lg text-xs text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">Hủy chỉnh điểm</button>
    </div>;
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
      setRouteOptimizeNote(`Đã tối ưu đường đi cho ${draftRouteEval.reorderedDays} ngày (giảm ~${draftRouteEval.totalSavedKm.toFixed(1)} km).`);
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
  return <AppModalShell title={preview.title} titleId="optimization-preview-title" subtitle={isSingleColumn ? 'Chọn chế độ bên trên, kéo thả sắp xếp hoặc xóa bớt điểm trước khi lưu.' : 'Kéo thả để đổi thứ tự, thêm từ Đề xuất hoặc bỏ điểm chưa phù hợp trước khi lưu.'}
    maxWidthClass="max-w-3xl" onClose={onClose}
    footer={<><AppPillButton onClick={onClose}>{isSingleColumn ? 'Đóng' : 'Giữ lịch hiện tại'}</AppPillButton><AppPillButton variant="primary" disabled={stale || !changedDays.length || Boolean(editor)} onClick={() => (hasCustomCurrent && !isSingleColumn ? onApply(draftCurrent) : onApply(draftAfter))}>Áp dụng và lưu</AppPillButton></>}>
    <div className="space-y-4 text-sm text-neutral-800">
      {onChangePacing && preview.pacing && (
        <div role="radiogroup" aria-label="Chọn chế độ xếp lịch" className="grid grid-cols-3 gap-2 rounded-2xl bg-[#F5F5F7] p-1.5">
          {pacingOptions.map((opt) => {
            const active = preview.pacing === opt.id;
            const saturated =
              !isSingleColumn &&
              preview.before.length > 0 &&
              preview.before.every((day) => day.stops.filter((stop) => stop.stop_type !== 'rest').length >= opt.target);
            const optionTitle = saturated
              ? `Các ngày hiện tại đã đạt mức ${opt.label} (${opt.hint})`
              : `Xếp theo mức ${opt.label} (${opt.hint})`;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={stale}
                title={optionTitle}
                onClick={() => onChangePacing(opt.id)}
                className={`rounded-xl px-3 py-2 text-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                  active
                    ? 'bg-white text-neutral-950 shadow-xs ring-1 ring-black/[0.06]'
                    : saturated
                      ? 'text-neutral-400 hover:text-neutral-700'
                      : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <span className="block text-xs font-semibold">{opt.label}</span>
                <span className="block text-[11px] text-neutral-500">
                  {saturated && !active ? `${opt.hint} · Đã đủ` : opt.hint}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="flex items-start gap-3 rounded-[20px] bg-[#F5F5F7]/85 p-4 ring-1 ring-black/[0.05]">
        <div className="flex flex-1 flex-wrap gap-x-6 gap-y-3 tabular-nums">
          {(beforeKm > 0 || afterKm > 0) && (
            <p>
              <span className="block text-[11px] font-medium text-neutral-500">Quãng đường tham khảo</span>
              <strong className="text-[#1D1D1F]">{beforeKm.toFixed(1)} → {afterKm.toFixed(1)} km</strong>
              {savedKm >= 0.1 && <span className="ml-1.5 inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">-{savedKm.toFixed(1)} km</span>}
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
                  ? `Sắp xếp lại thứ tự các điểm gần nhau (giảm ~${draftRouteEval.totalSavedKm.toFixed(1)} km)`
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
      {!changedDays.length && <p role="status" className="text-xs text-neutral-600">Chưa có thay đổi. Bạn có thể chỉnh từng điểm bên dưới.</p>}
      {remainingOverflow.length > 0 && (
        <div className="rounded-2xl bg-[#F5F5F7] p-3.5 ring-1 ring-black/[0.05] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-neutral-950">
                Ý tưởng chưa xếp ({remainingOverflow.length})
              </p>
              <p className="text-[11px] text-neutral-600 mt-0.5">
                Kéo thẻ thả trực tiếp vào ngày bên dưới để bổ sung vào lịch.
              </p>
            </div>
            {onChangePacing && preview.pacing !== 'Fast' && (
              <button
                type="button"
                onClick={() => onChangePacing('Fast')}
                className="rounded-full bg-[#1D1D1F] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-neutral-800 transition cursor-pointer"
              >
                Thử chế độ Dày đặc
              </button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {remainingOverflow.map((poi, idx) => {
              const theme = cardTheme(poi.category, 'visit', poi.name);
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
                  <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                    <p className="text-xs font-semibold text-[#6E6E73]">
                      {label} <span className="font-normal text-[#86868B]">({stops.length})</span>
                    </p>
                    {column === 'proposal' && stops.length > (currentDay?.stops.length || 0) && (
                      <span className="inline-flex items-center rounded-full bg-emerald-100/90 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                        +{stops.length - (currentDay?.stops.length || 0)} mới
                      </span>
                    )}
                  </div>
                )}
                <ol className="space-y-2">
                  {stops.map((stop, index) => {
                    const original = findPreviewStop(preview.before, stop);
                    const identity = original?.stop.stop_id || stop.stop_id;
                    const target = findPreviewStop(draftAfter, stop);
                    const highlighted = identity === (hoveredId || selectedId);
                    const isNewlyAdded = column === 'proposal' && !original;
                    const moved = original && target && (original.index !== target.index || original.day.day_number !== target.day.day_number);
                    const isBeingDragged = dragItem?.column === column && dragItem?.dayNumber === day.day_number && dragItem?.index === index;
                    const theme = cardTheme(stop.category, stop.stop_type, stop.title);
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
                          className={`group/pcard relative rounded-xl border px-3 py-2.5 transition-all duration-150 cursor-grab active:cursor-grabbing ${
                            isNewlyAdded
                              ? 'bg-emerald-50/65 border-emerald-300/80 hover:border-emerald-400'
                              : theme.box
                          } ${
                            isBeingDragged
                              ? 'opacity-40 scale-[0.97]'
                              : highlighted
                                ? 'ring-2 ring-emerald-700/75 shadow-sm'
                                : 'shadow-[0_1px_2px_rgba(0,0,0,0.025)]'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2 min-h-[22px]">
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${isNewlyAdded ? 'text-emerald-800' : theme.accent}`}>
                              <GripVertical size={12} className="opacity-45" aria-hidden="true" />
                              <StopIcon size={12} className="opacity-80" aria-hidden="true" />
                              <span>#{index + 1}</span>
                              <span className="text-[#86868B]">·</span>
                              <span className="tabular-nums text-[#6E6E73]">
                                {stop.start_time && stop.end_time ? `${stop.start_time}–${stop.end_time}` : 'Linh hoạt'}
                              </span>
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {isNewlyAdded && (
                                <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                                  + Mới
                                </span>
                              )}
                              {moved && !isNewlyAdded && (
                                <span className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10.5px] font-semibold text-[#047857]">
                                  {original.day.day_number !== target.day.day_number ? `N${original.day.day_number}→N${target.day.day_number} · ` : ''}#{original.index + 1}→#{target.index + 1}
                                </span>
                              )}
                              {label === 'Hiện tại' && !stale && target && (
                                <div className="flex items-center gap-1 opacity-0 group-hover/pcard:opacity-100 group-focus-within/pcard:opacity-100 transition-opacity duration-150">
                                  <button
                                    type="button"
                                    onClick={(event) => { event.stopPropagation(); activate(stop, 'time'); }}
                                    aria-label={`Sửa giờ ${stop.title}, ngày ${day.day_number}`}
                                    className="rounded-md bg-[#F5F5F7] hover:bg-neutral-200/80 px-1.5 py-0.5 text-[10.5px] font-medium text-[#1D1D1F] cursor-pointer"
                                  >
                                    Sửa giờ
                                  </button>
                                  {stop.stop_type !== 'rest' && (
                                    <button
                                      type="button"
                                      onClick={(event) => { event.stopPropagation(); activate(stop, 'place'); }}
                                      aria-label={`Đổi địa điểm ${stop.title}, ngày ${day.day_number}`}
                                      className="rounded-md bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#047857] cursor-pointer"
                                    >
                                      Đổi địa điểm
                                    </button>
                                  )}
                                </div>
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
                          {label === 'Hiện tại' && inlineEditor(stop)}
                        </li>
                      </Fragment>
                    );
                  })}
                  {showSlotAt(stops.length) && dropSlot(stops.length)}
                  {stops.length === 0 && !showSlotAt(0) && (
                    <li className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 px-3 py-5 text-center text-xs text-neutral-500">
                      {column === 'proposal' ? 'Đã chuyển hết điểm sang Hiện tại' : 'Kéo địa điểm từ Đề xuất thả vào đây'}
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
