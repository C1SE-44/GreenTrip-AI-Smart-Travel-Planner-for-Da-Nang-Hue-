import { tripRangeLabel } from '@/utils/tripDates';
import React from 'react';
import { CalendarDays, ChevronLeft, MapPin, RefreshCw, Users, Wallet } from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import { formatTripBudgetLabel } from '@/components/explore/exploreUtils';
import PoiImage from '@/components/ui/PoiImage';
import { plannerStyles } from './plannerStyles';

export interface TripHeaderProps {
  trip: UserTrip;
  /** Compatibility props retained for existing callers after removing header tabs and settings menu. */
  activeTab: 'ideas' | 'itinerary' | 'calendar';
  onNavigateToTab?: (tab: 'ideas' | 'itinerary' | 'calendar') => void;
  onBack: () => void;
  showCustomSettings: boolean;
  setShowCustomSettings: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenWhere?: () => void;
  onOpenWhen?: () => void;
  onOpenWho?: () => void;
  onOpenBudget?: () => void;
  onOpenPreferences?: () => void;
  isSaving?: boolean;
  saveError?: string | null;
  daysCount?: number;
  rightActions?: React.ReactNode;
}

/**
 * Format real trip date range, days count and guests count:
 * e.g. "10–13/11 · 4 ngày · 2 khách"
 */
function formatTripSummarySubtitle(trip: UserTrip, overrideDaysCount?: number): string {
  const rawDate = trip.startDate?.trim() || '';

  const dashMatch = rawDate.match(/(\d+)\s*[-–]\s*(\d+)\s+(?:tháng|thg)\s*(\d+)/i);
  const ngayMatch = rawDate.match(/^Ngày\s+(\d+)\s*[-–]\s*(\d+)\s+tháng\s+(\d+)/i);

  let days = overrideDaysCount || trip.daysCount;
  if (!days) {
    if (dashMatch) {
      days = Math.max(1, parseInt(dashMatch[2], 10) - parseInt(dashMatch[1], 10) + 1);
    } else if (ngayMatch) {
      days = Math.max(1, parseInt(ngayMatch[2], 10) - parseInt(ngayMatch[1], 10) + 1);
    } else {
      days = 3;
    }
  }

  const parts: string[] = [
    trip.hasExplicitWhen === false ? 'Chưa chọn ngày' : `${tripRangeLabel(trip.startDate, days)} · ${days} ngày`,
    trip.hasExplicitWho === false ? 'Chưa chọn khách' : `${trip.peopleCount || 2} khách`,
  ];
  return parts.join(' · ');
}

const PREFERENCE_LABELS: Record<string, string> = {
  beach: 'Biển',
  nature: 'Thiên nhiên',
  culture: 'Văn hóa – Lịch sử',
  food: 'Ẩm thực',
  coffee: 'Cà phê',
  checkin: 'Check-in',
  adventure: 'Phiêu lưu',
  relaxation: 'Nghỉ dưỡng',
  spiritual: 'Tâm linh',
  local: 'Trải nghiệm địa phương',
};

interface TripMetaItemProps {
  icon: React.ReactNode;
  label: string;
  title: string;
  onClick?: () => void;
}

function TripMetaItem({ icon, label, title, onClick }: TripMetaItemProps) {
  const className = 'flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer';
  const content = (
    <>
      {icon}
      <span className="truncate">{label}</span>
    </>
  );

  return onClick ? (
    <button type="button" onClick={onClick} title={title} aria-label={title} className={`${className} min-h-10`}>
      {content}
    </button>
  ) : (
    <span title={title} className={`${className} min-h-10`}>
      {content}
    </span>
  );
}

export default function TripHeader({
  trip,
  onBack,
  onOpenWhere,
  onOpenWhen,
  onOpenWho,
  onOpenBudget,
  onOpenPreferences,
  isSaving,
  saveError,
  daysCount,
  rightActions,
}: TripHeaderProps) {
  const cleanTitle = trip.title?.trim();
  const isGibberish =
    !cleanTitle ||
    cleanTitle.length <= 2 ||
    cleanTitle.toLowerCase() === 'ư' ||
    cleanTitle.toLowerCase() === 'a' ||
    cleanTitle.toLowerCase().startsWith('bắt đầu');
  const displayTitle = isGibberish
    ? `Chuyến đi ${trip.destination || 'Đà Nẵng & Huế'}`
    : cleanTitle.replace(/\s*\(\d+\s*ngày\)/gi, '');

  const subtitleText = formatTripSummarySubtitle(trip, daysCount);
  const resolvedDaysCount = daysCount || trip.daysCount || trip.flexibleDays || 3;
  const dateRangeText =
    trip.hasExplicitWhen === false
      ? 'Chưa chọn ngày'
      : `${tripRangeLabel(trip.startDate, resolvedDaysCount)} · ${resolvedDaysCount} ngày`;
  const guestsText = trip.hasExplicitWho === false ? 'Chưa chọn khách' : `${trip.peopleCount || 2} khách`;
  const formattedBudget = formatTripBudgetLabel(trip.budgetTier, trip.totalBudget);
  const budgetText = formattedBudget ?? 'Ngân sách';
  const preferences = [
    ...(trip.preferences ?? []).map((preference) => PREFERENCE_LABELS[preference] || preference),
    ...(trip.preferenceText?.trim() ? [trip.preferenceText.trim()] : []),
  ];
  const preferencesText = preferences.length === 0
    ? 'Sở thích'
    : `${preferences[0]}${preferences.length > 1 ? ` +${preferences.length - 1}` : ''}`;

  const defaultImage =
    trip.destination === 'Huế'
      ? 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/ce249bef-0477-4a46-a19c-735b3db10498.webp'
      : 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/fcef1de3-bd58-4eb0-ae95-7d6d8f77f93b.webp';

  return (
    <header className="no-print relative px-3 sm:px-6 lg:px-8 py-2 xl:py-0 xl:min-h-[68px] bg-white/95 backdrop-blur-md border-b border-neutral-200/80 flex flex-col justify-center gap-1.5 shrink-0 z-30 select-none">
      <div className="flex items-center justify-between gap-2 sm:gap-3 w-full">
        {/* Left: Back + Trip Thumbnail + Title & Subtitle */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 xl:flex-none xl:max-w-[35%]">
          <button
            type="button"
            onClick={onBack}
            aria-label="Quay lại danh sách chuyến đi"
            className="w-10 h-10 rounded-full border border-neutral-200 hover:border-neutral-950 flex items-center justify-center text-neutral-800 hover:bg-neutral-50 transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            title="Quay lại danh sách chuyến đi"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>

          <div className="w-10 h-10 rounded-xl overflow-hidden border border-neutral-200/80 shrink-0 hidden sm:block bg-neutral-100">
            <PoiImage
              src={trip.image || defaultImage}
              alt={trip.destination}
              fallbackSeed={trip.id}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="min-w-0">
            <h1 className={`${plannerStyles.tripTitle} truncate`}>{displayTitle}</h1>
            <p className="text-xs leading-[18px] text-neutral-600 font-medium truncate">
              {subtitleText}
            </p>
          </div>
        </div>

        <div className="hidden min-w-0 flex-1 justify-center px-2 xl:flex" aria-label="Thông tin chuyến đi">
          <div className="inline-flex min-w-0 max-w-[560px] flex-1 divide-x divide-neutral-200 overflow-hidden rounded-full border border-neutral-200 bg-white shadow-2xs">
            <TripMetaItem
              icon={<MapPin size={13} className="shrink-0 text-neutral-600" aria-hidden="true" />}
              label={trip.destination || 'Điểm đến'}
              title={`Điểm đến: ${trip.destination || 'Chưa chọn'}`}
              onClick={onOpenWhere}
            />
            <TripMetaItem
              icon={<CalendarDays size={13} className="shrink-0 text-neutral-600" aria-hidden="true" />}
              label={dateRangeText}
              title={`Thời gian: ${dateRangeText}`}
              onClick={onOpenWhen}
            />
            <TripMetaItem
              icon={<Users size={13} className="shrink-0 text-neutral-600" aria-hidden="true" />}
              label={guestsText}
              title={`Số khách: ${guestsText}`}
              onClick={onOpenWho}
            />
            <TripMetaItem
              icon={<Wallet size={13} className="shrink-0 text-neutral-600" aria-hidden="true" />}
              label={budgetText}
              title={formattedBudget ? `Ngân sách: ${formattedBudget}` : 'Chưa chọn ngân sách'}
              onClick={onOpenBudget}
            />
            <TripMetaItem
              icon={<span className="shrink-0 text-neutral-500" aria-hidden="true">♡</span>}
              label={preferencesText}
              title={preferences.length > 0 ? `Sở thích: ${preferences.join(', ')}` : 'Chưa chọn sở thích'}
              onClick={onOpenPreferences}
            />
          </div>
        </div>

        {/* Right: Save status + Extra actions */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {isSaving ? (
            <span className="text-xs text-amber-800 hidden md:flex items-center gap-1.5 font-semibold mr-1">
              <RefreshCw size={12} className="animate-spin" aria-hidden="true" />
              <span>Đang lưu…</span>
            </span>
          ) : saveError ? (
            <span className="text-xs text-rose-700 hidden md:flex items-center gap-1 font-semibold mr-1" role="status" title={saveError}>
              Lưu lỗi
            </span>
          ) : null}

          {rightActions}
        </div>
      </div>

      {/* Responsive scrollable parameter chips for Mobile, Tablet & Small Laptop (< 1280px) */}
      {(onOpenWhere || onOpenWhen || onOpenWho || onOpenBudget || onOpenPreferences) && (
        <div className="flex xl:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5" aria-label="Chỉnh nhanh thông số chuyến đi">
          {onOpenWhere && (
            <button
              type="button"
              onClick={onOpenWhere}
              className="min-h-9 shrink-0 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50/80 px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <MapPin size={12} className="shrink-0 text-neutral-600" aria-hidden="true" />
              <span>{trip.destination || 'Điểm đến'}</span>
            </button>
          )}
          {onOpenWhen && (
            <button
              type="button"
              onClick={onOpenWhen}
              className="min-h-9 shrink-0 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50/80 px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <CalendarDays size={12} className="shrink-0 text-neutral-600" aria-hidden="true" />
              <span>{dateRangeText}</span>
            </button>
          )}
          {onOpenWho && (
            <button
              type="button"
              onClick={onOpenWho}
              className="min-h-9 shrink-0 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50/80 px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <Users size={12} className="shrink-0 text-neutral-600" aria-hidden="true" />
              <span>{guestsText}</span>
            </button>
          )}
          {onOpenBudget && (
            <button
              type="button"
              onClick={onOpenBudget}
              className="min-h-9 shrink-0 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50/80 px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <Wallet size={12} className="shrink-0 text-neutral-600" aria-hidden="true" />
              <span>{budgetText}</span>
            </button>
          )}
          {onOpenPreferences && (
            <button
              type="button"
              onClick={onOpenPreferences}
              className="min-h-9 shrink-0 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50/80 px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <span className="shrink-0 text-neutral-500" aria-hidden="true">♡</span>
              <span>{preferencesText}</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
}
