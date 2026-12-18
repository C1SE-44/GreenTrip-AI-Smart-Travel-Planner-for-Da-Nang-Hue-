import type React from 'react';
import { useEffect, useState } from 'react';
import { BedDouble, Compass, Utensils } from 'lucide-react';
import { AppModalShell, AppPillButton } from '@/components/ui';
import InfoDisclosure from '@/components/ui/InfoDisclosure';
import {
  ACTIVITIES_BUDGET_OPTIONS,
  DINING_BUDGET_OPTIONS,
  LODGING_BUDGET_OPTIONS,
  parseOptionalTripTotalBudget,
  type CategoryBudgets,
} from './tripOverviewConstants';

interface TripBudgetModalProps {
  categoryBudgets: CategoryBudgets;
  onChangeCategoryBudgets: React.Dispatch<React.SetStateAction<CategoryBudgets>>;
  totalBudget?: number | null;
  onChangeTotalBudget?: (value: number | null) => void;
  errorMessage?: string | null;
  saving?: boolean;
  onClose: () => void;
  onSave: () => void;
}

export default function TripBudgetModal({
  categoryBudgets,
  onChangeCategoryBudgets,
  totalBudget,
  onChangeTotalBudget,
  errorMessage,
  saving = false,
  onClose,
  onSave,
}: TripBudgetModalProps) {
  const [totalBudgetText, setTotalBudgetText] = useState<string>(() =>
    totalBudget != null && Number.isFinite(totalBudget) ? String(totalBudget) : '',
  );
  const [totalBudgetError, setTotalBudgetError] = useState<string | null>(null);

  useEffect(() => {
    setTotalBudgetText(totalBudget != null && Number.isFinite(totalBudget) ? String(totalBudget) : '');
    setTotalBudgetError(null);
  }, [totalBudget]);

  const handleTotalBudgetChange = (raw: string) => {
    setTotalBudgetText(raw);
    const parsed = parseOptionalTripTotalBudget(raw);
    setTotalBudgetError(parsed.error);
    if (!parsed.error) {
      onChangeTotalBudget?.(parsed.value);
    }
  };

  const handleSaveClick = () => {
    if (saving) return;
    if (onChangeTotalBudget) {
      const parsed = parseOptionalTripTotalBudget(totalBudgetText);
      if (parsed.error) {
        setTotalBudgetError(parsed.error);
        return;
      }
    }
    onSave();
  };
  return (
    <AppModalShell
      title="Ngân sách chuyến đi"
      titleId="trip-budget-modal-title"
      subtitle="Chọn mức chi tiêu phù hợp cho từng nhóm."
      maxWidthClass="max-w-[540px]"
      onClose={saving ? () => {} : onClose}
      footer={
        <>
          <AppPillButton variant="secondary" size="md" onClick={onClose} disabled={saving}>
            Hủy
          </AppPillButton>
          <AppPillButton
            variant="primary"
            size="md"
            onClick={handleSaveClick}
            disabled={saving || Boolean(totalBudgetError)}
          >
            {saving ? 'Đang lưu…' : 'Lưu ngân sách'}
          </AppPillButton>
        </>
      }
    >
        {/* 3 dòng lựa chọn độc lập */}
        <div className="space-y-4 mb-5">
          {/* DÒNG 1: Ăn uống */}
          <div className="p-3.5 bg-[#F5F5F7]/85 rounded-2xl border border-black/[0.06]">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[13.5px] font-bold text-gray-900 flex items-center gap-2">
                <Utensils size={15} className="text-amber-700 shrink-0" aria-hidden="true" />
                <span>Ăn uống &amp; Ẩm thực</span>
              </span>
              <span className="text-[11px] font-medium text-gray-500">
                {categoryBudgets.dining === 'any'
                  ? 'Mọi mức giá'
                  : DINING_BUDGET_OPTIONS.find((o) => o.id === categoryBudgets.dining)?.sub}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {DINING_BUDGET_OPTIONS.map((opt) => {
                const isSelected = categoryBudgets.dining === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={isSelected}
                    onClick={() => onChangeCategoryBudgets((prev) => ({ ...prev, dining: opt.id }))}
                    className={`py-2 px-1.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      isSelected
                        ? 'bg-black text-white border-black shadow-xs font-bold'
                        : 'bg-white hover:bg-gray-100 text-gray-800 border-gray-200/80 font-medium'
                    }`}
                  >
                    <span className="text-[13px] leading-tight">{opt.label}</span>
                    <span
                      className={`text-[10px] leading-tight truncate max-w-full ${
                        isSelected ? 'text-gray-300' : 'text-gray-500'
                      }`}
                    >
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* DÒNG 2: Lưu trú */}
          <div className="p-3.5 bg-[#F5F5F7]/85 rounded-2xl border border-black/[0.06]">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[13.5px] font-bold text-gray-900 flex items-center gap-2">
                <BedDouble size={15} className="text-indigo-700 shrink-0" aria-hidden="true" />
                <span>Lưu trú &amp; Khách sạn</span>
              </span>
              <span className="text-[11px] font-medium text-gray-500">
                {categoryBudgets.lodging === 'any'
                  ? 'Mọi loại phòng'
                  : LODGING_BUDGET_OPTIONS.find((o) => o.id === categoryBudgets.lodging)?.sub}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {LODGING_BUDGET_OPTIONS.map((opt) => {
                const isSelected = categoryBudgets.lodging === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={isSelected}
                    onClick={() => onChangeCategoryBudgets((prev) => ({ ...prev, lodging: opt.id }))}
                    className={`py-2 px-1.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      isSelected
                        ? 'bg-black text-white border-black shadow-xs font-bold'
                        : 'bg-white hover:bg-gray-100 text-gray-800 border-gray-200/80 font-medium'
                    }`}
                  >
                    <span className="text-[13px] leading-tight">{opt.label}</span>
                    <span
                      className={`text-[10px] leading-tight truncate max-w-full ${
                        isSelected ? 'text-gray-300' : 'text-gray-500'
                      }`}
                    >
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* DÒNG 3: Hoạt động / Tham quan */}
          <div className="p-3.5 bg-[#F5F5F7]/85 rounded-2xl border border-black/[0.06]">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[13.5px] font-bold text-gray-900 flex items-center gap-2">
                <Compass size={15} className="text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Hoạt động &amp; Tham quan</span>
              </span>
              <span className="text-[11px] font-medium text-gray-500">
                {categoryBudgets.activities === 'any'
                  ? 'Mọi hoạt động'
                  : ACTIVITIES_BUDGET_OPTIONS.find((o) => o.id === categoryBudgets.activities)?.sub}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {ACTIVITIES_BUDGET_OPTIONS.map((opt) => {
                const isSelected = categoryBudgets.activities === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={isSelected}
                    onClick={() => onChangeCategoryBudgets((prev) => ({ ...prev, activities: opt.id }))}
                    className={`py-2 px-1.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                      isSelected
                        ? 'bg-black text-white border-black shadow-xs font-bold'
                        : 'bg-white hover:bg-gray-100 text-gray-800 border-gray-200/80 font-medium'
                    }`}
                  >
                    <span className="text-[13px] leading-tight">{opt.label}</span>
                    <span
                      className={`text-[10px] leading-tight truncate max-w-full ${
                        isSelected ? 'text-gray-300' : 'text-gray-500'
                      }`}
                    >
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Tổng ngân sách tối đa */}
        {onChangeTotalBudget && (
          <div className="mb-5 rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/85 p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label htmlFor="planner-total-budget" className="text-[13px] font-bold text-[#1D1D1F]">
                Ngân sách tối đa cả nhóm (tùy chọn)
              </label>
              <InfoDisclosure label="Cách tính dự trù">
                <span>Tính theo tổng chi phí cả đoàn (VNĐ).</span>
                <span className="mt-1.5 block">Dự trù gồm vé tham quan và ăn uống tại các điểm dừng; chưa gồm lưu trú và vé di chuyển nếu chưa nhập.</span>
              </InfoDisclosure>
            </div>
            <div className="relative">
              <input
                id="planner-total-budget"
                type="text"
                inputMode="numeric"
                placeholder="Ví dụ: 5000000 (hoặc 0 nếu miễn phí)"
                value={totalBudgetText}
                disabled={saving}
                onChange={(event) => handleTotalBudgetChange(event.target.value)}
                className="w-full rounded-xl border border-black/[0.08] bg-white pl-3.5 pr-12 py-2.5 text-[13.5px] tabular-nums text-neutral-900 placeholder:text-neutral-400 focus:border-[#1D1D1F] focus:outline-none"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-neutral-400">
                VNĐ
              </span>
            </div>
            {(totalBudgetError || errorMessage) && (
              <p role="alert" className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
                {totalBudgetError || errorMessage}
              </p>
            )}
          </div>
        )}

        {!onChangeTotalBudget && errorMessage && (
          <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
            {errorMessage}
          </p>
        )}
    </AppModalShell>
  );
}
