import { AppModalShell, AppPillButton } from '@/components/ui';
import { displayDateVi } from './tripItineraryUtils';

interface TripDayEditorModalProps {
  dayEditor: { dayNumber: number; field: 'title' | 'note' };
  dayDate?: string | null;
  value: string;
  onChangeValue: (val: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export default function TripDayEditorModal({
  dayEditor,
  dayDate,
  value,
  onChangeValue,
  onClose,
  onSave,
}: TripDayEditorModalProps) {
  return (
    <AppModalShell
      title={dayEditor.field === 'title' ? 'Tiêu đề ngày' : 'Ghi chú ngày'}
      titleId="day-editor-title"
      subtitle={`Ngày ${dayEditor.dayNumber}${dayDate ? ` · ${displayDateVi(dayDate)}` : ''}`}
      maxWidthClass="max-w-md"
      zIndexClass="z-[1100]"
      onClose={onClose}
      footer={
        <>
          <AppPillButton variant="secondary" size="md" onClick={onClose}>
            Hủy
          </AppPillButton>
          <AppPillButton variant="primary" size="md" onClick={onSave}>
            Lưu
          </AppPillButton>
        </>
      }
    >
      {dayEditor.field === 'title' ? (
        <input
          autoFocus
          type="text"
          maxLength={200}
          value={value}
          onChange={(event) => onChangeValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSave();
          }}
          placeholder="Ví dụ: Khám phá biển và ẩm thực"
          className="h-11 w-full rounded-2xl border border-black/[0.08] bg-[#F5F5F7] px-4 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
        />
      ) : (
        <textarea
          autoFocus
          maxLength={2000}
          rows={4}
          value={value}
          onChange={(event) => onChangeValue(event.target.value)}
          placeholder="Thêm lưu ý cho ngày này..."
          className="w-full resize-y rounded-2xl border border-black/[0.08] bg-[#F5F5F7] px-4 py-3 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition"
        />
      )}
    </AppModalShell>
  );
}
