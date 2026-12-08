import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  Footprints,
  Leaf,
  RotateCcw,
  Route as RouteIcon,
  Wallet,
  X,
} from 'lucide-react';
import {
  TRANSPORT_MODES_META,
  formatCarbonAmount,
  formatCarbonEquivalence,
  type computeTripBudgetSummary,
  type TripBudgetBreakdown,
  type estimateCarbonFootprint,
  type ItineraryResearchMetrics,
  type OptimizationTradeoffMode,
  type RouteTransportMode,
} from '@/services/itineraryService';

interface ItineraryCarbonBudgetPanelProps {
  totalRoadKm: number;
  carbon: ReturnType<typeof estimateCarbonFootprint>;
  hasMeasurableDistance: boolean;
  routeCoordinateCount: number;
  routeStopCount: number;
  openingConflictCount: number;
  intercityConflictCount?: number;
  transportMode: RouteTransportMode;
  onChangeTransportMode: (mode: RouteTransportMode) => void;
  onOptimizeAllDays: () => void;
  tradeoffMode?: OptimizationTradeoffMode;
  onApplyTradeoffOptimize?: (mode: OptimizationTradeoffMode) => void;
  canUndoOptimize?: boolean;
  onUndoOptimize?: () => void;
  researchMetrics?: ItineraryResearchMetrics | null;
  budgetSummary: ReturnType<typeof computeTripBudgetSummary>;
  budgetBreakdown?: TripBudgetBreakdown;
  onOpenBudget?: () => void;
  peopleCount: number;
  formatVnd: (amount: number) => string;
  optimizeFeedback: string | null;
  onDismissOptimizeFeedback: () => void;
}

const TRADEOFF_PRESETS: ReadonlyArray<{ id: OptimizationTradeoffMode; label: string; title: string }> = [
  { id: 'fast', label: 'Nhanh nhất', title: 'Ưu tiên rút gọn quãng đường và thời gian di chuyển' },
  { id: 'budget', label: 'Tiết kiệm', title: 'Ưu tiên giảm chi phí vé/ăn uống và dùng xe công cộng' },
  { id: 'green_local', label: 'Xanh & Ít đông', title: 'Ưu tiên giảm CO₂, tránh giờ cao điểm và đổi sang điểm cộng đồng' },
];

export default function ItineraryCarbonBudgetPanel({
  totalRoadKm,
  carbon,
  hasMeasurableDistance,
  routeCoordinateCount,
  routeStopCount,
  openingConflictCount,
  intercityConflictCount = 0,
  transportMode,
  onChangeTransportMode,
  onOptimizeAllDays,
  tradeoffMode = 'fast',
  onApplyTradeoffOptimize,
  canUndoOptimize = false,
  onUndoOptimize,
  researchMetrics = null,
  budgetSummary,
  budgetBreakdown: _budgetBreakdown,
  onOpenBudget,
  peopleCount,
  formatVnd,
  optimizeFeedback,
  onDismissOptimizeFeedback,
}: ItineraryCarbonBudgetPanelProps) {
  const safePeople = Math.max(1, peopleCount || 1);
  const perPersonCost = Math.round(budgetSummary.totalCost / safePeople);
  const carbonEquiv = totalRoadKm > 0 ? formatCarbonEquivalence(carbon.savedGrams, carbon.savedPercent) : null;

  return (
    <div className="no-print space-y-4">
      {/* ─── NHÓM 2: DI CHUYỂN (INPUT CONTROL) ─── */}
      <div className="space-y-2 border-t border-black/[0.06] pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#1D1D1F]">Mặc định ước tính trong phiên</span>
          <span className="text-xs font-medium text-neutral-600 tabular-nums" title={carbonEquiv || undefined}>
            {hasMeasurableDistance ? `Toàn chuyến ~${totalRoadKm.toFixed(1)} km · ${formatCarbonAmount(carbon.co2Grams)}` : 'Chưa đủ tọa độ'}
          </span>
        </div>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Chọn phương tiện ước tính phát thải CO2"
        >
          {TRANSPORT_MODES_META.map((mode) => {
            const active = transportMode === mode.id;
            const ModeIcon =
              mode.id === 'driving'
                ? Car
                : mode.id === 'motorcycle'
                  ? Bike
                  : mode.id === 'transit'
                    ? Bus
                    : Footprints;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeTransportMode(mode.id)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                  active
                    ? 'bg-[#047857] text-white shadow-xs'
                    : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-neutral-200/80'
                }`}
              >
                <ModeIcon size={13} aria-hidden="true" />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-neutral-600">Không ghi đè lựa chọn đã lưu từng chặng. Số liệu toàn chuyến/Map là mô hình đường bộ theo mặc định, chưa tổng hợp phương tiện hỗn hợp; buýt/đi bộ chưa có tuyến xác minh riêng.</p>
      {/* ─── NHÓM 3: ƯU TIÊN CHUYẾN ĐI & NGÂN SÁCH (INPUT CONTROL) ─── */}
      <div className="space-y-2.5 border-t border-black/[0.06] pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#1D1D1F]">Ưu tiên chuyến đi</span>
          <button
            type="button"
            onClick={onOptimizeAllDays}
            className="inline-flex min-h-7 items-center gap-1 rounded-full bg-[#F5F5F7] hover:bg-neutral-200/80 px-2.5 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            title="Sắp xếp lại các điểm trong mỗi ngày theo cụm gần nhau để giảm đi vòng"
          >
            <RouteIcon size={12} className="text-[#047857]" aria-hidden="true" />
            <span>Tối ưu đường đi</span>
          </button>
        </div>

        {onApplyTradeoffOptimize && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Chọn mức đánh đổi tối ưu hành trình"
          >
            {TRADEOFF_PRESETS.map((preset) => {
              const active = tradeoffMode === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  title={preset.title}
                  onClick={() => onApplyTradeoffOptimize(preset.id)}
                  className={`inline-flex min-h-8 items-center rounded-full px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                    active
                      ? 'bg-[#1D1D1F] text-white shadow-xs'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-neutral-200/80'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            {canUndoOptimize && onUndoOptimize && (
              <button
                type="button"
                onClick={onUndoOptimize}
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-black/[0.08] bg-white px-2.5 text-xs font-semibold text-[#1D1D1F] hover:bg-neutral-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                title="Quay lại phương án trước khi tối ưu"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Hoàn tác</span>
              </button>
            )}
          </div>
        )}

        {/* Ngân sách tóm tắt */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold tabular-nums ${
              budgetSummary.isOverBudget ? 'text-rose-700' : 'text-[#1D1D1F]'
            }`}
            title={`Dự trù cho cả nhóm ${safePeople} khách (~${formatVnd(perPersonCost)}/người)`}
          >
            <Wallet size={13} className="text-[#6E6E73] shrink-0" aria-hidden="true" />
            <span>
              {budgetSummary.maxBudget !== null
                ? `${formatVnd(budgetSummary.totalCost)} / ${formatVnd(budgetSummary.maxBudget)}`
                : `Dự trù ~${formatVnd(budgetSummary.totalCost)} (${safePeople} khách)`}
            </span>
          </span>
          {onOpenBudget && (
            <button
              type="button"
              onClick={onOpenBudget}
              className="font-semibold text-[#047857] hover:text-[#065F46] cursor-pointer"
            >
              Chỉnh ngân sách
            </button>
          )}
        </div>
        {budgetSummary.unknownCostStopsCount > 0 && (
          <p className="text-xs leading-relaxed text-neutral-600">
            Còn {budgetSummary.unknownCostStopsCount} điểm chưa có giá tham khảo (tạm chưa tính vào tổng trên).
          </p>
        )}
      </div>

      {/* Cảnh báo thực sự ảnh hưởng lịch trình */}
      {(openingConflictCount > 0 || intercityConflictCount > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {openingConflictCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-950 border border-amber-200">
              <AlertTriangle size={12} className="shrink-0 text-amber-700" aria-hidden="true" />
              <span>{openingConflictCount} điểm lệch giờ mở cửa</span>
            </span>
          )}
          {intercityConflictCount > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-900 border border-rose-200"
              title="Đà Nẵng và Huế cách nhau 2–2,5 giờ qua đèo/hầm Hải Vân. Nên tách sang 2 ngày riêng biệt."
            >
              <AlertTriangle size={12} className="shrink-0 text-rose-700" aria-hidden="true" />
              <span>{intercityConflictCount} ngày lẫn Đà Nẵng – Huế</span>
            </span>
          )}
        </div>
      )}

      {/* ─── TÁCH RIÊNG KẾT QUẢ ĐÁNH GIÁ: PHÂN TÍCH HÀNH TRÌNH (OUTPUT METRICS) ─── */}
      {researchMetrics && (
        <details className="group border-t border-black/[0.06] pt-3">
          <summary className="flex items-center justify-between gap-2 cursor-pointer list-none select-none text-xs font-semibold text-[#6E6E73] hover:text-[#1D1D1F] [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5">
              <Leaf size={13} className="text-[#047857]" aria-hidden="true" />
              <span>Phân tích hành trình xanh</span>
            </span>
            <span className="text-xs font-medium text-neutral-600 group-open:hidden">Xem chỉ số ▾</span>
            <span className="text-xs font-medium text-neutral-600 hidden group-open:inline">Thu gọn ▴</span>
          </summary>

          <div
            className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-[#F5F5F7] p-2.5 text-xs text-[#6E6E73]"
            aria-label="5 chỉ số đánh giá hành trình xanh"
          >
            <span title="Route feasibility: Độ hợp lý tuyến">
              Khả thi: <strong className="text-[#1D1D1F] tabular-nums">{researchMetrics.routeFeasibilityPct}%</strong>
            </span>
            <span title="User satisfaction: Điểm hài lòng trung bình">
              Hài lòng:{' '}
              <strong className="text-[#1D1D1F] tabular-nums">
                {researchMetrics.userSatisfactionScore !== null
                  ? `${researchMetrics.userSatisfactionScore}/5`
                  : 'Chưa có dữ liệu'}
              </strong>
            </span>
            <span title="Diversity: Độ đa dạng trải nghiệm">
              Đa dạng: <strong className="text-[#1D1D1F] tabular-nums">{researchMetrics.diversityPct}%</strong>
            </span>
            <span title="Estimated emission reduction: Tỷ lệ giảm CO₂ ước tính">
              Giảm CO₂: <strong className="text-[#047857] tabular-nums">{researchMetrics.emissionReductionPct}%</strong>
            </span>
            <span title="Local-business exposure: Tỷ lệ cơ sở bản địa">
              Cộng đồng: <strong className="text-[#047857] tabular-nums">{researchMetrics.localBusinessExposurePct}%</strong>
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-neutral-600">
            Ước tính từ tọa độ &amp; giá tham khảo cho {safePeople} khách (~{formatVnd(perPersonCost)}/người, chưa gồm lưu trú &amp; liên tỉnh).
            {routeStopCount > routeCoordinateCount && ` Đã tính ${routeCoordinateCount}/${routeStopCount} điểm có tọa độ.`}
          </p>
        </details>
      )}

      {optimizeFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-xs text-emerald-950 font-medium"
        >
          <span>{optimizeFeedback}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {canUndoOptimize && onUndoOptimize && (
              <button
                type="button"
                onClick={onUndoOptimize}
                className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-300 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
              >
                <RotateCcw size={11} aria-hidden="true" />
                <span>Hoàn tác</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDismissOptimizeFeedback}
              aria-label="Đóng thông báo tối ưu"
              className="text-neutral-600 hover:text-neutral-950 cursor-pointer p-0.5"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
