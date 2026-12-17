import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import GreenBotAvatar from '@/components/ui/GreenBotAvatar';

type GuideView = 'home' | 'explore' | 'saved' | 'trips' | 'chat' | 'profile';

interface GreenGuideAssistantProps {
  currentView: GuideView;
}

const GUIDE_TIPS: Record<GuideView, { title: string; tips: string[] }> = {
  home: {
    title: 'Bắt đầu cùng GreenTrip',
    tips: [
      'Chọn gói "Must Try" để có ngay lịch trình mẫu Đà Nẵng – Huế hoàn chỉnh.',
      'Dùng thanh tìm kiếm hoặc "Khám phá" để lọc điểm đến Xanh & Bản địa ít đông.',
    ],
  },
  explore: {
    title: 'Mẹo khám phá điểm đến',
    tips: [
      'Bấm "Bộ lọc" để ưu tiên Điểm xanh, Ngân sách hoặc Quán bản địa ít đông.',
      'Nhấn biểu tượng trái tim để lưu địa điểm, rồi tạo chuyến đi từ Bộ sưu tập.',
    ],
  },
  saved: {
    title: 'Tạo lịch từ Địa điểm đã lưu',
    tips: [
      'Chọn bộ sưu tập yêu thích rồi bấm "Tạo chuyến đi" để hệ thống tự chia theo ngày.',
      'Các điểm Đà Nẵng và Huế sẽ được gom nhóm riêng để tránh đi vòng.',
    ],
  },
  trips: {
    title: 'Hướng dẫn xếp lịch Planner',
    tips: [
      'Bấm "Xếp thêm địa điểm" để tự động phân bổ Ý tưởng theo nhịp Thong thả / Cân bằng / Dày đặc.',
      'Bấm "Tối ưu đường đi" để sắp xếp thứ tự gần nhất, giảm km và lượng CO₂.',
      'Chọn từng ngày trên bản đồ để xem lộ trình và đổi phương tiện xanh.',
    ],
  },
  profile: {
    title: 'Quản lý tài khoản',
    tips: [
      'Cập nhật thông tin cá nhân và kiểm tra các chuyến đi đã đồng bộ.',
    ],
  },
  chat: {
    title: 'Trợ lý AI GreenTrip',
    tips: [
      'Hỏi gợi ý điểm ít đông, đổi lịch khi trời mưa hoặc tạo lịch trình nhiều ngày.',
    ],
  },
};

export default function GreenGuideAssistant({
  currentView,
}: GreenGuideAssistantProps) {
  const [open, setOpen] = useState(false);

  if (currentView === 'chat') {
    return null;
  }

  const guide = GUIDE_TIPS[currentView] ?? GUIDE_TIPS.home;

  return (
    <div className="no-print fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-2.5">
      {open && (
        <div
          role="dialog"
          aria-label="Hướng dẫn nhanh GreenTrip"
          className="w-[300px] sm:w-[320px] rounded-[22px] bg-white p-4 shadow-[0_12px_36px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.06]"
        >
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-black/[0.05]">
            <div className="flex items-center gap-2.5">
              <GreenBotAvatar size={36} state="working" className="shrink-0" />
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Hướng dẫn nhanh
                </p>
                <h3 className="text-[13.5px] font-bold text-[#1D1D1F] leading-snug">
                  {guide.title}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Đóng hướng dẫn"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          <ul className="mt-2.5 space-y-2 text-[12.5px] leading-relaxed text-neutral-700">
            {guide.tips.map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <Sparkles size={13} className="mt-1 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Mở trợ lý hướng dẫn GreenTrip"
        title="Hướng dẫn nhanh GreenTrip"
        className="group flex items-center gap-2 rounded-full bg-white/95 backdrop-blur-md pl-1.5 pr-3.5 py-1.5 shadow-[0_6px_22px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.07] hover:ring-emerald-300 hover:shadow-[0_10px_28px_rgba(16,185,129,0.2)] transition cursor-pointer active:scale-95"
      >
        <GreenBotAvatar size={36} state={open ? 'working' : 'default'} className="shrink-0" />
        <span className="text-xs font-semibold text-[#1D1D1F] hidden sm:inline">
          Hướng dẫn
        </span>
      </button>
    </div>
  );
}
