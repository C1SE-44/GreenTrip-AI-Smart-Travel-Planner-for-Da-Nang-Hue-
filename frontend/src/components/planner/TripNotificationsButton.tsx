import { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import type { TripItinerary } from '@/services/itineraryService';
import type { CentralVietnamAdvisory } from '@/utils/centralVietnamAdvisories';
import { tripStartDate, vietnamNow } from '@/utils/tripDates';
import ExpiredTripBanner from './ExpiredTripBanner';
import CentralVietnamAdvisoryBanner from './CentralVietnamAdvisoryBanner';
import { packingNotification } from '@/utils/packingReminders';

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

export default function TripNotificationsButton({
  trip,
  plan,
  onUpdateTrip,
  onPlanUpdated,
  onOpenWhen,
  advisories = [],
  onOpenChecklist,
  onAddHueDay,
  onSwapOutdoorForRain,
}: TripNotificationsButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [, refreshPacking] = useState(0);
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

  const start = tripStartDate(trip.startDate);
  const isExpired = Boolean(start && start < vietnamNow().date);
  const totalCount = (isExpired ? 1 : 0) + advisories.length + (packingMissing ? 1 : 0);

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
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`Thông báo chuyến đi (${totalCount})`}
        title={`Thông báo & lưu ý chuyến đi (${totalCount})`}
        className={`relative min-h-9 h-9 px-2 rounded-full border inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
          isOpen
            ? 'border-neutral-950 bg-neutral-950 text-white'
            : isExpired
              ? 'border-transparent bg-amber-50/90 text-amber-900 hover:bg-amber-100/80'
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
          aria-label="Thông báo & lưu ý chuyến đi"
          className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(440px,calc(100vw-24px))] rounded-2xl border border-neutral-200 bg-white shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell size={15} className="text-amber-700" aria-hidden="true" />
              <h2 className="text-sm font-bold text-neutral-950">
                Thông báo chuyến đi ({totalCount})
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

          <div className="max-h-[min(70vh,480px)] overflow-y-auto p-3 space-y-2.5">
            {packingMissing > 0 && <div className="rounded-xl bg-neutral-50 p-3"><p className="text-sm font-semibold">Hành trang còn thiếu {packingMissing} món</p><button type="button" className="mt-2 min-h-10 rounded-full px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50" onClick={() => { setIsOpen(false); onOpenChecklist?.(); }}>Chuẩn bị hành trang</button></div>}
            {totalCount === 0 && <p className="p-3 text-sm text-neutral-600">Chưa có thông báo mới.</p>}
            {isExpired && (
              <div className="overflow-hidden rounded-xl border border-amber-200">
                <ExpiredTripBanner
                  trip={trip}
                  plan={plan}
                  onUpdateTrip={onUpdateTrip}
                  onPlanUpdated={(next) => {
                    onPlanUpdated?.(next);
                    setIsOpen(false);
                  }}
                  onOpenWhen={onOpenWhen}
                />
              </div>
            )}

            {advisories.length > 0 && (
              <CentralVietnamAdvisoryBanner
                advisories={advisories}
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
