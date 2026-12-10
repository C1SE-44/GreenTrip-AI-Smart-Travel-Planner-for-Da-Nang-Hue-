import { AppPillButton } from '@/components/ui';
import PoiImage from '@/components/ui/PoiImage';
import { formatTripBudgetLabel, type UserTrip } from '@/components/explore/exploreUtils';

const DEFAULT_TRIP_COVER_URL =
  'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/5ca0cfd4-6576-47ed-892d-571fe2a5e9cc.webp';

export interface TripCoverCardProps {
  trip: UserTrip;
  variant?: 'featured' | 'compact';
  priority?: boolean;
  onOpenIdeas: () => void;
  onOpenItinerary: () => void;
  onDelete: () => void;
}

function getTripScheduleSummary(trip: UserTrip): string {
  const whenPart =
    trip.hasExplicitWhen === false
      ? 'Chưa chọn ngày'
      : `${trip.startDate || 'Thời gian linh hoạt'} · ${trip.daysCount || 3} ngày`;
  const whoPart =
    trip.hasExplicitWho === false
      ? 'Chưa chọn khách'
      : `${trip.peopleCount || 2} du khách`;
  return `${whenPart} · ${whoPart}`;
}

function normalizeForComparison(value: string): string {
  return value
    .toLocaleLowerCase('vi-VN')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleMentionsDestination(title: string, destination?: string): boolean {
  if (!destination?.trim()) return true;
  const normTitle = normalizeForComparison(title);
  const normDest = normalizeForComparison(destination);
  if (normTitle.includes(normDest)) return true;
  const hasDaNang = normTitle.includes('da nang');
  const hasHue = normTitle.includes('hue');
  if (normDest.includes('da nang') && normDest.includes('hue')) {
    return hasDaNang && hasHue;
  }
  return false;
}

/** Canonical trip summary card shared across Trips Hub featured and grid layouts. */
export default function TripCoverCard({
  trip,
  variant = 'compact',
  priority = false,
  onOpenIdeas,
  onOpenItinerary,
  onDelete,
}: TripCoverCardProps) {
  const coverSrc = trip.image || DEFAULT_TRIP_COVER_URL;
  const scheduleSummary = getTripScheduleSummary(trip);
  const budgetLabel = formatTripBudgetLabel(trip.budgetTier, trip.totalBudget);
  const showDestinationBadge = !titleMentionsDestination(trip.title, trip.destination);

  if (variant === 'featured') {
    return (
      <article
        onClick={onOpenItinerary}
        className="gt-trip-cover gt-workspace-card group hover:shadow-[0_8px_24px_rgba(10,10,10,0.08)] transition-[border-color,box-shadow] overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,400px)_1fr] cursor-pointer"
      >
        <div className="relative aspect-[16/10] md:aspect-auto md:min-h-[250px] w-full bg-neutral-100 overflow-hidden">
          <PoiImage
            src={coverSrc}
            alt={trip.title}
            fallbackSeed={trip.id}
            priority={priority}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
          {showDestinationBadge && (
            <span className="absolute top-3.5 left-3.5 bg-white/95 backdrop-blur-sm text-neutral-950 text-xs font-semibold px-3 py-1 rounded-full shadow-xs">
              {trip.destination}
            </span>
          )}
        </div>

        <div className="p-5 sm:p-7 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <h3 className="text-xl sm:text-2xl font-bold text-neutral-950 tracking-tight group-hover:text-emerald-800 transition-colors">
              <button type="button" onClick={(event) => { event.stopPropagation(); onOpenItinerary(); }} className="text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">{trip.title}</button>
            </h3>
            <p className="text-sm text-neutral-600 font-medium leading-relaxed">
              {scheduleSummary}
            </p>
            {budgetLabel && (
              <p className="text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200/80 inline-flex items-center rounded-full px-3 py-1 mt-1">
                {budgetLabel}
              </p>
            )}
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <AppPillButton
                variant="primary"
                size="md"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenItinerary();
                }}
              >
                <span>Mở lịch trình theo ngày</span>
                <i className="ph ph-arrow-right text-xs" aria-hidden="true"></i>
              </AppPillButton>
              <AppPillButton
                variant="secondary"
                size="md"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenIdeas();
                }}
              >
                <span>Trợ lý AI &amp; Ý tưởng</span>
              </AppPillButton>
            </div>

            <AppPillButton
              variant="ghost"
              size="sm"
              className="gt-trip-delete-action text-neutral-500 hover:text-rose-700 hover:bg-rose-50"
              title="Xóa chuyến đi"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              icon={<i className="ph ph-trash text-sm" aria-hidden="true"></i>}
            >
              <span>Xóa</span>
            </AppPillButton>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={onOpenItinerary}
      className="gt-trip-cover gt-workspace-card group overflow-hidden hover:shadow-[0_6px_20px_rgba(10,10,10,0.07)] transition-[border-color,box-shadow] cursor-pointer flex flex-col"
    >
      <div className="relative aspect-[16/10] w-full bg-neutral-100 overflow-hidden">
        <PoiImage
          src={coverSrc}
          alt={trip.title}
          fallbackSeed={trip.id}
          priority={priority}
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />
        {showDestinationBadge && (
          <span className="absolute top-3 left-3 bg-white/95 backdrop-blur-sm text-neutral-950 text-xs font-semibold px-2.5 py-0.5 rounded-full shadow-xs">
            {trip.destination}
          </span>
        )}
      </div>
      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <h3 className="font-bold text-[15px] text-neutral-950 group-hover:text-emerald-800 line-clamp-1 transition-colors">
            <button type="button" onClick={(event) => { event.stopPropagation(); onOpenItinerary(); }} className="text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">{trip.title}</button>
            </h3>
          <p className="text-xs text-neutral-600 mt-1 line-clamp-1">
            {scheduleSummary}
          </p>
        </div>
        <div className="pt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="gt-trip-delete-action min-h-[40px] px-2.5 -ml-2 rounded-full text-xs font-medium text-neutral-600 hover:text-rose-700 hover:bg-rose-50 flex items-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
            title="Xóa chuyến đi"
          >
            <i className="ph ph-trash" aria-hidden="true"></i>
            <span>Xóa</span>
          </button>
          <span className="text-xs font-semibold text-neutral-950 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
            <span>Xem lịch trình</span>
            <i className="ph ph-arrow-right text-xs" aria-hidden="true"></i>
          </span>
        </div>
      </div>
    </article>
  );
}
