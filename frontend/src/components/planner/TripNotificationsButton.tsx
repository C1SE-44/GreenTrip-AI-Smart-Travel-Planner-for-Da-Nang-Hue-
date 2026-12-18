import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CloudRain, Sun, X } from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import type { TripItinerary } from '@/services/itineraryService';
import type { CentralVietnamAdvisory } from '@/utils/centralVietnamAdvisories';
import CentralVietnamAdvisoryBanner from './CentralVietnamAdvisoryBanner';
import { packingNotification } from '@/utils/packingReminders';
import {
  detectTripWeatherCities,
  fetchCityWeatherForecast,
  type CityWeatherForecast,
} from '@/services/weatherService';

export interface TripNotificationsButtonProps {
  trip: UserTrip;
  plan?: TripItinerary | null;
  onUpdateTrip?: (updatedTrip: UserTrip) => void;
  onPlanUpdated?: (updatedPlan: TripItinerary) => void;
  onOpenWhen?: () => void;
  advisories?: CentralVietnamAdvisory[];
  onOpenChecklist?: () => void;
  onAddHueDay?: () => void;
  onSwapOutdoorForRain?: () => void;
}

function formatShortForecastDay(isoDate: string, idx: number): string {
  if (idx === 0) return 'Hôm nay';
  if (idx === 1) return 'Ngày mai';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export default function TripNotificationsButton({
  trip,
  plan,
  advisories = [],
  onOpenChecklist,
  onAddHueDay,
  onSwapOutdoorForRain,
}: TripNotificationsButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [, refreshPacking] = useState(0);
  const [forecasts, setForecasts] = useState<CityWeatherForecast[]>([]);

  const targetCities = useMemo(() => detectTripWeatherCities(trip, plan), [trip, plan]);
  const targetCitiesKey = targetCities.join(',');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void Promise.all(
      targetCities.map((cityKey) => fetchCityWeatherForecast(cityKey, controller.signal)),
    ).then((results) => {
      if (!active) return;
      const valid = results.filter((item): item is CityWeatherForecast => item !== null);
      if (valid.length > 0) setForecasts(valid);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [targetCitiesKey, targetCities]);

  useEffect(() => {
    const update = () => refreshPacking(value => value + 1);
    const onTick = () => {
      if (!document.hidden) update();
    };
    window.addEventListener('packing-change', update);
    window.addEventListener('auth-change', update);
    window.addEventListener('storage', update);
    document.addEventListener('visibilitychange', onTick);
    const timer = window.setInterval(onTick, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onTick);
      window.removeEventListener('packing-change', update);
      window.removeEventListener('auth-change', update);
      window.removeEventListener('storage', update);
    };
  }, []);
  const packingMissing = packingNotification(trip, isOpen);

  const visibleAdvisories = useMemo(
    () =>
      forecasts.length > 0
        ? advisories.filter((adv) => adv.id !== 'rainy-season-central')
        : advisories,
    [advisories, forecasts.length],
  );

  const hasLiveRainAlert = forecasts.some((f) => f.shouldPreferIndoor);
  const totalCount =
    visibleAdvisories.length +
    (packingMissing ? 1 : 0) +
    (forecasts.length > 0 && hasLiveRainAlert ? 1 : 0);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);


  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-guide="trip-notifications"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`Thông báo chuyến đi (${totalCount})`}
        title={`Thông báo & thời tiết (${totalCount})`}
        className={`relative min-h-9 h-9 px-2 rounded-full border inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
          isOpen
            ? 'border-neutral-950 bg-neutral-950 text-white'
            : 'border-transparent bg-transparent text-neutral-700 hover:bg-black/[0.05] hover:text-neutral-950'
        }`}
      >
        <Bell size={15} aria-hidden="true" />
        <span aria-hidden={totalCount === 0} className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-xs font-bold text-white ${totalCount === 0 ? 'opacity-0' : ''}`}>
          {totalCount}
        </span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Thông báo & thời tiết chuyến đi"
          className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(440px,calc(100vw-24px))] rounded-2xl border border-black/[0.08] bg-white shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell size={15} className="text-[#047857]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#1D1D1F]">
                Thông báo &amp; thời tiết
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Đóng thông báo"
              className="h-8 w-8 rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 inline-flex items-center justify-center transition cursor-pointer"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="max-h-[min(70vh,500px)] overflow-y-auto p-3 space-y-2.5">
            {forecasts.map((forecast) => {
              const WeatherIcon = forecast.shouldPreferIndoor ? CloudRain : Sun;
              return (
                <div
                  key={forecast.cityKey}
                  className="rounded-2xl bg-[#F5F5F7]/75 p-3.5 ring-1 ring-black/[0.05]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          forecast.shouldPreferIndoor
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-white text-[#047857] ring-1 ring-black/[0.05]'
                        }`}
                      >
                        <WeatherIcon size={14} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1D1D1F] truncate">
                          Thời tiết {forecast.cityName}
                        </p>
                        <p className="text-[11px] text-[#6E6E73] truncate">
                          {forecast.currentCondition}
                        </p>
                      </div>
                    </div>
                    <span className="text-base font-bold text-[#1D1D1F] tabular-nums shrink-0">
                      {Math.round(forecast.currentTempC)}°C
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[#1D1D1F]">
                    {forecast.todaySummary}
                  </p>

                  {forecast.days.length > 0 && (
                    <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                      {forecast.days.slice(0, 4).map((d, idx) => (
                        <div
                          key={d.date}
                          className="rounded-xl bg-white px-2 py-1.5 text-center ring-1 ring-black/[0.04]"
                        >
                          <span className="block text-[10px] font-medium text-[#86868B]">
                            {formatShortForecastDay(d.date, idx)}
                          </span>
                          <span className="mt-0.5 block text-[11px] font-semibold text-[#1D1D1F] tabular-nums">
                            {Math.round(d.tempMinC)}°–{Math.round(d.tempMaxC)}°
                          </span>
                          <span
                            className={`mt-0.5 block text-[10px] font-medium tabular-nums ${
                              d.rainProbPct >= 50 ? 'text-amber-700' : 'text-[#047857]'
                            }`}
                          >
                            Mưa {Math.round(d.rainProbPct)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {onOpenChecklist && (
              <div className="rounded-xl bg-[#F5F5F7] p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#1D1D1F]">Hành trang xanh</p>
                  <p className="text-[11px] text-[#6E6E73]">
                    {packingMissing > 0 ? `Còn thiếu ${packingMissing} món gợi ý` : 'Đã sẵn sàng theo thời tiết'}
                  </p>
                </div>
                <button
                  type="button"
                  data-guide="eco-packing"
                  className="shrink-0 min-h-8 rounded-full bg-white px-3 text-xs font-semibold text-[#047857] ring-1 ring-black/[0.06] hover:bg-emerald-50 cursor-pointer"
                  onClick={() => { setIsOpen(false); onOpenChecklist(); }}
                >
                  Mở checklist
                </button>
              </div>
            )}
            {forecasts.length === 0 && totalCount === 0 && <p className="p-3 text-sm text-neutral-600">Chưa có thông báo mới.</p>}

            {visibleAdvisories.length > 0 && (
              <CentralVietnamAdvisoryBanner
                advisories={visibleAdvisories}
                stacked
                onOpenChecklist={
                  onOpenChecklist
                    ? () => {
                        setIsOpen(false);
                        onOpenChecklist();
                      }
                    : undefined
                }
                onAddHueDay={
                  onAddHueDay
                    ? () => {
                        setIsOpen(false);
                        onAddHueDay();
                      }
                    : undefined
                }
                onSwapOutdoorForRain={
                  onSwapOutdoorForRain
                    ? () => {
                        setIsOpen(false);
                        onSwapOutdoorForRain();
                      }
                    : undefined
                }
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
