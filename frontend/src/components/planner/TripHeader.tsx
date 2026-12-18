import './plannerVisual.css';
import { tripWhenLabel } from '@/utils/tripDates';
import React from 'react';
import { CalendarDays, ChevronLeft, MapPin, RefreshCw, Users } from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import PoiImage from '@/components/ui/PoiImage';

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
  onRetrySave?: () => void;
  daysCount?: number;
  centerContent?: React.ReactNode;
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

  const whenText = tripWhenLabel({ ...trip, daysCount: days });
  const parts: string[] = [
    trip.hasExplicitWhen === false ? 'Chưa chọn ngày' : trip.dateMode === 'flex' || whenText === `${days} ngày` ? whenText : `${whenText} · ${days} ngày`,
    trip.hasExplicitWho === false ? 'Chưa chọn khách' : `${trip.peopleCount || 2} khách`,
  ];
  return parts.join(' · ');
}

interface TripMetaItemProps {
  icon: React.ReactNode;
  label: string;
  title: string;
  onClick?: () => void;
}

function TripMetaItem({ icon, label, title, onClick }: TripMetaItemProps) {
  const className = 'planner-trip-fact';
  const content = (
    <>
      {icon}
      <span className="truncate">{label}</span>
    </>
  );

  return onClick ? (
    <button type="button" onClick={onClick} title={title} aria-label={title} className={className}>
      {content}
    </button>
  ) : (
    <span title={title} className={className}>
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
  isSaving,
  saveError,
  onRetrySave,
  daysCount,
  centerContent,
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
      ? 'Chọn ngày'
      : tripWhenLabel({ ...trip, daysCount: resolvedDaysCount });
  const guestsText = trip.hasExplicitWho === false ? 'Chọn khách' : `${trip.peopleCount || 2} khách`;

  const defaultImage =
    trip.destination === 'Huế'
      ? 'https://ghozgxkbifaxybsrbyzw.supabase.co/storage/v1/object/public/poi-images/ce249bef-0477-4a46-a19c-735b3db10498.webp'
      : 'https://ghozgxkbifaxybsrbyzw.supabase.co/storage/v1/object/public/poi-images/fcef1de3-bd58-4eb0-ae95-7d6d8f77f93b.webp';

  return (
    <header data-planner-header="true" className="planner-trip-header no-print">
      <div className="planner-header-identity">
        <button type="button" onClick={onBack} aria-label="Quay lại danh sách chuyến đi" className="planner-back-button" title="Quay lại danh sách chuyến đi"><ChevronLeft size={18} aria-hidden="true" /></button>
        <div className="planner-trip-thumbnail"><PoiImage src={trip.image || defaultImage} alt={trip.destination} fallbackSeed={trip.id} className="w-full h-full object-cover" /></div>
        <div className="planner-identity-copy">
          <h1 title={displayTitle}>{displayTitle}</h1>
          <div className="planner-trip-facts" aria-label="Thông tin chuyến đi">
            <TripMetaItem icon={<MapPin size={13} aria-hidden="true" />} label={trip.destination || 'Điểm đến'} title={'Điểm đến: ' + (trip.destination || 'Chưa chọn')} onClick={onOpenWhere} />
            <TripMetaItem icon={<CalendarDays size={13} aria-hidden="true" />} label={dateRangeText + (/ngày/i.test(dateRangeText) ? '' : ' · ' + resolvedDaysCount + ' ngày')} title={'Thời gian: ' + dateRangeText} onClick={onOpenWhen} />
            <TripMetaItem icon={<Users size={13} aria-hidden="true" />} label={guestsText} title={'Số khách: ' + guestsText} onClick={onOpenWho} />
            <span className="sr-only">{subtitleText}</span>
          </div>
        </div>
      </div>
      <div className="planner-header-center" aria-hidden={!centerContent}>
        {centerContent}
      </div>
      <div className="planner-header-actions">
        {isSaving && <span className="planner-save-status" role="status"><RefreshCw size={13} className="animate-spin" aria-hidden="true" />Đang lưu…</span>}
        {!isSaving && saveError && (onRetrySave
          ? <button type="button" onClick={onRetrySave} title={saveError} className="planner-save-error">Chưa lưu · Thử lại</button>
          : <span role="status" title={saveError} className="planner-save-error">Chưa lưu</span>)}
        {rightActions}
      </div>
    </header>
  );
}
