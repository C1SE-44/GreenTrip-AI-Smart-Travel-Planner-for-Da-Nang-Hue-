import { useEffect, useRef, useState } from 'react';
import { Leaf, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SmoothSegmentedTabs } from '@/components/ui';
import { loadLandingCatalogue } from '@/services/landingCatalogue';
import type { PlaceCatalogItem } from '@/data/landingSampleModel';
import { useRevealOnScroll } from './useRevealOnScroll';

const BENTO_DESTINATIONS: ReadonlyArray<{
  id: string;
  cityKey: 'danang' | 'hue' | 'danang_hue';
  days: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  image: string;
  alt: string;
  spanClass: string;
}> = [
  {
    id: 'bento-danang',
    cityKey: 'danang',
    days: 2,
    eyebrow: 'Biển & sinh thái',
    title: 'Đà Nẵng · Sơn Trà',
    subtitle: 'Cầu Rồng, bán đảo Sơn Trà, biển Mỹ Khê và quán cà phê ven sông Hàn.',
    image: '/images/landing/danang-1400.webp',
    alt: 'Cầu Rồng và sông Hàn Đà Nẵng lúc lên đèn',
    spanClass: 'md:col-span-2 lg:col-span-2',
  },
  {
    id: 'bento-hue',
    cityKey: 'hue',
    days: 2,
    eyebrow: 'Di sản & làng nghề',
    title: 'Huế Cố Đô',
    subtitle: 'Đại Nội, chùa Thiên Mụ, nhà vườn và nhịp sống chậm bên sông Hương.',
    image: '/images/landing/hue-1400.webp',
    alt: 'Cố đô Huế bình yên bên sông Hương',
    spanClass: 'lg:col-span-1',
  },
  {
    id: 'bento-haivan',
    cityKey: 'danang_hue',
    days: 3,
    eyebrow: 'Tuyến liên đô thị',
    title: 'Đèo Hải Vân',
    subtitle: 'Kết nối Đà Nẵng – Huế qua cung đèo biển, tối ưu điểm dừng nghỉ.',
    image: '/images/landing/studio/plan_haivan_pass_real.webp',
    alt: 'Cung đường đèo Hải Vân nối Đà Nẵng và Huế',
    spanClass: 'lg:col-span-1',
  },
];

interface HiddenGemsSectionProps {
  onOpenSampleForCity: (city: 'danang' | 'hue' | 'danang_hue', days: number) => void;
}

export function HiddenGemsSection({ onOpenSampleForCity }: HiddenGemsSectionProps) {
  const [filter, setFilter] = useState<'all' | 'danang' | 'hue'>('all');

  const section = useRef<HTMLElement>(null);
  const reveal = useRevealOnScroll<HTMLDivElement>();
  const [catalogue, setCatalogue] = useState<PlaceCatalogItem[]>([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' },
    );
    if (section.current) observer.observe(section.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setLoading(true);
    setError('');
    void loadLandingCatalogue()
      .then((items) => {
        if (active) setCatalogue(items);
      })
      .catch(() => {
        if (active) setError('Chưa tải được địa điểm.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ready, retry]);

  const filteredSpots = (
    filter === 'all'
      ? [...catalogue].sort((a, b) => (b.greenScore ?? 0) - (a.greenScore ?? 0))
      : catalogue.filter((p) => p.city === (filter === 'hue' ? 'Huế' : 'Đà Nẵng'))
  )
    .slice(0, 4)
    .map((p) => ({
      ...p,
      imageUrl: p.photos[0]?.src,
      badgeLabel: p.category,
      targetCityKey: (p.city === 'Huế' ? 'hue' : 'danang') as 'hue' | 'danang',
      recommendedDays: 2,
    }));

  return (
    <section ref={section} className="py-16 sm:py-24 bg-white border-t border-neutral-100">
      <div className="section-width mx-auto px-4 sm:px-6 lg:px-8 max-w-[1400px]">
        {/* Section Heading + City Filter */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-neutral-950 tracking-[-0.03em] leading-tight">
            Đà Nẵng &amp; Huế, chọn lọc sẵn.
          </h2>

          <SmoothSegmentedTabs
            variant="pill"
            ariaLabel="Lọc địa điểm theo thành phố"
            value={filter}
            onChange={(next) => setFilter(next)}
            options={[
              { id: 'all', label: 'Tất cả' },
              { id: 'danang', label: 'Đà Nẵng' },
              { id: 'hue', label: 'Huế' },
            ]}
          />
        </div>

        {/* Bento Destinations Grid (2-1-1) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {BENTO_DESTINATIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenSampleForCity(item.cityKey, item.days)}
              className={`aui-card group relative ${item.spanClass} min-h-[250px] sm:min-h-[280px] w-full overflow-hidden rounded-2xl bg-neutral-900 text-left shadow-sm hover:shadow-[0_18px_38px_-18px_rgba(10,10,10,0.28)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700`}
            >
              <img
                src={item.image}
                alt={item.alt}
                loading="lazy"
                decoding="async"
                className="aui-card-media absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />

              <div className="relative z-10 flex h-full min-h-[250px] sm:min-h-[280px] flex-col justify-between p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="gt-clear-glass-pill inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold">
                    {item.eyebrow}
                  </span>
                  <span className="gt-clear-glass-pill inline-flex h-9 w-9 items-center justify-center rounded-full">
                    <ArrowRight
                      size={15}
                      className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transform-none"
                      aria-hidden="true"
                    />
                  </span>
                </div>

                <div>
                  <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs sm:text-[13px] text-white/90 leading-relaxed line-clamp-2 max-w-md">
                    {item.subtitle}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <span>Xem lịch {item.days} ngày</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Concise Proof Metrics Strip (3 verified numbers) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-10">
          <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50 px-5 py-4">
            <p className="gt-tabular text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950">
              550+
            </p>
            <p className="mt-1 text-xs sm:text-[13px] text-neutral-600 leading-snug">
              Địa điểm Đà Nẵng &amp; Huế chuẩn hóa vị trí, giờ mở cửa
            </p>
          </div>
          <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50 px-5 py-4">
            <p className="gt-tabular text-2xl sm:text-3xl font-extrabold tracking-tight text-emerald-700">
              4 trụ cột
            </p>
            <p className="mt-1 text-xs sm:text-[13px] text-neutral-600 leading-snug">
              Tiêu chí Điểm xanh minh bạch cho mọi điểm dừng
            </p>
          </div>
          <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50 px-5 py-4">
            <p className="gt-tabular text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950">
              0₫
            </p>
            <p className="mt-1 text-xs sm:text-[13px] text-neutral-600 leading-snug">
              Miễn phí lập lịch AI, bản đồ số &amp; xuất PDF
            </p>
          </div>
        </div>

        {/* Clean Photo-First Spot Cards (1 Row of 4) */}
        <div
          ref={reveal.ref}
          onFocusCapture={reveal.onFocusCapture}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {loading &&
            Array.from({ length: 4 }, (_, i) => (
              <div
                key={i}
                role="status"
                aria-label="Đang tải địa điểm"
                className="h-72 rounded-2xl bg-neutral-100 animate-pulse"
              />
            ))}
          {!loading && error && (
            <div role="alert" className="text-sm text-neutral-700">
              {error}{' '}
              <button className="min-h-[44px] underline font-semibold" onClick={() => setRetry((n) => n + 1)}>
                Thử lại
              </button>
            </div>
          )}
          {!loading && !error && !filteredSpots.length && (
            <p className="text-sm text-neutral-600">Chưa có địa điểm phù hợp với lựa chọn này.</p>
          )}
          {!loading &&
            filteredSpots.map((spot, idx) => (
              <div
                key={spot.id}
                data-revealed={reveal.revealed ? 'true' : 'false'}
                style={reveal.revealed ? { transitionDelay: `${idx * 80}ms` } : undefined}
                className="aui-reveal aui-card motion-reduce:!delay-0 group bg-white rounded-2xl overflow-hidden border border-neutral-200/80 hover:border-neutral-300 hover:shadow-[0_16px_34px_-16px_rgba(10,10,10,0.16)] flex flex-col justify-between"
              >
                <div>
                  {/* Clean 4:3 Photo (only top Clear Glass category + emerald score) */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                    {spot.imageUrl && (
                      <img
                        decoding="async"
                        src={spot.imageUrl}
                        alt={spot.name}
                        loading="lazy"
                        className="aui-card-media w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute top-3 left-3">
                      <span className="gt-clear-glass-pill inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold">
                        {spot.badgeLabel}
                      </span>
                    </div>
                    {spot.greenScore !== null && (
                      <div className="absolute top-3 right-3">
                        <span className="gt-tabular inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-neutral-950/75 text-emerald-300 backdrop-blur-md">
                          <Leaf size={10} className="fill-emerald-300 text-emerald-300" aria-hidden="true" />
                          {spot.greenScore}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-4 pb-2">
                    <h3 className="font-bold text-[15px] text-neutral-950 truncate">
                      {spot.name}
                    </h3>
                    <p className="mt-0.5 text-xs font-medium text-neutral-500">
                      {spot.city}
                    </p>
                    <p className="mt-2 text-xs text-neutral-600 leading-relaxed line-clamp-2">
                      {spot.shortDesc}
                    </p>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenSampleForCity(spot.targetCityKey, spot.recommendedDays)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-md"
                  >
                    <span>Xem lịch {spot.recommendedDays} ngày</span>
                    <ArrowRight
                      size={13}
                      className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transform-none"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            ))}
        </div>

        {/* Bottom CTA */}
        <div className="mt-10 text-center">
          <Link
            to="/explore"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white text-xs sm:text-sm font-semibold active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <span>Mở bản đồ 550+ điểm</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
