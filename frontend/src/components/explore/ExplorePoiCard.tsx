import { Check, ChevronLeft, ChevronRight, Leaf, Plus, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeGreenScoreBreakdown,
  evaluateCrowdProfile,
  evaluateLocalAuthentic,
  getGalleryImages,
  SUB_CATEGORY_LABELS,
  type Poi,
} from '@/data/pois';
import { formatQuickVisitSummary } from '@/data/experienceGroups';
import { CATEGORY_META } from '@/components/explore/exploreUtils';
import ExplanationModal from '@/components/poi/ExplanationModal';
import PoiImage from '@/components/ui/PoiImage';
import FavoriteHeartButton from '@/components/ui/FavoriteHeartButton';

export interface ExplorePoiCardProps {
  poi: Poi;
  index?: number;
  active?: boolean;
  favorite?: boolean;
  favoritePending?: boolean;
  isAdded?: boolean;
  onClick: () => void;
  onHover: (id: string | null) => void;
  onToggleFavorite: (id: string, poi?: Poi) => void;
  onToggleAddTrip?: (id: string) => void;
  showLocalAuthenticBadge?: boolean;
  showTripAction?: boolean;
  showExplainLink?: boolean;
}

function normalizeCitySegment(segment: string): string {
  const cleaned = segment.replace(/\b\d{5,6}\b/g, '').replace(/\s+/g, ' ').trim();
  if (/^(tp\.?\s*|thành phố\s*)?huế$/i.test(cleaned) || /^thừa thiên huế$/i.test(cleaned)) {
    return 'Huế';
  }
  if (/^(tp\.?\s*|thành phố\s*)?(đà nẵng|da nang)$/i.test(cleaned)) {
    return 'Đà Nẵng';
  }
  return cleaned;
}

function formatShortLocation(poi: Poi): string {
  const area = poi.ai_metadata?.area?.trim();
  const raw = (poi.address || '')
    .replace(/,\s*(việt nam|vietnam)\s*$/i, '')
    .replace(/\b\d{5,6}\b/g, '');
  const poiNameLower = poi.name.toLocaleLowerCase('vi-VN').trim();
  const parts = raw
    .split(',')
    .map((part) => normalizeCitySegment(part))
    .filter((part) => {
      if (!part) return false;
      if (/^[0-9A-Z]{4}\+[0-9A-Z]{2,3}/i.test(part)) return false;
      if (/^\d+[A-Za-z]?(\/\d+)*$/.test(part)) return false;
      const lower = part.toLocaleLowerCase('vi-VN');
      if (poiNameLower.includes(lower) && lower.length > 6) return false;
      return true;
    });

  const deduped: string[] = [];
  for (const part of parts) {
    if (
      deduped.length === 0 ||
      deduped[deduped.length - 1].toLocaleLowerCase('vi-VN') !== part.toLocaleLowerCase('vi-VN')
    ) {
      deduped.push(part);
    }
  }

  if (deduped.length >= 2) {
    return deduped.slice(-2).join(', ');
  }
  if (deduped.length === 1) {
    return deduped[0].toLocaleLowerCase('vi-VN') === poi.city.toLocaleLowerCase('vi-VN')
      ? poi.city
      : `${deduped[0]}, ${poi.city}`;
  }
  if (area) return `${area}, ${poi.city}`;
  return poi.city;
}

export default function ExplorePoiCard({
  poi,
  active = false,
  favorite = false,
  favoritePending = false,
  isAdded = false,
  onClick,
  onHover,
  onToggleFavorite,
  onToggleAddTrip,
  showLocalAuthenticBadge = false,
  showTripAction = true,
  showExplainLink = false,
}: ExplorePoiCardProps) {
  const [imgIdx, setImgIdx] = useState(0);
  const [isCardHovered, setIsCardHovered] = useState(false);
  const [isExplanationOpen, setIsExplanationOpen] = useState(false);

  const gallery = useMemo(() => getGalleryImages(poi), [poi]);
  const auth = useMemo(() => evaluateLocalAuthentic(poi), [poi]);
  const crowd = useMemo(() => evaluateCrowdProfile(poi), [poi]);
  const greenBreakdown = useMemo(() => computeGreenScoreBreakdown(poi), [poi]);
  const localBadgeLabel = showLocalAuthenticBadge
    ? auth.badgeLabel || 'Bản địa ít đông'
    : null;

  const isCafe = poi.category !== 'luu-tru' && Boolean(
    poi.sub_category?.includes('cafe') ||
      poi.sub_category?.includes('coffee') ||
      /coffee|cafe|cà phê|tiệm trà|workspace/i.test(poi.name),
  );
  const resolvedCategoryLabel =
    poi.sub_category && SUB_CATEGORY_LABELS[poi.sub_category]
      ? SUB_CATEGORY_LABELS[poi.sub_category]
      : isCafe
        ? 'Quán cà phê'
        : CATEGORY_META[poi.category]?.label || 'Điểm tham quan';
  const resolvedCategoryIcon = isCafe
    ? 'ph-coffee'
    : CATEGORY_META[poi.category]?.icon || 'ph-map-pin';

  const priceDisplay =
    poi.category === 'luu-tru'
      ? poi.ai_metadata?.price_range_display?.trim() ||
        (poi.estimatedCost && poi.estimatedCost > 0
          ? `${new Intl.NumberFormat('vi-VN').format(poi.estimatedCost)} ₫ / đêm`
          : 'Liên hệ giá')
      : poi.ai_metadata?.price_range_display?.trim() ||
        (poi.estimatedCost === 0
          ? 'Miễn phí'
          : poi.estimatedCost && poi.estimatedCost > 0
            ? `~${new Intl.NumberFormat('vi-VN').format(poi.estimatedCost)} ₫`
            : null);

  const shortLocation = formatShortLocation(poi);
  const quickVisitSummary = useMemo(() => formatQuickVisitSummary(poi), [poi]);

  return (
    <article
      onMouseEnter={() => {
        setIsCardHovered(true);
        onHover(poi.id);
      }}
      onMouseLeave={() => {
        setIsCardHovered(false);
        onHover(null);
      }}
      className="gt-poi-card flex flex-col group"
    >
      {/* 1:1 Airbnb-style Image Frame */}
      <div
        className={`gt-poi-media relative w-full aspect-[1.05/1] rounded-[20px] overflow-hidden bg-neutral-100 shadow-sm transition-shadow duration-200 isolate ${
          active ? 'ring-2 ring-neutral-950 ring-offset-2' : ''
        }`}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Xem chi tiết ${poi.name}`}
          onClick={onClick}
          className="absolute inset-0 z-[1] cursor-pointer"
        />
        <PoiImage
          src={gallery[imgIdx] || poi.image}
          alt={poi.name}
          poiId={poi.id}
          poiName={poi.name}
          category={poi.category}
          city={poi.city}
          fallbackSeed={`${poi.id}_${imgIdx}`}
          fallbackMode="neutral"
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />

        {/* Subtle top gradient for icon readability */}
        <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/30 via-black/10 to-transparent pointer-events-none z-[5]" />

        {/* Hover Carousel Controls (Airbnb crisp white circles) */}
        {isCardHovered && imgIdx > 0 && (
          <button
            type="button"
            aria-label="Ảnh trước"
            onClick={(e) => {
              e.stopPropagation();
              setImgIdx((prev) => Math.max(0, prev - 1));
            }}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-neutral-900 shadow-md flex items-center justify-center hover:scale-105 active:scale-95 transition z-10 cursor-pointer"
            title="Ảnh trước"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          </button>
        )}

        {isCardHovered && imgIdx < gallery.length - 1 && (
          <button
            type="button"
            aria-label="Ảnh kế tiếp"
            onClick={(e) => {
              e.stopPropagation();
              setImgIdx((prev) => Math.min(gallery.length - 1, prev + 1));
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-neutral-900 shadow-md flex items-center justify-center hover:scale-105 active:scale-95 transition z-10 cursor-pointer"
            title="Ảnh kế tiếp"
          >
            <ChevronRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          </button>
        )}

        {/* Top-left Eco Badge chuẩn repo Quiet Luxury */}
        {poi.isGreen && (
          <div
            className="absolute top-3 left-3 z-10 pointer-events-auto cursor-help"
            title="Địa điểm du lịch xanh: Thân thiện môi trường, tiết kiệm năng lượng và bảo tồn văn hóa địa phương"
          >
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/80 backdrop-blur-md text-emerald-100 border border-emerald-400/35 text-[11px] font-bold tracking-tight shadow-sm">
              <Leaf className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>Địa điểm xanh</span>
            </span>
          </div>
        )}

        {/* Top-right Actions (40px touch targets) */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
          <FavoriteHeartButton
            active={favorite}
            pending={favoritePending}
            variant="overlay"
            ariaLabel={favorite ? `Bỏ lưu ${poi.name}` : `Lưu ${poi.name}`}
            title={favorite ? 'Đã lưu yêu thích' : 'Lưu yêu thích'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(poi.id, poi);
            }}
          />
          {showTripAction && (
            <button
              type="button"
              aria-label={isAdded ? `Đã thêm ${poi.name} vào chuyến đi` : `Thêm ${poi.name} vào chuyến đi`}
              aria-pressed={isAdded}
              onClick={(e) => {
                e.stopPropagation();
                onToggleAddTrip?.(poi.id);
              }}
              className={`w-10 h-10 rounded-full backdrop-blur-sm flex items-center justify-center transition cursor-pointer shadow-xs active:scale-95 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                isAdded ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-black/30 hover:bg-black/50'
              }`}
              title={isAdded ? 'Đã thêm vào chuyến đi' : 'Thêm vào chuyến đi'}
            >
              {isAdded ? (
                <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Bottom Pagination Dots */}
        {gallery.length > 1 && (
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 pointer-events-none z-10">
            {gallery.slice(0, 5).map((_, i) => (
              <span
                key={i}
                className={`w-1.5 h-1.5 rounded-full transition-[transform,background-color] ${
                  i === imgIdx ? 'bg-white scale-125 shadow-xs' : 'bg-white/50'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Quiet Luxury 3-Line Card Details */}
      <div className="mt-2.5 space-y-1">
        {/* Line 1: Name + Amber Star Rating */}
        <div className="flex items-baseline justify-between gap-2 min-w-0">
          <h3 className="min-w-0 flex-1 font-bold text-[14.5px] 2xl:text-[15px] text-gray-950 tracking-tight leading-snug group-hover:text-emerald-800 transition-colors">
            <button
              type="button"
              onClick={onClick}
              className="block w-full truncate text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded"
            >
              {poi.name}
            </button>
          </h3>
          {Number(poi.rating) > 0 && (
            <span className="gt-tabular inline-flex items-center gap-1 text-[13px] font-bold text-gray-900 shrink-0">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
              <span>
                {(typeof poi.rating === 'number' ? poi.rating : Number(poi.rating || 4.5)).toFixed(1)}
              </span>
            </span>
          )}
        </div>

        {/* Line 2: Category Icon + Type · Short 2-segment location */}
        <div
          className="flex items-center gap-1.5 text-[12.5px] text-neutral-500 font-normal min-w-0"
          title={poi.address || shortLocation}
        >
          <i className={`ph ${resolvedCategoryIcon} text-neutral-400 text-[13px] shrink-0`} aria-hidden="true"></i>
          <span className="truncate">
            {resolvedCategoryLabel} · {shortLocation}
          </span>
        </div>

        {/* Line 3: Dedicated full price line (+ optional local badge / Planner explain link) */}
        {(priceDisplay || localBadgeLabel || showExplainLink) && (
          <div className="flex items-center justify-between gap-2 min-w-0 pt-0.5">
            {priceDisplay ? (
              <span
                className="gt-tabular text-[13px] font-semibold text-neutral-950 leading-snug"
                title={quickVisitSummary || undefined}
              >
                {priceDisplay}
              </span>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1.5 shrink-0">
              {localBadgeLabel && (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-900">
                  {localBadgeLabel}
                </span>
              )}
              {showExplainLink && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsExplanationOpen(true);
                  }}
                  className="text-[11.5px] font-medium text-neutral-500 hover:text-emerald-800 underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded"
                  aria-label={`Xem vì sao đề xuất ${poi.name}`}
                >
                  Vì sao chọn?
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {showExplainLink && isExplanationOpen && (
        <ExplanationModal
          poiId={poi.id}
          poiName={poi.name}
          explanationSnippet={`${greenBreakdown.summaryReason}${crowd.offPeakTip ? ` ${crowd.offPeakTip}.` : ''}`}
          isOpen={isExplanationOpen}
          onClose={() => setIsExplanationOpen(false)}
        />
      )}
    </article>
  );
}
