import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, Calendar, ChevronDown, ArrowRight, Sparkles, MessageSquare } from 'lucide-react';
import { AppPillButton } from '@/components/ui';

export interface HeroSearchPillProps {
  city: 'danang' | 'hue' | 'danang_hue';
  days: number;
  onCityChange: (city: 'danang' | 'hue' | 'danang_hue') => void;
  onDaysChange: (days: number) => void;
  onSubmit: () => void;
}

const DESTINATION_OPTIONS = [
  {
    id: 'danang' as const,
    label: 'Đà Nẵng',
    subtitle: 'Thành phố biển, bán đảo Sơn Trà & Cầu Rồng',
    badge: 'Biển & Năng động',
  },
  {
    id: 'hue' as const,
    label: 'Huế',
    subtitle: 'Cố đô di sản, dòng sông Hương & Lăng tẩm',
    badge: 'Di sản & Văn hóa',
  },
  {
    id: 'danang_hue' as const,
    label: 'Đà Nẵng & Huế',
    subtitle: 'Hành trình liên tuyến kết nối qua Đèo Hải Vân',
    badge: 'Liên tuyến Hot',
  },
];

const DURATION_OPTIONS = [
  { days: 1, label: '1 ngày', subtitle: 'Khám phá nhanh các điểm biểu tượng' },
  { days: 2, label: '2 ngày', subtitle: 'Cuối tuần trọn vẹn, nhịp điệu thong thả' },
  { days: 3, label: '3 ngày', subtitle: 'Hành trình lý tưởng, kết hợp văn hóa & ẩm thực' },
  { days: 4, label: '4 ngày', subtitle: 'Trải nghiệm sâu, khám phá các góc ẩn giấu' },
];

const AI_PRESETS = [
  {
    label: 'Cuối tuần Sơn Trà',
    prompt: 'Lên lịch trình 2 ngày cuối tuần tại Đà Nẵng – bán đảo Sơn Trà, ưu tiên quán cà phê yên tĩnh và ít chen chúc',
  },
  {
    label: 'Huế & Làng nghề',
    prompt: 'Gợi ý lịch trình 2 ngày tại Huế đi chậm, kết hợp di sản, làng hương và ẩm thực bản địa',
  },
  {
    label: 'Đèo Hải Vân 3 ngày',
    prompt: 'Thiết kế lịch trình xanh 3 ngày liên tuyến Đà Nẵng – Đèo Hải Vân – Huế cho gia đình đi thong thả',
  },
] as const;

export function HeroSearchPill({
  city,
  days,
  onCityChange,
  onDaysChange,
  onSubmit,
}: HeroSearchPillProps) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'sample' | 'ai'>('sample');
  const [aiQuery, setAiQuery] = useState('');
  const [destOpen, setDestOpen] = useState(false);
  const [daysOpen, setDaysOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedDest = DESTINATION_OPTIONS.find((d) => d.id === city) || DESTINATION_OPTIONS[0];

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDestOpen(false);
        setDaysOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleOpenChat = (promptText?: string) => {
    const q = (promptText ?? aiQuery).trim();
    navigate(q ? `/chat?q=${encodeURIComponent(q)}` : '/chat');
  };

  return (
    <div ref={containerRef} className="mx-auto mt-6 w-full max-w-[760px]">
      {/* Mode Tabs in Regular Liquid Glass */}
      <div
        role="tablist"
        aria-label="Chọn cách bắt đầu lịch trình"
        className="mx-auto mb-2.5 inline-flex items-center gap-1 rounded-full gt-home-composer-pill p-1"
      >
        <button
          type="button"
          role="tab"
          id="hero-tab-sample"
          aria-selected={mode === 'sample'}
          aria-controls="hero-panel-sample"
          onClick={() => {
            setMode('sample');
            setDestOpen(false);
            setDaysOpen(false);
          }}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-[13px] font-semibold cursor-pointer active:scale-[0.97] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
            mode === 'sample'
              ? 'bg-neutral-950 text-white shadow-xs'
              : 'bg-transparent text-neutral-700 hover:text-neutral-950 hover:bg-neutral-950/[0.05]'
          }`}
        >
          <Sparkles size={14} aria-hidden="true" />
          <span>Xem lịch mẫu nhanh</span>
        </button>

        <button
          type="button"
          role="tab"
          id="hero-tab-ai"
          aria-selected={mode === 'ai'}
          aria-controls="hero-panel-ai"
          onClick={() => {
            setMode('ai');
            setDestOpen(false);
            setDaysOpen(false);
          }}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-[13px] font-semibold cursor-pointer active:scale-[0.97] transition-[background-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
            mode === 'ai'
              ? 'bg-neutral-950 text-white shadow-xs'
              : 'bg-transparent text-neutral-700 hover:text-neutral-950 hover:bg-neutral-950/[0.05]'
          }`}
        >
          <MessageSquare size={14} aria-hidden="true" />
          <span>Hỏi Trợ lý AI</span>
        </button>
      </div>

      {/* Tab Panel 1: Sample Itinerary Picker */}
      {mode === 'sample' ? (
        <div
          id="hero-panel-sample"
          role="tabpanel"
          aria-labelledby="hero-tab-sample"
          className="relative flex w-full flex-col rounded-[28px] border border-white/85 gt-home-glass-search p-2 sm:flex-row sm:items-center sm:rounded-full"
        >
          {/* Cột 1: Bạn muốn đi đâu? */}
          <div className="relative flex-1">
            <button
              type="button"
              onClick={() => {
                setDestOpen(!destOpen);
                setDaysOpen(false);
              }}
              className={`flex w-full flex-col items-start justify-center rounded-[20px] px-5 py-2 text-left transition-colors cursor-pointer sm:rounded-full ${
                destOpen ? 'bg-emerald-50/75' : 'hover:bg-neutral-100/80'
              }`}
              aria-expanded={destOpen}
            >
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                <MapPin size={13} className="text-emerald-700" aria-hidden="true" />
                Bạn muốn đi đâu?
              </span>
              <div className="mt-0.5 flex w-full items-center justify-between gap-2">
                <span className="truncate text-[15px] font-bold text-neutral-950">
                  {selectedDest.label}
                </span>
                <ChevronDown
                  size={15}
                  className={`text-neutral-500 transition-transform duration-200 ${
                    destOpen ? 'rotate-180 text-emerald-700' : ''
                  }`}
                />
              </div>
            </button>

            {destOpen && (
              <div className="gt-liquid-glass-popover absolute left-0 top-[calc(100%+10px)] z-50 w-full min-w-[280px] rounded-2xl p-2 sm:w-[320px]">
                <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Chọn điểm khởi hành
                </div>
                <div className="space-y-1">
                  {DESTINATION_OPTIONS.map((item) => {
                    const isSelected = item.id === city;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onCityChange(item.id);
                          setDestOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50/90 text-neutral-950 font-semibold ring-1 ring-emerald-700/20'
                            : 'hover:bg-white/80 text-neutral-900'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[14px]">{item.label}</span>
                            {item.badge && (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  isSelected
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-neutral-100 text-neutral-700'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-xs text-neutral-500 font-normal">
                            {item.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="hidden h-8 w-px bg-neutral-200/80 sm:block" />

          {/* Cột 2: Bạn có bao lâu? */}
          <div className="relative flex-1">
            <button
              type="button"
              onClick={() => {
                setDaysOpen(!daysOpen);
                setDestOpen(false);
              }}
              className={`flex w-full flex-col items-start justify-center rounded-[20px] px-5 py-2 text-left transition-colors cursor-pointer sm:rounded-full ${
                daysOpen ? 'bg-emerald-50/75' : 'hover:bg-neutral-100/80'
              }`}
              aria-expanded={daysOpen}
            >
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                <Calendar size={13} className="text-emerald-700" aria-hidden="true" />
                Bạn có bao lâu?
              </span>
              <div className="mt-0.5 flex w-full items-center justify-between gap-2">
                <span className="gt-tabular truncate text-[15px] font-bold text-neutral-950">
                  {days} ngày
                </span>
                <ChevronDown
                  size={15}
                  className={`text-neutral-500 transition-transform duration-200 ${
                    daysOpen ? 'rotate-180 text-emerald-700' : ''
                  }`}
                />
              </div>
            </button>

            {daysOpen && (
              <div className="gt-liquid-glass-popover absolute left-0 top-[calc(100%+10px)] z-50 w-full min-w-[260px] rounded-2xl p-2 sm:w-[300px]">
                <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Thời lượng chuyến đi
                </div>
                <div className="space-y-1">
                  {DURATION_OPTIONS.map((item) => {
                    const isSelected = item.days === days;
                    return (
                      <button
                        key={item.days}
                        type="button"
                        onClick={() => {
                          onDaysChange(item.days);
                          setDaysOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50/90 text-neutral-950 font-semibold ring-1 ring-emerald-700/20'
                            : 'hover:bg-white/80 text-neutral-900'
                        }`}
                      >
                        <div>
                          <div className="gt-tabular text-[14px] font-medium">{item.label}</div>
                          <p className="mt-0.5 text-xs text-neutral-500 font-normal">
                            {item.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Nút Khám phá lịch mẫu */}
          <div className="p-1 sm:p-0">
            <AppPillButton
              variant="brand"
              size="md"
              onClick={onSubmit}
              className="group h-[46px] w-full px-6 text-sm shadow-sm sm:w-auto"
            >
              <span>Thử lịch mẫu</span>
              <ArrowRight
                size={15}
                className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transform-none"
                aria-hidden="true"
              />
            </AppPillButton>
          </div>
        </div>
      ) : (
        /* Tab Panel 2: AI Assistant Quick Prompt */
        <div id="hero-panel-ai" role="tabpanel" aria-labelledby="hero-tab-ai">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleOpenChat();
            }}
            className="aui-popover-in relative flex w-full flex-col rounded-[28px] border border-white/85 gt-home-glass-search p-2 focus-within:ring-2 focus-within:ring-emerald-700/25 sm:flex-row sm:items-center sm:rounded-full"
          >
            <label htmlFor="hero-ai-prompt" className="sr-only">
              Mô tả gu du lịch của bạn để hỏi Trợ lý AI
            </label>
            <div className="flex flex-1 items-center gap-3 px-4 py-2 sm:py-0">
              <MessageSquare size={18} className="text-emerald-700 shrink-0" aria-hidden="true" />
              <input
                id="hero-ai-prompt"
                type="text"
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
                placeholder="Ví dụ: 3 ngày Huế đi chậm, ăn chay, ít đông..."
                className="w-full min-h-[40px] bg-transparent text-sm sm:text-[15px] font-medium text-neutral-950 placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
            <div className="p-1 sm:p-0">
              <AppPillButton
                type="submit"
                variant="brand"
                size="md"
                className="group h-[46px] w-full px-6 text-sm shadow-sm sm:w-auto"
              >
                <span>Hỏi Trợ lý AI</span>
                <ArrowRight
                  size={15}
                  className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transform-none"
                  aria-hidden="true"
                />
              </AppPillButton>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {AI_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleOpenChat(preset.prompt)}
                className="gt-home-composer-pill inline-flex min-h-[36px] items-center rounded-full px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:text-emerald-800 cursor-pointer active:scale-[0.97] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
