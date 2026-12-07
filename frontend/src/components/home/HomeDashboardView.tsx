import { useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  CalendarPlus,
  Send,
  Plus,
  Mic,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  CheckCircle2,
  X,
  MapPin,
  Search,
  RotateCcw,
} from 'lucide-react';
import OnboardingModal from '@/components/auth/OnboardingModal';
import ExplorePoiCard from '@/components/explore/ExplorePoiCard';
import { AppPillButton, AppSectionHeader, SmoothSegmentedTabs } from '@/components/ui';
import '@/styles/discovery-workspaces.css';
import '@/styles/home-presentation.css';
import type { ExploreTabId } from '@/components/explore/exploreUtils';
import TripPackagesSection from './TripPackagesSection';
import type { TripPackageLaunch } from './tripPackages';
import type { Poi } from '@/data/pois';
import {
  EXPERIENCE_GROUPS,
  matchesExperienceGroup,
  type ExperienceGroupId,
} from '@/data/experienceGroups';
import type { AuthoritativeCatalogStatus } from '@/utils/samplePoiValidation';

export interface HomeDashboardViewProps {
  onNavigateToExplore: (initialTab?: ExploreTabId, experienceGroup?: ExperienceGroupId) => void;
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
  'Gợi ý các quán ăn ngon nhất định phải thử tại Huế',
  'Lịch trình du lịch xanh tiết kiệm CO2 cho gia đình',
];

const EXPERIENCE_GROUP_GRADIENTS: Record<ExperienceGroupId, string> = {
  'iconic-night': 'linear-gradient(155deg, #1E3A8A 0%, #0B1638 100%)',
  'beach-lagoon': 'linear-gradient(155deg, #0F6F8A 0%, #072E3D 100%)',
  'heritage-tombs': 'linear-gradient(155deg, #9A4319 0%, #421A07 100%)',
  'spiritual-zen': 'linear-gradient(155deg, #2F6344 0%, #122A1C 100%)',
  'craft-eco': 'linear-gradient(155deg, #4B6B2E 0%, #1E2E11 100%)',
  'food-cafe': 'linear-gradient(155deg, #8C4A1C 0%, #3A1D08 100%)',
};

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

  if (items.length === 0) return null;

  const scrollByAmount = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <section className="space-y-3.5">
      <AppSectionHeader title={title} subtitle={subtitle} actions={
        <>
          <AppPillButton variant="ghost" onClick={onViewAll}>Xem tất cả <ArrowRight size={14} /></AppPillButton>
          <div className="hidden sm:flex gap-1">
            <AppPillButton variant="secondary" onClick={() => scrollByAmount(-1)} aria-label={`Cuộn trái ${title}`}><ChevronLeft size={16} /></AppPillButton>
            <AppPillButton variant="secondary" onClick={() => scrollByAmount(1)} aria-label={`Cuộn phải ${title}`}><ChevronRight size={16} /></AppPillButton>
          </div>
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
  const [isOnboardingCompleted, setIsOnboardingCompleted] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('greentrip_onboarding_completed') === 'true';
    } catch {
      return false;
    }
  });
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

  const displayName = currentUser?.full_name?.trim().split(/\s+/)[0] || 'bạn';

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
        gradient: EXPERIENCE_GROUP_GRADIENTS[group.id],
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

  const isDaNangHero = cityFilter === 'Đà Nẵng';

  return (
    <div className="gt-home-workspace flex-1 min-w-0 flex flex-col h-full bg-white overflow-y-auto auto-hide-scrollbar relative">
      {/* ─── MAIN EDITORIAL DISCOVERY CANVAS ─── */}
      <div className="gt-home-content max-w-[1360px] w-full mx-auto px-4 sm:px-6 xl:px-10 pt-3.5 pb-20 flex flex-col gap-6">
        {/* ─── 1. EDITORIAL PHOTOGRAPHIC HERO + LIQUID GLASS SEARCH + CATEGORY TABS ─── */}
        <section className="space-y-3" aria-labelledby="home-hero-title">
          <header className="gt-home-hero relative overflow-hidden rounded-[24px] min-h-[156px] lg:min-h-[168px] flex flex-col justify-between p-5 sm:p-6 shadow-[0_12px_36px_rgba(10,10,10,0.08)]">
            <img
              src="/images/landing/hue-hero-1376.webp"
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="sync"
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300 ${
                isDaNangHero ? 'opacity-0' : 'opacity-100'
              }`}
            />
            <img
              src="/images/landing/danang-hero-2400.webp"
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="sync"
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
                {currentUser?.full_name?.trim() && (
                  <p className="text-xs font-medium text-white/85 mb-1">Chào {displayName}</p>
                )}
                <h1
                  id="home-hero-title"
                  className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.03em] text-white leading-[1.15]"
                >
                  Khám phá Đà Nẵng &amp; Huế
                </h1>
              </div>
            </div>

            {/* Frosted Liquid Glass Discovery Search Bar */}
            <div className="relative z-10 mt-3.5">
              <div className="gt-home-glass-search gt-discovery-search max-w-3xl flex flex-col sm:flex-row items-stretch sm:items-center border border-white/80 rounded-2xl sm:rounded-full p-1.5 gap-1.5 focus-within:ring-2 focus-within:ring-emerald-600/35 transition-[box-shadow,border-color]">
                <div className="flex items-center gap-1.5 px-3 py-0.5 sm:border-r border-neutral-200/90 shrink-0">
                  <MapPin size={14} className="text-emerald-700 shrink-0" aria-hidden="true" />
                  <label htmlFor="home-city-select" className="sr-only">
                    Chọn điểm đến
                  </label>
                  <div className="relative flex items-center">
                    <select
                      id="home-city-select"
                      name="destination"
                      value={cityFilter}
                      onChange={(e) => setCityFilter(e.target.value as 'all' | 'Đà Nẵng' | 'Huế')}
                      className="gt-glass-select appearance-none h-9 leading-9 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 text-xs font-semibold text-neutral-950 cursor-pointer pl-0.5 pr-5"
                    >
                      <option value="all">Đà Nẵng &amp; Huế</option>
                      <option value="Đà Nẵng">Đà Nẵng</option>
                      <option value="Huế">Huế</option>
                    </select>
                    <ChevronDown size={13} className="pointer-events-none absolute right-0.5 text-neutral-500" aria-hidden="true" />
                  </div>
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
                      if (e.key === 'Enter' && searchText.trim() && filteredPois.length === 0) {
                        handleSendPrompt(searchText);
                      }
                    }}
                    placeholder="Tìm homestay, khách sạn, quán ăn, điểm xanh…"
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
                    onClick={() =>
                      onNavigateToExplore(activeTabFilter === 'stays' ? 'luu-tru' : 'for-you')
                    }
                    className="min-h-[40px] px-5 text-xs sm:text-sm shadow-xs"
                    icon={<Search size={13} aria-hidden="true" />}
                  >
                    Khám phá
                  </AppPillButton>
                </div>
              </div>
            </div>
          </header>

          <div className="gt-discovery-tabs overflow-x-auto no-scrollbar border-b border-neutral-200/80">
            <SmoothSegmentedTabs
              options={TOP_CATEGORIES}
              value={activeTabFilter}
              variant="underline"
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
                    icon={<Sparkles size={13} aria-hidden="true" />}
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
            <section className="space-y-4 pt-2 border-t border-neutral-100" aria-labelledby="home-experience-groups-title">
              <AppSectionHeader
                titleId="home-experience-groups-title"
                title="Chọn nhanh theo nhóm trải nghiệm"
                actions={
                  <AppPillButton variant="ghost" onClick={() => onNavigateToExplore('for-you')}>
                    Xem tất cả trên bản đồ <ArrowRight size={14} />
                  </AppPillButton>
                }
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {experienceGroupStats.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => onNavigateToExplore('for-you', group.id)}
                    style={{ background: group.gradient }}
                    className="group relative overflow-hidden rounded-[22px] h-[168px] p-5 text-left text-white border border-white/15 shadow-[0_10px_24px_rgba(10,10,10,0.10)] hover:-translate-y-1 hover:shadow-[0_16px_32px_rgba(10,10,10,0.18)] active:scale-[0.985] transition-[transform,box-shadow] duration-200 flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="gt-clear-glass-pill gt-tabular rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                        {group.count} điểm
                      </span>
                      <ArrowRight
                        size={14}
                        className="text-white/70 group-hover:text-white transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex items-center justify-center my-auto" aria-hidden="true">
                      <span className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 shadow-[0_8px_20px_rgba(0,0,0,0.18)] flex items-center justify-center group-hover:scale-105 transition-transform duration-300">
                        <i className={`ph ${group.icon} text-xl text-white`} />
                      </span>
                    </div>
                    <div>
                      <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-white leading-snug">
                        {group.label}
                      </h3>
                      <p className="text-xs text-white/80 mt-0.5 line-clamp-1">
                        {group.subtitle}
                      </p>
                    </div>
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

        {/* ─── 3. COMPACT GREENTRIP AI WORKSPACE STRIP ─── */}
        <section className="space-y-4 pt-5 border-t border-neutral-200/80">
          <AppSectionHeader title="Bắt đầu nhanh với GreenTrip AI" />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Deep Navy — Hoàn tất thiết lập trợ lý */}
            <button
              type="button"
              onClick={() => setIsOnboardingOpen(true)}
              style={{ background: 'linear-gradient(155deg, #1d2e5f 0%, #0B193D 100%)' }}
              className="group relative h-[188px] rounded-[22px] p-5 overflow-hidden flex flex-col justify-between text-left text-white border border-white/15 shadow-[0_10px_28px_rgba(10,10,10,0.12)] hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(10,10,10,0.20)] active:scale-[0.985] transition-[transform,box-shadow] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="gt-clear-glass-pill rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold">Cá nhân hóa</span>
                <ArrowRight size={14} className="text-white/70 group-hover:text-white transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-center my-auto" aria-hidden="true">
                <div className="w-14 h-14 rounded-full bg-white/15 backdrop-blur-md border border-white/30 shadow-[0_8px_24px_rgba(0,0,0,0.22)] flex items-center justify-center gap-1 group-hover:scale-105 transition-transform duration-300">
                  <span className="w-0.5 h-3 rounded-full bg-white/85" />
                  <span className="w-0.5 h-5 rounded-full bg-white" />
                  <span className="w-0.5 h-7 rounded-full bg-white" />
                  <span className="w-0.5 h-4 rounded-full bg-white" />
                  <span className="w-0.5 h-2.5 rounded-full bg-white/85" />
                </div>
              </div>
              <div>
                <h3 className="font-semibold text-[14.5px] tracking-[-0.015em] text-white leading-snug">{isOnboardingCompleted ? 'Cập nhật sở thích trợ lý' : 'Hoàn tất thiết lập trợ lý'}</h3>
                <p className="text-[11.5px] text-white/80 mt-0.5">Chọn gu di chuyển, ẩm thực và nhịp đi</p>
              </div>
            </button>

            {/* 2. Ocean Blue — Gợi ý lý tưởng chuyên sâu */}
            <button
              type="button"
              onClick={() => onNavigateToExplore('for-you')}
              style={{ background: 'linear-gradient(155deg, #1b557a 0%, #0D2C44 100%)' }}
              className="group relative h-[188px] rounded-[22px] p-5 overflow-hidden flex flex-col justify-between text-left text-white border border-white/15 shadow-[0_10px_28px_rgba(10,10,10,0.12)] hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(10,10,10,0.20)] active:scale-[0.985] transition-[transform,box-shadow] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="gt-clear-glass-pill gt-tabular rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold">
                  {pois.length > 0 ? `Bản đồ ${pois.length} điểm` : 'Bản đồ địa điểm xanh'}
                </span>
                <ArrowRight size={14} className="text-white/70 group-hover:text-white transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-center my-auto" aria-hidden="true">
                <div className="relative flex items-center justify-center">
                  <div className="w-12 h-14 rounded-lg bg-white p-1 shadow-md -rotate-6 -mr-2 group-hover:-rotate-12 transition-transform duration-300">
                    <img src="/images/landing/hue-hero-640.webp" alt="" className="w-full h-9 object-cover rounded" />
                    <div className="mt-1 h-1 w-3/4 rounded-full bg-neutral-200" />
                  </div>
                  <div className="w-12 h-14 rounded-lg bg-white p-1 shadow-lg rotate-6 z-10 group-hover:rotate-12 transition-transform duration-300">
                    <img src="/images/landing/danang-hero-640.webp" alt="" className="w-full h-9 object-cover rounded" />
                    <div className="mt-1 h-1 w-2/3 rounded-full bg-emerald-200" />
                  </div>
                </div>
              </div>
              <div>
                <h3 className="font-semibold text-[14.5px] tracking-[-0.015em] text-white leading-snug">Gợi ý lý tưởng chuyên sâu</h3>
                <p className="text-[11.5px] text-white/80 mt-0.5">Điểm đến chọn lọc &amp; điểm xanh bản địa</p>
              </div>
            </button>

            {/* 3. Terracotta — Lên kế hoạch chuyến đi */}
            <button
              type="button"
              onClick={() => onCreateTrip('Đà Nẵng', 'Chuyến đi của tôi')}
              style={{ background: 'linear-gradient(155deg, #7d321c 0%, #3E170B 100%)' }}
              className="group relative h-[188px] rounded-[22px] p-5 overflow-hidden flex flex-col justify-between text-left text-white border border-white/15 shadow-[0_10px_28px_rgba(10,10,10,0.12)] hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(10,10,10,0.20)] active:scale-[0.985] transition-[transform,box-shadow] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="gt-clear-glass-pill rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold">Lập kế hoạch</span>
                <ArrowRight size={14} className="text-white/70 group-hover:text-white transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-center my-auto" aria-hidden="true">
                <div className="relative w-32 rounded-xl bg-white p-2 text-neutral-900 shadow-lg group-hover:-translate-y-0.5 transition-transform duration-300">
                  <div className="flex items-center justify-between text-[9px] font-bold text-neutral-900">
                    <span>Đà Nẵng · Huế</span>
                    <span className="text-emerald-700">3 ngày</span>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    <div className="h-1.5 w-4/5 rounded-full bg-neutral-200" />
                    <div className="h-1.5 w-3/5 rounded-full bg-neutral-100" />
                  </div>
                  <div className="mt-1.5 flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[8px] font-semibold text-amber-900">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                    <span className="truncate">Eco Stay · Check-in</span>
                  </div>
                </div>
              </div>
              <div>
                <h3 className="font-semibold text-[14.5px] tracking-[-0.015em] text-white leading-snug">Lên kế hoạch chuyến đi</h3>
                <p className="text-[11.5px] text-white/80 mt-0.5">Tự xếp lịch hoặc để AI tối ưu tuyến đường</p>
              </div>
            </button>

            {/* 4. Deep Forest Emerald — Gói hành trình tuyển chọn */}
            <button
              type="button"
              onClick={() => document.getElementById('trip-packages')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              style={{ background: 'linear-gradient(155deg, #1d4c2b 0%, #0F2A17 100%)' }}
              className="group relative h-[188px] rounded-[22px] p-5 overflow-hidden flex flex-col justify-between text-left text-white border border-white/15 shadow-[0_10px_28px_rgba(10,10,10,0.12)] hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(10,10,10,0.20)] active:scale-[0.985] transition-[transform,box-shadow] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="gt-clear-glass-pill rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider">MUST TRY</span>
                <ArrowRight size={14} className="text-white/70 group-hover:text-white transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-center my-auto" aria-hidden="true">
                <div className="w-24 rounded-xl bg-white px-2.5 py-2 text-neutral-900 shadow-lg group-hover:scale-105 transition-transform duration-300">
                  <div className="text-[8.5px] font-bold tracking-wider text-emerald-800 text-center uppercase border-b border-neutral-100 pb-1">
                    28 GÓI MẪU
                  </div>
                  <div className="mt-1.5 space-y-1">
                    <div className="flex items-center justify-between text-[7.5px] text-neutral-500">
                      <span className="h-1 w-9 rounded-full bg-neutral-200" />
                      <span className="h-1 w-4 rounded-full bg-emerald-200" />
                    </div>
                    <div className="flex items-center justify-between text-[7.5px] text-neutral-500">
                      <span className="h-1 w-11 rounded-full bg-neutral-200" />
                      <span className="h-1 w-3 rounded-full bg-neutral-200" />
                    </div>
                    <div className="flex items-center justify-between text-[7.5px] text-neutral-500">
                      <span className="h-1 w-8 rounded-full bg-neutral-200" />
                      <span className="h-1 w-5 rounded-full bg-emerald-200" />
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <h3 className="font-semibold text-[14.5px] tracking-[-0.015em] text-white leading-snug">Gói hành trình tuyển chọn</h3>
                <p className="text-[11.5px] text-white/80 mt-0.5">Lịch trình cụ thể &amp; nơi lưu trú có liên hệ</p>
              </div>
            </button>
          </div>
        </section>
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
                  className="whitespace-nowrap shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-full bg-white border border-neutral-200 hover:border-neutral-900 text-xs font-medium text-neutral-800 hover:text-black transition shadow-sm cursor-pointer"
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
            placeholder="Hỏi GreenTrip AI... (Lên ý tưởng chuyến đi, hỏi thời tiết, quán ăn ngon)"
            className="flex-1 min-h-[40px] py-2 bg-transparent text-[13.5px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none min-w-0"
          />

          <div className="flex items-center gap-1.5 shrink-0 pr-1">
            <button
              type="button"
              onClick={() => handleSendPrompt('Gợi ý cho tôi chuyến đi xanh 2 ngày tại Đà Nẵng')}
              aria-label="Nhập nhanh gợi ý chuyến đi xanh 2 ngày tại Đà Nẵng"
              className="w-10 h-10 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 hover:text-black transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title="Nhập nhanh gợi ý"
            >
              <Mic size={17} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() =>
                handleSendPrompt(
                  chatPrompt.trim() ? undefined : 'Lên ý tưởng lịch trình ngẫu nhiên'
                )
              }
              disabled={isGeneratingIdea}
              aria-label={chatPrompt.trim() ? 'Gửi câu hỏi cho trợ lý AI' : 'Kích hoạt trợ lý AI'}
              className="w-10 h-10 rounded-full bg-emerald-800 text-white hover:bg-emerald-900 flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title={chatPrompt.trim() ? 'Gửi câu hỏi' : 'Kích hoạt trợ lý AI'}
            >
              {chatPrompt.trim() ? (
                <Send size={14} />
              ) : (
                <i className="ph ph-waveform text-white text-[15px]" />
              )}
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* ─── POPUP Ý TƯỞNG NHANH (FALLBACK) ─── */}
      {generatedIdea && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-neutral-100 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-neutral-900 text-white flex items-center justify-center">
                  <Sparkles size={14} className="fill-white" />
                </div>
                <h3 className="font-bold text-[15px] text-neutral-950">
                  Gợi ý từ Trợ lý GreenTrip AI
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGeneratedIdea(null)}
                className="w-9 h-9 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              <h4 className="font-extrabold text-[16px] text-neutral-950">
                {generatedIdea.title}
              </h4>
              <p className="text-[13px] text-neutral-600 leading-relaxed">
                {generatedIdea.summary}
              </p>
            </div>

            <div className="bg-neutral-50 rounded-2xl p-3.5 space-y-2 border border-neutral-100">
              <div className="text-xs font-bold text-neutral-600 uppercase tracking-wider">
                Khung lịch trình đề xuất:
              </div>
              {generatedIdea.days.map((dayText, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs text-neutral-800 font-medium">
                  <CheckCircle2 size={14} className="text-emerald-700 shrink-0 mt-0.5" />
                  <span>{dayText}</span>
                </div>
              ))}
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setGeneratedIdea(null)}
                className="min-h-[40px] px-4 py-2 rounded-full border border-neutral-200 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  onCreateTrip(generatedIdea.destination, generatedIdea.title);
                  setGeneratedIdea(null);
                }}
                className="min-h-[40px] px-5 py-2 rounded-full bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                <CalendarPlus size={14} />
                <span>Tạo lịch trình từ ý tưởng này</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── ONBOARDING MODAL ─── */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => {
          setIsOnboardingOpen(false);
          try {
            setIsOnboardingCompleted(window.localStorage.getItem('greentrip_onboarding_completed') === 'true');
          } catch {
            // ignore storage read error
          }
        }}
      />
    </div>
  );
}
