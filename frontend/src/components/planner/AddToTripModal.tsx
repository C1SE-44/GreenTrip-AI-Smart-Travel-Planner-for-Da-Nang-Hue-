import { useEffect, useState } from 'react';
import { Calendar, Check, MapPin, Plus } from 'lucide-react';
import { AppModalShell, AppPillButton } from '@/components/ui';
import type { UserTrip } from '@/pages/ExplorePage';
import { getTripDayOptions } from '@/utils/itineraryCoreUx';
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
  onAddToTripDay,
  schedulingTripKey,
  onCreateTrip,
  onClose,
}: AddToTripModalProps) {
  const [announcement, setAnnouncement] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [addedDayKeys, setAddedDayKeys] = useState<Set<string>>(() => new Set());
  const selectionKey = poiIds.join(',');

  useEffect(() => {
    if (!isOpen) {
      setAnnouncement('');
      setErrorMessage('');
      setAddedDayKeys(new Set());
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
        {onAddToTripDay
          ? `Chọn chuyến đi để lưu ${placeCount === 1 ? 'địa điểm này' : `toàn bộ ${placeCount} địa điểm`} vào Ý tưởng (chưa xếp ngày) hoặc bấm trực tiếp Ngày 1, Ngày 2… để đưa thẳng vào lịch trình.`
          : `Chọn chuyến đi để lưu ${placeCount === 1 ? 'địa điểm này' : `toàn bộ ${placeCount} địa điểm`} vào danh sách Đã lưu. Bạn có thể thêm vào Ý tưởng sau.`}
      </p>

      {errorMessage && (
        <div role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900">
          {errorMessage}
        </div>
      )}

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
            const dayOptions = onAddToTripDay ? getTripDayOptions(trip) : [];
            const handleIdeaToggle = () => {
              setErrorMessage('');
              const committed = onToggleTrip(trip.id, poiIds, isAdded);
              if (committed === false) return;
              setAnnouncement(isAdded
                ? `Đã bỏ ${placeCount} địa điểm khỏi danh sách Ý tưởng của ${trip.title}.`
                : `Đã lưu ${placeCount - savedCount} địa điểm vào Ý tưởng của ${trip.title}.`);
            };
            const handleSelectDay = async (dayNumber: number, dayLabel: string) => {
              if (!onAddToTripDay || schedulingTripKey) return;
              setErrorMessage('');
              const outcome = await onAddToTripDay(trip.id, dayNumber, poiIds);
              if (outcome === false) return;
              if (typeof outcome === 'string' && outcome.trim()) {
                setErrorMessage(outcome);
                setAnnouncement(outcome);
                return;
              }
              const key = `${trip.id}:${dayNumber}`;
              setAddedDayKeys((prev) => {
                const next = new Set(prev);
                next.add(key);
                return next;
              });
              setAnnouncement(`Đã thêm ${selectedItemsLabel} vào ${dayLabel} của ${trip.title}.`);
            };
            return (
              <li key={trip.id}>
                <button
                  type="button"
                  aria-pressed={isAdded}
                  aria-label={`${trip.title}: ${savedCount} trên ${placeCount} địa điểm đã lưu${isAdded ? '' : ', chọn để lưu vào Ý tưởng'}`}
                  onClick={handleIdeaToggle}
                  className="group flex min-h-[84px] w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-neutral-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 sm:gap-4 sm:px-3"
                >
                  <img
                    src={trip.coverImage || trip.image || 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/52be8ea6-571d-47f9-a9a5-375270c73243.webp'}
                    alt=""
                    loading="lazy"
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
                {onAddToTripDay && (
                  <div className="flex flex-wrap items-center gap-1.5 px-2 pb-3 pt-0.5 sm:px-3" role="group" aria-label={`Chọn nơi lưu trong ${trip.title}`}>
                    <span className="mr-1 text-xs font-medium text-neutral-600">Xếp vào:</span>
                    <button
                      type="button"
                      aria-pressed={isAdded}
                      disabled={Boolean(schedulingTripKey)}
                      onClick={handleIdeaToggle}
                      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 ${
                        isAdded
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : 'border-neutral-300 bg-white text-neutral-800 hover:border-emerald-800 hover:bg-emerald-50/60'
                      }`}
                    >
                      {isAdded ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
                      <span>Ý tưởng</span>
                    </button>
                    {dayOptions.map((day) => {
                      const dayKey = `${trip.id}:${day.dayNumber}`;
                      const isThisLoading = schedulingTripKey === dayKey;
                      const isDayAdded = addedDayKeys.has(dayKey);
                      return (
                        <button
                          key={day.dayNumber}
                          type="button"
                          title={day.label}
                          aria-label={`Thêm vào ${day.label} của ${trip.title}`}
                          aria-pressed={isDayAdded}
                          disabled={Boolean(schedulingTripKey)}
                          onClick={() => { void handleSelectDay(day.dayNumber, day.label); }}
                          className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 ${
                            isDayAdded
                              ? 'border-emerald-800 bg-emerald-50 font-semibold text-emerald-900'
                              : 'border-neutral-300 bg-white text-neutral-800 hover:border-emerald-800 hover:bg-emerald-50/60'
                          }`}
                        >
                          {isDayAdded ? <Check size={13} className="text-emerald-800" aria-hidden="true" /> : <Calendar size={13} className="text-neutral-600" aria-hidden="true" />}
                          <span>{isThisLoading ? 'Đang xếp…' : day.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">{announcement}</p>
    </AppModalShell>
  );
}
