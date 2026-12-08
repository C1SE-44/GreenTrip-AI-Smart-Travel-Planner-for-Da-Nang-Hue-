import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Compass, ExternalLink, Hotel, MapPin, Phone, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { isBlockedExternalImageUrl, type Poi } from '@/data/pois';
import { AppModalShell, AppPillButton, AppSectionHeader, AppSegmentedTrack } from '@/components/ui';
import type { AuthoritativeCatalogStatus } from '@/utils/samplePoiValidation';
import {
  packageBudgetLabel,
  packageNightlyPrice,
  resolveTripPackages,
  type ResolvedTripPackage,
  type TripPackageLaunch,
} from './tripPackages';

function isGenericFallbackImage(image: string | undefined): boolean {
  return Boolean(image && (image.includes('images.unsplash.com') || isBlockedExternalImageUrl(image)));
}

function packageImageFallback(poi: Poi): string | null {
  const name = (poi.cleanName || poi.name).toLocaleLowerCase('vi-VN');
  if (poi.category === 'luu-tru') return null;
  if (name.includes('bánh xèo bà dưỡng')) return '/images/landing/studio/eatery_baduong_banhxeo.webp';
  if (name.includes('mì quảng') || name.includes('mỳ quảng')) return '/images/landing/studio/eatery_dung_miquang.webp';
  if (name.includes('bún bò')) return '/images/landing/studio/eatery_mekeo_bunbo.webp';
  if (name.includes('cầu rồng')) return '/images/landing/studio/plan_caurong_river_real.webp';
  if (name.includes('hải vân')) return '/images/landing/studio/plan_haivan_pass_real.webp';
  if (name.includes('thiên mụ')) return '/images/landing/studio/plan_thienmu_tower_crop.webp';
  return poi.city === 'Huế' ? '/images/landing/hue-hero-640.webp' : '/images/landing/danang-hero-640.webp';
}

function packagePoiImage(poi: Poi): string | null {
  if (!isGenericFallbackImage(poi.image)) return poi.image;
  return packageImageFallback(poi);
}

function handlePackageImageError(event: SyntheticEvent<HTMLImageElement>, poi: Poi): void {
  const image = event.currentTarget;
  let attemptedImages: string[] = [];
  try {
    const parsed: unknown = JSON.parse(image.dataset.attemptedImages || '[]');
    if (Array.isArray(parsed)) attemptedImages = parsed.filter((value): value is string => typeof value === 'string');
  } catch {
    attemptedImages = [];
  }
  attemptedImages.push(image.currentSrc || image.src);
  image.dataset.attemptedImages = JSON.stringify(attemptedImages);

  const nextGalleryImage = (poi.gallery || []).find((galleryImage) => galleryImage && !isGenericFallbackImage(galleryImage) && !attemptedImages.includes(galleryImage));
  if (nextGalleryImage) {
    image.src = nextGalleryImage;
    return;
  }
  const fallbackImage = packageImageFallback(poi);
  if (image.dataset.fallbackApplied === 'true' || !fallbackImage) {
    image.style.visibility = 'hidden';
    return;
  }
  image.dataset.fallbackApplied = 'true';
  image.src = fallbackImage;
}

interface TripPackagesSectionProps {
  pois: Poi[];
  isLoading: boolean;
  loadError: string | null;
  catalogStatus?: AuthoritativeCatalogStatus;
  onSelectPackage: (launch: TripPackageLaunch) => void;
  onExplorePois: () => void;
}

type DestinationFilter = 'all' | 'Đà Nẵng' | 'Huế' | 'route';
type ThemeFilter =
  | 'all' | 'eco' | 'family' | 'food' | 'heritage' | 'luxury'
  | 'checkin' | 'budget' | 'coffee' | 'spiritual' | 'shopping'
  | 'couple' | 'adventure' | 'rainy';
type DurationFilter = 'all' | '2' | '3';
type StayBudgetFilter = 'all' | '$' | '$$' | '$$$';

const DESTINATION_FILTERS: Array<{ id: DestinationFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'Đà Nẵng', label: 'Đà Nẵng' },
  { id: 'Huế', label: 'Huế' },
  { id: 'route', label: 'Liên tuyến ĐN–Huế' },
];

const THEME_FILTERS: Array<{ id: Exclude<ThemeFilter, 'all'>; label: string }> = [
  { id: 'eco', label: 'Du lịch xanh' },
  { id: 'family', label: 'Gia đình' },
  { id: 'food', label: 'Ẩm thực' },
  { id: 'heritage', label: 'Di sản' },
  { id: 'luxury', label: 'Cao cấp' },
  { id: 'checkin', label: 'Check-in' },
  { id: 'budget', label: 'Tiết kiệm' },
  { id: 'coffee', label: 'Cà phê & chill' },
  { id: 'spiritual', label: 'Tâm linh' },
  { id: 'shopping', label: 'Làng nghề & mua sắm' },
  { id: 'couple', label: 'Cặp đôi' },
  { id: 'adventure', label: 'Phiêu lưu' },
  { id: 'rainy', label: 'Ngày mưa' },
];

function matchesDestination(tripPackage: ResolvedTripPackage, destinationFilter: DestinationFilter): boolean {
  if (destinationFilter === 'all') return true;
  if (destinationFilter === 'route') {
    return tripPackage.definition.destination === 'Đà Nẵng & Huế' || tripPackage.definition.theme === 'route';
  }
  return tripPackage.definition.destination === destinationFilter || tripPackage.days.some((day) => day.city === destinationFilter);
}

function contactLinks(poi: Poi): Array<{ label: string; href: string; icon: 'phone' | 'web' }> {
  const links: Array<{ label: string; href: string; icon: 'phone' | 'web' }> = [];
  if (poi.phone_number?.trim()) {
    links.push({ label: poi.phone_number, href: `tel:${poi.phone_number.replace(/[^+\d]/g, '')}`, icon: 'phone' });
  }
  if (poi.website_url?.trim() && /^https?:\/\//i.test(poi.website_url)) {
    links.push({ label: 'Trang web', href: poi.website_url, icon: 'web' });
  }
  if (poi.email?.trim()) {
    links.push({ label: 'Email', href: `mailto:${poi.email}`, icon: 'web' });
  }
  Object.entries(poi.social_links || {}).forEach(([network, value]) => {
    if (typeof value === 'string' && /^https?:\/\//i.test(value.trim()) && !links.some((link) => link.href === value.trim())) {
      links.push({ label: network.replace(/[_-]/g, ' '), href: value.trim(), icon: 'web' });
    }
  });
  return links;
}

function packageStopCost(poi: Poi): string {
  if (poi.estimatedCost === null || poi.estimatedCost === undefined || !Number.isFinite(poi.estimatedCost)) {
    return 'Chưa có dữ liệu chi phí';
  }
  if (poi.estimatedCost === 0) return 'Miễn phí tham quan';
  return `Khoảng ${new Intl.NumberFormat('vi-VN').format(poi.estimatedCost)} ₫ (tham khảo)`;
}

function lastVerifiedLabel(poi: Poi): string | null {
  const value = poi.ai_metadata?.last_verified_at;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(date);
}

function PackageDetail({
  tripPackage,
  onClose,
  onSelect,
}: {
  tripPackage: ResolvedTripPackage;
  onClose: () => void;
  onSelect: () => void;
}) {
  const stopCount = tripPackage.days.reduce((total, day) => total + day.stops.length, 0);

  return (
    <AppModalShell
      title={tripPackage.definition.title}
      titleId="trip-package-dialog-title"
      eyebrow={`${tripPackage.definition.label} · ${tripPackage.days.length} ngày · ${stopCount} điểm tham quan`}
      subtitle={tripPackage.definition.summary}
      onClose={onClose}
      closeLabel="Đóng chi tiết gói"
      footer={
        <>
          <AppPillButton
            variant="secondary"
            size="md"
            onClick={onClose}
            className="min-h-11 px-5 text-sm"
          >
            Để xem sau
          </AppPillButton>
          <AppPillButton
            variant="primary"
            size="md"
            disabled={!tripPackage.availability.canSave}
            onClick={onSelect}
            className="min-h-11 px-5 text-sm"
            icon={<Sparkles size={16} aria-hidden="true" />}
          >
            {tripPackage.availability.canSave ? 'Dùng gói này' : 'Có điểm không khả dụng'}
          </AppPillButton>
        </>
      }
    >
      <div className="space-y-6">
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-neutral-700">
            <span className="inline-flex items-center gap-2"><MapPin size={16} className="text-emerald-800" />{tripPackage.definition.destination}</span>
            <span className="inline-flex items-center gap-2"><CalendarDays size={16} className="text-emerald-800" />{tripPackage.days.length} ngày</span>
            <span className="inline-flex items-center gap-2"><Clock3 size={16} className="text-emerald-800" />{tripPackage.definition.season}</span>
          </div>
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950">
            Khung giờ và mùa phù hợp là gợi ý, không phải giờ mở cửa đã xác nhận. Chi phí điểm tham quan chỉ hiển thị khi danh mục có dữ liệu; giá nơi lưu trú là tham khảo theo đêm. Gói không bao gồm đặt phòng hay vé — hãy liên hệ cơ sở để xác nhận giá, chỗ trống và điều kiện.
          </p>

          <div className="space-y-3">
            <h4 className="text-base font-bold text-neutral-950">Lịch trình và điểm dừng cụ thể</h4>
            {tripPackage.availability.warning && (
              <div
                role={tripPackage.availability.canSave ? 'status' : 'alert'}
                className={tripPackage.availability.canSave
                  ? 'rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs leading-relaxed text-sky-900'
                  : 'rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium leading-relaxed text-amber-950'}
              >
                {tripPackage.availability.warning}
              </div>
            )}
            {tripPackage.days.map((day, index) => (
              <section key={`${tripPackage.definition.id}-day-${index + 1}`} className="rounded-2xl border border-neutral-200 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h5 className="font-semibold text-neutral-950">Ngày {index + 1} · {day.theme}</h5>
                  <span className="text-xs font-medium text-neutral-700">{day.city}</span>
                </div>
                <ol className="space-y-2">
                  {day.stops.map(({ poi, timeSlot }, stopIndex) => {
                    const isUnavailable =
                      tripPackage.availability.inactivePoiIds.includes(poi.id)
                      || tripPackage.availability.missingPoiIds.includes(poi.id);
                    return (
                    <li key={poi.id} className={`flex items-center gap-3 rounded-xl p-2.5 ${isUnavailable ? 'border border-amber-300 bg-amber-50/70' : 'bg-neutral-50'}`}>
                      {packagePoiImage(poi) ? <img src={packagePoiImage(poi) || undefined} alt="" loading="lazy" onError={(event) => handlePackageImageError(event, poi)} className="h-12 w-14 shrink-0 rounded-lg bg-neutral-200 object-cover" /> : <div className="flex h-12 w-14 shrink-0 items-center justify-center rounded-lg bg-neutral-100" aria-hidden="true"><MapPin size={18} className="text-neutral-500" /></div>}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-neutral-950">
                          {stopIndex + 1}. {poi.cleanName || poi.name}
                          {isUnavailable && <span className="ml-2 inline-flex rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-950">Không khả dụng</span>}
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-700">{timeSlot} dự kiến · {poi.visitDuration} · {packageStopCost(poi)}</p>
                      </div>
                    </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>

          <div className="space-y-3">
            <h4 className="inline-flex items-center gap-2 text-base font-bold text-neutral-950"><Hotel size={18} className="text-emerald-800" />Nơi lưu trú trong gói</h4>
            {tripPackage.stays.map((stay) => {
              const price = packageNightlyPrice(stay);
              const links = contactLinks(stay);
              const verifiedAt = lastVerifiedLabel(stay);
              const isUnavailable =
                tripPackage.availability.inactivePoiIds.includes(stay.id)
                || tripPackage.availability.missingPoiIds.includes(stay.id);
              return (
                <article key={stay.id} className={`flex flex-col gap-3 rounded-2xl border p-3 sm:flex-row ${isUnavailable ? 'border-amber-300 bg-amber-50/70' : 'border-neutral-200'}`}>
                  {!isGenericFallbackImage(stay.image) ? <img src={stay.image} alt={`Ảnh ${stay.name}`} loading="lazy" onError={(event) => handlePackageImageError(event, stay)} className="h-36 w-full rounded-xl bg-neutral-100 object-cover sm:h-28 sm:w-40" /> : <div role="img" aria-label={`Chưa có ảnh xác minh cho ${stay.name}`} className="flex h-36 w-full items-center justify-center rounded-xl bg-neutral-100 text-neutral-600 sm:h-28 sm:w-40"><Hotel size={24} aria-hidden="true" /></div>}
                  <div className="min-w-0 flex-1">
                    <h5 className="font-semibold text-neutral-950">
                      {stay.name}
                      {isUnavailable && <span className="ml-2 inline-flex rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-950">Không khả dụng</span>}
                    </h5>
                    <p className="mt-1 text-sm text-neutral-700">{stay.city} · {packageBudgetLabel(stay)}</p>
                    <p className="mt-1 text-sm font-medium text-neutral-800">{price ? `${price} (tham khảo)` : 'Chưa có giá theo đêm trong dữ liệu; vui lòng liên hệ cơ sở.'}</p>
                    {stay.address && <p className="mt-1 text-sm text-neutral-700">{stay.address}</p>}
                    {verifiedAt && <p className="mt-1 text-xs text-neutral-700">Dữ liệu lưu trú được rà soát: {verifiedAt}</p>}
                    {stay.eco_features && stay.eco_features.length > 0 && <p className="mt-1 text-sm text-neutral-700">Thông tin xanh có trong dữ liệu: {stay.eco_features.join(', ')}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {links.map((link) => (
                        <a key={`${stay.id}-${link.href}`} href={link.href} target={link.href.startsWith('http') ? '_blank' : undefined} rel={link.href.startsWith('http') ? 'noreferrer' : undefined} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-neutral-300 px-3 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">
                          {link.icon === 'phone' ? <Phone size={14} /> : <ExternalLink size={14} />}{link.label}
                        </a>
                      ))}
                      {links.length === 0 && <p className="text-sm text-neutral-700">Chưa có liên kết liên hệ dùng được trong danh mục POI.</p>}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
      </div>
    </AppModalShell>
  );
}

export default function TripPackagesSection({ pois, isLoading, loadError, catalogStatus, onSelectPackage, onExplorePois }: TripPackagesSectionProps) {
  const [destinationFilter, setDestinationFilter] = useState<DestinationFilter>('all');
  const [themeFilter, setThemeFilter] = useState<ThemeFilter>('all');
  const [durationFilter, setDurationFilter] = useState<DurationFilter>('all');
  const [stayBudgetFilter, setStayBudgetFilter] = useState<StayBudgetFilter>('all');
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [selectedPackage, setSelectedPackage] = useState<ResolvedTripPackage | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const popoverAnchorRef = useRef<HTMLDivElement>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    if (!isFilterExpanded) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFilterExpanded(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (popoverAnchorRef.current && !popoverAnchorRef.current.contains(event.target as Node)) {
        setIsFilterExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isFilterExpanded]);

  const resolvedPackages = useMemo(() => resolveTripPackages(pois, { catalogStatus }), [pois, catalogStatus]);
  const filteredPackages = useMemo(() => resolvedPackages.filter((tripPackage) => {
    const matchesDest = matchesDestination(tripPackage, destinationFilter);
    const matchesTheme = themeFilter === 'all' || tripPackage.definition.theme === themeFilter;
    const matchesDuration = durationFilter === 'all' || tripPackage.days.length === Number(durationFilter);
    const matchesStayBudget = stayBudgetFilter === 'all'
      || tripPackage.stays.some((stay) => stay.budget_tier === stayBudgetFilter);
    return matchesDest && matchesTheme && matchesDuration && matchesStayBudget;
  }), [destinationFilter, durationFilter, resolvedPackages, stayBudgetFilter, themeFilter]);

  const popoverActiveCount =
    Number(themeFilter !== 'all') + Number(durationFilter !== 'all') + Number(stayBudgetFilter !== 'all');
  const hasActiveFilters = destinationFilter !== 'all' || popoverActiveCount > 0;

  const destinationCounts = useMemo(
    () => DESTINATION_FILTERS.map((item) => ({
      ...item,
      count: resolvedPackages.filter((pkg) => matchesDestination(pkg, item.id)).length,
    })),
    [resolvedPackages],
  );

  const availableThemeOptions = useMemo(() => {
    const baseFiltered = resolvedPackages.filter((pkg) => (
      matchesDestination(pkg, destinationFilter)
      && (durationFilter === 'all' || pkg.days.length === Number(durationFilter))
      && (stayBudgetFilter === 'all' || pkg.stays.some((stay) => stay.budget_tier === stayBudgetFilter))
    ));
    return THEME_FILTERS
      .map((item) => ({
        ...item,
        count: baseFiltered.filter((pkg) => pkg.definition.theme === item.id).length,
      }))
      .filter((item) => item.count > 0 || themeFilter === item.id);
  }, [destinationFilter, durationFilter, resolvedPackages, stayBudgetFilter, themeFilter]);

  const clearFilters = () => {
    setDestinationFilter('all');
    setThemeFilter('all');
    setDurationFilter('all');
    setStayBudgetFilter('all');
    setShowAll(false);
  };

  const updateCarouselBounds = useCallback(() => {
    const el = carouselRef.current;
    if (!el || showAll) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, [showAll]);

  useEffect(() => {
    if (carouselRef.current) {
      carouselRef.current.scrollLeft = 0;
    }
    const raf = window.requestAnimationFrame(updateCarouselBounds);
    window.addEventListener('resize', updateCarouselBounds);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateCarouselBounds);
    };
  }, [filteredPackages.length, showAll, updateCarouselBounds]);

  const scrollPackagesBy = (direction: -1 | 1) => {
    const el = carouselRef.current;
    if (!el) return;
    const step = Math.max(300, Math.round(el.clientWidth * 0.82));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const toggleShowAll = () => {
    const next = !showAll;
    setShowAll(next);
    setIsFilterExpanded(false);
    window.requestAnimationFrame(() => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <section id="trip-packages" ref={sectionRef} className="gt-home-packages space-y-3.5 scroll-mt-4" aria-labelledby="trip-packages-title">
      <AppSectionHeader titleId="trip-packages-title" title="Gói hành trình tuyển chọn"
        actions={filteredPackages.length > 3 && (
          <AppPillButton variant="ghost" className="gt-tabular" onClick={toggleShowAll} aria-expanded={showAll}>
            {showAll ? 'Thu gọn về 3 gói' : `Xem tất cả ${filteredPackages.length} gói`}
            <ChevronDown size={14} className={showAll ? 'rotate-180 transition-transform' : 'transition-transform'} />
          </AppPillButton>
        )}
      />

      {isLoading ? (
        <div className="gt-package-grid grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3" aria-label="Đang tải dữ liệu gói hành trình">
          {[0, 1, 2].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100" />)}
        </div>
      ) : resolvedPackages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-6 text-center">
          <Hotel size={24} className="mx-auto text-emerald-800" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-neutral-950">Chưa đủ địa điểm và thông tin liên hệ để xác minh gói.</p>
          <p className="mx-auto mt-1 max-w-xl text-sm leading-relaxed text-neutral-700">Gói chỉ hiện khi toàn bộ điểm dừng và nơi lưu trú có trong danh mục POI đang tải. {loadError ? 'Danh mục đang gặp lỗi kết nối.' : 'Thử tải danh mục POI hoặc kiểm tra dữ liệu nơi lưu trú.'}</p>
          <button type="button" onClick={onExplorePois} className="mt-4 min-h-11 rounded-full bg-neutral-950 px-5 text-sm font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">Mở danh sách địa điểm</button>
        </div>
      ) : (
        <>
          <div className="gt-package-filterbar relative z-30 flex flex-wrap items-center justify-between gap-2.5">
            <div className="gt-package-themes flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label="Lọc nhanh gói hành trình theo điểm đến">
              {destinationCounts.map((item) => {
                const isActive = destinationFilter === item.id;
                return (
                  <AppPillButton
                    key={item.id}
                    variant="secondary"
                    size="sm"
                    active={isActive}
                    aria-pressed={isActive}
                    className="gt-tabular"
                    onClick={() => {
                      setDestinationFilter(item.id);
                      setShowAll(false);
                    }}
                  >
                    {item.id === 'route' && <Compass size={13} aria-hidden="true" />}
                    <span>{item.label}</span>
                    <span className="opacity-70">{item.count}</span>
                  </AppPillButton>
                );
              })}
            </div>

            <div ref={popoverAnchorRef} className="relative flex flex-wrap items-center gap-2 ml-auto">
              {hasActiveFilters && (
                <>
                  <span className="gt-tabular text-xs font-medium text-neutral-600">{filteredPackages.length} gói phù hợp</span>
                  <AppPillButton
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    className="text-emerald-800 hover:bg-emerald-50"
                    icon={<RotateCcw size={13} aria-hidden="true" />}
                  >
                    Xóa lọc
                  </AppPillButton>
                </>
              )}
              <AppPillButton
                variant="secondary"
                size="sm"
                active={isFilterExpanded}
                aria-expanded={isFilterExpanded}
                aria-controls="trip-package-filters"
                onClick={() => setIsFilterExpanded((expanded) => !expanded)}
                icon={<SlidersHorizontal size={14} aria-hidden="true" />}
              >
                <span>Lọc gói</span>
                {popoverActiveCount > 0 && (
                  <span className="gt-tabular inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-600 px-1.5 text-xs font-bold text-white">
                    {popoverActiveCount}
                  </span>
                )}
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={isFilterExpanded ? 'rotate-180 transition-transform' : 'transition-transform'}
                />
              </AppPillButton>

              {isFilterExpanded && (
                <div
                  id="trip-package-filters"
                  role="dialog"
                  aria-label="Bộ lọc gói hành trình"
                  className="gt-liquid-glass-popover absolute right-0 top-[calc(100%+10px)] z-50 w-[min(560px,calc(100vw-2rem))] origin-top-right rounded-[22px] p-4 sm:p-5 space-y-4"
                >
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.05em] text-neutral-600">Thời lượng</p>
                      <AppSegmentedTrack
                        ariaLabel="Thời lượng chuyến đi"
                        value={durationFilter}
                        onChange={(next) => {
                          setDurationFilter(next);
                          setShowAll(false);
                        }}
                        options={[
                          { id: 'all', label: 'Tất cả' },
                          { id: '2', label: '2 ngày' },
                          { id: '3', label: '3 ngày' },
                        ]}
                      />
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.05em] text-neutral-600">Ngân sách lưu trú</p>
                      <AppSegmentedTrack
                        ariaLabel="Ngân sách lưu trú"
                        value={stayBudgetFilter}
                        onChange={(next) => {
                          setStayBudgetFilter(next);
                          setShowAll(false);
                        }}
                        options={[
                          { id: 'all', label: 'Mọi mức' },
                          { id: '$', label: '₫' },
                          { id: '$$', label: '₫₫' },
                          { id: '$$$', label: '₫₫₫' },
                        ]}
                      />
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.05em] text-neutral-600">Chủ đề trải nghiệm</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chủ đề trải nghiệm">
                      <AppPillButton
                        variant="secondary"
                        size="sm"
                        active={themeFilter === 'all'}
                        aria-pressed={themeFilter === 'all'}
                        onClick={() => {
                          setThemeFilter('all');
                          setShowAll(false);
                        }}
                      >
                        Tất cả chủ đề
                      </AppPillButton>
                      {availableThemeOptions.map((item) => {
                        const isActive = themeFilter === item.id;
                        return (
                          <AppPillButton
                            key={item.id}
                            variant="secondary"
                            size="sm"
                            active={isActive}
                            aria-pressed={isActive}
                            className="gt-tabular"
                            onClick={() => {
                              setThemeFilter((current) => (current === item.id ? 'all' : item.id));
                              setShowAll(false);
                            }}
                          >
                            <span>{item.label}</span>
                            <span className="opacity-70">{item.count}</span>
                          </AppPillButton>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-neutral-200/75 pt-3">
                    <span className="gt-tabular text-xs font-medium text-neutral-600">
                      {filteredPackages.length} gói phù hợp
                    </span>
                    <div className="flex items-center gap-2">
                      {hasActiveFilters && (
                        <AppPillButton
                          variant="ghost"
                          size="sm"
                          onClick={clearFilters}
                          icon={<RotateCcw size={13} aria-hidden="true" />}
                        >
                          Đặt lại
                        </AppPillButton>
                      )}
                      <AppPillButton
                        variant="brand"
                        size="sm"
                        className="gt-tabular"
                        onClick={() => setIsFilterExpanded(false)}
                        icon={<Check size={13} aria-hidden="true" />}
                      >
                        Xem {filteredPackages.length} gói
                      </AppPillButton>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {filteredPackages.length === 0 ? (
            <div className="rounded-[22px] border border-dashed border-neutral-300 bg-white p-6 text-center">
              <p className="text-sm font-semibold text-neutral-950">Chưa có gói đủ dữ liệu cho bộ lọc này.</p>
              <p className="mt-1 text-sm text-neutral-700">Chọn chủ đề khác để xem các gói đã đối chiếu với danh mục POI hiện có.</p>
              <AppPillButton variant="secondary" size="md" onClick={clearFilters} className="mt-4 min-h-10 px-5">
                Xóa bộ lọc
              </AppPillButton>
            </div>
          ) : (
            <div className="relative">
              <div
                ref={carouselRef}
                onScroll={updateCarouselBounds}
                className={
                  showAll
                    ? 'grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3'
                    : 'flex gap-5 overflow-x-auto pb-1 snap-x snap-mandatory no-scrollbar scroll-smooth'
                }
              >
                {filteredPackages.map((tripPackage, index) => {
                  const { definition } = tripPackage;
                  const coverPoi = tripPackage.coverPoi;
                  const primaryStay = tripPackage.stays[0];
                  const stopCount = tripPackage.days.reduce((total, day) => total + day.stops.length, 0);
                  const price = packageNightlyPrice(primaryStay);
                  return (
                    <article
                      key={definition.id}
                      className={`gt-package-card group flex flex-col min-w-0 rounded-[20px] border border-neutral-200/85 hover:border-neutral-300 bg-white overflow-hidden shadow-[0_2px_12px_rgba(10,10,10,0.03)] hover:shadow-[0_12px_28px_rgba(10,10,10,0.08)] hover:-translate-y-0.5 active:scale-[0.992] transition-[transform,border-color,box-shadow] duration-150 ${
                        showAll ? '' : 'flex-none w-[86%] md:w-[calc((100%-20px)/2)] xl:w-[calc((100%-40px)/3)] snap-start'
                      }`.trim()}
                    >
                      <div
                        onClick={() => setSelectedPackage(tripPackage)}
                        className="gt-package-photo relative aspect-[16/9] w-full overflow-hidden bg-neutral-100 cursor-pointer"
                      >
                        <img
                          src={
                            isBlockedExternalImageUrl(tripPackage.coverImage)
                              ? packageImageFallback(coverPoi) || '/images/landing/danang-hero-640.webp'
                              : tripPackage.coverImage
                          }
                          alt={tripPackage.coverImageAlt}
                          loading={index < 3 ? 'eager' : 'lazy'}
                          onError={(event) => handlePackageImageError(event, coverPoi)}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-transparent"
                        />
                        <span className="gt-clear-glass-pill absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-semibold shadow-xs">
                          {definition.label}
                        </span>
                      </div>
                      <div className="gt-package-body p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="space-y-1">
                          <h3 className="min-h-[38px] text-[15px] font-semibold leading-snug tracking-[-0.015em] text-neutral-950 group-hover:text-emerald-800 transition-colors">
                            <button
                              type="button"
                              onClick={() => setSelectedPackage(tripPackage)}
                              className="line-clamp-2 w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded"
                              title={definition.title}
                            >
                              {definition.title}
                            </button>
                          </h3>
                          <p className="gt-tabular flex items-center gap-1.5 text-[12px] text-neutral-600">
                            <CalendarDays size={13} className="text-emerald-700 shrink-0" aria-hidden="true" />
                            <span>{tripPackage.days.length} ngày · {stopCount} điểm dừng · {packageBudgetLabel(primaryStay)}</span>
                          </p>
                          <p className="flex items-center gap-1.5 truncate text-[12px] text-neutral-500" title={primaryStay.name}>
                            <Hotel size={13} className="text-neutral-400 shrink-0" aria-hidden="true" />
                            <span className="truncate">{primaryStay.name}</span>
                          </p>
                        </div>
                        <div className="space-y-1.5">
                          <div className="pt-2.5 border-t border-neutral-100 flex items-center justify-between gap-2">
                            <p className="gt-tabular text-[13px] font-bold text-neutral-950">
                              {price || 'Liên hệ giá lưu trú'}
                            </p>
                            <AppPillButton
                              variant="secondary"
                              size="md"
                              className="min-h-10 px-4"
                              onClick={() => setSelectedPackage(tripPackage)}
                              aria-label={`Xem hành trình: ${definition.title}`}
                            >
                              Xem hành trình
                            </AppPillButton>
                          </div>
                          {!tripPackage.availability.canSave && tripPackage.availability.warning && (
                            <p role="alert" className="text-xs text-amber-800">{tripPackage.availability.warning}</p>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {!showAll && canScrollLeft && (
                <button
                  type="button"
                  onClick={() => scrollPackagesBy(-1)}
                  aria-label="Xem các gói hành trình trước"
                  className="hidden md:flex gt-home-composer-pill absolute left-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full items-center justify-center text-neutral-950 hover:scale-105 active:scale-95 transition-[transform] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
              )}

              {!showAll && canScrollRight && (
                <button
                  type="button"
                  onClick={() => scrollPackagesBy(1)}
                  aria-label="Xem thêm gói hành trình tiếp theo"
                  className="hidden md:flex gt-home-composer-pill absolute right-2 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full items-center justify-center text-neutral-950 hover:scale-105 active:scale-95 transition-[transform] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              )}

              {showAll && filteredPackages.length > 3 && (
                <div className="flex justify-center pt-4">
                  <AppPillButton
                    variant="secondary"
                    size="md"
                    onClick={toggleShowAll}
                    icon={<ChevronDown size={14} className="rotate-180" aria-hidden="true" />}
                  >
                    Thu gọn về 3 gói
                  </AppPillButton>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <details className="gt-package-notes text-xs leading-relaxed text-neutral-500">
        <summary className="w-fit cursor-pointer underline decoration-neutral-300 underline-offset-4">Về giá tham khảo và mùa du lịch</summary>
        <p className="mt-2">Giá lưu trú hiển thị theo đêm, chưa phải tổng giá chuyến đi. Gói không bao gồm đặt phòng hoặc vé.</p>
      <p className="text-xs leading-relaxed text-neutral-700">
        Mùa phù hợp là gợi ý khí hậu cấp thành phố, không phải cam kết thời tiết. Tham khảo <a href="https://vietnam.travel/place-to-go/south-central-coast-central-highlands/da-nang/" target="_blank" rel="noreferrer" className="font-semibold text-emerald-900 underline">Đà Nẵng</a> và <a href="https://vietnam.travel/place-to-go/north-central-coast/hue/" target="_blank" rel="noreferrer" className="font-semibold text-emerald-900 underline">Huế</a> từ Vietnam Tourism.
      </p>

      </details>

      {selectedPackage && (
        <PackageDetail
          tripPackage={selectedPackage}
          onClose={() => setSelectedPackage(null)}
          onSelect={() => {
            if (!selectedPackage.availability.canSave) return;
            onSelectPackage(selectedPackage.launch);
            setSelectedPackage(null);
          }}
        />
      )}
    </section>
  );
}
