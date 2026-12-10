import { Star, Check, Leaf, Sparkles, ArrowRight } from 'lucide-react';

interface ValuePropsSectionProps {
  onOpenSample: () => void;
}

export function ValuePropsSection({ onOpenSample }: ValuePropsSectionProps) {
  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const features = [
    {
      id: 'hieu-dung',
      label: 'Hiểu đúng',
      bgColor: 'bg-[#0f1f63]',
      gradient: 'from-[#0f1f63]',
      title: (
        <span className="text-[#F9CDCC] text-[1.22em] leading-[0.94] block mt-8 font-extrabold tracking-[-0.035em]">
          Hiểu đúng<br />nhu cầu<br />của bạn.
        </span>
      ),
      desc: 'Trợ lý du lịch GreenTrip ghi nhớ gu đi của bạn — từ quán cà phê muối ven sông đến những ngõ ẩm thực bản địa ít người biết. Bạn càng dùng nhiều, gợi ý càng chuẩn vị.',
      img: '/images/landing/danang-1400.webp',
      imgAlt: 'Cầu Rồng và sông Hàn Đà Nẵng về đêm',
      widgets: (
        <>
          <div className="absolute top-10 left-4 max-w-[calc(100%-2rem)] rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5">
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 shrink-0">
                <Star size={10} className="text-white fill-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Sở thích
              </span>
            </div>
            <p className="text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              Ưu tiên quán bản địa ít người biết.
            </p>
          </div>

          <div
            className="absolute top-[42%] right-4 max-w-[calc(100%-2rem)] -translate-y-1/2 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5"
            style={{ animationDelay: '150ms' }}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 shrink-0">
                <Star size={10} className="text-white fill-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Nhịp đi
              </span>
            </div>
            <p className="gt-tabular text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              3 ngày cuối tuần · Thong thả, không chạy sô.
            </p>
          </div>

          <div
            className="absolute bottom-28 left-4 max-w-[calc(100%-2rem)] rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5"
            style={{ animationDelay: '300ms' }}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 shrink-0">
                <Leaf size={10} className="text-white fill-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Điểm xanh
              </span>
            </div>
            <p className="text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              Cà phê muối &amp; Du lịch xanh giảm phát thải.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSample}
            className="gt-home-glass-search absolute bottom-8 left-1/2 -translate-x-1/2 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/85 px-5 text-xs font-semibold text-neutral-950 hover:scale-[1.02] active:scale-[0.97] transition-transform cursor-pointer z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <span>Xem lịch mẫu</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </>
      ),
    },
    {
      id: 'sap-xep',
      label: 'Sắp xếp',
      bgColor: 'bg-[#9e472a]',
      gradient: 'from-[#9e472a]',
      title: (
        <span className="text-[#FFCEAB] text-[1.22em] leading-[0.94] block mt-8 font-extrabold tracking-[-0.035em]">
          AI sắp xếp<br />mọi cung<br />đường.
        </span>
      ),
      desc: 'Tự động sắp xếp thứ tự điểm đến, phương tiện và quán ăn theo cụm gần nhau Hải Châu – Sơn Trà, không chạy vòng qua cầu, tiết kiệm hơn 50% thời gian di chuyển.',
      img: '/images/landing/studio/plan_haivan_pass_real.webp',
      imgAlt: 'Cung đường Đèo Hải Vân hùng vĩ ven biển nối Đà Nẵng - Huế',
      widgets: (
        <>
          <div className="absolute top-10 left-4 max-w-[calc(100%-2rem)] rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5">
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 shrink-0">
                <Check size={10} className="text-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Tuyến đường
              </span>
            </div>
            <p className="gt-tabular text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              <span className="line-through text-neutral-500 font-normal">2h 35m / 42.8 km</span> → 1h 15m (-52%).
            </p>
          </div>

          <div
            className="absolute top-[42%] right-4 max-w-[calc(100%-2rem)] -translate-y-1/2 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5"
            style={{ animationDelay: '150ms' }}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 shrink-0">
                <Sparkles size={10} className="text-amber-400 fill-amber-400" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Trợ lý AI
              </span>
            </div>
            <p className="text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              Chiều nay ngắm hoàng hôn trên đèo nhé?
            </p>
          </div>

          <div
            className="absolute bottom-28 left-4 max-w-[calc(100%-2rem)] rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5"
            style={{ animationDelay: '300ms' }}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 shrink-0">
                <Leaf size={10} className="text-white fill-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Giảm CO₂
              </span>
            </div>
            <p className="gt-tabular text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              Gom cụm Hải Châu – Sơn Trà · Tiết kiệm 4.6 kg CO₂.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSample}
            className="gt-home-glass-search absolute bottom-8 left-1/2 -translate-x-1/2 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/85 px-5 text-xs font-semibold text-neutral-950 hover:scale-[1.02] active:scale-[0.97] transition-transform cursor-pointer z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <span>Xem lịch mẫu</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </>
      ),
    },
    {
      id: 'dong-bo',
      label: 'Đồng bộ',
      bgColor: 'bg-[#22362b]',
      gradient: 'from-[#22362b]',
      title: (
        <span className="text-[#F1F2BA] text-[1.22em] leading-[0.94] block mt-8 font-extrabold tracking-[-0.035em]">
          Đồng bộ<br />trên một<br />màn hình.
        </span>
      ),
      desc: 'Không gian làm việc 4-trong-1 kết hợp Ý tưởng, Lịch trình, Lịch ngày và Bản đồ số. Dời lịch linh hoạt khi thời tiết hoặc kế hoạch thay đổi.',
      img: '/images/landing/hue-1400.webp',
      imgAlt: 'Ngọ Môn Đại Nội Huế cổ kính trong nắng sớm',
      widgets: (
        <>
          <div className="absolute top-10 left-4 max-w-[calc(100%-2rem)] rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5">
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 shrink-0">
                <Check size={10} className="text-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Ý tưởng
              </span>
            </div>
            <p className="text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              Gom điểm lưu &amp; lịch trình khám phá Cố đô Huế.
            </p>
          </div>

          <div
            className="absolute top-[42%] right-4 max-w-[calc(100%-2rem)] -translate-y-1/2 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5"
            style={{ animationDelay: '150ms' }}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 shrink-0">
                <Check size={10} className="text-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Lịch ngày
              </span>
            </div>
            <p className="text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              Tự dời chặng khi thời tiết thay đổi.
            </p>
          </div>

          <div
            className="absolute bottom-28 left-4 max-w-[calc(100%-2rem)] rounded-2xl border border-white/80 bg-white/90 px-4 py-3 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.2)] animate-slideUp z-10 transition-transform hover:-translate-y-0.5"
            style={{ animationDelay: '300ms' }}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 shrink-0">
                <Check size={10} className="text-white" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Bản đồ số
              </span>
            </div>
            <p className="text-[13px] font-bold text-neutral-950 sm:whitespace-nowrap">
              Tương tác lộ trình hai chiều theo từng ngày.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSample}
            className="gt-home-glass-search absolute bottom-8 left-1/2 -translate-x-1/2 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/85 px-5 text-xs font-semibold text-neutral-950 hover:scale-[1.02] active:scale-[0.97] transition-transform cursor-pointer z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <span>Xem lịch mẫu</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-8 pt-16 sm:pt-24 pb-16 sm:pb-24 bg-[#FAFAFA] border-t border-neutral-100">
      {/* Section Header */}
      <div className="text-center max-w-xl mx-auto px-4 mb-2 sm:mb-4">
        <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-extrabold text-neutral-950 tracking-[-0.03em] leading-tight">
          Lên kế hoạch thông minh hơn.
        </h2>
        <p className="mt-3 text-base sm:text-lg text-neutral-600 leading-relaxed max-w-lg mx-auto">
          Học gu riêng, gom cụm cung đường và đồng bộ lịch trên một màn hình.
        </p>
      </div>

      {/* 3 Signature Editorial Color Panels */}
      {features.map((feature) => (
        <section key={feature.id} id={feature.id} className="px-4 md:px-8 scroll-mt-[57px]">
          <div className={`relative mx-auto max-w-[1400px] overflow-hidden rounded-[36px] text-white min-h-[500px] ${feature.bgColor} shadow-[0_24px_60px_-20px_rgba(10,10,10,0.28)]`}>
            <div className="flex flex-col lg:flex-row min-h-[500px]">
              {/* Left Column (Copy) */}
              <div className="flex flex-col justify-center p-8 sm:p-12 lg:p-16 lg:w-1/2 z-10">
                {/* In-Card Clear Glass Segmented Tabs */}
                <div className="inline-flex items-center rounded-full border border-white/20 bg-black/20 p-1 backdrop-blur-md mb-8 self-start gap-1">
                  {features.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => scrollTo(f.id)}
                      className={`rounded-full px-4 sm:px-5 py-1.5 text-xs sm:text-[13px] font-semibold cursor-pointer active:scale-[0.97] transition-all ${
                        f.id === feature.id
                          ? 'bg-white text-neutral-950 shadow-sm'
                          : 'text-white/85 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <h2 className="font-heading text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl lg:text-6xl text-white">
                  {feature.title}
                </h2>

                <p className="mt-8 max-w-md text-base sm:text-lg font-normal text-white/90 leading-relaxed">
                  {feature.desc}
                </p>
              </div>

              {/* Right Column (Visual: Real Da Nang - Hue Images) */}
              <div className="relative lg:w-1/2 min-h-[400px] overflow-hidden">
                <img
                  src={feature.img}
                  alt={feature.imgAlt}
                  className="absolute inset-0 h-full w-full object-cover"
                  loading="lazy"
                />
                <div className={`absolute inset-0 bg-gradient-to-r ${feature.gradient} to-transparent lg:w-52 opacity-90`} />
                <div className="absolute inset-0 bg-black/20" />

                {feature.widgets}
              </div>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
