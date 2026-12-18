import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  ChevronRight,
  Footprints,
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
  onOpenTransportCompare?: () => void;
  onOptimizeAllDays: () => void;
  canOptimizeAllDays?: boolean;
  optimizeAllDaysReason?: string | null;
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

export default function ItineraryCarbonBudgetPanel({
  totalRoadKm,
  carbon,
  hasMeasurableDistance,
  routeCoordinateCount: _routeCoordinateCount,
  routeStopCount: _routeStopCount,
  openingConflictCount,
  intercityConflictCount = 0,
  transportMode,
  onChangeTransportMode,
  onOpenTransportCompare,
  onOptimizeAllDays,
  canOptimizeAllDays = true,
  optimizeAllDaysReason = null,
  tradeoffMode: _tradeoffMode = 'fast',
  onApplyTradeoffOptimize: _onApplyTradeoffOptimize,
  canUndoOptimize: _canUndoOptimize = false,
  onUndoOptimize: _onUndoOptimize,
  researchMetrics: _researchMetrics = null,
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
    <div className="no-print space-y-3">
      {/* ─── NHÓM 2: DI CHUYỂN (INPUT CONTROL) ─── */}
      <div className="space-y-3 rounded-[20px] bg-white p-4 ring-1 ring-black/[0.05]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="text-xs font-bold text-[#1D1D1F]"
            title="Áp dụng cho các chặng chưa chọn phương tiện riêng. Thời gian, quãng đường và CO₂ là số liệu ước tính."
          >
            Phương tiện mặc định
          </span>
          <span className="text-[11px] font-medium text-[#6E6E73] tabular-nums" title={`Ước tính toàn chuyến theo phương tiện mặc định, mỗi khách${carbonEquiv ? ` · ${carbonEquiv}` : ''}`}>
            {hasMeasurableDistance ? `~${totalRoadKm.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km · ${formatCarbonAmount(carbon.co2Grams)}/khách` : 'Chưa có quãng đường'}
          </span>
        </div>
        <div
          className="grid grid-cols-2 gap-2"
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
                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                  active
                    ? 'bg-emerald-50/90 text-emerald-950 ring-1.5 ring-emerald-700/45 shadow-[0_1px_2px_rgba(4,120,87,0.08)]'
                    : 'bg-white text-[#1D1D1F] ring-1 ring-black/[0.07] hover:bg-neutral-50 hover:ring-black/[0.14]'
                }`}
              >
                <ModeIcon size={14} className={active ? 'text-[#047857]' : 'text-[#6E6E73]'} aria-hidden="true" />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>
        {onOpenTransportCompare && (
          <button
            type="button"
            data-guide="transport-compare"
            onClick={onOpenTransportCompare}
            className="w-full flex items-center justify-between gap-2 rounded-xl bg-[#F7F7F9] hover:bg-emerald-50/80 px-3 py-2.5 text-xs font-semibold text-[#1D1D1F] hover:text-[#047857] ring-1 ring-black/[0.05] hover:ring-emerald-700/20 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <span className="inline-flex items-center gap-2">
              <Car size={13} className="text-[#047857]" aria-hidden="true" />
              <span>Chỉnh theo ngày</span>
            </span>
            <ChevronRight size={14} className="text-neutral-600" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* ─── NHÓM 3: TỐI ƯU TUYẾN & NGÂN SÁCH ─── */}
      <div className="space-y-2.5 rounded-[20px] bg-white p-4 ring-1 ring-black/[0.05]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#1D1D1F]">Tối ưu &amp; ngân sách</span>
          <button
            type="button"
            aria-disabled={!canOptimizeAllDays}
            onClick={onOptimizeAllDays}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
              canOptimizeAllDays
                ? 'bg-emerald-50 hover:bg-emerald-100 text-[#047857] ring-1 ring-emerald-700/15 cursor-pointer'
                : 'bg-[#F5F5F7] text-[#86868B] opacity-55 cursor-not-allowed'
            }`}
            title={optimizeAllDaysReason || 'Sắp xếp lại các điểm trong mỗi ngày theo cụm gần nhau để giảm đi vòng'}
          >
            <RouteIcon size={12} className="text-[#047857]" aria-hidden="true" />
            <span>Tối ưu đường đi</span>
          </button>
        </div>

        {/* Ngân sách tóm tắt */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2.5 text-xs">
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

      {optimizeFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-xs text-emerald-950 font-medium"
        >
          <span>{optimizeFeedback}</span>
          <div className="flex items-center gap-1.5 shrink-0">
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
