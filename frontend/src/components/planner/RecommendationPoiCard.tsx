import { Check, Leaf, MapPin, Plus, Star } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { Poi } from '@/data/pois';
import { formatCategoryLabel } from './tripItineraryUtils';
import { AppPillButton, PoiImage } from '@/components/ui';

interface RecommendationPoiCardProps {
  poi: Poi;
  imageSrc?: string | null;
  imageSourceAvailable?: boolean;
  estimatedCost?: number | null;
  reason?: string | null;
  isAdded?: boolean;
  quickAddDayNumber?: number;
  isInSchedule?: boolean;
  onQuickAddToDay?: () => void;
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
  quickAddDayNumber,
  isInSchedule = false,
  onQuickAddToDay,
  onOpenDetail,
  onExplain,
  onAdd,
  onHover,
}: RecommendationPoiCardProps) {
  const hasSourceImage = imageSourceAvailable ?? poi.imageSourceAvailable ?? true;
  const cardImage = imageSrc === undefined ? poi.image : imageSrc;
  const readableReason = reason?.trim();
  const openDetail = (event: MouseEvent<HTMLButtonElement>) => {
    onOpenDetail?.(poi.id, event.currentTarget);
  };
  const costLabel =
    typeof estimatedCost === 'number' && Number.isFinite(estimatedCost) && estimatedCost >= 0
      ? estimatedCost === 0
        ? 'Miễn phí'
        : `~${new Intl.NumberFormat('vi-VN').format(Math.round(estimatedCost))} ₫`
      : null;
  const ratingVal = typeof poi.rating === 'number' && Number.isFinite(poi.rating) && poi.rating > 0
    ? poi.rating.toFixed(1)
    : null;
  const addedState = onQuickAddToDay && quickAddDayNumber ? isInSchedule : isAdded;

  return (
    <article
      onMouseEnter={() => onHover?.(poi.id)}
      onMouseLeave={() => onHover?.(null)}
      className="gt-poi-card planner-poi-card relative flex min-w-0 flex-col group bg-transparent transition-transform duration-200 hover:-translate-y-0.5"
    >
      <div className="gt-poi-media planner-poi-photo relative aspect-square w-full rounded-[16px] overflow-hidden bg-neutral-100 ring-1 ring-black/[0.045] isolate">
        <button
          type="button"
          onClick={openDetail}
          aria-label={`Xem chi tiết ${poi.name}`}
          className="block h-full w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-[16px]"
        >
          {poi.isGreen && (
            <span
              className="hidden lg:inline-flex absolute top-2.5 left-2.5 z-[2] items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 backdrop-blur-sm text-emerald-900 border border-white/70 text-[10.5px] font-semibold tracking-tight shadow-xs pointer-events-none"
              aria-hidden="true"
            >
              <Leaf className="w-2.5 h-2.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Địa điểm xanh</span>
            </span>
          )}
          {costLabel && (
            <span className="planner-poi-photo-price hidden lg:inline-flex" aria-hidden="true">
              {costLabel}
            </span>
          )}
          <PoiImage
            src={hasSourceImage ? cardImage : null}
            alt={`Ảnh ${poi.name}`}
            poiId={poi.id}
            poiName={poi.name}
            category={poi.category}
            city={poi.city}
            fallbackMode="neutral"
            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        </button>

        <AppPillButton
          size="sm"
          variant={addedState ? 'brand' : 'photo'}
          onClick={onQuickAddToDay && quickAddDayNumber ? onQuickAddToDay : onAdd}
          disabled={onQuickAddToDay && quickAddDayNumber ? isInSchedule : isAdded}
          aria-pressed={onQuickAddToDay && quickAddDayNumber ? isInSchedule : isAdded}
          className="absolute top-2.5 right-2.5 h-7 min-h-0 px-2.5 shadow-xs z-10"
          icon={addedState ? <Check size={13} strokeWidth={2.5} aria-hidden="true" /> : <Plus size={13} strokeWidth={2.5} aria-hidden="true" />}
          title={onQuickAddToDay && quickAddDayNumber ? isInSchedule ? 'Đã xếp trong lịch' : `Thêm vào Ngày ${quickAddDayNumber}` : isAdded ? 'Đã lưu vào Ý tưởng' : 'Lưu vào Ý tưởng'}
          aria-label={onQuickAddToDay && quickAddDayNumber ? isInSchedule ? `${poi.name} đã xếp trong lịch` : `Thêm ${poi.name} vào Ngày ${quickAddDayNumber}` : isAdded ? `${poi.name} đã có trong Trip` : `Thêm ${poi.name} vào danh sách địa điểm muốn đi`}
        >
          <span>{addedState ? 'Đã thêm' : 'Thêm'}</span>
        </AppPillButton>
      </div>

      <button
        type="button"
        onClick={openDetail}
        className="planner-poi-caption flex min-w-0 flex-1 flex-col pt-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-lg"
      >
        <div className="flex items-baseline justify-between gap-1.5 min-w-0 w-full">
          <h4 className="planner-poi-title text-[13.5px] font-bold leading-snug text-neutral-950 truncate group-hover:text-emerald-800 transition-colors" title={poi.name}>
            {poi.name}
          </h4>
          {ratingVal && (
            <span className="text-[12px] font-bold text-neutral-950 shrink-0 flex items-center gap-0.5 tabular-nums">
              <Star size={11} className="fill-neutral-950 text-neutral-950" aria-hidden="true" />
              <span>{ratingVal}</span>
            </span>
          )}
        </div>
        <p className="mt-0.5 flex min-w-0 items-center gap-1 truncate text-[12px] text-neutral-500">
          <MapPin size={11} className="shrink-0 text-neutral-400" aria-hidden="true" />
          <span className="truncate">
            {formatCategoryLabel(poi.category)} · {poi.city}
          </span>
        </p>
        {costLabel && <p className="planner-poi-cost lg:hidden mt-0.5 text-[12px] font-semibold text-neutral-950">{costLabel}</p>}
        {readableReason && (
          <p className="mt-0.5 line-clamp-1 text-[11.5px] text-neutral-400" title={readableReason}>
            {readableReason}
          </p>
        )}
      </button>

      {onExplain && (
        <div className="planner-poi-actions mt-1 flex items-center justify-start">
          <button
            type="button"
            onClick={onExplain}
            className="min-h-6 shrink-0 whitespace-nowrap rounded-full px-0 text-[11.5px] font-medium text-neutral-600 hover:text-emerald-800 underline underline-offset-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            aria-haspopup="dialog"
          >
            Vì sao gợi ý?
          </button>
        </div>
      )}
    </article>
  );
}
