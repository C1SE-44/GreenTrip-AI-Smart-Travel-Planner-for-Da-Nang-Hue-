import React, { useEffect, useState } from 'react';
import {
  Backpack,
  BatteryCharging,
  Check,
  Clock,
  CloudRain,
  CreditCard,
  Download,
  Droplets,
  Footprints,
  Glasses,
  Pill,
  Plus,
  Printer,
  RotateCcw,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sun,
  Trash2,
  Umbrella,
  Waves,
  Wind,
} from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import type { TripItinerary } from '@/services/itineraryService';
import { AppModalShell, AppSegmentedTrack } from '@/components/ui';
import { downloadTripIcs, getPackingItemsForSeason, inferWeatherSeasonFromTrip, loadPackingState, savePackingState, subscribePackingAccountSwitch, type WeatherSeason } from '@/utils/tripExportAndChecklist';
import { PACKING_REMINDERS, loadPackingExtras, savePackingExtras, type PackingExtras } from '@/utils/packingReminders';
import { detectTripWeatherCities, fetchCityWeatherForecast, type CityWeatherForecast } from '@/services/weatherService';

export interface EcoPackingChecklistModalProps {
  trip: Pick<UserTrip, 'id' | 'title' | 'destination' | 'startDate' | 'flexibleMonth'>;
  isOpen: boolean;
  onClose: () => void;
}

const GROUP_TITLES = {
  'green-core': 'Thiết yếu',
  weather: 'Theo thời tiết',
  culture: 'Trang phục',
  personal: 'Đồ cá nhân',
} as const;

function getPackingItemIcon(id: string) {
  switch (id) {
    case 'id-wallet': return CreditCard;
    case 'powerbank': return BatteryCharging;
    case 'personal-meds': return Pill;
    case 'refill-bottle': return Droplets;
    case 'tote-bag': return ShoppingBag;
    case 'modest-attire': return Shirt;
    case 'walking-shoes':
    case 'waterproof-shoes': return Footprints;
    case 'rain-suit-2piece': return CloudRain;
    case 'compact-umbrella': return Umbrella;
    case 'waterproof-pouch': return Smartphone;
    case 'light-windbreaker': return Wind;
    case 'reef-sunscreen': return Sun;
    case 'sun-hat-glasses': return Glasses;
    case 'swimwear-microfiber': return Waves;
    default: return Backpack;
  }
}

export default function EcoPackingChecklistModal({ trip, isOpen, onClose }: EcoPackingChecklistModalProps) {
  const defaultSeason = inferWeatherSeasonFromTrip(trip);
  const [saved, setSaved] = useState(() => loadPackingState(trip.id, defaultSeason));
  const [extras, setExtras] = useState<PackingExtras>(() => loadPackingExtras(trip.id));
  const [newItem, setNewItem] = useState('');
  const [notice, setNotice] = useState('');
  const [liveWeather, setLiveWeather] = useState<CityWeatherForecast | null>(null);

  useEffect(() => {
    const restore = () => {
      setSaved(loadPackingState(trip.id, defaultSeason));
      setExtras(loadPackingExtras(trip.id));
      setNewItem('');
      setNotice('');
    };
    restore();
    const unsubscribe = subscribePackingAccountSwitch(restore);
    window.addEventListener('storage', restore);
    return () => { unsubscribe(); window.removeEventListener('storage', restore); };
  }, [trip.id, defaultSeason, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    const primaryCity = detectTripWeatherCities(trip)[0];
    void fetchCityWeatherForecast(primaryCity, controller.signal).then((forecast) => {
      if (!forecast || controller.signal.aborted) return;
      setLiveWeather(forecast);
      const current = loadPackingState(trip.id, defaultSeason);
      const suggestedSeason: WeatherSeason = forecast.shouldPreferIndoor ? 'rainy' : 'sunny';
      if (current.checkedIds.length === 0 && current.season !== suggestedSeason) {
        const updated = { ...current, season: suggestedSeason };
        if (savePackingState(trip.id, updated)) {
          setSaved(updated);
        }
      }
    });
    return () => controller.abort();
  }, [isOpen, trip, defaultSeason]);

  const visibleItems = [...getPackingItemsForSeason(saved.season), ...extras.items.map(item => ({ ...item, hint: '', group: 'personal' as const }))];
  const checkedSet = new Set(saved.checkedIds);
  const completedCount = visibleItems.filter(item => checkedSet.has(item.id)).length;
  const progressPct = visibleItems.length ? Math.round(completedCount / visibleItems.length * 100) : 0;
  const persist = (checkedIds: string[], season: WeatherSeason) => {
    const next = { checkedIds, season };
    if (savePackingState(trip.id, next)) { setSaved(next); setNotice(''); }
    else setNotice('Chưa lưu được trên thiết bị. Hãy thử lại.');
  };
  const updateExtras = (next: PackingExtras) => {
    if (savePackingExtras(trip.id, next)) { setExtras(next); setNotice(''); return true; }
    setNotice('Chưa lưu được trên thiết bị. Hãy thử lại.');
    return false;
  };

  if (!isOpen) return null;

  const showTimePicker = extras.reminder === 'morning' || extras.reminder === 'evening';
  const defaultTimeForMode = extras.reminder === 'morning' ? '07:00' : '20:00';

  return <AppModalShell
    title="Hành trang chuyến đi"
    titleId="eco-packing-title"
    subtitle={
      liveWeather
        ? `${liveWeather.cityName} hiện ${Math.round(liveWeather.currentTempC)}°C · ${liveWeather.currentCondition}`
        : (trip.destination || 'Đà Nẵng & Huế')
    }
    maxWidthClass="max-w-2xl"
    onClose={onClose}
    closeLabel="Đóng checklist hành trang"
    footer={<button type="button" onClick={onClose} className="min-h-10 rounded-full bg-[#1D1D1F] hover:bg-neutral-800 px-6 text-xs font-semibold text-white cursor-pointer transition">Xong</button>}
  >
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AppSegmentedTrack
          value={saved.season}
          onChange={next => persist(saved.checkedIds, next)}
          options={[{ id: 'sunny', label: 'Trời nắng / Biển' }, { id: 'rainy', label: 'Trời mưa' }]}
          ariaLabel="Chọn chế độ thời tiết"
          variant="elevated"
          size="md"
        />
        <div className="flex items-center gap-3">
          <span role="status" className="text-xs font-semibold text-[#1D1D1F] tabular-nums">
            {completedCount}/{visibleItems.length} món
          </span>
          <button
            type="button"
            onClick={() => persist([], defaultSeason)}
            className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] cursor-pointer transition"
          >
            <RotateCcw size={12} />Đặt lại
          </button>
        </div>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06]" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ chuẩn bị">
        <div className="h-full rounded-full bg-[#047857] transition-all duration-300" style={{ width: `${progressPct}%` }} />
      </div>

      {(['green-core', 'weather', 'culture', 'personal'] as const).map(group => {
        const groupItems = visibleItems.filter(item => item.group === group);
        if (group === 'personal' && groupItems.length === 0) return null;
        return (
          <section key={group} className="space-y-2.5">
            <h4 className="text-xs font-semibold text-[#6E6E73]">{GROUP_TITLES[group]}</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {groupItems.map(item => {
                const checked = checkedSet.has(item.id);
                const ItemIcon = getPackingItemIcon(item.id);
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={checked}
                    onClick={() => persist(checked ? saved.checkedIds.filter(id => id !== item.id) : [...saved.checkedIds, item.id], saved.season)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        persist(checked ? saved.checkedIds.filter(id => id !== item.id) : [...saved.checkedIds, item.id], saved.season);
                      }
                    }}
                    className={`group/tile relative flex flex-col justify-between gap-3 rounded-2xl border p-3.5 min-h-[88px] select-none cursor-pointer transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      checked
                        ? 'border-emerald-600/30 bg-emerald-50/75'
                        : 'border-black/[0.07] bg-white hover:border-black/[0.15] hover:bg-[#F5F5F7]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition ${
                        checked ? 'bg-emerald-700 text-white' : 'bg-[#F5F5F7] text-[#1D1D1F]'
                      }`}>
                        <ItemIcon size={16} aria-hidden="true" />
                      </span>
                      <div className="flex items-center gap-1">
                        {item.group === 'personal' && (
                          <button
                            type="button"
                            aria-label={'Xóa món ' + item.label}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (updateExtras({ ...extras, items: extras.items.filter(i => i.id !== item.id) })) {
                                persist(saved.checkedIds.filter(id => id !== item.id), saved.season);
                              }
                            }}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#86868B] hover:bg-rose-50 hover:text-rose-600 opacity-0 group-hover/tile:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        )}
                        <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full border transition ${
                          checked
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-black/[0.18] bg-white text-transparent'
                        }`}>
                          <Check size={11} strokeWidth={2.5} aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                    <span className={`text-xs font-semibold leading-snug ${checked ? 'text-emerald-950' : 'text-[#1D1D1F]'}`}>
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <form
        className="flex gap-2"
        onSubmit={event => {
          event.preventDefault();
          const label = newItem.trim();
          if (!label || extras.items.length >= 100) return;
          if (updateExtras({ ...extras, items: [...extras.items, { id: 'personal-' + crypto.randomUUID(), label }] })) {
            setNewItem('');
          }
        }}
      >
        <input
          aria-label="Thêm đồ cá nhân"
          value={newItem}
          onChange={event => setNewItem(event.target.value)}
          maxLength={80}
          placeholder="Thêm đồ cá nhân (vd: Tai nghe, Hộ chiếu…)"
          className="min-w-0 flex-1 h-10 rounded-xl bg-[#F5F5F7] px-3.5 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:outline-none focus:ring-2 focus:ring-emerald-700"
        />
        <button
          type="submit"
          disabled={!newItem.trim() || extras.items.length >= 100}
          className="inline-flex h-10 items-center gap-1 rounded-xl bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 cursor-pointer transition"
        >
          <Plus size={14} />Thêm
        </button>
      </form>

      <section className="rounded-2xl bg-[#F5F5F7]/80 p-3.5 ring-1 ring-black/[0.04] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-[#1D1D1F]">Nhắc chuẩn bị hành trang</h4>
          {showTimePicker && (
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6E73]">
              <Clock size={12} className="text-[#047857]" aria-hidden="true" />
              <span>Lúc</span>
              <input
                type="time"
                aria-label="Giờ nhắc chuẩn bị"
                value={extras.reminderTime || defaultTimeForMode}
                onChange={(e) => updateExtras({ ...extras, reminderTime: e.target.value })}
                className="h-7 rounded-lg bg-white px-2 text-xs font-semibold text-[#1D1D1F] ring-1 ring-black/[0.08] focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PACKING_REMINDERS.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={extras.reminder === item.id}
              onClick={() => updateExtras({ ...extras, reminder: item.id })}
              className={`h-8 rounded-full px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                extras.reminder === item.id
                  ? 'bg-[#047857] text-white'
                  : 'bg-white text-[#6E6E73] ring-1 ring-black/[0.06] hover:text-[#1D1D1F]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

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

