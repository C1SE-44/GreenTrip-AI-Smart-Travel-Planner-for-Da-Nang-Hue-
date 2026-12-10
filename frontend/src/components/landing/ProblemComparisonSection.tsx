import { ArrowRight, CheckCircle2, XCircle } from 'lucide-react';
import { AppPillButton } from '@/components/ui';
import { useRevealOnScroll } from './useRevealOnScroll';

interface ProblemComparisonSectionProps {
  onOpenSample: () => void;
}

const MANUAL_PAIN_POINTS = [
  {
    title: 'Mở hàng chục tab TikTok, Google Maps & ghi chú rời rạc',
    detail: 'Lưu rất nhiều nơi nhưng đến sáng xuất phát vẫn không biết đi điểm nào trước.',
  },
  {
    title: 'Chạy vòng qua cầu, tốn giờ và phát thải không cần thiết',
    detail: 'Xếp nhầm thứ tự Hải Châu → Sơn Trà → Ngũ Hành Sơn rồi vòng ngược lại giữa trưa.',
  },
  {
    title: 'Lạc vào điểm đông đúc, bỏ lỡ quán bản địa gần cạnh',
    detail: 'Thiếu dữ liệu giờ mở cửa thực tế và độ phù hợp bền vững từng điểm.',
  },
] as const;

const GREENTRIP_SOLUTIONS = [
  {
    title: 'Bản phác thảo hoàn chỉnh trong 30 giây',
    detail: 'Chọn điểm đến & số ngày hoặc nhắn gu đi để nhận lịch trình chia khung giờ rõ ràng.',
  },
  {
    title: 'Gom cụm theo cung đường gọn nhất',
    detail: 'Gom điểm gần nhau theo khu vực Đà Nẵng & Huế, tiết kiệm thời gian và giảm CO₂.',
  },
  {
    title: 'Minh bạch Điểm xanh từ 550+ địa điểm',
    detail: 'Ưu tiên trải nghiệm bản địa, thiên nhiên và các điểm ít chen chúc đã chuẩn hóa.',
  },
] as const;

export function ProblemComparisonSection({ onOpenSample }: ProblemComparisonSectionProps) {
  const reveal = useRevealOnScroll<HTMLElement>();

  return (
    <section
      ref={reveal.ref}
      id="problem"
      aria-labelledby="problem-heading"
      onFocusCapture={reveal.onFocusCapture}
      className="bg-white py-16 sm:py-24 border-b border-neutral-100"
    >
      <div
        data-revealed={reveal.revealed ? 'true' : 'false'}
        className="aui-reveal max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8"
      >
        <div className="max-w-3xl mb-10 sm:mb-12">
          <h2
            id="problem-heading"
            className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-neutral-950 tracking-[-0.03em] leading-[1.15]"
          >
            Đừng mất cả buổi tối để ghép một lịch trình.
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Before: Manual planning */}
          <article className="rounded-2xl border border-neutral-200/80 bg-neutral-50 p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <span className="inline-flex items-center rounded-full bg-white border border-neutral-200 px-3 py-1 text-xs font-semibold text-neutral-700">
                  Cách làm thủ công
                </span>
                <span className="gt-tabular text-xs font-medium text-neutral-500">
                  Mất 4–6 giờ tự dò bản đồ
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-neutral-950 tracking-tight mb-5">
                Tự gom từ 15 tab rời rạc
              </h3>
              <ul className="space-y-4">
                {MANUAL_PAIN_POINTS.map((item) => (
                  <li key={item.title} className="flex items-start gap-3">
                    <XCircle size={20} className="text-rose-600 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-sm sm:text-[15px] font-semibold text-neutral-950 leading-snug">
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs sm:text-sm text-neutral-600 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-7 pt-5 border-t border-neutral-200/80 text-xs sm:text-sm text-neutral-500">
              Vừa đi vừa phải sửa lịch ngay giữa nắng trưa.
            </div>
          </article>

          {/* After: GreenTrip AI */}
          <article className="rounded-2xl border border-emerald-200/90 bg-white p-6 sm:p-8 shadow-[0_12px_32px_-16px_rgba(4,120,87,0.16)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <span className="inline-flex items-center rounded-full bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
                  Với GreenTrip AI
                </span>
                <span className="gt-tabular text-xs font-semibold text-emerald-700">
                  Sẵn sàng trong ~30 giây
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-neutral-950 tracking-tight mb-5">
                Tuyến đường gọn nhẹ, giàu trải nghiệm xanh
              </h3>
              <ul className="space-y-4">
                {GREENTRIP_SOLUTIONS.map((item) => (
                  <li key={item.title} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50">
                      <CheckCircle2 size={16} className="text-emerald-700" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm sm:text-[15px] font-semibold text-neutral-950 leading-snug">
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs sm:text-sm text-neutral-600 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-7 pt-5 border-t border-neutral-100 flex items-center">
              <AppPillButton
                variant="brand"
                size="md"
                onClick={onOpenSample}
                className="min-h-[44px] px-5 text-sm"
              >
                <span>Xem thử lịch mẫu</span>
                <ArrowRight size={15} aria-hidden="true" />
              </AppPillButton>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
