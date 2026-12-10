import React, { useEffect, useState } from 'react';
import { Backpack, Download, Printer, RotateCcw, Plus, Trash2 } from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import type { TripItinerary } from '@/services/itineraryService';
import { AppModalShell, AppSegmentedTrack } from '@/components/ui';
import { downloadTripIcs, getPackingItemsForSeason, inferWeatherSeasonFromTrip, loadPackingState, savePackingState, subscribePackingAccountSwitch, type WeatherSeason } from '@/utils/tripExportAndChecklist';
import { PACKING_REMINDERS, loadPackingExtras, savePackingExtras, type PackingExtras } from '@/utils/packingReminders';
export interface EcoPackingChecklistModalProps {
  trip: Pick<UserTrip, 'id' | 'title' | 'destination' | 'startDate' | 'flexibleMonth'>;
  isOpen: boolean;
  onClose: () => void;
}
const GROUP_TITLES = { 'green-core': 'Hành trang xanh', weather: 'Theo thời tiết', culture: 'Di sản & di chuyển', personal: 'Đồ cá nhân' };
export default function EcoPackingChecklistModal({ trip, isOpen, onClose }: EcoPackingChecklistModalProps) {
  const defaultSeason = inferWeatherSeasonFromTrip(trip);
  const [saved, setSaved] = useState(() => loadPackingState(trip.id, defaultSeason));
  const [extras, setExtras] = useState<PackingExtras>(() => loadPackingExtras(trip.id));
  const [newItem, setNewItem] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const restore = () => { setSaved(loadPackingState(trip.id, defaultSeason)); setExtras(loadPackingExtras(trip.id)); setNewItem(''); setNotice(''); };
    restore();
    const unsubscribe = subscribePackingAccountSwitch(restore);
    window.addEventListener('storage', restore);
    return () => { unsubscribe(); window.removeEventListener('storage', restore); };
  }, [trip.id, defaultSeason, isOpen]);
  const visibleItems = [...getPackingItemsForSeason(saved.season), ...extras.items.map(item => ({ ...item, hint: '', group: 'personal' as const }))];
  const checkedSet = new Set(saved.checkedIds);
  const completedCount = visibleItems.filter(item => checkedSet.has(item.id)).length;
  const progressPct = visibleItems.length ? Math.round(completedCount / visibleItems.length * 100) : 0;
  const persist = (checkedIds: string[], season: WeatherSeason) => { const next = { checkedIds, season }; if (savePackingState(trip.id, next)) { setSaved(next); setNotice(''); } else setNotice('Chưa lưu được trên thiết bị. Hãy thử lại.'); };
  const updateExtras = (next: PackingExtras) => { if (savePackingExtras(trip.id, next)) { setExtras(next); setNotice(''); return true; } setNotice('Chưa lưu được trên thiết bị. Hãy thử lại.'); return false; };
  if (!isOpen) return null;
  return <AppModalShell title="Hành trang chuyến đi" titleId="eco-packing-title" subtitle={(trip.destination || 'Đà Nẵng & Huế') + ' · Lưu riêng trên thiết bị này'} maxWidthClass="max-w-2xl" onClose={onClose} closeLabel="Đóng checklist hành trang xanh" footer={<button type="button" onClick={onClose} className="min-h-10 rounded-full bg-neutral-950 px-5 text-sm font-semibold text-white">Xong</button>}>
    <div className="space-y-6">
      <AppSegmentedTrack value={saved.season} onChange={next => persist(saved.checkedIds, next)} options={[{ id: 'sunny', label: 'Mùa nắng / Biển' }, { id: 'rainy', label: 'Mùa mưa miền Trung' }]} ariaLabel="Chọn chế độ thời tiết" variant="elevated" size="md" />
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h4 className="text-base font-semibold">Bạn đã có sẵn những món nào?</h4><button type="button" onClick={() => persist([], defaultSeason)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"><RotateCcw size={13} />Đặt lại</button></div>
        <p role="status" className="text-sm text-neutral-700 tabular-nums">{completedCount === visibleItems.length ? 'Đã chuẩn bị đủ 100%' : 'Đã có ' + completedCount + '/' + visibleItems.length + ' món · Còn thiếu ' + (visibleItems.length - completedCount) + ' món'}</p>
        <progress aria-label="Tiến độ chuẩn bị" value={progressPct} max={100} className="h-1.5 w-full accent-emerald-700" />
      </section>
      {(['green-core', 'weather', 'culture', 'personal'] as const).map(group => <section key={group} className="space-y-2"><h4 className="text-xs font-semibold text-neutral-600">{GROUP_TITLES[group]}</h4>{visibleItems.filter(item => item.group === group).map(item => <div key={item.id} className={'flex items-center gap-2 rounded-2xl p-3 ' + (checkedSet.has(item.id) ? 'bg-emerald-50' : 'bg-[#F5F5F7]')}><label className="flex flex-1 cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-700" checked={checkedSet.has(item.id)} onChange={() => persist(checkedSet.has(item.id) ? saved.checkedIds.filter(id => id !== item.id) : [...saved.checkedIds, item.id], saved.season)} /><span><span className="text-sm font-medium text-neutral-950">{item.label}</span>{item.hint && <span className="mt-0.5 block text-xs text-neutral-600">{item.hint}</span>}</span></label>{item.group === 'personal' && <button type="button" aria-label={'Xóa món ' + item.label} onClick={() => { if (updateExtras({ ...extras, items: extras.items.filter(i => i.id !== item.id) })) persist(saved.checkedIds.filter(id => id !== item.id), saved.season); }} className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-600 hover:bg-white"><Trash2 size={15} /></button>}</div>)}</section>)}
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); const label = newItem.trim(); if (!label || extras.items.length >= 100) return; if (updateExtras({ ...extras, items: [...extras.items, { id: 'personal-' + crypto.randomUUID(), label }] })) setNewItem(''); }}><input aria-label="Tên món cá nhân" value={newItem} onChange={event => setNewItem(event.target.value)} maxLength={80} placeholder="Tên món cá nhân…" className="min-w-0 flex-1 rounded-xl bg-neutral-100 px-3 text-sm" /><button type="submit" disabled={!newItem.trim() || extras.items.length >= 100} className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold disabled:opacity-40"><Plus size={15} />Thêm món cá nhân</button></form>
      <section className="space-y-3"><h4 className="text-sm font-semibold">Bạn muốn GreenTrip nhắc chuẩn bị khi nào?</h4><div className="flex flex-wrap gap-2">{PACKING_REMINDERS.map(item => <button key={item.id} type="button" aria-pressed={extras.reminder === item.id} onClick={() => updateExtras({ ...extras, reminder: item.id })} className={'min-h-10 rounded-full px-3 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-emerald-700 ' + (extras.reminder === item.id ? 'bg-emerald-800 text-white' : 'bg-neutral-100 text-neutral-700')}>{item.label}</button>)}</div><p className="text-xs text-neutral-600">Lời nhắc xuất hiện trong thông báo chuyến đi khi bạn mở GreenTrip. Chuyến linh hoạt sẽ nhắc khi mở thông báo; chọn ngày để có mốc cụ thể.</p></section>
      {notice && <p role="alert" className="text-sm text-red-800">{notice}</p>}
    </div>
  </AppModalShell>;
}

export interface TripExportToolbarProps {
  trip: Pick<UserTrip, 'id' | 'title' | 'destination' | 'startDate' | 'flexibleMonth'>;
  plan: TripItinerary;
  onBeforePrint?: () => void;
  className?: string;
  isChecklistOpen?: boolean;
  onChecklistOpenChange?: (open: boolean) => void;
}

export function TripExportToolbar({
  trip,
  plan,
  onBeforePrint,
  className = '',
  isChecklistOpen,
  onChecklistOpenChange,
}: TripExportToolbarProps) {
  const [internalChecklistOpen, setInternalChecklistOpen] = useState(false);
  const [exportNotice, setExportNotice] = useState('');

  const showPackingModal = isChecklistOpen ?? internalChecklistOpen;
  const setShowPackingModal = (open: boolean) => {
    setInternalChecklistOpen(open);
    onChecklistOpenChange?.(open);
  };

  const handleExportIcs = () => {
    const { eventCount } = downloadTripIcs(plan, trip);
    setExportNotice(
      eventCount > 0
        ? `Đã tải lịch .ics (${eventCount} hoạt động, múi giờ Việt Nam).`
        : 'Đã tải lịch .ics trống (chưa có điểm dừng trong lịch).'
    );
    window.setTimeout(() => setExportNotice(''), 3500);
  };

  const handlePrint = () => {
    onBeforePrint?.();
    window.setTimeout(() => window.print(), 80);
  };

  return (
    <>
      <div className={`no-print space-y-2 ${className}`}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPackingModal(true)}
            className="min-h-8 px-2.5 rounded-full border border-emerald-700/30 bg-emerald-50/70 hover:bg-emerald-100/70 hover:border-emerald-800 text-xs font-bold text-emerald-900 inline-flex items-center gap-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            title="Mở checklist hành trang xanh theo thời tiết"
          >
            <Backpack size={13} className="shrink-0" />
            <span>Hành trang xanh</span>
          </button>

          <button
            type="button"
            onClick={handleExportIcs}
            className="min-h-8 px-2.5 rounded-full border border-neutral-300 bg-white hover:border-neutral-900 hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center gap-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            title="Tải tệp lịch .ics (múi giờ Asia/Ho_Chi_Minh)"
          >
            <Download size={13} className="shrink-0" />
            <span>Xuất .ics</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="min-h-8 px-2.5 rounded-full border border-neutral-300 bg-white hover:border-neutral-900 hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center gap-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            title="In hoặc lưu PDF lịch trình chuyến đi"
          >
            <Printer size={13} className="shrink-0" />
            <span>In / PDF</span>
          </button>
        </div>

        {exportNotice && (
          <div
            role="status"
            aria-live="polite"
            className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900"
          >
            {exportNotice}
          </div>
        )}
      </div>

      <EcoPackingChecklistModal
        trip={trip}
        isOpen={showPackingModal}
        onClose={() => setShowPackingModal(false)}
      />
    </>
  );
}

