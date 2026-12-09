import { useEffect, useState } from 'react';
import { AppModalShell, AppPillButton } from '@/components/ui';
import InfoDisclosure from '@/components/ui/InfoDisclosure';
import { calculateStopsPathKm, checkStopOpeningHours, computeTripBudgetSummary, suggestNearbyAlternativesForStop, type ItineraryDay, type ItineraryStop } from '@/services/itineraryService';
import type { Poi } from '@/data/pois';
import { editPreviewStop, findPreviewStop } from './optimizationPreviewDraft';

export interface OptimizationPreview {
  title: string;
  description: string;
  reviewNotes?: string;
  before: ItineraryDay[];
  after: ItineraryDay[];
}

export default function OptimizationPreviewModal({ preview, pois, peopleCount, stale, onClose, onApply, preferLocalAuthentic = false }: {
  preview: OptimizationPreview;
  pois: Map<string, Poi>;
  peopleCount: number;
  stale: boolean;
  onClose: () => void;
  onApply: (days: ItineraryDay[]) => void;
  preferLocalAuthentic?: boolean;
}) {
  const [draftAfter, setDraftAfter] = useState(preview.after);
  const [editor, setEditor] = useState<{ day: number; stopId: string; action: 'time' | 'place' } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [search, setSearch] = useState('');
  const [editError, setEditError] = useState('');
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
  const changedDays = draftAfter.filter(day => JSON.stringify(day) !== JSON.stringify(preview.before.find(old => old.day_number === day.day_number)));
  const beforeKm = preview.before.reduce((sum, day) => sum + calculateStopsPathKm(day.stops, pois, true), 0);
  const afterKm = draftAfter.reduce((sum, day) => sum + calculateStopsPathKm(day.stops, pois, true), 0);
  const beforeCost = computeTripBudgetSummary(preview.before, pois, peopleCount).totalCost;
  const afterCost = computeTripBudgetSummary(draftAfter, pois, peopleCount).totalCost;
  const beforeStops = preview.before.flatMap(day => day.stops).filter(stop => stop.stop_type !== 'rest');
  const afterStops = draftAfter.flatMap(day => day.stops).filter(stop => stop.stop_type !== 'rest');
  const missingCosts = afterStops.filter(stop => (stop.poi_id ? pois.get(stop.poi_id)?.estimatedCost : null) == null).length;
  const openingWarnings = draftAfter.flatMap(day => day.stops.map(stop => ({ day: day.day_number, title: stop.title,
    check: checkStopOpeningHours(stop, stop.poi_id ? pois.get(stop.poi_id) : undefined, day.date),
  }))).filter(({ check }) => check.warningMessage);
  const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + ' ₫';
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
  return <AppModalShell title={preview.title} titleId="optimization-preview-title" subtitle="Chỉnh bản đề xuất; lịch chỉ đổi sau khi bạn áp dụng."
    maxWidthClass="max-w-3xl" onClose={onClose}
    footer={<><AppPillButton onClick={onClose}>Giữ lịch hiện tại</AppPillButton><AppPillButton variant="primary" disabled={stale || !changedDays.length || Boolean(editor)} onClick={() => onApply(draftAfter)}>Áp dụng và lưu</AppPillButton></>}>
    <div className="space-y-4 text-sm text-neutral-800">
      <div className="flex items-start gap-3 rounded-2xl bg-neutral-50 p-4">
        <div className="flex flex-1 flex-wrap gap-x-6 gap-y-3 tabular-nums">
          <p><span className="block text-xs text-neutral-600">Quãng đường tham khảo</span><strong>{beforeKm.toFixed(1)} → {afterKm.toFixed(1)} km</strong></p>
          <p><span className="block text-xs text-neutral-600">Dự trù · {peopleCount} khách</span><strong>{money(beforeCost)} → {money(afterCost)}</strong></p>
          <p><span className="block text-xs text-neutral-600">Địa điểm trong lịch</span><strong>{beforeStops.length} → {afterStops.length} điểm</strong></p>
        </div>
        <InfoDisclosure label="Hướng dẫn chỉnh bản xem trước"><span className="block">Bấm từng điểm để sửa giờ hoặc đổi địa điểm tại chỗ. Có thể chỉnh nhiều điểm rồi bấm Áp dụng và lưu để chốt toàn bộ.</span><span className="mt-2 block">{preview.description} {preview.reviewNotes}</span><span className="mt-2 block">Quãng đường và chi phí là tham khảo; chưa gồm vé xe, giao thông hoặc độ đông trực tiếp. Giữ phương tiện đã chọn; chặng đổi có thể cần xác nhận lại.</span></InfoDisclosure>
      </div>
      {missingCosts > 0 && <p className="text-xs text-neutral-600">{missingCosts} điểm chưa có giá; dự trù chỉ cộng giá đã biết.</p>}
      {openingWarnings.length > 0 && <div role="status" className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <span>{openingWarnings.length} điểm cần kiểm tra giờ mở cửa</span><InfoDisclosure label="Chi tiết cảnh báo giờ mở cửa" align="left"><ul className="space-y-2">{openingWarnings.map((warning, index) => <li key={index}>Ngày {warning.day} · {warning.title}: {warning.check.warningMessage}</li>)}</ul></InfoDisclosure>
      </div>}
      {stale && <p role="alert" className="text-rose-800">Lịch đã thay đổi trong lúc xem. Đóng và tạo lại phương án từ lịch mới.</p>}
      {!changedDays.length && <p role="status" className="text-xs text-neutral-600">Chưa có thay đổi. Bạn có thể chỉnh từng điểm bên dưới.</p>}
      {draftAfter.map(day => {
        const before = preview.before.find(old => old.day_number === day.day_number);
        return <section key={day.day_id} className="space-y-3">
          <h4 className="font-semibold text-neutral-950">{day.title?.startsWith(`Ngày ${day.day_number}`) ? day.title : `Ngày ${day.day_number}${day.title ? ` · ${day.title}` : ''}`}</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            {[{ label: 'Hiện tại', day: before }, { label: 'Đề xuất', day }].map(({ label, day: version }) => <div key={label}>
              <p className="mb-2 text-xs font-semibold text-neutral-600">{label}</p>
              <ol className="space-y-2">{version?.stops.map((stop, index) => {
                const original = findPreviewStop(preview.before, stop);
                const identity = original?.stop.stop_id || stop.stop_id;
                const target = findPreviewStop(draftAfter, stop);
                const highlighted = identity === (hoveredId || selectedId);
                const moved = original && target && (original.index !== target.index || original.day.day_number !== target.day.day_number);
                return <li key={stop.stop_id} data-preview-stop={identity} data-highlighted={highlighted}
                  onMouseEnter={() => setHoveredId(identity)} onMouseLeave={() => setHoveredId(null)} onFocus={() => setHoveredId(identity)} onBlur={() => setHoveredId(null)}
                  className={`rounded-xl px-3 py-2 transition-colors ${highlighted ? 'bg-emerald-50/40 ring-2 ring-emerald-600/70' : 'bg-neutral-50'}`}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs text-neutral-500">
                    <span>#{index + 1}</span>{moved && <span className="rounded-full bg-white px-2 py-0.5 text-emerald-800">{original.day.day_number !== target.day.day_number ? `Ngày ${original.day.day_number} → ${target.day.day_number} · ` : ''}#{original.index + 1} → #{target.index + 1}</span>}
                  </div>
                  {label === 'Hiện tại' ? <>
                    <button type="button" disabled={stale || !target} onClick={() => activate(stop, 'time')}
                      aria-label={`Sửa giờ ${stop.title}, ngày ${day.day_number}`} className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-50">
                      <span className="block text-xs tabular-nums text-neutral-600">{stop.start_time && stop.end_time ? `${stop.start_time}–${stop.end_time}` : 'Chưa đặt giờ'} · Sửa giờ</span><span>{stop.title}</span>
                    </button>
                    {stop.stop_type !== 'rest' && <button type="button" disabled={stale || !target} onClick={() => activate(stop, 'place')}
                      aria-label={`Đổi địa điểm ${stop.title}, ngày ${day.day_number}`} className="mt-1 min-h-8 rounded-lg text-xs font-semibold text-emerald-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-50">Đổi địa điểm</button>}
                    {inlineEditor(stop)}
                  </> : <><span className="block text-xs tabular-nums text-neutral-600">{stop.start_time && stop.end_time ? `${stop.start_time}–${stop.end_time}` : 'Chưa đặt giờ'}</span><span>{stop.title}</span></>}
                </li>;
              })}</ol>
            </div>)}
          </div>
        </section>;
      })}
    </div>
  </AppModalShell>;
}
