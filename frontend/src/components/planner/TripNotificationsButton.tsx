import { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import type { TripItinerary } from '@/services/itineraryService';
import type { CentralVietnamAdvisory } from '@/utils/centralVietnamAdvisories';
import { tripStartDate, vietnamNow } from '@/utils/tripDates';
import ExpiredTripBanner from './ExpiredTripBanner';
import CentralVietnamAdvisoryBanner from './CentralVietnamAdvisoryBanner';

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

  const start = tripStartDate(trip.startDate);
  const isExpired = Boolean(start && start < vietnamNow().date);
  const totalCount = (isExpired ? 1 : 0) + advisories.length;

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

  if (totalCount === 0) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`Thông báo chuyến đi (${totalCount})`}
        title={`Thông báo & lưu ý chuyến đi (${totalCount})`}
        className={`relative min-h-[40px] min-w-[40px] px-2.5 rounded-full border inline-flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
          isOpen
            ? 'border-neutral-950 bg-neutral-950 text-white'
            : isExpired
              ? 'border-amber-300 bg-amber-50/90 text-amber-950 hover:border-amber-500'
              : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-950 hover:bg-neutral-50'
        }`}
      >
        <Bell size={15} aria-hidden="true" />
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-600 px-1 text-[11px] font-bold text-white">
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
