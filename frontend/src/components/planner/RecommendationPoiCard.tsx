import { Check, ChevronLeft, ChevronRight, Leaf, MapPin, Plus, Star } from 'lucide-react';
import { useMemo, useState, type MouseEvent } from 'react';
import { getGalleryImages, SUB_CATEGORY_LABELS, type Poi } from '@/data/pois';
import { formatCategoryLabel } from './tripItineraryUtils';
import { PoiImage } from '@/components/ui';

interface RecommendationPoiCardProps {
  poi: Poi & { ratingKnown?: boolean };
  imageSrc?: string | null;
  imageSourceAvailable?: boolean;
  estimatedCost?: number | null;
  reason?: string | null;
  isAdded?: boolean;
  onOpenDetail?: (poiId: string, trigger: HTMLElement) => void;
  onExplain?: () => void;
  onAdd: () => void;
  onHover?: (poiId: string | null) => void;
}

export default function RecommendationPoiCard({
  poi,
  imageSrc,
  imageSourceAvailable,
  estimatedCost,
  reason,
  isAdded = false,
  onOpenDetail,
  onExplain,
  onAdd,
  onHover,
}: RecommendationPoiCardProps) {
  const [imgIdx, setImgIdx] = useState(0);
  const [isCardHovered, setIsCardHovered] = useState(false);

  const hasSourceImage = imageSourceAvailable ?? poi.imageSourceAvailable ?? true;
  const cardImage = imageSrc === undefined ? poi.image : imageSrc;
  const gallery = useMemo(() => {
    const imgs = hasSourceImage ? getGalleryImages(poi) : [];
    if (cardImage && !imgs.includes(cardImage) && hasSourceImage) {
      return [cardImage, ...imgs];
    }
    return imgs;
  }, [poi, cardImage, hasSourceImage]);

  const readableReason = reason?.trim();
  const openDetail = (event: MouseEvent<HTMLButtonElement>) => {
    onOpenDetail?.(poi.id, event.currentTarget);
  };

  const fallbackCategoryLabel = formatCategoryLabel(poi.category);
  const categoryLabel =
    poi.sub_category && SUB_CATEGORY_LABELS[poi.sub_category]
      ? SUB_CATEGORY_LABELS[poi.sub_category]
      : fallbackCategoryLabel;

  const costLabel =
    typeof estimatedCost === 'number' && Number.isFinite(estimatedCost) && estimatedCost >= 0
      ? estimatedCost === 0
        ? 'Miễn phí'
        : `~${new Intl.NumberFormat('vi-VN').format(Math.round(estimatedCost))} ₫`
      : null;

  const ratingValue = Number(poi.rating);
  const showRating = Number.isFinite(ratingValue) && ratingValue > 0 && poi.ratingKnown !== false;

  return (
    <article
      onMouseEnter={() => {
        setIsCardHovered(true);
        onHover?.(poi.id);
      }}
      onMouseLeave={() => {
        setIsCardHovered(false);
        onHover?.(null);
      }}
      className="planner-poi-card flex min-w-0 flex-col group bg-transparent"
    >
      {/* Khung ảnh gần vuông chuẩn Mindtrip Explore (~1.05:1, bo tròn 20px, không viền hộp) */}
      <div className="planner-poi-photo relative w-full aspect-[1.05/1] rounded-[20px] overflow-hidden bg-neutral-100 shadow-sm isolate">
        <button
          type="button"
          onClick={openDetail}
          aria-label={`Xem chi tiết ${poi.name}`}
          className="absolute inset-0 z-[1] cursor-pointer rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
        />
        <PoiImage
          src={hasSourceImage ? (gallery[imgIdx] || cardImage) : null}
          alt={`Ảnh ${poi.name}`}
          poiId={poi.id}
          poiName={poi.name}
          category={poi.category}
          city={poi.city}
          fallbackSeed={`${poi.id}_${imgIdx}`}
          fallbackMode="neutral"
          className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-[4] h-14 bg-gradient-to-b from-black/25 via-black/5 to-transparent" />

        {isCardHovered && imgIdx > 0 && (
          <button
            type="button"
            aria-label="Ảnh trước"
            onClick={(e) => {
              e.stopPropagation();
              setImgIdx((prev) => Math.max(0, prev - 1));
            }}
            className="absolute left-2.5 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-neutral-900 shadow-md transition hover:scale-105 hover:bg-white active:scale-95 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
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
            className="absolute right-2.5 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-neutral-900 shadow-md transition hover:scale-105 hover:bg-white active:scale-95 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
          </button>
        )}

        {poi.isGreen && (
          <span
            className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-950/80 px-2.5 py-1 text-xs font-semibold tracking-tight text-emerald-100 shadow-sm backdrop-blur-md"
            aria-hidden="true"
          >
            <Leaf className="h-3 w-3 shrink-0 text-emerald-300" aria-hidden="true" />
            <span>Địa điểm xanh</span>
          </span>
        )}

        <button
          type="button"
          onClick={onAdd}
          disabled={isAdded}
          aria-pressed={isAdded}
          aria-label={isAdded ? `${poi.name} đã có trong Trip` : `Thêm ${poi.name} vào danh sách địa điểm muốn đi`}
          className={`absolute top-2.5 right-2.5 z-10 inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold shadow-sm backdrop-blur-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
            isAdded
              ? 'cursor-default bg-emerald-700 text-white'
              : 'cursor-pointer bg-white/95 text-neutral-950 hover:bg-white active:scale-95'
          }`}
        >
          {isAdded ? <Check size={13} strokeWidth={2.5} aria-hidden="true" /> : <Plus size={13} strokeWidth={2.5} aria-hidden="true" />}
          <span>{isAdded ? 'Đã thêm' : 'Thêm'}</span>
        </button>

        {gallery.length > 1 && (
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5">
            {gallery.slice(0, 5).map((_, i) => (
              <span
                key={i}
                className={`h-1.5 w-1.5 rounded-full transition-[transform,background-color] ${
                  i === imgIdx ? 'scale-125 bg-white shadow-xs' : 'bg-white/55'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* 3 dòng thông tin tối giản chuẩn Mindtrip Explore (nền trắng, không viền hộp) */}
      <div className="planner-poi-caption mt-2.5 space-y-1">
        <div className="flex items-baseline justify-between gap-2 min-w-0">
          <h4
            className="planner-poi-title min-w-0 flex-1 text-[15px] font-bold leading-snug tracking-tight text-neutral-950 transition-colors group-hover:text-emerald-800"
            title={poi.name}
          >
            <button
              type="button"
              onClick={openDetail}
              className="block w-full truncate rounded text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              {poi.name}
            </button>
          </h4>
          {showRating && (
            <span className="gt-tabular inline-flex shrink-0 items-center gap-1 text-[13px] font-bold text-neutral-900">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
              <span>{ratingValue.toFixed(1)}</span>
            </span>
          )}
        </div>

        <p className="flex min-w-0 items-center gap-1.5 truncate text-[13px] text-neutral-600">
          <MapPin size={13} className="shrink-0 text-neutral-500" aria-hidden="true" />
          <span className="truncate">
            {categoryLabel} · {poi.city}
          </span>
        </p>

        {(costLabel || readableReason || onExplain) && (
          <div className="flex min-w-0 items-center justify-between gap-2 pt-0.5">
            {costLabel ? (
              <span className="planner-poi-cost gt-tabular shrink-0 text-[13px] font-semibold text-neutral-950">
                {costLabel}
              </span>
            ) : readableReason ? (
              <span className="min-w-0 truncate text-xs text-neutral-600" title={readableReason}>
                {readableReason}
              </span>
            ) : (
              <span aria-hidden="true" />
            )}

            {onExplain && (
              <button
                type="button"
                onClick={onExplain}
                className="inline-flex min-h-[40px] -my-2 shrink-0 items-center whitespace-nowrap rounded px-1 text-xs font-semibold text-emerald-800 underline underline-offset-2 transition hover:text-emerald-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                aria-haspopup="dialog"
              >
                Vì sao gợi ý?
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
