import { ChevronLeft, ChevronRight, ExternalLink, Info, X } from 'lucide-react';
import type { Poi } from '@/data/pois';
import type { ItineraryStop } from '@/services/itineraryService';
import PoiImage from '@/components/ui/PoiImage';
import { buildGoogleMapsDestinationUrl } from './plannerDayPalette';

export interface PlannerPreviewStopData {
  poi: Poi;
  stop?: ItineraryStop;
  dayNumber?: number;
  orderInDay?: number;
  index: number;
  total: number;
}

interface PlannerMapPoiSheetProps {
  preview: PlannerPreviewStopData;
  dayColorHex: string;
  onPrev: () => void;
  onNext: () => void;
  onOpenDetail: (poiId: string, trigger?: HTMLElement) => void;
  onClose: () => void;
}

/**
 * Wanderlog-inspired compact floating POI preview card anchored at the bottom of the map.
 * Displays strictly verified fields from the POI/stop without fabricating missing hours or prices.
 */
export default function PlannerMapPoiSheet({
  preview,
  dayColorHex,
  onPrev,
  onNext,
  onOpenDetail,
  onClose,
}: PlannerMapPoiSheetProps) {
  const { poi, stop, dayNumber, orderInDay, index, total } = preview;
  const timeWindow =
    stop?.start_time && stop?.end_time ? `${stop.start_time}–${stop.end_time}` : null;
  const openingText =
    poi.openHours?.trim() && poi.detailEvidence?.openingHours !== false
      ? poi.openHours.trim()
      : null;
  const metaParts = [timeWindow, openingText, poi.city?.trim() || null].filter(
    (part): part is string => Boolean(part),
  );
  const mapsUrl = buildGoogleMapsDestinationUrl({
    name: poi.name,
    lat: poi.lat,
    lng: poi.lng,
  });

  return (
    <section
      className="planner-map-poi-sheet"
      aria-label={`Xem nhanh điểm dừng ${poi.name}`}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="planner-map-poi-sheet-bar">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onPrev}
            disabled={total <= 1}
            aria-label="Điểm dừng trước"
            title="Điểm trước"
            className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <span className="text-xs font-semibold text-neutral-800 tabular-nums whitespace-nowrap">
            {index + 1} trong số {total}
          </span>
          <button
            type="button"
            onClick={onNext}
            disabled={total <= 1}
            aria-label="Điểm dừng tiếp theo"
            title="Điểm tiếp theo"
            className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <ChevronRight size={15} aria-hidden="true" />
          </button>
          {typeof dayNumber === 'number' && (
            <span
              className="ml-1 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold text-white whitespace-nowrap tabular-nums"
              style={{ backgroundColor: dayColorHex }}
            >
              Ngày {dayNumber}
              {typeof orderInDay === 'number' ? ` · #${orderInDay}` : ''}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng thẻ xem nhanh"
          title="Đóng"
          className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="flex items-center gap-3 pt-1.5">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-neutral-100">
          <PoiImage
            src={poi.imageSourceAvailable === false ? null : poi.image}
            alt={poi.name}
            poiId={poi.id}
            poiName={poi.name}
            category={poi.category}
            city={poi.city}
            className="h-full w-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-bold text-neutral-950" title={poi.name}>
            {poi.name}
          </h4>
          {metaParts.length > 0 && (
            <p className="mt-0.5 truncate text-xs text-neutral-600 tabular-nums" title={metaParts.join(' · ')}>
              {metaParts.join(' · ')}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={(event) => onOpenDetail(poi.id, event.currentTarget)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white hover:opacity-90 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              style={{ backgroundColor: dayColorHex }}
            >
              <Info size={13} aria-hidden="true" />
              <span>Xem chi tiết</span>
            </button>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Chỉ đường đến ${poi.name} trên Google Maps`}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 hover:text-neutral-950 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <span>Chỉ đường</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
