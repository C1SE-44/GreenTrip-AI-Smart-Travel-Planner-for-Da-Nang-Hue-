import { useEffect, useState } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import { AppModalShell, AppPillButton } from '@/components/ui';
import type { UserTrip } from '@/pages/ExplorePage';
import { getTripIdeaIds } from './tripIdeaSelection';

export interface AddToTripModalProps {
  isOpen: boolean;
  poiIds: string[];
  selectionLabel?: string;
  trips: UserTrip[];
  onToggleTrip: (tripId: string, poiIds: string[], allPlacesAlreadySaved: boolean) => boolean | void;
  onAddToTripDay?: (tripId: string, dayNumber: number, poiIds: string[]) => Promise<boolean | string | void> | boolean | void;
  schedulingTripKey?: string | null;
  onCreateTrip: (poiIds: string[]) => void;
  onClose: () => void;
}

export default function AddToTripModal({
  isOpen,
  poiIds,
  selectionLabel,
  trips,
  onToggleTrip,
  onAddToTripDay: _onAddToTripDay,
  schedulingTripKey: _schedulingTripKey,
  onCreateTrip,
  onClose,
}: AddToTripModalProps) {
  const [announcement, setAnnouncement] = useState('');
  const selectionKey = poiIds.join(',');

  useEffect(() => {
    if (!isOpen) {
      setAnnouncement('');
    }
  }, [isOpen, selectionKey]);

  if (!isOpen || poiIds.length === 0) return null;

  const placeCount = poiIds.length;
  const selectedItemsLabel = selectionLabel || (placeCount === 1 ? 'Địa điểm đã chọn' : `Album · ${placeCount} địa điểm`);

  return (
    <AppModalShell
      title="Thêm vào chuyến đi"
      titleId="add-to-trip-title"
      subtitle={selectedItemsLabel}
      ariaDescribedBy="add-to-trip-description"
      closeLabel="Đóng danh sách chuyến đi"
      onClose={onClose}
      maxWidthClass="max-w-[650px]"
      zIndexClass="z-[120]"
      footerClassName="sm:justify-between"
      footer={
        <>
          <AppPillButton
            variant="primary"
            icon={<Plus size={16} aria-hidden="true" />}
            onClick={() => onCreateTrip(poiIds)}
            className="min-h-10 px-5 text-sm"
          >
            Tạo chuyến đi
          </AppPillButton>
          <AppPillButton
            variant="secondary"
            onClick={onClose}
            className="min-h-10 px-4"
          >
            Xong
          </AppPillButton>
        </>
      }
    >
      <p id="add-to-trip-description" className="mb-3 text-sm leading-relaxed text-neutral-700">
        {`Chọn chuyến đi để lưu ${placeCount === 1 ? 'địa điểm này' : `toàn bộ ${placeCount} địa điểm`} vào danh sách Ý tưởng.`}
      </p>

      {trips.length === 0 ? (
        <div className="flex min-h-48 flex-col items-center justify-center rounded-2xl bg-neutral-50 px-5 py-8 text-center">
          <MapPin size={24} className="mb-3 text-neutral-700" aria-hidden="true" />
          <p className="text-base font-semibold text-neutral-950">Bạn chưa có chuyến đi nào</p>
          <p className="mt-1 max-w-sm text-sm text-neutral-700">Tạo chuyến đi để lưu các địa điểm đã chọn vào danh sách Đã lưu.</p>
        </div>
      ) : (
        <ul className="divide-y divide-neutral-200">
          {trips.map((trip) => {
            const savedPlaces = new Set(getTripIdeaIds(trip));
            const savedCount = poiIds.filter((id) => savedPlaces.has(id)).length;
            const isAdded = savedCount === placeCount;
            const isPartiallyAdded = savedCount > 0 && !isAdded;
            const fallbackCover = 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/52be8ea6-571d-47f9-a9a5-375270c73243.webp';
            const handleIdeaToggle = () => {
              const committed = onToggleTrip(trip.id, poiIds, isAdded);
              if (committed === false) return;
              setAnnouncement(isAdded
                ? `Đã bỏ ${placeCount} địa điểm khỏi danh sách Ý tưởng của ${trip.title}.`
                : `Đã lưu ${placeCount - savedCount} địa điểm vào Ý tưởng của ${trip.title}.`);
            };
            return (
              <li key={trip.id}>
                <button
                  type="button"
                  aria-pressed={isAdded}
                  aria-label={`${trip.title}: ${savedCount} trên ${placeCount} địa điểm đã lưu${isAdded ? '' : ', chọn để lưu vào Ý tưởng'}`}
                  onClick={handleIdeaToggle}
                  className="group flex min-h-[76px] w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-neutral-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 sm:gap-4 sm:px-3"
                >
                  <img
                    src={trip.coverImage || trip.image || fallbackCover}
                    alt=""
                    loading="lazy"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.src !== fallbackCover) img.src = fallbackCover;
                    }}
                    className="h-14 w-14 shrink-0 rounded-xl bg-neutral-100 object-cover sm:h-16 sm:w-16"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-neutral-950 sm:text-base">{trip.title}</span>
                    <span className="mt-1 block truncate text-sm text-neutral-700">
                      {trip.destination}{trip.startDate ? ` · ${trip.startDate}` : ''}
                    </span>
                    {isPartiallyAdded && <span className="mt-0.5 block text-xs font-medium text-neutral-700">Đã lưu {savedCount}/{placeCount} địa điểm</span>}
                  </span>
                  <span
                    className={`flex h-9 min-w-9 shrink-0 items-center justify-center rounded-full border px-1 transition-colors ${
                      isAdded
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : isPartiallyAdded
                          ? 'border-amber-500 bg-amber-50 text-amber-900'
                          : 'border-neutral-300 bg-white text-neutral-700 group-hover:border-emerald-800'
                    }`}
                    aria-hidden="true"
                  >
                    {isAdded ? <Check size={19} strokeWidth={2.5} /> : isPartiallyAdded ? <span className="text-xs font-semibold">{savedCount}/{placeCount}</span> : <Plus size={19} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">{announcement}</p>
    </AppModalShell>
  );
}
