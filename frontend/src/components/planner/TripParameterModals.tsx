import { useEffect } from 'react';
import PlannerSwitch from './PlannerSwitch';
import { Calendar as CalendarIcon, Minus, Plus, X } from 'lucide-react';
import { AppModalShell, AppPillButton, AppSegmentedTrack } from '@/components/ui';
import DateRangeCalendar from './DateRangeCalendar';
import { calendarDaysInclusive, currentYearMonthValue, formatFlexibleMonthLabel } from '@/utils/tripDates';

interface TripWhereModalProps {
  whereTarget: string;
  onChangeWhereTarget: (val: string) => void;
  byCar: boolean;
  onToggleByCar: () => void;
  onClose: () => void;
  onSave: () => void;
}

export function TripWhereModal({
  whereTarget,
  onChangeWhereTarget,
  byCar,
  onToggleByCar,
  onClose,
  onSave,
}: TripWhereModalProps) {
  return (
    <AppModalShell
      title="Điểm đến"
      titleId="trip-where-modal-title"
      subtitle="Chọn khu vực cho hành trình của bạn."
      maxWidthClass="max-w-[460px]"
      onClose={onClose}
      footer={
        <>
          <AppPillButton variant="secondary" size="md" onClick={onClose}>
            Hủy
          </AppPillButton>
          <AppPillButton variant="primary" size="md" onClick={onSave}>
            Cập nhật
          </AppPillButton>
        </>
      }
    >
      <div data-planner-surface="parameters" className="select-none">
        <div className="relative mb-4">
          <input
            type="text"
            placeholder="Nhập điểm đến..."
            value={whereTarget}
            onChange={(e) => onChangeWhereTarget(e.target.value)}
            className="h-11 w-full rounded-2xl border border-black/[0.08] bg-[#F5F5F7] pl-4 pr-36 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
            <span className="text-xs font-semibold text-neutral-800">Đi bằng ô tô?</span>
            <PlannerSwitch label="Đi bằng ô tô" checked={byCar} onToggle={onToggleByCar} />
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          {(['Huế', 'Đà Nẵng', 'Đà Nẵng & Huế'] as const).map((city) => (
            <AppPillButton
              key={city}
              variant="secondary"
              size="md"
              active={whereTarget === city}
              onClick={() => onChangeWhereTarget(city)}
            >
              {city === 'Đà Nẵng & Huế' ? 'Cả 2' : city}
            </AppPillButton>
          ))}
        </div>
      </div>
    </AppModalShell>
  );
}

const THREE_MONTHS_LIST = [0, 1, 2].map((offset) => {
  const value = currentYearMonthValue(new Date(), offset);
  return {
    id: `m${offset + 1}`,
    value,
    label: formatFlexibleMonthLabel(value) || value,
  };
});

interface TripWhenModalProps {
  whenTab: 'dates' | 'flex';
  onChangeWhenTab: (tab: 'dates' | 'flex') => void;
  rangeStart: Date | null;
  rangeEnd: Date | null;
  onChangeRangeStart: (d: Date | null) => void;
  onChangeRangeEnd: (d: Date | null) => void;
  flexibleDays: number;
  onChangeFlexibleDays: (days: number) => void;
  selectedMonth: string;
  onChangeSelectedMonth: (month: string) => void;
  errorMessage?: string | null;
  onClose: () => void;
  onSave: () => void;
}

export function TripWhenModal({
  whenTab,
  onChangeWhenTab,
  rangeStart,
  rangeEnd,
  onChangeRangeStart,
  onChangeRangeEnd,
  flexibleDays,
  onChangeFlexibleDays,
  selectedMonth,
  onChangeSelectedMonth,
  errorMessage,
  onClose,
  onSave,
}: TripWhenModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trip-when-modal-title"
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        data-planner-surface="parameters"
        className="relative flex w-full max-w-[540px] flex-col rounded-[28px] border border-black/[0.06] bg-white p-6 shadow-[0_24px_60px_rgba(15,23,42,0.18)] select-none sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Đóng"
          onClick={onClose}
          className="absolute left-6 top-6 flex h-8 w-8 items-center justify-center rounded-full text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className="mb-5 flex flex-col items-center">
          <h2 id="trip-when-modal-title" className="mb-3 text-[17px] font-bold text-[#1D1D1F]">
            Khi
          </h2>
          <AppSegmentedTrack<'dates' | 'flex'>
            variant="elevated"
            fullWidth={false}
            size="md"
            ariaLabel="Chế độ chọn thời gian"
            value={whenTab}
            onChange={onChangeWhenTab}
            options={[
              { id: 'dates', label: 'Ngày tháng' },
              { id: 'flex', label: 'Linh hoạt' },
            ]}
          />
        </div>

        {/* TAB NGÀY THÁNG */}
        {whenTab === 'dates' && (
          <DateRangeCalendar
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            onSelectRange={(s, e) => {
              onChangeRangeStart(s);
              onChangeRangeEnd(e);
              if (s && e) {
                const diffDays = calendarDaysInclusive(s, e);
                if (diffDays >= 1 && diffDays <= 31) {
                  onChangeFlexibleDays(diffDays);
                }
              } else if (s && !e) {
                onChangeFlexibleDays(1);
              }
            }}
            onClear={() => {
              onChangeRangeStart(null);
              onChangeRangeEnd(null);
            }}
            onApply={onSave}
            applyLabel="Cập nhật"
          />
        )}

        {/* TAB LINH HOẠT (3 THÁNG) */}
        {whenTab === 'flex' && (
          <div className="pt-1 space-y-6">
            <div className="text-center">
              <div className="text-sm font-bold text-neutral-950 mb-3">
                Số ngày dự kiến
              </div>
              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  aria-label="Giảm số ngày"
                  onClick={() => onChangeFlexibleDays(Math.max(1, flexibleDays - 1))}
                  className="w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-neutral-200 flex items-center justify-center transition cursor-pointer text-neutral-800"
                >
                  <Minus size={15} />
                </button>
                <div className="w-20 py-2 rounded-full bg-[#F5F5F7] text-center font-bold text-base text-neutral-950 tabular-nums">
                  {flexibleDays}
                </div>
                <button
                  type="button"
                  aria-label="Tăng số ngày"
                  onClick={() => onChangeFlexibleDays(Math.min(31, flexibleDays + 1))}
                  className="w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-neutral-200 flex items-center justify-center transition cursor-pointer text-neutral-800"
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>

            <div className="text-center">
              <div className="text-sm font-bold text-neutral-950 mb-3">
                Tháng dự kiến
              </div>
              <div className="flex justify-center gap-3">
                {THREE_MONTHS_LIST.map((m) => {
                  const legacyLabel = `Tháng ${Number(m.value.slice(5, 7))}`;
                  const isSelected = selectedMonth === m.value || selectedMonth === legacyLabel || selectedMonth === m.label;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeSelectedMonth(m.value)}
                      className={`w-[122px] h-[96px] px-2 rounded-2xl flex flex-col items-center justify-center cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-[#1D1D1F] text-white shadow-sm'
                          : 'bg-[#F5F5F7] text-neutral-700 hover:bg-neutral-200/80'
                      }`}
                    >
                      <CalendarIcon size={20} className={`mb-2 ${isSelected ? 'text-white' : 'text-neutral-500'}`} />
                      <span className="text-xs font-semibold">
                        {m.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <AppPillButton variant="secondary" size="md" onClick={onClose}>
                Hủy
              </AppPillButton>
              <AppPillButton variant="primary" size="md" onClick={onSave}>
                Cập nhật
              </AppPillButton>
            </div>
          </div>
        )}

        {errorMessage && (
          <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
            {errorMessage}
          </p>
        )}
      </div>
    </div>
  );
}

interface TripWhoModalProps {
  adults: number;
  childrenCount: number;
  infants: number;
  pets: number;
  onChangeAdults: (v: number) => void;
  onChangeChildren: (v: number) => void;
  onChangeInfants: (v: number) => void;
  onChangePets: (v: number) => void;
  onClose: () => void;
  onSave: () => void;
}

export function TripWhoModal({
  adults,
  childrenCount,
  infants,
  pets,
  onChangeAdults,
  onChangeChildren,
  onChangeInfants,
  onChangePets,
  onClose,
  onSave,
}: TripWhoModalProps) {
  return (
    <AppModalShell
      title="Số khách"
      titleId="trip-who-modal-title"
      subtitle={`${adults + childrenCount + infants + pets} du khách`}
      maxWidthClass="max-w-[420px]"
      onClose={onClose}
      footer={
        <>
          <AppPillButton variant="secondary" size="md" onClick={onClose}>
            Hủy
          </AppPillButton>
          <AppPillButton variant="primary" size="md" onClick={onSave}>
            Cập nhật
          </AppPillButton>
        </>
      }
    >
      <div data-planner-surface="parameters" className="space-y-4 select-none">
        {[
          { label: 'Người lớn', desc: 'Từ 13 tuổi trở lên', value: adults, min: 1, decLabel: 'Giảm số người lớn', incLabel: 'Tăng số người lớn', onChange: onChangeAdults },
          { label: 'Trẻ em', desc: 'Độ tuổi 2–12', value: childrenCount, min: 0, decLabel: 'Giảm số trẻ em', incLabel: 'Tăng số trẻ em', onChange: onChangeChildren },
          { label: 'Trẻ sơ sinh', desc: 'Dưới 2 tuổi', value: infants, min: 0, decLabel: 'Giảm số trẻ sơ sinh', incLabel: 'Tăng số trẻ sơ sinh', onChange: onChangeInfants },
          { label: 'Thú cưng', desc: 'Mang theo thú cưng', value: pets, min: 0, decLabel: 'Giảm số thú cưng', incLabel: 'Tăng số thú cưng', onChange: onChangePets },
        ].map((row) => (
          <div key={row.label} className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-neutral-950">{row.label}</div>
              <div className="text-xs text-neutral-500">{row.desc}</div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label={row.decLabel}
                onClick={() => row.onChange(Math.max(row.min, row.value - 1))}
                className="w-8 h-8 rounded-full bg-[#F5F5F7] hover:bg-neutral-200 flex items-center justify-center transition cursor-pointer text-neutral-800"
              >
                <Minus size={14} />
              </button>
              <span className="w-5 text-center text-sm font-bold tabular-nums">{row.value}</span>
              <button
                type="button"
                aria-label={row.incLabel}
                onClick={() => row.onChange(row.value + 1)}
                className="w-8 h-8 rounded-full bg-[#F5F5F7] hover:bg-neutral-200 flex items-center justify-center transition cursor-pointer text-neutral-800"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </AppModalShell>
  );
}
