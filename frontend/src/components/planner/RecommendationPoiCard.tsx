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
      className="planner-poi-card flex min-w-0 flex-col group bg-transparent"
    >
      <button
        type="button"
        onClick={openDetail}
        aria-label={`Xem chi tiết ${poi.name}`}
        className="flex min-w-0 flex-1 flex-col text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-2xl"
      >
        <div className="planner-poi-photo relative aspect-[16/9] max-h-[184px] min-h-[120px] w-full rounded-2xl overflow-hidden bg-neutral-100 shadow-[0_2px_10px_rgba(0,0,0,0.04)] isolate">
          {poi.isGreen && (
            <span
              className="hidden lg:inline-flex absolute top-2.5 left-2.5 z-[2] items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 backdrop-blur-sm text-emerald-900 border border-white/70 text-[11px] font-semibold tracking-tight shadow-xs pointer-events-none"
              aria-hidden="true"
            >
              <Leaf className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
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

      <div className="planner-poi-actions mt-auto flex items-center justify-between gap-2 pt-1.5">
        {onExplain ? (
          <button
            type="button"
            onClick={onExplain}
            className="min-h-8 shrink-0 whitespace-nowrap rounded px-1 -ml-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            aria-haspopup="dialog"
          >
            Vì sao gợi ý?
          </button>
        ) : <span aria-hidden="true" />}
        <AppPillButton
          variant={isAdded ? 'tinted' : 'secondary'}
          size="sm"
          onClick={onAdd}
          disabled={isAdded}
          aria-pressed={isAdded}
          icon={isAdded ? <Check size={12} aria-hidden="true" /> : <Plus size={12} aria-hidden="true" />}
          aria-label={isAdded ? `${poi.name} đã có trong Trip` : `Thêm ${poi.name} vào danh sách địa điểm muốn đi`}
        >
          {isAdded ? 'Đã thêm' : 'Thêm'}
        </AppPillButton>
      </div>
    </article>
  );
}
