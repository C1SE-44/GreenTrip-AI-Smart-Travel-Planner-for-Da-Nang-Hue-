import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import HomeCityPicker from './HomeCityPicker';
import '@/styles/workspace-surfaces.css';
import {
  CalendarPlus,
  ArrowUp,
  Plus,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  X,
  MapPin,
  Search,
  RotateCcw,
} from 'lucide-react';
import OnboardingModal from '@/components/auth/OnboardingModal';
import {
  deriveOnboardingDefaults,
  ONBOARDING_UPDATED_EVENT,
  readOnboardingProfile,
} from '@/utils/onboardingProfile';
import ExplorePoiCard from '@/components/explore/ExplorePoiCard';
import { AppModalShell, AppPillButton, AppSectionHeader, AppSegmentedTrack } from '@/components/ui';
import '@/styles/discovery-workspaces.css';
import '@/styles/home-presentation.css';
import type { ExploreTabId } from '@/components/explore/exploreUtils';
import TripPackagesSection from './TripPackagesSection';
import type { ExploreSearchInput } from '@/components/explore/exploreNavigation';
import type { TripPackageLaunch } from './tripPackages';
import type { Poi } from '@/data/pois';
import {
  EXPERIENCE_GROUPS,
  matchesExperienceGroup,
  type ExperienceGroupId,
} from '@/data/experienceGroups';
import type { AuthoritativeCatalogStatus } from '@/utils/samplePoiValidation';

export interface HomeDashboardViewProps {
  onNavigateToExplore: (initialTab?: ExploreTabId, experienceGroup?: ExperienceGroupId, input?: ExploreSearchInput) => void;
  onNavigateToTrips: () => void;
  onNavigateToSaved: () => void;
  onCreateTrip: (defaultDestination?: string, defaultTitle?: string, packageLaunch?: TripPackageLaunch) => void;
  pois?: Poi[];
  poisLoading?: boolean;
  poisError?: string | null;
  poisCatalogStatus?: AuthoritativeCatalogStatus;
  onNavigateToChat?: (initialPrompt?: string) => void;
  currentUser?: { full_name?: string; email?: string } | null;
  onRetryPois?: () => void;
  savedIds?: Set<string>;
  pendingSaveIds?: Set<string>;
  onToggleSavePlace?: (poi: Poi) => void;
  onSelectPoi?: (poi: Poi) => void;
}

const TOP_CATEGORIES: Array<{
  id: string;
  label: string;
  icon: string;
  exploreTab?: ExploreTabId;
}> = [
  { id: 'all', label: 'Tất cả', icon: 'ph-squares-four' },
  { id: 'stays', label: 'Lưu trú xanh', icon: 'ph-bed', exploreTab: 'luu-tru' },
  { id: 'eats', label: 'Ẩm thực & Cafe', icon: 'ph-fork-knife', exploreTab: 'quan-an' },
  { id: 'heritage', label: 'Di tích & Di sản', icon: 'ph-bank', exploreTab: 'di-tich' },
  { id: 'nature', label: 'Thiên nhiên & Biển', icon: 'ph-mountains', exploreTab: 'canh-quan' },
  { id: 'experiences', label: 'Khám phá xanh', icon: 'ph-sparkle', exploreTab: 'for-you' },
];

const SUGGESTED_PROMPTS = [
  'Lên ý tưởng chuyến đi Đà Nẵng 3 ngày 2 đêm',
  'Gợi ý cho tôi chuyến đi xanh 2 ngày tại Đà Nẵng',
  'Lên ý tưởng lịch trình ngẫu nhiên',
  'Gợi ý các quán ăn ngon nhất định phải thử tại Huế',
  'Lịch trình du lịch xanh tiết kiệm CO2 cho gia đình',
];



interface HomePoiCardProps {
  layout?: 'carousel' | 'grid';
  poi: Poi;
  isSaved: boolean;
  isSavePending: boolean;
  onToggleSave: (poi: Poi) => void;
  onSelect: (poi: Poi) => void;
}

function HomePoiCard({
  layout = 'carousel',
  poi,
  isSaved,
  isSavePending,
  onToggleSave,
  onSelect,
}: HomePoiCardProps) {
  return (
    <div className={`gt-home-poi gt-home-poi--${layout} min-w-0 snap-start`}>
      <ExplorePoiCard
        poi={poi}
        favorite={isSaved}
        favoritePending={isSavePending}
        showTripAction={false}
        onClick={() => onSelect(poi)}
        onHover={() => {}}
        onToggleFavorite={() => onToggleSave(poi)}
      />
    </div>
  );
}

interface HomeCarouselSectionProps {
  title: string;
  subtitle?: string;
  items: Poi[];
  savedIds: Set<string>;
  pendingSaveIds: Set<string>;
  onToggleSave: (poi: Poi) => void;
  onSelectPoi: (poi: Poi) => void;
  onViewAll: () => void;
}

function HomeCarouselSection({
  title,
  subtitle,
  items,
  savedIds,
  pendingSaveIds,
  onToggleSave,
  onSelectPoi,
  onViewAll,
}: HomeCarouselSectionProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const syncScrollEdges = () => {
      setCanScrollLeft(el.scrollLeft > 4);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    syncScrollEdges();
    el.addEventListener('scroll', syncScrollEdges, { passive: true });
    window.addEventListener('resize', syncScrollEdges);
    return () => {
      el.removeEventListener('scroll', syncScrollEdges);
      window.removeEventListener('resize', syncScrollEdges);
    };
  }, [items.length]);

  if (items.length === 0) return null;

  const scrollByAmount = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <section className="group/row space-y-3.5">
      <AppSectionHeader title={title} subtitle={subtitle} actions={
        <>
          <AppPillButton variant="ghost" onClick={onViewAll}>Xem tất cả <ArrowRight size={14} /></AppPillButton>
          {(canScrollLeft || canScrollRight) && (
            <div className="hidden sm:flex items-center gap-1 opacity-0 pointer-events-none transition-opacity duration-200 group-hover/row:opacity-100 group-hover/row:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto">
              {canScrollLeft && (
                <AppPillButton variant="secondary" onClick={() => scrollByAmount(-1)} aria-label={`Cuộn trái ${title}`}><ChevronLeft size={16} /></AppPillButton>
              )}
              {canScrollRight && (
                <AppPillButton variant="secondary" onClick={() => scrollByAmount(1)} aria-label={`Cuộn phải ${title}`}><ChevronRight size={16} /></AppPillButton>
              )}
            </div>
          )}
        </>
      } />

      <div
        ref={scrollerRef}
        className="gt-home-carousel flex gap-[18px] overflow-x-auto pb-2 snap-x snap-mandatory no-scrollbar scroll-smooth"
      >
        {items.map((poi) => (
          <HomePoiCard
            key={poi.id}
            poi={poi}
            isSaved={savedIds.has(poi.id)}
            isSavePending={pendingSaveIds.has(poi.id)}
            onToggleSave={onToggleSave}
            onSelect={onSelectPoi}
          />
        ))}
      </div>
    </section>
  );
}

export default function HomeDashboardView({
  onNavigateToExplore,
  onNavigateToSaved,
  onNavigateToChat,
  onCreateTrip,
  pois = [],
  poisLoading = false,
  poisError = null,
  poisCatalogStatus,
  currentUser,
  onRetryPois,
  savedIds = new Set<string>(),
  pendingSaveIds = new Set<string>(),
  onToggleSavePlace,
  onSelectPoi,
}: HomeDashboardViewProps) {
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  const [chatPrompt, setChatPrompt] = useState('');
  const [isPromptFocused, setIsPromptFocused] = useState(false);
  const [isGeneratingIdea, setIsGeneratingIdea] = useState(false);
  const [generatedIdea, setGeneratedIdea] = useState<{
    title: string;
    destination: string;
    days: string[];
    summary: string;
  } | null>(null);
  const [activeTabFilter, setActiveTabFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState<'all' | 'Đà Nẵng' | 'Huế'>('all');
  const [searchText, setSearchText] = useState('');
  const [onboardingDefaults, setOnboardingDefaults] = useState(() =>
    deriveOnboardingDefaults(readOnboardingProfile()),
  );

  useEffect(() => {
    const refresh = () => setOnboardingDefaults(deriveOnboardingDefaults(readOnboardingProfile()));
    window.addEventListener(ONBOARDING_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(ONBOARDING_UPDATED_EVENT, refresh);
  }, []);

  const displayName =
    onboardingDefaults.fullName.trim().split(/\s+/).slice(-1)[0]
    || currentUser?.full_name?.trim().split(/\s+/)[0]
    || 'bạn';
  const homeCity = onboardingDefaults.city;
  const hasSavedSurvey = Boolean(
    homeCity || onboardingDefaults.interests.length > 0 || onboardingDefaults.preferenceText,
  );

  const handleSendPrompt = (promptText?: string) => {
    const query = (promptText || chatPrompt).trim();
    if (!query) return;

    if (onNavigateToChat) {
      setChatPrompt('');
      onNavigateToChat(query);
      return;
    }

    setIsGeneratingIdea(true);
    setChatPrompt(query);

    setTimeout(() => {
      const isHue = /huế|hue/i.test(query);
      const destination = isHue ? 'Huế' : 'Đà Nẵng';
      setGeneratedIdea({
        title: query.length > 40 ? `Hành trình ${destination}` : query,
        destination,
        summary: `GreenTrip AI đã phác thảo hành trình tối ưu hóa cung đường và ưu tiên phương tiện giao thông xanh tại ${destination}.`,
        days: [
          `Ngày 1: Check-in, ghé quán ăn đặc sản chuẩn vị và dạo ngắm cảnh biểu tượng ${destination}`,
          'Ngày 2: Trải nghiệm văn hóa di tích lịch sử và danh lam thắng cảnh thiên nhiên',
          'Ngày 3: Mua sắm quà lưu niệm địa phương, tận hưởng không khí thư thái trước khi trở về',
        ],
      });
      setIsGeneratingIdea(false);
    }, 600);
  };

  const handleSelectPoiSafe = (poi: Poi) => {
    if (onSelectPoi) {
      onSelectPoi(poi);
      return;
    }
    onNavigateToExplore();
  };

  const handleToggleSaveSafe = (poi: Poi) => {
    if (onToggleSavePlace) {
      onToggleSavePlace(poi);
      return;
    }
    onNavigateToSaved();
  };

  const rankedPois = useMemo(() => {
    return [...pois].sort(
      (a, b) =>
        (b.rating || 0) * 10 + (b.ecoScore || 0) * 0.25 - ((a.rating || 0) * 10 + (a.ecoScore || 0) * 0.25)
    );
  }, [pois]);

  const isFiltering = activeTabFilter !== 'all' || cityFilter !== 'all' || searchText.trim().length > 0;

  const filteredPois = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return rankedPois.filter((p) => {
      if (cityFilter !== 'all' && p.city !== cityFilter) return false;
      if (activeTabFilter === 'stays' && p.category !== 'luu-tru') return false;
      if (activeTabFilter === 'eats' && p.category !== 'quan-an') return false;
      if (activeTabFilter === 'heritage' && p.category !== 'di-tich' && p.category !== 'chua') return false;
      if (activeTabFilter === 'nature' && p.category !== 'canh-quan') return false;
      if (activeTabFilter === 'experiences' && p.ecoScore < 75) return false;
      if (q) {
        const hay = `${p.name} ${p.address || ''} ${p.city} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rankedPois, cityFilter, activeTabFilter, searchText]);

  const daNangStays = useMemo(
    () => rankedPois.filter((p) => p.city === 'Đà Nẵng' && p.category === 'luu-tru').slice(0, 14),
    [rankedPois]
  );

  const experienceGroupStats = useMemo(
    () =>
      EXPERIENCE_GROUPS.map((group) => ({
        ...group,
        count: rankedPois.filter((poi) => matchesExperienceGroup(poi, group.id)).length,
      })),
    [rankedPois]
  );
  const hueStays = useMemo(
    () => rankedPois.filter((p) => p.city === 'Huế' && p.category === 'luu-tru').slice(0, 14),
    [rankedPois]
  );
  const daNangFood = useMemo(
    () => rankedPois.filter((p) => p.city === 'Đà Nẵng' && p.category === 'quan-an').slice(0, 14),
    [rankedPois]
  );
  const hueHeritageNature = useMemo(
    () =>
      rankedPois
        .filter((p) => p.city === 'Huế' && (p.category === 'di-tich' || p.category === 'canh-quan' || p.category === 'chua'))
        .slice(0, 14),
    [rankedPois]
  );

  const resetFilters = () => {
    setActiveTabFilter('all');
    setCityFilter('all');
    setSearchText('');
  };

  const handleExploreSearch = () => {
    const tab = TOP_CATEGORIES.find((category) => category.id === activeTabFilter)?.exploreTab ?? 'for-you';
    onNavigateToExplore(tab, undefined, { city: cityFilter, query: searchText });
  };

  const isDaNangHero = cityFilter === 'Đà Nẵng';

  return (
    <div className="gt-home-workspace flex-1 min-w-0 flex flex-col h-full bg-white overflow-y-auto auto-hide-scrollbar relative">
      {/* ─── MAIN EDITORIAL DISCOVERY CANVAS ─── */}
      <div className="gt-home-content max-w-[1360px] w-full mx-auto px-4 sm:px-6 xl:px-10 pt-3.5 pb-28 flex flex-col gap-6">
        {/* ─── 1. EDITORIAL PHOTOGRAPHIC HERO + LIQUID GLASS SEARCH + CATEGORY TABS ─── */}
        <section className="space-y-3" aria-labelledby="home-hero-title">
          <header className="gt-home-hero relative overflow-hidden rounded-[24px] min-h-[156px] lg:min-h-[168px] flex flex-col justify-between p-5 sm:p-6 shadow-[0_12px_36px_rgba(10,10,10,0.08)]">
            <img
              src="/images/landing/hue-hero-1376.webp"
              srcSet="/images/landing/hue-hero-640.webp 640w, /images/landing/hue-hero-1376.webp 1376w"
              sizes="(max-width: 640px) 100vw, 1360px"
              alt=""
              aria-hidden="true"
              loading={isDaNangHero ? 'lazy' : 'eager'}
              decoding="async"
              {...({ fetchpriority: isDaNangHero ? 'low' : 'high' } as Record<string, string>)}
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300 ${
                isDaNangHero ? 'opacity-0' : 'opacity-100'
              }`}
            />
            <img
              src="/images/landing/danang-hero-2400.webp"
              srcSet="/images/landing/danang-hero-640.webp 640w, /images/landing/danang-hero-960.webp 960w, /images/landing/danang-hero-1400.webp 1400w, /images/landing/danang-hero-2400.webp 2400w"
              sizes="(max-width: 640px) 100vw, 1360px"
              alt=""
              aria-hidden="true"
              loading={isDaNangHero ? 'eager' : 'lazy'}
              decoding="async"
              {...({ fetchpriority: isDaNangHero ? 'high' : 'low' } as Record<string, string>)}
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300 ${
                isDaNangHero ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-neutral-950/75 via-neutral-950/45 to-neutral-950/20"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-neutral-950/70 via-transparent to-neutral-950/15"
            />

            <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 max-w-2xl">
                {(currentUser?.full_name?.trim() || onboardingDefaults.fullName || homeCity) && (
                  <p className="text-xs font-medium text-white/85 mb-1">
                    Chào {displayName}{homeCity ? ` · từ ${homeCity}` : ''}
                  </p>
                )}
                <h1
                  id="home-hero-title"
                  className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.03em] text-white leading-[1.15]"
                >
                  Khám phá Đà Nẵng &amp; Huế
                </h1>
              </div>

              <button
                type="button"
                onClick={() => setIsOnboardingOpen(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md ring-1 ring-white/25 transition hover:bg-white/25 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                title={hasSavedSurvey ? 'Chỉnh sửa lại câu trả lời khảo sát 7 bước' : 'Trả lời 7 bước để cá nhân hóa gợi ý'}
              >

                <span>{hasSavedSurvey ? 'Làm lại khảo sát gu du lịch' : 'Thiết lập gu du lịch'}</span>
              </button>
            </div>

            {/* Frosted Liquid Glass Discovery Search Bar */}
            <div className="relative z-10 mt-3.5">
              <div className="gt-home-glass-search gt-discovery-search max-w-3xl flex flex-col sm:flex-row items-stretch sm:items-center border border-white/80 rounded-2xl sm:rounded-full p-1.5 gap-1.5 focus-within:ring-2 focus-within:ring-emerald-600/35 transition-[box-shadow,border-color]">
                <div className="flex items-center gap-1.5 px-3 py-0.5 sm:border-r border-neutral-200/90 shrink-0">
                  <MapPin size={14} className="text-emerald-700 shrink-0" aria-hidden="true" />
                  <HomeCityPicker value={cityFilter} onChange={setCityFilter} />

                </div>

                <div className="flex-1 flex items-center gap-2 px-3 min-w-0">
                  <Search size={15} className="text-neutral-500 shrink-0" aria-hidden="true" />
                  <input
                    type="text"
                    name="home_search"
                    aria-label="Tìm homestay, khách sạn, quán ăn hoặc điểm xanh"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleExploreSearch();
                      }
                    }}
                    placeholder="Tìm địa điểm…"
                    className="w-full min-h-[38px] bg-transparent text-[13.5px] text-neutral-950 placeholder:text-neutral-500 focus:outline-none"
                  />
                  {searchText && (
                    <button
                      type="button"
                      onClick={() => setSearchText('')}
                      aria-label="Xóa từ khóa"
                      className="w-8 h-8 rounded-full hover:bg-neutral-200/70 flex items-center justify-center text-neutral-600 cursor-pointer shrink-0"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-end pr-0.5">
                  <AppPillButton
                    variant="brand"
                    size="md"
                    onClick={handleExploreSearch}
                    className="min-h-[40px] px-5 text-xs sm:text-sm shadow-xs"
                    icon={<Search size={13} aria-hidden="true" />}
                  >
                    Khám phá
                  </AppPillButton>
                </div>
              </div>
            </div>
          </header>

          <div className="gt-discovery-tabs overflow-x-auto no-scrollbar py-1">
            <AppSegmentedTrack
              options={TOP_CATEGORIES}
              value={activeTabFilter}
              variant="elevated"
              fullWidth={false}
              size="md"
              ariaLabel="Nhóm địa điểm trang chủ"
              onChange={(next) => setActiveTabFilter(next)}
            />
          </div>
        </section>

        {/* ─── 2. REAL POI DISCOVERY (INSTANT FILTER RESULTS OR CURATED SECTIONS) ─── */}
        {poisLoading && pois.length === 0 ? (
          <section aria-label="Đang tải địa điểm" className="space-y-6">
            {[0, 1].map((rowIdx) => (
              <div key={rowIdx} className="space-y-3">
                <div className="h-6 w-64 rounded-lg bg-neutral-200 animate-pulse" />
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 gap-4">
                  {[0, 1, 2, 3, 4].map((cardIdx) => (
                    <div key={cardIdx} className="space-y-2">
                      <div className="aspect-square rounded-[20px] bg-neutral-200 animate-pulse" />
                      <div className="h-4 w-3/4 rounded bg-neutral-200 animate-pulse" />
                      <div className="h-3.5 w-1/2 rounded bg-neutral-200 animate-pulse" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ) : poisError && pois.length === 0 ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
          >
            <div>
              <h2 className="text-sm font-bold text-neutral-900">
                Chưa tải được danh sách địa điểm lúc này
              </h2>
              <p className="text-xs text-neutral-600 mt-1">{poisError}</p>
            </div>
            {onRetryPois && (
              <AppPillButton
                variant="primary"
                size="md"
                onClick={onRetryPois}
                icon={<RotateCcw size={13} aria-hidden="true" />}
              >
                Thử lại
              </AppPillButton>
            )}
          </div>
        ) : isFiltering ? (
          <section className="space-y-5">
            <AppSectionHeader
              title={`Kết quả phù hợp (${filteredPois.length})`}
              subtitle={`Hiển thị ${Math.min(filteredPois.length, 25)} / ${filteredPois.length} địa điểm. Chọn thẻ để xem chi tiết hoặc bấm tim để lưu.`}
              actions={
                <AppPillButton variant="secondary" size="md" onClick={resetFilters}>
                  Xóa bộ lọc
                </AppPillButton>
              }
            />

            {filteredPois.length === 0 ? (
              <div className="rounded-[24px] border border-neutral-200/80 bg-neutral-50/60 p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-neutral-900">
                  Không tìm thấy địa điểm nào khớp với từ khóa "{searchText || cityFilter}".
                </p>
                <p className="text-xs text-neutral-600">
                  Bạn có thể xóa bộ lọc hoặc hỏi trực tiếp Trợ lý AI để được gợi ý theo nhu cầu riêng.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <AppPillButton variant="secondary" size="md" onClick={resetFilters}>
                    Xem lại tất cả
                  </AppPillButton>
                  <AppPillButton
                    variant="brand"
                    size="md"
                    onClick={() => handleSendPrompt(searchText || `Gợi ý địa điểm xanh ở ${cityFilter}`)}

                  >
                    Hỏi Trợ lý AI
                  </AppPillButton>
                </div>
              </div>
            ) : (
              <div className="gt-home-results grid gap-x-5 gap-y-7">
                {filteredPois.slice(0, 25).map((poi) => (
                  <div key={poi.id} className="min-w-0">
                    <HomePoiCard
                      layout="grid"
                      poi={poi}
                      isSaved={savedIds.has(poi.id)}
                      isSavePending={pendingSaveIds.has(poi.id)}
                      onToggleSave={handleToggleSaveSafe}
                      onSelect={handleSelectPoiSafe}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="space-y-11">
            <TripPackagesSection
              pois={pois}
              isLoading={poisLoading}
              loadError={poisError}
              catalogStatus={poisCatalogStatus}
              onSelectPackage={(launch) => onCreateTrip(launch.destination, launch.title, launch)}
              onExplorePois={() => onNavigateToExplore('for-you')}
            />

            <HomeCarouselSection
              title="Lưu trú xanh nổi bật tại Đà Nẵng"
              items={daNangStays}
              savedIds={savedIds}
              pendingSaveIds={pendingSaveIds}
              onToggleSave={handleToggleSaveSafe}
              onSelectPoi={handleSelectPoiSafe}
              onViewAll={() => onNavigateToExplore('luu-tru')}
            />

            {/* Experience Groups Selector — chia theo 6 nhóm trải nghiệm Đà Nẵng & Huế */}
            <section className="space-y-3" aria-labelledby="home-experience-groups-title">
              <AppSectionHeader titleId="home-experience-groups-title" title="Bạn muốn trải nghiệm gì?" />
              <div className="flex flex-wrap gap-2" role="group" aria-label="Chọn nhóm trải nghiệm">
                {experienceGroupStats.map((group) => (
                  <button key={group.id} type="button" onClick={() => onNavigateToExplore('for-you', group.id)}
                    title={group.subtitle}
                    className="gt-home-experience-chip inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-xs font-medium text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">
                    <i className={`ph ${group.icon} text-base text-emerald-800`} aria-hidden="true" />
                    {group.label}<span className="gt-tabular text-neutral-600">{group.count}</span>
                  </button>
                ))}
              </div>
            </section>

            <HomeCarouselSection
              title="Lưu trú & Nghỉ dưỡng tại Huế"
              items={hueStays}
              savedIds={savedIds}
              pendingSaveIds={pendingSaveIds}
              onToggleSave={handleToggleSaveSafe}
              onSelectPoi={handleSelectPoiSafe}
              onViewAll={() => onNavigateToExplore('luu-tru')}
            />
            <HomeCarouselSection
              title="Ẩm thực & Quán cafe bản địa Đà Nẵng"
              items={daNangFood}
              savedIds={savedIds}
              pendingSaveIds={pendingSaveIds}
              onToggleSave={handleToggleSaveSafe}
              onSelectPoi={handleSelectPoiSafe}
              onViewAll={() => onNavigateToExplore('quan-an')}
            />
            <HomeCarouselSection
              title="Di sản & Cảnh quan Cố đô Huế"
              items={hueHeritageNature}
              savedIds={savedIds}
              pendingSaveIds={pendingSaveIds}
              onToggleSave={handleToggleSaveSafe}
              onSelectPoi={handleSelectPoiSafe}
              onViewAll={() => onNavigateToExplore('di-tich')}
            />
          </div>
        )}



      </div>

      {/* ─── 5. FLOATING LIQUID GLASS CHATBOT "ASK GREENTRIP" BAR ─── */}
      <div
        className="gt-home-composer sticky bottom-3 z-20 flex flex-col items-center pointer-events-none px-4"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsPromptFocused(false);
          }
        }}
      >
        <div className="w-full max-w-2xl flex flex-col items-center">
          {isPromptFocused && (
            <div className="mb-2 hidden sm:flex items-center gap-2 overflow-x-auto max-w-full w-fit justify-start pointer-events-auto no-scrollbar py-0.5 px-1">
              {SUGGESTED_PROMPTS.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setIsPromptFocused(false);
                    handleSendPrompt(prompt);
                  }}
                  className="whitespace-nowrap shrink-0 min-h-[36px] px-3.5 py-1.5 gt-soft-pill rounded-full border border-transparent text-xs font-medium text-neutral-800 hover:text-black transition shadow-sm cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          <div className="gt-home-composer-pill w-full max-w-[600px] hover:border-emerald-700/45 rounded-full focus-within:shadow-[0_14px_34px_-10px_rgba(6,95,70,0.22)] focus-within:border-emerald-700 p-1 pl-2 flex items-center gap-2 pointer-events-auto focus-within:ring-2 focus-within:ring-emerald-700/20 transition-[border-color,box-shadow]">
          <button
            type="button"
            onClick={() => setIsOnboardingOpen(true)}
            aria-label="Mở khảo sát sở thích du lịch"
            className="w-10 h-10 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 hover:text-black transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            title="Thêm yêu cầu hoặc mở khảo sát sở thích"
          >
            <Plus size={17} aria-hidden="true" />
          </button>

          <input
            type="text"
            name="home_ai_prompt"
            aria-label="Hỏi Trợ lý GreenTrip AI"
            value={chatPrompt}
            onFocus={() => setIsPromptFocused(true)}
            onChange={(e) => setChatPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSendPrompt();
            }}
            placeholder="Hỏi GreenTrip AI..."
            className="flex-1 min-h-[40px] py-2 bg-transparent text-[13.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none min-w-0"
          />

          <div className="flex items-center gap-1.5 shrink-0 pr-1">
            <button
              type="button"
              onClick={() => handleSendPrompt()}
              disabled={isGeneratingIdea || !chatPrompt.trim()}
              aria-label="Gửi câu hỏi cho trợ lý AI"
              className="w-10 h-10 rounded-full bg-emerald-800 text-white hover:bg-emerald-900 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:cursor-not-allowed flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title="Gửi câu hỏi"
            >
              <ArrowUp size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* ─── POPUP Ý TƯỞNG NHANH (FALLBACK) ─── */}
      {generatedIdea && createPortal(
        <AppModalShell title="Gợi ý từ Trợ lý GreenTrip AI" titleId="home-generated-idea-title"
          maxWidthClass="max-w-lg" onClose={() => setGeneratedIdea(null)} bodyClassName="auto-hide-scrollbar space-y-4"
          footer={<>
            <AppPillButton variant="secondary" onClick={() => setGeneratedIdea(null)}>Đóng</AppPillButton>
            <AppPillButton variant="primary" icon={<CalendarPlus size={14} />} onClick={() => {
              onCreateTrip(generatedIdea.destination, generatedIdea.title); setGeneratedIdea(null);
            }}>Tạo lịch trình từ ý tưởng này</AppPillButton>
          </>}>
          <h4 className="text-base font-semibold text-neutral-950">{generatedIdea.title}</h4>
          <p className="text-[13px] leading-relaxed text-neutral-600">{generatedIdea.summary}</p>
          <div className="space-y-3">
            <p className="text-xs font-semibold text-neutral-600">Khung lịch trình đề xuất</p>
            {generatedIdea.days.map((dayText, idx) => <div key={idx} className="flex items-start gap-2 text-xs text-neutral-800">
              <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-700" /><span>{dayText}</span>
            </div>)}
          </div>
        </AppModalShell>, document.body
      )}

      {/* ─── ONBOARDING MODAL ─── */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        initialFullName={currentUser?.full_name}
        onStartTripFromOnboarding={(prompt) => onCreateTrip('Đà Nẵng & Huế', prompt)}
      />
    </div>
  );
}
