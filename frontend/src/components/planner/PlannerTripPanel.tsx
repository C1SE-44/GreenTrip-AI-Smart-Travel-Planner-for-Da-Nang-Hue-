import { ArrowRight, MapPin, Trash2, X } from 'lucide-react';
import type { Poi } from '@/data/pois';
import type { ItineraryDay } from '@/services/itineraryService';
import type { UserTrip } from '@/pages/ExplorePage';
import { formatCategoryLabel } from './tripItineraryUtils';
import PoiImage from '@/components/ui/PoiImage';

interface PlannerTripPanelProps {
  trip: UserTrip;
  pois: Poi[];
  days: ItineraryDay[];
  section?: 'ideas' | 'itinerary';
  onChangeSection?: (section: 'ideas' | 'itinerary') => void;
  onRemovePoi: (poiId: string) => void;
  onOpenPoiDetails: (poiId: string) => void;
  onCreateSchedule: () => void;
  onOpenItinerary: () => void;
  onReturnToSuggestions: () => void;
  isBusy: boolean;
}

export default function PlannerTripPanel({
  trip,
  pois,
  days,
  onRemovePoi,
  onOpenPoiDetails,
  onCreateSchedule,
  onOpenItinerary,
  onReturnToSuggestions,
  isBusy,
}: PlannerTripPanelProps) {
  const preferences = [...(trip.preferences ?? []), ...(trip.preferenceText?.trim() ? [trip.preferenceText.trim()] : [])];
  const scheduledPoiIds = new Set(
    days.flatMap((day) =>
      day.stops
        .filter((stop) => stop.stop_type !== 'rest')
        .map((stop) => stop.poi_id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const scheduledTitles = new Set(
    days.flatMap((day) =>
      day.stops
        .filter((stop) => stop.stop_type !== 'rest')
        .map((stop) => stop.title.trim().toLocaleLowerCase('vi-VN'))
    )
  );
  const hasExistingItinerary = days.some((day) => day.stops.some((stop) => stop.stop_type !== 'rest'));
  const unscheduledCount = pois.filter(
    (poi) => !scheduledPoiIds.has(poi.id) && !scheduledTitles.has(poi.name.trim().toLocaleLowerCase('vi-VN'))
  ).length;

  return (
    <section className="planner-ideas-panel flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#F5F5F7]" aria-label="Ý tưởng đã chọn">
      <header className="shrink-0 px-4 pt-3.5 pb-2.5 border-b border-black/[0.06] bg-white">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#1D1D1F]">Ý tưởng đã chọn</h2>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F5F5F7] px-1.5 text-[11px] font-bold text-[#1D1D1F] tabular-nums">
                {pois.length}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#6E6E73]">
              {pois.length === 0
                ? 'Chọn địa điểm ở danh sách gợi ý để đưa vào danh sách chờ xếp lịch.'
                : hasExistingItinerary
                  ? unscheduledCount > 0
                    ? `${unscheduledCount} điểm chưa xếp vào lịch · lịch hiện tại vẫn được giữ nguyên`
                    : 'Tất cả ý tưởng đã có mặt trong lịch trình hiện tại'
                  : `${pois.length} điểm sẵn sàng để sắp xếp theo ngày`}
            </p>
          </div>
          <button
            type="button"
            onClick={onReturnToSuggestions}
            aria-label="Quay lại bản đồ"
            title="Quay lại bản đồ"
            className="h-9 w-9 shrink-0 rounded-full bg-[#F5F5F7] text-[#6E6E73] hover:bg-black/[0.08] hover:text-[#1D1D1F] inline-flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
        {preferences.length > 0 && (
          <p className="mt-2 truncate text-[11.5px] text-[#86868B]">
            <span className="font-medium text-[#6E6E73]">Sở thích:</span> {preferences.join(', ')}
          </p>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 auto-hide-scrollbar">
        {pois.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/[0.12] bg-white px-4 py-6 text-center">
            <p className="text-sm font-semibold text-[#1D1D1F]">Chưa có ý tưởng nào được chọn</p>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6E73]">
              Bấm “+ Thêm” trên các thẻ Gợi ý địa điểm để lưu các nơi bạn muốn đi trước khi xếp vào lịch trình.
            </p>
            <button
              type="button"
              onClick={onReturnToSuggestions}
              className="mt-3 min-h-9 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-neutral-800 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              Quay lại bản đồ
            </button>
          </div>
        ) : (
          <div className="space-y-2" aria-label="Danh sách ý tưởng đã chọn">
            {pois.map((poi) => {
              const isScheduled =
                scheduledPoiIds.has(poi.id) || scheduledTitles.has(poi.name.trim().toLocaleLowerCase('vi-VN'));
              return (
                <article
                  key={poi.id}
                  className="flex items-center gap-3 rounded-2xl border border-black/[0.05] bg-white p-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
                >
                  <div className="planner-idea-photo h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-neutral-100">
                    <PoiImage
                      src={poi.imageSourceAvailable === false ? null : poi.image}
                      alt={`Ảnh ${poi.name}`}
                      poiId={poi.id}
                      poiName={poi.name}
                      category={poi.category}
                      city={poi.city}
                      fallbackMode="neutral"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="planner-idea-title text-xs font-bold text-[#1D1D1F]" title={poi.name}>
                      {poi.name}
                    </h3>
                    <p className="mt-0.5 truncate text-[11.5px] text-[#6E6E73]">
                      {poi.city} · {formatCategoryLabel(poi.category)}
                    </p>
                    <span
                      className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                        isScheduled
                          ? 'bg-emerald-50 text-[#047857]'
                          : 'bg-[#F5F5F7] text-[#6E6E73]'
                      }`}
                    >
                      {isScheduled ? 'Đã có trong lịch' : 'Chưa xếp lịch'}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenPoiDetails(poi.id)}
                      aria-label={`Xem vị trí ${poi.name} trên bản đồ`}
                      title="Xem trên bản đồ"
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full text-[#6E6E73] hover:bg-emerald-50 hover:text-[#047857] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      <MapPin size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemovePoi(poi.id)}
                      aria-label={`Gỡ ${poi.name} khỏi ý tưởng`}
                      title="Gỡ khỏi danh sách ý tưởng"
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full text-[#6E6E73] hover:bg-rose-50 hover:text-rose-700 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-black/[0.06] bg-white px-4 py-3 space-y-2">
        <button
          type="button"
          onClick={onCreateSchedule}
          disabled={isBusy || pois.length === 0 || (hasExistingItinerary && unscheduledCount === 0)}
          className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-full bg-[#047857] px-4 text-xs font-bold text-white hover:bg-[#065F46] disabled:cursor-not-allowed disabled:opacity-45 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <span>
            {hasExistingItinerary
              ? unscheduledCount > 0
                ? `Xếp ${unscheduledCount} ý tưởng vào lịch trình`
                : 'Tất cả ý tưởng đã được xếp'
              : 'Tạo lịch trình từ ý tưởng'}
          </span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
        {hasExistingItinerary && (
          <button
            type="button"
            onClick={onOpenItinerary}
            className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#F5F5F7] hover:bg-neutral-200/70 px-4 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <span>Mở Kế hoạch chi tiết</span>
          </button>
        )}
      </footer>
    </section>
  );
}
