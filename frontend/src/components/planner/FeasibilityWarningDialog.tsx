import type { FeasibilityResult } from '@/utils/tripFeasibility';
import { AppModalShell, AppPillButton } from '@/components/ui';
import InfoDisclosure from '@/components/ui/InfoDisclosure';

interface FeasibilityWarningDialogProps {
  result: FeasibilityResult | null;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

function statusLabel(result: FeasibilityResult): string {
  switch (result.status) {
    case 'FEASIBLE': return 'Lịch trình hợp lý';
    case 'TIGHT': return 'Lịch trình khá dày';
    case 'LIKELY_INFEASIBLE': return 'Lịch trình có thể quá tải';
    case 'INSUFFICIENT_DATA': return 'Chưa đủ thông tin để đánh giá';
  }
}

function minutesLabel(value: number | null): string {
  if (value === null) return 'Chưa rõ';
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return hours ? `${hours} giờ ${minutes ? `${minutes} phút` : ''}`.trim() : `${minutes} phút`;
}

export function FeasibilitySummary({ result }: { result: FeasibilityResult }) {
  return (
    <section className="rounded-2xl bg-[#F5F5F7] p-4 text-sm text-neutral-900 ring-1 ring-black/[0.05]" aria-label="Đánh giá nhanh lịch trình">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-[#1D1D1F]">{statusLabel(result)}</h3>
        {result.assumptions.length > 0 && (
          <InfoDisclosure label="Xem giả định ước tính">
            <ul className="list-disc space-y-1 pl-4 text-xs text-neutral-700">
              {result.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}
            </ul>
          </InfoDisclosure>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-neutral-700 tabular-nums">
        <dt>Thời gian tham quan</dt><dd className="font-semibold text-neutral-950">{minutesLabel(result.total_visit_minutes)}</dd>
        <dt>Di chuyển ước tính</dt><dd className="font-semibold text-neutral-950">{minutesLabel(result.estimated_travel_minutes)}</dd>
        <dt>Thời gian nghỉ dự phòng</dt><dd className="font-semibold text-neutral-950">{minutesLabel(result.estimated_break_minutes)}</dd>
        <dt>Quỹ thời gian chuyến đi</dt><dd className="font-semibold text-neutral-950">{minutesLabel(result.available_minutes)}</dd>
        {result.estimated_known_cost !== null && <>
          <dt>Chi phí ước tính</dt><dd className="font-semibold text-neutral-950">{Math.round(result.estimated_known_cost).toLocaleString('vi-VN')} ₫</dd>
          <dt>Ngân sách đặt ra</dt><dd className="font-semibold text-neutral-950">{result.budget_limit ? `${result.budget_limit.toLocaleString('vi-VN')} ₫` : 'Chưa đặt'}</dd>
        </>}
      </dl>
      {result.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-amber-50/90 px-3 py-2.5 text-xs text-amber-950 ring-1 ring-amber-200/70">
          {result.warnings.map((warning, index) => (
            <li key={`${warning.code}-${warning.poiIds?.join('-') ?? index}`}>• {warning.reason}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function FeasibilityWarningDialog({ result, confirmLabel, onConfirm, onCancel }: FeasibilityWarningDialogProps) {
  if (!result) return null;
  return (
    <AppModalShell
      title={statusLabel(result)}
      titleId="feasibility-dialog-title"
      subtitle="Thông tin mang tính tham khảo — bạn vẫn có thể giữ nguyên lựa chọn của mình."
      maxWidthClass="max-w-lg"
      zIndexClass="z-[1050]"
      onClose={onCancel}
      footer={
        <>
          <AppPillButton variant="secondary" size="md" onClick={onCancel}>
            Hủy
          </AppPillButton>
          <AppPillButton variant="primary" size="md" onClick={onConfirm}>
            {confirmLabel}
          </AppPillButton>
        </>
      }
    >
      <FeasibilitySummary result={result} />
    </AppModalShell>
  );
}
