import { ArrowUpRight, Compass, Landmark, MapPin, Plus, Sparkles } from 'lucide-react';

export type EmptyStarterScenario = 'danang-eco' | 'hue-heritage';

interface PlannerEmptyOnboardingCardProps {
  destination: string;
  isBusy?: boolean;
  onPickStarter: (scenario: EmptyStarterScenario) => void;
  onBrowseSuggestions: () => void;
  onSmartSchedule: () => void;
  onAddManual: () => void;
}

/**
 * Traveloka / Olivia-inspired 3-card onboarding state for empty trips.
 * Guides the user without auto-populating stops before explicit confirmation (PRD F-06).
 */
export default function PlannerEmptyOnboardingCard({
  destination,
  isBusy = false,
  onPickStarter,
  onBrowseSuggestions,
  onSmartSchedule,
  onAddManual,
}: PlannerEmptyOnboardingCardProps) {
  const cleanDestination = destination.trim() || 'Đà Nẵng & Huế';

  return (
    <section
      className="mb-4 rounded-2xl border border-black/[0.07] bg-white p-4 shadow-[0_2px_10px_rgba(43,38,34,0.05)]"
      aria-label="Khởi đầu lịch trình"
      role="status"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-[#065F46]">
            <Sparkles size={12} aria-hidden="true" />
            <span>Khởi đầu nhanh</span>
          </span>
          <h3 className="mt-1.5 text-sm font-bold text-neutral-950">
            Lịch trình {cleanDestination} đang sẵn sàng
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-neutral-600">
            Chọn một hướng đi gợi ý hoặc tự chọn điểm từ danh mục xanh.
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onPickStarter('danang-eco')}
          disabled={isBusy}
          className="group flex min-h-[84px] flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 text-left transition hover:border-emerald-300 hover:bg-emerald-50/50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-[#047857]">
              <Compass size={15} aria-hidden="true" />
            </span>
            <ArrowUpRight size={14} className="text-neutral-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#047857]" aria-hidden="true" />
          </div>
          <div className="mt-2">
            <p className="text-xs font-bold text-neutral-950">Biển &amp; Phố Đà Nẵng xanh</p>
            <p className="mt-0.5 text-xs text-neutral-600">Gom cụm gần, ưu tiên ít phát thải</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onPickStarter('hue-heritage')}
          disabled={isBusy}
          className="group flex min-h-[84px] flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 text-left transition hover:border-sky-300 hover:bg-sky-50/50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-sky-100 text-[#0369A1]">
              <Landmark size={15} aria-hidden="true" />
            </span>
            <ArrowUpRight size={14} className="text-neutral-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#0369A1]" aria-hidden="true" />
          </div>
          <div className="mt-2">
            <p className="text-xs font-bold text-neutral-950">Di sản &amp; Làng nghề Huế ít đông</p>
            <p className="mt-0.5 text-xs text-neutral-600">Cố đô, làng nghề, tránh giờ cao điểm</p>
          </div>
        </button>

        <button
          type="button"
          onClick={onBrowseSuggestions}
          disabled={isBusy}
          className="group flex min-h-[84px] flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 text-left transition hover:border-neutral-400 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-neutral-200/80 text-neutral-800">
              <MapPin size={15} aria-hidden="true" />
            </span>
            <ArrowUpRight size={14} className="text-neutral-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-neutral-950" aria-hidden="true" />
          </div>
          <div className="mt-2">
            <p className="text-xs font-bold text-neutral-950">Tự chọn từ Gợi ý địa điểm</p>
            <p className="mt-0.5 text-xs text-neutral-600">Duyệt địa điểm xanh trên bản đồ</p>
          </div>
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/[0.06] pt-3">
        <button
          type="button"
          onClick={onSmartSchedule}
          disabled={isBusy}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#047857] px-4 text-xs font-semibold text-white hover:bg-[#065F46] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <Sparkles size={13} aria-hidden="true" />
          <span>Gợi ý &amp; xếp lịch cùng AI</span>
        </button>
        <button
          type="button"
          onClick={onAddManual}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-900 hover:border-neutral-950 hover:bg-neutral-50 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
        >
          <Plus size={13} aria-hidden="true" />
          <span>Thêm điểm thủ công</span>
        </button>
      </div>
    </section>
  );
}
