import { useEffect, useRef, useState } from 'react';
import { ChevronDown, HelpCircle, X } from 'lucide-react';
import GreenBotAvatar from '@/components/ui/GreenBotAvatar';
import GreenGuideTour from './GreenGuideTour';
import { getGuideSteps, type GuideScope, type GuideStep, type GuideView } from './greenGuideSteps';

const PLANNER_GUIDE_SEEN = 'greentrip_planner_guide_seen_v1';
const GUIDE_SCOPES_SEEN_KEY = 'greentrip_guide_seen_scopes_v1';

function hasSeenPlannerGuide() {
  try {
    return localStorage.getItem(PLANNER_GUIDE_SEEN) === '1';
  } catch {
    return false;
  }
}

function hasSeenGuideScope(scope: GuideScope): boolean {
  try {
    const raw = localStorage.getItem(GUIDE_SCOPES_SEEN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.includes(scope)) return true;
    }
    if ((scope === 'itinerary' || scope === 'calendar') && localStorage.getItem(PLANNER_GUIDE_SEEN) === '1') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function markGuideScopeSeen(scope: GuideScope): void {
  try {
    const raw = localStorage.getItem(GUIDE_SCOPES_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    if (!list.includes(scope)) {
      localStorage.setItem(GUIDE_SCOPES_SEEN_KEY, JSON.stringify([...list, scope]));
    }
    if (scope === 'itinerary' || scope === 'calendar') {
      localStorage.setItem(PLANNER_GUIDE_SEEN, '1');
    }
  } catch {
    /* Keep the current session usable. */
  }
}

interface GuideFaqItem {
  id: string;
  question: string;
  answer: string;
}

interface GuidePageConfig {
  title: string;
  tips: string[];
  faqs: GuideFaqItem[];
}

const COMMON_FAQS: Record<string, GuideFaqItem> = {
  green_place: {
    id: 'green_place',
    question: 'Địa điểm xanh là gì?',
    answer:
      'Là điểm đến đạt Điểm xanh cao (0–100) dựa trên 4 yếu tố: bảo tồn thiên nhiên, hạn chế rác nhựa, kết nối giao thông xanh (đi bộ/xe đạp/buýt điện) và hỗ trợ cộng đồng địa phương.',
  },
  local_authentic: {
    id: 'local_authentic',
    question: 'Bản địa ít đông là sao?',
    answer:
      'Là các làng nghề truyền thống, quán ăn và điểm trải nghiệm của người dân địa phương có lượng khách vừa phải (tránh bẫy du lịch và khung giờ quá tải).',
  },
  co2: {
    id: 'co2',
    question: 'CO₂e được tính như thế nào?',
    answer:
      'GreenTrip ước tính CO₂e theo quãng đường, phương tiện và thông tin số khách khi có. Dùng con số này để so sánh các lựa chọn di chuyển.',
  },
  must_try: {
    id: 'must_try',
    question: 'Gói Must Try là gì?',
    answer:
      'Là các hành trình mẫu Đà Nẵng – Huế đã được tuyển chọn sẵn theo chủ đề (ẩm thực, di sản, biển xanh...). Bấm vào để xem và tạo lịch ngay trong 1 chạm.',
  },
  add_ideas: {
    id: 'add_ideas',
    question: 'Xếp ý tưởng vào lịch thế nào?',
    answer:
      'Bấm “Xếp vào lịch” để thêm các ý tưởng vào ngày còn chỗ. Chọn nhịp Thong thả, Cân bằng hoặc Dày đặc.',
  },
  optimize_route: {
    id: 'optimize_route',
    question: 'Tối ưu đường đi làm gì?',
    answer:
      'Sắp xếp lại thứ tự các điểm trong ngày theo cụm gần nhau để bỏ đường vòng, đồng thời tự né giờ nắng trưa (11:00–14:30) cho hoạt động như Chèo SUP, tắm biển.',
  },
  saved_trip: {
    id: 'saved_trip',
    question: 'Tạo lịch từ Đã lưu thế nào?',
    answer:
      'Vào mục "Đã lưu", chọn Bộ sưu tập bạn thích rồi bấm "Tạo chuyến đi". Hệ thống sẽ tự tách riêng ngày ở Đà Nẵng và Huế, tối ưu đường đi cho bạn.',
  },
};

const GUIDE_CONFIG: Record<GuideView, GuidePageConfig> = {
  home: {
    title: 'Bắt đầu cùng GreenTrip',
    tips: [
      'Chọn gói "Must Try" để có ngay lịch trình mẫu Đà Nẵng – Huế hoàn chỉnh.',
      'Dùng thanh tìm kiếm hoặc sang mục "Khám phá" để lọc điểm Xanh & Bản địa.',
    ],
    faqs: [COMMON_FAQS.must_try, COMMON_FAQS.green_place, COMMON_FAQS.co2],
  },
  explore: {
    title: 'Mẹo khám phá điểm đến',
    tips: [
      'Bấm "Bộ lọc" để ưu tiên Điểm xanh, Ngân sách hoặc Quán bản địa ít đông.',
      'Nhấn biểu tượng trái tim để lưu địa điểm yêu thích vào Bộ sưu tập.',
    ],
    faqs: [COMMON_FAQS.green_place, COMMON_FAQS.local_authentic, COMMON_FAQS.saved_trip],
  },
  saved: {
    title: 'Tạo lịch từ Địa điểm đã lưu',
    tips: [
      'Mở Bộ sưu tập và bấm "Tạo chuyến đi" để hệ thống tự chia điểm theo ngày.',
      'Các điểm Đà Nẵng và Huế được gom nhóm riêng để không bị đi vòng.',
    ],
    faqs: [COMMON_FAQS.saved_trip, COMMON_FAQS.optimize_route, COMMON_FAQS.green_place],
  },
  trips: {
    title: 'Hướng dẫn xếp lịch Planner',
    tips: [
      'Bấm “Xếp vào lịch” để thêm ý tưởng vào các ngày còn chỗ.',
      'Bấm Tùy chỉnh để đổi phương tiện và so sánh quãng đường, phát thải CO₂e theo từng ngày.',
      'Bấm biểu tượng chuông ở góc phải để xem thời tiết Đà Nẵng – Huế từng ngày và Hành trang xanh.',
    ],
    faqs: [COMMON_FAQS.add_ideas, COMMON_FAQS.optimize_route, COMMON_FAQS.co2, COMMON_FAQS.green_place],
  },
  profile: {
    title: 'Quản lý tài khoản',
    tips: [
      'Cập nhật thông tin cá nhân và theo dõi các chuyến đi đã đồng bộ.',
    ],
    faqs: [COMMON_FAQS.green_place, COMMON_FAQS.co2],
  },
  chat: {
    title: 'Trợ lý AI GreenTrip',
    tips: [
      'Hỏi gợi ý điểm ít đông, đổi lịch khi trời mưa hoặc tạo lịch trình nhiều ngày.',
    ],
    faqs: [COMMON_FAQS.green_place, COMMON_FAQS.local_authentic],
  },
};

interface GreenGuideAssistantProps {
  currentView: GuideView;
  scope?: GuideScope;
}

export default function GreenGuideAssistant({ currentView, scope = currentView }: GreenGuideAssistantProps) {
  const [open, setOpen] = useState(false);
  const [tour, setTour] = useState<{ scope: GuideScope; steps: GuideStep[] } | null>(null);
  const [seenPlannerGuide, setSeenPlannerGuide] = useState(hasSeenPlannerGuide);
  const [activeFaqId, setActiveFaqId] = useState<string | null>(null);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    setOpen(false);
    setActiveFaqId(null);
    setTour(null);
  }, [scope]);

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state) return;
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        state.moved = true;
      }
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
      const minX = -(vw - 170);
      const maxX = 12;
      const minY = -(vh - 80);
      const maxY = 12;
      const clampedX = Math.max(minX, Math.min(maxX, state.originX + dx));
      const clampedY = Math.max(minY, Math.min(maxY, state.originY + dy));
      setOffset({ x: clampedX, y: clampedY });
    };

    const handlePointerUp = () => {
      if (dragStateRef.current?.moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
      }
      dragStateRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDragging]);

  if (currentView === 'chat') {
    return null;
  }

  const guide = GUIDE_CONFIG[currentView] ?? GUIDE_CONFIG.home;
  const activeFaq = guide.faqs.find((f) => f.id === activeFaqId) ?? null;

  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const openBelow = Math.abs(offset.y) > vh * 0.48;
  const alignLeft = Math.abs(offset.x) > vw * 0.48;

  const handleStartDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const startGuide = () => {
    const steps = getGuideSteps(scope);
    if (!steps.length) {
      setOpen(true);
      return;
    }
    markGuideScopeSeen(scope);
    if (scope === 'itinerary' || scope === 'calendar') {
      setSeenPlannerGuide(true);
    }
    setOpen(false);
    setTour({ scope, steps });
  };

  const handleToggleOpen = () => {
    if (suppressClickRef.current) return;
    if (open) {
      setOpen(false);
      return;
    }
    if (!hasSeenGuideScope(scope)) {
      startGuide();
      return;
    }
    setOpen(true);
  };

  return (
    <div
      ref={containerRef}
      data-greentrip-guide={scope}
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      className={`no-print fixed bottom-5 right-5 z-[45] flex flex-col items-end gap-2.5 select-none ${scope === 'itinerary' || currentView === 'explore' ? 'lg:bottom-[76px] lg:right-[76px]' : ''}`}
    >
      {tour?.scope === scope && (
        <GreenGuideTour
          steps={tour.steps}
          onDismiss={() => setTour(null)}
          onShowTips={() => { setTour(null); setOpen(true); }}
        />
      )}
      {open && (
        <div
          role="dialog"
          aria-label="Hướng dẫn nhanh GreenTrip"
          className={`absolute ${openBelow ? 'top-full mt-2.5' : 'bottom-full mb-2.5'} ${
            alignLeft ? 'left-0' : 'right-0'
          } w-[310px] sm:w-[340px] max-h-[72vh] overflow-y-auto auto-hide-scrollbar rounded-[22px] bg-white p-4 shadow-[0_14px_40px_rgba(0,0,0,0.16)] ring-1 ring-black/[0.06]`}
        >
          <div
            onPointerDown={handleStartDrag}
            title="Kéo để di chuyển vị trí"
            className="flex items-start justify-between gap-2 pb-2.5 border-b border-black/[0.05] cursor-grab active:cursor-grabbing"
          >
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
              onPointerDown={(e) => e.stopPropagation()}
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
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700" aria-hidden="true" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>

          {/* Câu hỏi nhanh bấm vào hiện giải thích */}
          <div className="mt-3 pt-3 border-t border-black/[0.05] space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
              <HelpCircle size={12} className="text-[#047857]" aria-hidden="true" />
              <span>Thắc mắc thường gặp</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {guide.faqs.map((faq) => {
                const active = activeFaqId === faq.id;
                return (
                  <button
                    key={faq.id}
                    type="button"
                    aria-expanded={active}
                    onClick={() => setActiveFaqId(active ? null : faq.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                      active
                        ? 'bg-[#047857] text-white shadow-xs'
                        : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-emerald-50 hover:text-[#047857]'
                    }`}
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      size={11}
                      className={`transition-transform ${active ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>

            {activeFaq && (
              <div className="rounded-2xl bg-emerald-50/75 px-3 py-2.5 text-[12px] leading-relaxed text-[#1D1D1F] ring-1 ring-emerald-700/15">
                <p className="font-semibold text-[#047857] mb-0.5">{activeFaq.question}</p>
                <p className="text-neutral-700">{activeFaq.answer}</p>
              </div>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        onPointerDown={handleStartDrag}
        onClick={handleToggleOpen}
        aria-expanded={open || tour?.scope === scope}
        aria-label="Mở trợ lý hướng dẫn GreenTrip (kéo để di chuyển)"
        title="Bấm để mở hướng dẫn · Kéo để di chuyển vị trí"
        className={`group flex items-center gap-2 rounded-full bg-white/95 backdrop-blur-md pl-1.5 pr-3.5 py-1.5 shadow-[0_6px_22px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.07] hover:ring-emerald-300 hover:shadow-[0_10px_28px_rgba(16,185,129,0.2)] transition ${scope === 'itinerary' || currentView === 'explore' ? 'lg:p-1.5' : ''} ${
          isDragging ? 'cursor-grabbing scale-[1.03]' : 'cursor-grab active:scale-95'
        }`}
      >
        <GreenBotAvatar size={36} state={open ? 'working' : 'default'} className="shrink-0" />
        <span className={`text-xs font-semibold text-[#1D1D1F] ${scope === 'itinerary' && !seenPlannerGuide ? '' : 'hidden sm:inline'} ${scope === 'itinerary' || currentView === 'explore' ? 'lg:hidden' : ''}`}>
          {scope === 'itinerary' && !seenPlannerGuide ? 'Hướng dẫn lần đầu' : 'Hướng dẫn'}
        </span>
      </button>
    </div>
  );
}
