import { Check, Leaf, MapPin, Plus } from 'lucide-react';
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

  return (
    <article
      onMouseEnter={() => onHover?.(poi.id)}
      onMouseLeave={() => onHover?.(null)}
      className="gt-poi-card planner-poi-card flex min-w-0 flex-col group bg-transparent transition-transform duration-200 hover:-translate-y-0.5"
    >
      <button
        type="button"
        onClick={openDetail}
        aria-label={`Xem chi tiết ${poi.name}`}
        className="flex min-w-0 flex-1 flex-col text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-2xl"
      >
        <div className="gt-poi-media planner-poi-photo relative aspect-[16/9] max-h-[184px] min-h-[120px] w-full rounded-[14px] overflow-hidden bg-neutral-100 isolate">
          {poi.isGreen && (
            <span
              className="hidden lg:inline-flex absolute top-2 left-2 z-[2] items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 backdrop-blur-sm text-emerald-900 border border-white/70 text-[10.5px] font-semibold tracking-tight shadow-xs pointer-events-none"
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
            className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        </div>

        <div className="planner-poi-caption flex min-w-0 flex-1 flex-col pt-2.5 pb-1">
          <h4 className="planner-poi-title text-[15px] font-semibold leading-snug tracking-tight text-neutral-950 group-hover:text-emerald-800 transition-colors" title={poi.name}>
            {poi.name}
          </h4>
          <p className="mt-1 flex min-w-0 items-center gap-1 truncate text-[13px] text-neutral-600">
            <MapPin size={12} className="shrink-0 text-neutral-500" aria-hidden="true" />
            <span className="truncate">
              {formatCategoryLabel(poi.category)} · {poi.city}
            </span>
          </p>
          {costLabel && <p className="planner-poi-cost lg:hidden mt-1 text-[13px] font-semibold text-neutral-950">{costLabel}</p>}
          {readableReason && (
            <p className="mt-1 line-clamp-1 text-xs text-neutral-500" title={readableReason}>
              {readableReason}
            </p>
          )}
        </div>
      </button>

        <div className="planner-poi-actions mt-auto flex items-center justify-between gap-1.5 pt-1.5">
        {onExplain ? (
          <button
            type="button"
            onClick={onExplain}
            className="min-h-7 shrink-0 whitespace-nowrap rounded-full px-1 -ml-1 text-[11.5px] font-medium text-neutral-600 hover:text-emerald-700 underline underline-offset-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            aria-haspopup="dialog"
          >
            Vì sao gợi ý?
          </button>
        ) : <span aria-hidden="true" />}
        <AppPillButton
          variant={isInSchedule || isAdded ? 'tinted' : 'secondary'}
          size="sm"
          onClick={onQuickAddToDay && quickAddDayNumber ? onQuickAddToDay : onAdd}
          disabled={onQuickAddToDay && quickAddDayNumber ? isInSchedule : isAdded}
          aria-pressed={onQuickAddToDay && quickAddDayNumber ? isInSchedule : isAdded}
          className="w-9 min-h-9 h-9 !px-0 shrink-0"
          icon={isInSchedule || (!onQuickAddToDay && isAdded) ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
          title={onQuickAddToDay && quickAddDayNumber ? isInSchedule ? 'Đã xếp trong lịch' : `Thêm vào Ngày ${quickAddDayNumber}` : isAdded ? 'Đã lưu vào Ý tưởng' : 'Lưu vào Ý tưởng'}
          aria-label={onQuickAddToDay && quickAddDayNumber ? isInSchedule ? `${poi.name} đã xếp trong lịch` : `Thêm ${poi.name} vào Ngày ${quickAddDayNumber}` : isAdded ? `${poi.name} đã có trong Trip` : `Thêm ${poi.name} vào danh sách địa điểm muốn đi`}
        ><span className="sr-only">Thêm địa điểm</span></AppPillButton>
      </div>
    </article>
  );
}
