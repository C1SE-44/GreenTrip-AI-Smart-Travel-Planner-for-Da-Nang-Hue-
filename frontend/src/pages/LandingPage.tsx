import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, Leaf } from 'lucide-react';
import { HeroScenes } from '@/components/landing/HeroScenes';
import { HeroSearchPill } from '@/components/landing/HeroSearchPill';
import { ValuePropsSection } from '@/components/landing/ValuePropsSection';
import { HiddenGemsSection } from '@/components/landing/HiddenGemsSection';
import { TravelerStoriesAndAboutSection } from '@/components/landing/TravelerStoriesAndAboutSection';
import { LandingFaqSection } from '@/components/landing/LandingFaqSection';
import '@/styles/greentrip-tokens.css';
import '@/styles/home-presentation.css';
import '@/components/landing/landing.css';
import '@/components/landing/landing-refresh.css';

const SampleItineraryModal = lazy(() => import('@/components/landing/SampleItineraryModal').then(m => ({default:m.SampleItineraryModal})));

type City = 'danang' | 'hue' | 'danang_hue';

export default function LandingPage() {
  const location = useLocation();
  const [city, setCity] = useState<City>('danang');
  const [days, setDays] = useState(1);
  const [sampleLoaded, setSampleLoaded] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [inView, setInView] = useState(true);
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [tabVisible, setTabVisible] = useState(!document.hidden);
  const hero = useRef<HTMLElement>(null);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = (e: MediaQueryListEvent) => setReduced(e.matches);
    const onVisibility = () => setTabVisible(!document.hidden);
    media.addEventListener('change', onMotion);
    document.addEventListener('visibilitychange', onVisibility);
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.05 });
    if (hero.current) observer.observe(hero.current);
    return () => {
      media.removeEventListener('change', onMotion);
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
    };
  }, []);

  const openSample = (c: City = city, d: number = days) => {
    setSampleLoaded(true);
    setCity(c);
    setDays(d);
    setSampleOpen(true);
  };

  const sceneCity = city === 'hue' ? 'hue' : 'danang';

  return (
    <div className="gt-landing">
      <a className="skip-link" href="#main">Đến nội dung chính</a>

      <main id="main">
        {/* SECTION 1: HERO */}
        <section className={`hero hero-${sceneCity}`} ref={hero} aria-labelledby="hero-title">
            <HeroScenes
              selectedCity={sceneCity}
              running={inView && tabVisible && !sampleOpen && location.pathname === '/'}
              reduced={reduced}
            />

            <div className="hero-content">
              <h1 id="hero-title">
                Đà Nẵng đến Huế.
                <br />Đi theo nhịp của bạn.
              </h1>
              <p>
                Lên lịch trình, gom điểm gần nhau và khám phá bản địa.{' '}
                <br className="mobile-only" />
                Bắt đầu với một lịch tham khảo, rồi chỉnh theo ý bạn.
              </p>

              {/* Hero Search Pill (2 Tabs: Sample vs AI Chat) */}
              <HeroSearchPill
                city={city}
                days={days}
                onCityChange={setCity}
                onDaysChange={setDays}
                onSubmit={() => openSample()}
              />
            </div>


          </section>


          {/* SECTION 3: HOW IT WORKS */}
          <div id="core-values">
            <ValuePropsSection />
          </div>

          {/* SECTION 4: DESTINATION REFERENCES */}
          <HiddenGemsSection
            onOpenSampleForCity={(c, d) => openSample(c, d)}
          />

          {/* SECTION 5 & 6: ABOUT GREENTRIP */}
          <TravelerStoriesAndAboutSection />

          {/* SECTION 7: INTERACTIVE FAQ ACCORDION */}
          <LandingFaqSection />

        </main>

        {/* SECTION 9: STRUCTURED MULTI-COLUMN FOOTER */}
        <footer className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 border-t border-neutral-200 pt-14 pb-10 bg-white">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10">
            <div className="lg:col-span-6">
              <Link className="logo" to="/" aria-label="GreenTrip — về trang giới thiệu">
                <Leaf size={25} aria-hidden="true" />
                greentrip
              </Link>
              <p className="mt-4 max-w-sm text-sm text-neutral-600 leading-relaxed">
                Du lịch thông minh &amp; bền vững cho hành trình Đà Nẵng – Huế. Khám phá địa điểm, sắp xếp cung đường và giữ hành trình theo cách của bạn.
              </p>
            </div>

            <div className="lg:col-span-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-950 mb-3">
                Khám phá
              </h2>
              <ul className="space-y-1 text-sm">
                <li>
                  <Link
                    to="/explore"
                    className="inline-flex min-h-[40px] items-center text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Khám phá điểm đến
                  </Link>
                </li>
                <li>
                  <Link
                    to="/chat"
                    className="inline-flex min-h-[40px] items-center text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Trợ lý AI
                  </Link>
                </li>
                <li>
                  <Link
                    to="/planner"
                    className="inline-flex min-h-[40px] items-center gap-1 text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <span>Lập lịch trình</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
                <li>
                  <Link
                    to="/saved"
                    className="inline-flex min-h-[40px] items-center text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Địa điểm đã lưu
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-950 mb-3">
                Tìm hiểu thêm
              </h2>
              <ul className="space-y-1 text-sm">
                <li>
                  <a
                    href="#core-values"
                    className="inline-flex min-h-[40px] items-center text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Cách hoạt động
                  </a>
                </li>
                <li>
                  <a
                    href="#about-us"
                    className="inline-flex min-h-[40px] items-center text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Về chúng tôi
                  </a>
                </li>
                <li>
                  <a
                    href="#faq"
                    className="inline-flex min-h-[40px] items-center text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Câu hỏi thường gặp
                  </a>
                </li>
                <li>
                  <Link
                    to="/privacy"
                    className="inline-flex min-h-[40px] items-center text-neutral-600 hover:text-neutral-950 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Chính sách bảo mật
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-neutral-500">
            <span>
              © {new Date().getFullYear()} GreenTrip AI · Dự án du lịch thông minh &amp; xanh.
            </span>
            <span>Đà Nẵng · Đèo Hải Vân · Huế</span>
          </div>
        </footer>

        {/* RICH SAMPLE ITINERARY MODAL */}
        {sampleLoaded && <Suspense fallback={<p role="status">Đang mở lịch tham khảo…</p>}><SampleItineraryModal
          isOpen={sampleOpen}
          city={city}
          days={days}
          onClose={() => setSampleOpen(false)}
          onCityChange={setCity}
          onDaysChange={setDays}
        /></Suspense>}
      </div>
    );
}
