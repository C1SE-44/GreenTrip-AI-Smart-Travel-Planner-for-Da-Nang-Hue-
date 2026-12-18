import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Leaf, X, MapPin, ChevronLeft, Minus, Plus, Calendar, Check } from 'lucide-react';
import DateRangeCalendar from '@/components/planner/DateRangeCalendar';
import InterestChipsSelector from '@/components/ui/InterestChipsSelector';
import { extractTripIntentFromPrompt } from '@/utils/vietnamesePromptExtractor';
import { getPreferenceLabel } from '@/components/planner/preferenceKeywords';
import { getAccessToken, type UserProfile } from '@/services/auth';
import { updateProfile } from '@/services/profile';
import {
  deriveOnboardingDefaults,
  HOME_CITY_OPTIONS,
  markOnboardingCompleted,
  QUICK_HOME_CITIES,
  readOnboardingProfile,
  saveOnboardingProfile,
  type AssistantPersonality,
  type OnboardingProfile,
} from '@/utils/onboardingProfile';

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFullName?: string;
  onProfileSynced?: (updatedUser: UserProfile) => void;
  onStartTripFromOnboarding?: (prompt: string) => void;
}

const removeAccents = (str: string) =>
  str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();

const PERSONALITY_OPTIONS: Array<{
  id: AssistantPersonality;
  title: string;
  desc: string;
}> = [
  {
    id: 'binh_thuong',
    title: 'Thân thiện & Gợi mở',
    desc: 'Gần gũi, linh hoạt, chủ động gợi ý thêm góc hay ho và trải nghiệm xanh ở Đà Nẵng – Huế.',
  },
  {
    id: 'trung_lap',
    title: 'Ngắn gọn & Thực tế',
    desc: 'Đi thẳng vào lịch trình, giờ mở cửa, quãng đường km, chi phí và phát thải CO₂e.',
  },
];

const LANDMARK_SHOWCASE_BY_STEP: Record<number, {
  src: string;
  name: string;
  place: string;
}> = {
  1: {
    src: '/images/landing/han-river-2048.webp',
    name: 'Cầu Rồng & Sông Hàn',
    place: 'Đà Nẵng',
  },
  2: {
    src: '/images/landing/han-river-2048.webp',
    name: 'Cầu Rồng & Sông Hàn',
    place: 'Đà Nẵng',
  },
  3: {
    src: '/images/landing/danang-coast-2048.webp',
    name: 'Bán đảo Sơn Trà & Biển Mỹ Khê',
    place: 'Đà Nẵng',
  },
  4: {
    src: '/images/landing/studio/plan_haivan_pass_real.webp',
    name: 'Đèo Hải Vân',
    place: 'Đà Nẵng – Huế',
  },
  5: {
    src: '/images/landing/hue-citadel-2048.webp',
    name: 'Đại Nội Hoàng Thành',
    place: 'Cố đô Huế',
  },
  6: {
    src: '/images/landing/studio/plan_thienmu_tower_crop.webp',
    name: 'Chùa Thiên Mụ',
    place: 'Huế',
  },
  7: {
    src: '/images/landing/danang-hero-2400.webp',
    name: 'Bán đảo Sơn Trà',
    place: 'Đà Nẵng',
  },
};

const COMPANION_OPTIONS = ['Đi một mình', 'Cặp đôi', 'Gia đình', 'Nhóm bạn'];
const BUDGET_OPTIONS = ['Tiết kiệm', '$$ Giá hợp lý', '$$$ Cao cấp', '$$$$ Sang trọng'];
const SPLURGE_OPTIONS = ['Lưu trú', 'Ẩm thực', 'Trải nghiệm', 'Khác'];
const RESTAURANT_OPTIONS = [
  'Đặc sản địa phương',
  'Ẩm thực đường phố',
  'Cà phê & Tiệm trà',
  'Hải sản',
  'Nhà hàng gia đình',
  'Chay / Thuần chay',
  'Tiệm bánh & Tráng miệng',
  'Ẩm thực cao cấp',
  'Khác',
];
const DIET_OPTIONS = [
  'Không hạn chế',
  'Ăn chay',
  'Thuần chay',
  'Ăn cá (không thịt)',
  'Không gluten',
  'Không sữa',
  'Halal',
  'Khác',
];
const ACTIVITY_OPTIONS = [
  'Thiên nhiên & Khám phá',
  'Biển & Thể thao nước',
  'Văn hóa & Di sản',
  'Chụp ảnh & Check-in',
  'Cà phê chill',
  'Ẩm thực & Chợ đêm',
  'Nghỉ dưỡng & Spa',
  'Mua sắm & Làng nghề',
  'Nhạc sống & Về đêm',
  'Khác',
];

const STEP_BACK_TITLES: Record<number, string> = {
  2: 'Thông tin cơ bản',
  3: 'Phong cách trợ lý',
  4: 'Kế hoạch sắp tới',
  5: 'Thói quen du lịch',
  6: 'Sở thích ẩm thực',
  7: 'Hoạt động & Ghi chú',
};

export default function OnboardingModal({
  isOpen,
  onClose,
  initialFullName,
  onProfileSynced,
  onStartTripFromOnboarding,
}: OnboardingModalProps) {
  const [mounted, setMounted] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [city, setCity] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [step, setStep] = useState(1);
  const [savingFinish, setSavingFinish] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [step]);

  const [personality, setPersonality] = useState<AssistantPersonality>('binh_thuong');
  const [hasPlan, setHasPlan] = useState<boolean | null>(null);
  const [tripDetails, setTripDetails] = useState('');
  const [showWhoModal, setShowWhoModal] = useState(false);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [infants, setInfants] = useState(0);
  const [pets, setPets] = useState(0);
  const [hasSelectedWho, setHasSelectedWho] = useState(false);
  const [showWhenModal, setShowWhenModal] = useState(false);
  const [whenTab, setWhenTab] = useState<'dates' | 'flex'>('dates');
  const [rangeStart, setRangeStart] = useState<Date | null>(null);
  const [rangeEnd, setRangeEnd] = useState<Date | null>(null);
  const [flexibleDays, setFlexibleDays] = useState(3);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [hasSelectedWhen, setHasSelectedWhen] = useState(false);
  const [showWhereModal, setShowWhereModal] = useState(false);
  const [whereTarget, setWhereTarget] = useState('');
  const [byCar, setByCar] = useState(false);
  const [companions, setCompanions] = useState<string[]>([]);
  const [budget, setBudget] = useState<string>('');
  const [splurges, setSplurges] = useState<string[]>([]);
  const [otherSplurge, setOtherSplurge] = useState('');
  const [restaurants, setRestaurants] = useState<string[]>([]);
  const [otherRestaurant, setOtherRestaurant] = useState('');
  const [diets, setDiets] = useState<string[]>([]);
  const [otherDiet, setOtherDiet] = useState('');
  const [activities, setActivities] = useState<string[]>([]);
  const [otherActivity, setOtherActivity] = useState('');
  const [finalNotes, setFinalNotes] = useState('');

  const buildCurrentProfile = (isCompleted: boolean): OnboardingProfile => ({
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    city: city.trim(),
    personality,
    hasPlan,
    tripDetails: tripDetails.trim(),
    whereTarget: whereTarget.trim(),
    byCar,
    flexibleDays,
    selectedMonth,
    adults,
    children,
    infants,
    pets,
    companions,
    budget,
    splurges,
    otherSplurge: otherSplurge.trim(),
    restaurants,
    otherRestaurant: otherRestaurant.trim(),
    diets,
    otherDiet: otherDiet.trim(),
    activities,
    otherActivity: otherActivity.trim(),
    finalNotes: finalNotes.trim(),
    ...(isCompleted
      ? { completedAt: new Date().toISOString() }
      : { skippedAt: new Date().toISOString() }),
  });

  const handleSkip = () => {
    const hasAnyInput = Boolean(
      firstName.trim() || lastName.trim() || city.trim() || companions.length || budget || restaurants.length || activities.length,
    );
    if (hasAnyInput) {
      saveOnboardingProfile(buildCurrentProfile(false), true);
    } else {
      markOnboardingCompleted();
    }
    onClose();
  };

  const persistAndSyncProfile = async (): Promise<OnboardingProfile> => {
    const profile = buildCurrentProfile(true);
    saveOnboardingProfile(profile, true);

    const fullName = [profile.lastName, profile.firstName].filter(Boolean).join(' ').trim();
    if (fullName && getAccessToken()) {
      try {
        const updatedUser = await updateProfile({ full_name: fullName });
        onProfileSynced?.(updatedUser);
        window.dispatchEvent(new Event('auth-change'));
      } catch {
        // Local onboarding profile remains saved even if profile name update fails offline.
      }
    }
    return profile;
  };

  const handleFinish = async () => {
    if (savingFinish) return;
    setSavingFinish(true);
    try {
      await persistAndSyncProfile();
    } finally {
      setSavingFinish(false);
      onClose();
    }
  };

  const handleCreateTripDirectly = async () => {
    if (savingFinish) return;
    setSavingFinish(true);
    try {
      const profile = await persistAndSyncProfile();
      const derived = deriveOnboardingDefaults(profile);
      onClose();
      if (derived.starterPrompt) {
        onStartTripFromOnboarding?.(derived.starterPrompt);
      }
    } finally {
      setSavingFinish(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      setStep(1);
      document.body.style.overflow = 'hidden';

      const parsed = readOnboardingProfile();
      if (parsed) {
        if (parsed.firstName) setFirstName(parsed.firstName);
        if (parsed.lastName) setLastName(parsed.lastName);
        if (parsed.city) setCity(parsed.city);
        if (parsed.personality === 'binh_thuong' || parsed.personality === 'trung_lap') {
          setPersonality(parsed.personality);
        }
        if (parsed.hasPlan !== undefined) setHasPlan(parsed.hasPlan);
        if (parsed.tripDetails) setTripDetails(parsed.tripDetails);
        if (parsed.whereTarget) setWhereTarget(parsed.whereTarget);
        if (typeof parsed.byCar === 'boolean') setByCar(parsed.byCar);
        if (typeof parsed.flexibleDays === 'number') setFlexibleDays(parsed.flexibleDays);
        if (parsed.selectedMonth) setSelectedMonth(parsed.selectedMonth);
        if (Array.isArray(parsed.companions)) setCompanions(parsed.companions);
        if (parsed.budget) setBudget(parsed.budget);
        if (Array.isArray(parsed.splurges)) setSplurges(parsed.splurges);
        if (parsed.otherSplurge) setOtherSplurge(parsed.otherSplurge);
        if (Array.isArray(parsed.restaurants)) setRestaurants(parsed.restaurants);
        if (parsed.otherRestaurant) setOtherRestaurant(parsed.otherRestaurant);
        if (Array.isArray(parsed.diets)) setDiets(parsed.diets);
        if (parsed.otherDiet) setOtherDiet(parsed.otherDiet);
        if (Array.isArray(parsed.activities)) setActivities(parsed.activities);
        if (parsed.otherActivity) setOtherActivity(parsed.otherActivity);
        if (parsed.finalNotes) setFinalNotes(parsed.finalNotes);
      } else if (initialFullName?.trim()) {
        const parts = initialFullName.trim().split(/\s+/);
        setFirstName(parts[parts.length - 1] || '');
        setLastName(parts.length > 1 ? parts.slice(0, -1).join(' ') : '');
      }
    } else {
      const timer = setTimeout(() => setMounted(false), 300);
      document.body.style.overflow = 'auto';
      return () => clearTimeout(timer);
    }
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [isOpen, initialFullName]);

  if (!mounted) return null;

  const searchTerm = removeAccents(city.trim());
  const filteredLocations = searchTerm.length > 0
    ? HOME_CITY_OPTIONS.filter(
        (loc) => removeAccents(loc.name).includes(searchTerm) || removeAccents(loc.region).includes(searchTerm),
      )
    : HOME_CITY_OPTIONS;

  const currentShowcase = LANDMARK_SHOWCASE_BY_STEP[step] ?? LANDMARK_SHOWCASE_BY_STEP[1];

  const isStep1Valid = firstName.trim().length > 0 && city.trim().length > 0;
  const currentDerived = deriveOnboardingDefaults(buildCurrentProfile(false));
  const progressPercent = `${Math.round((step / 7) * 100)}%`;

  const renderHighlightedText = (text: string, highlight: string) => {
    const cleanHighlight = removeAccents(highlight.trim());
    if (!cleanHighlight) return text;
    const cleanText = removeAccents(text);
    const index = cleanText.indexOf(cleanHighlight);
    if (index === -1) return text;
    return (
      <>
        {text.substring(0, index)}
        <span className="font-bold text-black">{text.substring(index, index + highlight.trim().length)}</span>
        {text.substring(index + highlight.trim().length)}
      </>
    );
  };

  const handleTripDetailsChange = (value: string) => {
    setTripDetails(value);
    if (!value.trim()) return;
    const intent = extractTripIntentFromPrompt(value);
    if (intent.hasExplicitDestination && intent.destination) {
      setWhereTarget(intent.destination);
    }
    if (intent.hasExplicitWhen) {
      setFlexibleDays(intent.days);
      setHasSelectedWhen(true);
    }
    if (intent.hasExplicitGuests) {
      setAdults(intent.guests.adults);
      setChildren(intent.guests.children);
      setInfants(intent.guests.infants);
      setPets(intent.guests.pets);
      setHasSelectedWho(true);
    }
  };

  const renderStepFooter = (currentStep: number, canProceed = true, nextAction?: () => void) => (
    <div className="mt-10 pt-2">
      <div className="mb-5 h-1.5 w-full rounded-full bg-neutral-200/80 overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-800 transition-all duration-500 ease-out"
          style={{ width: progressPercent }}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        {currentStep > 1 ? (
          <button
            type="button"
            onClick={() => setStep(currentStep - 1)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-neutral-600 hover:bg-black/5 hover:text-black transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} />
            <span>{STEP_BACK_TITLES[currentStep] || 'Quay lại'}</span>
          </button>
        ) : (
          <span className="text-[12.5px] font-semibold text-neutral-500">Hồ sơ cá nhân hóa</span>
        )}
        <button
          type="button"
          onClick={nextAction ?? (() => setStep(currentStep + 1))}
          disabled={!canProceed}
          className={`min-h-11 rounded-full px-8 py-2.5 text-[14px] font-semibold text-white transition-all cursor-pointer active:scale-[0.98] ${
            canProceed ? 'bg-black hover:bg-neutral-800 shadow-xs' : 'bg-neutral-300 cursor-not-allowed'
          }`}
        >
          Tiếp tục
        </button>
      </div>
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex bg-[#FAF8F5] animate-fadeIn h-screen w-screen overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Thiết lập hồ sơ du lịch GreenTrip"
    >
      {/* Left Column (Content) */}
      <div className="relative flex w-full lg:w-1/2 flex-col h-full bg-[#FAF8F5]">
        {/* Top Header */}
        <div className="absolute top-5 left-6 right-6 z-20 flex items-center justify-between">
          <button
            type="button"
            onClick={handleSkip}
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/5 transition-colors text-black cursor-pointer"
            aria-label="Đóng"
            title="Đóng"
          >
            <X size={20} strokeWidth={2} />
          </button>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-black/[0.04] px-3 py-1 text-[12px] font-semibold text-neutral-600 tabular-nums">
              Bước {step} / 7
            </span>
            <button
              type="button"
              onClick={handleSkip}
              className="text-[13px] font-semibold text-neutral-600 hover:text-black px-3.5 py-1.5 rounded-full hover:bg-black/5 transition-all cursor-pointer"
            >
              Bỏ qua
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div
          ref={scrollRef}
          className="flex-1 flex flex-col px-6 sm:px-10 lg:px-14 w-full max-w-2xl mx-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] overflow-y-auto pt-[96px] sm:pt-[116px] pb-20"
        >
          <div className="max-w-[490px] w-full mx-auto">
            {/* Brand Emblem */}
            <div className="mb-6 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-800 shadow-xs">
              <Leaf size={18} strokeWidth={2.4} className="text-white" aria-hidden="true" />
            </div>

            {step === 1 && (
              <div className="animate-fadeIn space-y-6">
                <div>
                  <h2 className="font-heading text-[26px] sm:text-3xl font-extrabold tracking-tight text-neutral-950 mb-3 leading-tight">
                    Chào mừng bạn đến với GreenTrip.
                  </h2>
                  <p className="text-[14px] leading-[1.6] text-neutral-600">
                    Chia sẻ vài thông tin ngắn để GreenTrip gợi ý lịch trình Đà Nẵng – Huế, phương tiện xanh và món ăn đúng gu của bạn.
                  </p>
                </div>

                <div>
                  <p id="onboarding-name-heading" className="mb-2.5 block text-[13px] font-bold text-neutral-950">
                    Tên hiển thị của bạn
                  </p>
                  <div className="flex gap-3" role="group" aria-labelledby="onboarding-name-heading">
                    <div className="flex-1">
                      <label htmlFor="onboarding-last-name" className="sr-only">Họ</label>
                      <input
                        id="onboarding-last-name"
                        type="text"
                        placeholder="Họ (không bắt buộc)"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="w-full rounded-full border border-neutral-200 bg-white px-5 py-3 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all"
                      />
                    </div>
                    <div className="flex-1">
                      <label htmlFor="onboarding-first-name" className="sr-only">Tên</label>
                      <input
                        id="onboarding-first-name"
                        type="text"
                        placeholder="Tên của bạn *"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="w-full rounded-full border border-neutral-200 bg-white px-5 py-3 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all"
                      />
                    </div>
                  </div>
                </div>

                <div className="relative">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <label htmlFor="onboarding-city" className="block text-[13px] font-bold text-neutral-950">
                      Bạn sống ở đâu? *
                    </label>
                    <span className="text-[11.5px] text-neutral-500">Giúp gợi ý điểm xuất phát &amp; di chuyển</span>
                  </div>
                  <div className="relative">
                    <MapPin size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-700" aria-hidden="true" />
                    <input
                      id="onboarding-city"
                      type="text"
                      placeholder="Nhập hoặc chọn thành phố (VD: Hà Nội, TP.HCM, Đà Nẵng…)"
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        setShowSuggestions(true);
                      }}
                      onFocus={() => setShowSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                      className="w-full rounded-full border border-neutral-200 bg-white pl-10 pr-11 py-3 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all"
                    />
                    {city && (
                      <button
                        type="button"
                        onClick={() => { setCity(''); setShowSuggestions(true); }}
                        aria-label="Xóa thành phố"
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-600 transition-colors cursor-pointer"
                      >
                        <X size={12} strokeWidth={2.5} />
                      </button>
                    )}
                  </div>

                  {showSuggestions && (filteredLocations.length > 0 || city.trim()) && (
                    <div className="absolute left-0 right-0 top-[76px] rounded-2xl border border-neutral-200/90 bg-white shadow-xl py-1.5 z-30 max-h-[264px] overflow-y-auto auto-hide-scrollbar">
                      {city.trim() && !HOME_CITY_OPTIONS.some((loc) => removeAccents(loc.name) === searchTerm) && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { setCity(city.trim()); setShowSuggestions(false); }}
                          className="w-full px-4 py-2.5 hover:bg-neutral-50 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center shrink-0">
                              <MapPin size={15} className="text-emerald-800" />
                            </div>
                            <span className="text-[13.5px] text-neutral-900 truncate">
                              Sử dụng “<strong className="font-semibold">{city.trim()}</strong>”
                            </span>
                          </div>
                          <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                            Tự nhập
                          </span>
                        </button>
                      )}

                      {filteredLocations.map((loc) => (
                        <button
                          key={loc.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { setCity(loc.name); setShowSuggestions(false); }}
                          className="w-full px-4 py-2 hover:bg-neutral-50 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center shrink-0">
                              <MapPin size={15} className="text-neutral-600" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13.5px] text-neutral-900 truncate">
                                {renderHighlightedText(loc.name, city)}
                              </div>
                              <div className="text-[11.5px] text-neutral-500 truncate">{loc.region}</div>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[10.5px] font-medium text-neutral-600">
                            {loc.tag}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quick Home City Suggestions across regions */}
                  <div className="flex gap-1.5 mt-3 flex-wrap">
                    {QUICK_HOME_CITIES.map((c) => {
                      const active = city.trim().toLowerCase() === c.toLowerCase();
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => { setCity(c); setShowSuggestions(false); }}
                          className={`text-[12px] px-3 py-1 rounded-full border transition-all cursor-pointer ${
                            active
                              ? 'border-emerald-800 bg-emerald-800 text-white font-semibold shadow-xs'
                              : 'border-neutral-200 text-neutral-700 hover:border-neutral-400 bg-white'
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {renderStepFooter(1, isStep1Valid)}
              </div>
            )}

            {step === 2 && (
              <div className="animate-fadeIn">
                <h2 className="font-heading text-[26px] sm:text-3xl font-extrabold tracking-tight text-neutral-950 mb-3 leading-tight">
                  Bạn muốn trợ lý GreenTrip AI giao tiếp theo phong cách nào?
                </h2>
                <p className="text-[14px] text-neutral-600 mb-6">
                  Tùy chọn này sẽ được dùng để điều chỉnh cách trò chuyện và gợi ý lịch trình cho bạn.
                </p>

                <div className="space-y-3">
                  {PERSONALITY_OPTIONS.map((option) => {
                    const active = personality === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setPersonality(option.id)}
                        className={`w-full text-left rounded-2xl px-5 py-4 border transition-all cursor-pointer bg-white ${
                          active
                            ? 'border-emerald-800 ring-1 ring-emerald-800 shadow-xs'
                            : 'border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-bold text-neutral-950 text-[14.5px]">{option.title}</span>
                          {active && (
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-800 text-white">
                              <Check size={12} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <div className="text-[13px] text-neutral-600 leading-relaxed">{option.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {renderStepFooter(2, true)}
              </div>
            )}

            {step === 3 && (
              <div className="animate-fadeIn">
                <h2 className="font-heading text-[26px] sm:text-3xl font-extrabold tracking-tight text-neutral-950 mb-3 leading-tight">
                  Bạn đã có dự định cho chuyến đi sắp tới chưa?
                </h2>
                <p className="text-[14px] text-neutral-600 mb-6">
                  Nếu đã có ý tưởng, bạn có thể nhập nhanh để tạo lịch trình ngay sau khi hoàn tất.
                </p>

                <div className="flex flex-wrap gap-2.5 mb-6">
                  <button
                    type="button"
                    onClick={() => setHasPlan(true)}
                    className={`px-5 py-2.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
                      hasPlan === true
                        ? 'bg-emerald-800 text-white shadow-xs'
                        : 'border border-neutral-200 bg-white text-neutral-900 hover:border-neutral-400'
                    }`}
                  >
                    Đã có dự định
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasPlan(false)}
                    className={`px-5 py-2.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
                      hasPlan === false
                        ? 'bg-emerald-800 text-white shadow-xs'
                        : 'border border-neutral-200 bg-white text-neutral-900 hover:border-neutral-400'
                    }`}
                  >
                    Chưa, tôi đang tìm cảm hứng
                  </button>
                </div>

                {hasPlan === true && (
                  <div className="animate-fadeIn space-y-4">
                    <div className="relative">
                      <label htmlFor="onboarding-trip-details" className="sr-only">
                        Chi tiết chuyến đi dự kiến
                      </label>
                      <textarea
                        id="onboarding-trip-details"
                        placeholder="Ví dụ: Đi Đà Nẵng – Huế 4 ngày cho 2 người, thích quán cà phê yên tĩnh và hải sản"
                        value={tripDetails}
                        maxLength={2000}
                        onChange={(e) => handleTripDetailsChange(e.target.value)}
                        className="w-full rounded-2xl border border-neutral-200 bg-white p-4 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all resize-none h-28"
                      />
                      <span className="pointer-events-none absolute bottom-3 right-4 text-[11px] text-neutral-400">
                        {tripDetails.length} / 2000
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => setShowWhereModal(true)}
                        className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-neutral-200 hover:border-neutral-300 transition-colors bg-white cursor-pointer"
                      >
                        <span className="text-[13.5px] font-bold text-neutral-950">Ở đâu</span>
                        <span className="text-[13px] text-neutral-600">{whereTarget || 'Đà Nẵng / Huế'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowWhenModal(true)}
                        className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-neutral-200 hover:border-neutral-300 transition-colors bg-white cursor-pointer"
                      >
                        <span className="text-[13.5px] font-bold text-neutral-950">Khi</span>
                        <span className="text-[13px] text-neutral-600">
                          {rangeStart && rangeEnd
                            ? `${rangeStart.getDate()}/${rangeStart.getMonth() + 1} – ${rangeEnd.getDate()}/${rangeEnd.getMonth() + 1} (${flexibleDays} ngày)`
                            : hasSelectedWhen
                              ? `${flexibleDays} ngày${selectedMonth ? ` · ${selectedMonth}` : ''}`
                              : 'Linh hoạt'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowWhoModal(true)}
                        className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-neutral-200 hover:border-neutral-300 transition-colors bg-white cursor-pointer"
                      >
                        <span className="text-[13.5px] font-bold text-neutral-950">Ai</span>
                        <span className="text-[13px] text-neutral-600">
                          {hasSelectedWho ? `${adults + children + infants + pets} du khách` : `${adults} người`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {renderStepFooter(3, true, () => {
                  if (hasPlan === null) setHasPlan(false);
                  setStep(4);
                })}
              </div>
            )}

            {step === 4 && (
              <div className="animate-fadeIn">
                <h2 className="font-heading text-[26px] sm:text-3xl font-extrabold tracking-tight text-neutral-950 mb-3 leading-tight">
                  Thói quen &amp; mức chi tiêu khi du lịch của bạn
                </h2>
                <p className="text-[14px] leading-[1.6] text-neutral-600 mb-7">
                  Thông tin này sẽ tự động đồng bộ sang form tạo chuyến đi để bạn không phải chọn lại nhiều lần.
                </p>

                <div className="space-y-6">
                  <div>
                    <label className="mb-2.5 block text-[13.5px] font-bold text-neutral-950">
                      Bạn thường đi cùng ai?
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {COMPANION_OPTIONS.map((comp) => {
                        const isSelected = companions.includes(comp);
                        return (
                          <button
                            key={comp}
                            type="button"
                            onClick={() =>
                              setCompanions((prev) =>
                                isSelected ? prev.filter((c) => c !== comp) : [...prev, comp],
                              )
                            }
                            className={`px-4 py-2 rounded-full text-[13px] transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-800 border border-emerald-800 font-semibold text-white shadow-xs'
                                : 'bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-400'
                            }`}
                          >
                            {comp}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2.5 block text-[13.5px] font-bold text-neutral-950">
                      Mức ngân sách bạn thường chọn
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {BUDGET_OPTIONS.map((b) => {
                        const active = budget === b;
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setBudget(active ? '' : b)}
                            className={`px-4 py-2 rounded-full text-[13px] transition-all cursor-pointer ${
                              active
                                ? 'bg-emerald-800 border border-emerald-800 font-semibold text-white shadow-xs'
                                : 'bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-400'
                            }`}
                          >
                            {b}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2.5 block text-[13.5px] font-bold text-neutral-950">
                      Bạn ưu tiên chi tiêu vào hạng mục nào nhất?
                    </label>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {SPLURGE_OPTIONS.map((s) => {
                        const isSelected = splurges.includes(s);
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() =>
                              setSplurges((prev) =>
                                isSelected ? prev.filter((i) => i !== s) : [...prev, s],
                              )
                            }
                            className={`px-4 py-2 rounded-full text-[13px] transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-800 border border-emerald-800 font-semibold text-white shadow-xs'
                                : 'bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-400'
                            }`}
                          >
                            {s}
                          </button>
                        );
                      })}
                    </div>
                    {splurges.includes('Khác') && (
                      <>
                        <label htmlFor="onboarding-other-splurge" className="sr-only">
                          Chi tiết trải nghiệm chi tiêu khác
                        </label>
                        <input
                          id="onboarding-other-splurge"
                          type="text"
                          placeholder="Ví dụ: Vé tham quan, chụp ảnh, quà đặc sản…"
                          value={otherSplurge}
                          onChange={(e) => setOtherSplurge(e.target.value)}
                          className="w-full rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all"
                        />
                      </>
                    )}
                  </div>
                </div>

                {renderStepFooter(4, true)}
              </div>
            )}

            {step === 5 && (
              <div className="animate-fadeIn">
                <h2 className="font-heading text-[26px] sm:text-3xl font-extrabold tracking-tight text-neutral-950 mb-3 leading-tight">
                  Gu ẩm thực &amp; lưu ý ăn uống của bạn
                </h2>
                <p className="text-[14px] text-neutral-600 mb-6">
                  Giúp hệ thống lọc đúng quán ngon bản địa và né món không phù hợp.
                </p>

                <div className="space-y-6">
                  <div>
                    <label className="mb-3 block text-[13.5px] font-bold text-neutral-950">
                      Bạn thích kiểu quán ăn nào?
                    </label>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {RESTAURANT_OPTIONS.map((r) => {
                        const isSelected = restaurants.includes(r);
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              setRestaurants((prev) =>
                                isSelected ? prev.filter((i) => i !== r) : [...prev, r],
                              )
                            }
                            className={`px-4 py-2 rounded-full text-[13px] transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-800 border border-emerald-800 font-semibold text-white shadow-xs'
                                : 'bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-400'
                            }`}
                          >
                            {r}
                          </button>
                        );
                      })}
                    </div>
                    {restaurants.includes('Khác') && (
                      <>
                        <label htmlFor="onboarding-other-restaurant" className="sr-only">
                          Chi tiết loại nhà hàng khác
                        </label>
                        <input
                          id="onboarding-other-restaurant"
                          type="text"
                          placeholder="Ví dụ: Quán view sông Hàn, món Huế truyền thống…"
                          value={otherRestaurant}
                          onChange={(e) => setOtherRestaurant(e.target.value)}
                          className="w-full rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all"
                        />
                      </>
                    )}
                  </div>

                  <div>
                    <label className="mb-3 block text-[13.5px] font-bold text-neutral-950">
                      Chế độ ăn đặc biệt (nếu có)
                    </label>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {DIET_OPTIONS.map((d) => {
                        const isSelected = diets.includes(d);
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() =>
                              setDiets((prev) => {
                                if (d === 'Không hạn chế') return isSelected ? [] : ['Không hạn chế'];
                                const next = prev.filter((i) => i !== 'Không hạn chế');
                                return isSelected ? next.filter((i) => i !== d) : [...next, d];
                              })
                            }
                            className={`px-4 py-2 rounded-full text-[13px] transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-800 border border-emerald-800 font-semibold text-white shadow-xs'
                                : 'bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-400'
                            }`}
                          >
                            {d}
                          </button>
                        );
                      })}
                    </div>
                    {diets.includes('Khác') && (
                      <>
                        <label htmlFor="onboarding-other-diet" className="sr-only">
                          Chi tiết hạn chế ăn uống khác
                        </label>
                        <input
                          id="onboarding-other-diet"
                          type="text"
                          placeholder="Ví dụ: Dị ứng hải sản có vỏ, ít cay…"
                          value={otherDiet}
                          onChange={(e) => setOtherDiet(e.target.value)}
                          className="w-full rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all"
                        />
                      </>
                    )}
                  </div>
                </div>

                {renderStepFooter(5, true)}
              </div>
            )}

            {step === 6 && (
              <div className="animate-fadeIn">
                <h2 className="font-heading text-[26px] sm:text-3xl font-extrabold tracking-tight text-neutral-950 mb-3 leading-tight">
                  Hoạt động &amp; trải nghiệm bạn yêu thích
                </h2>
                <p className="text-[14px] text-neutral-600 mb-6">
                  Chọn tối đa 5 nhóm hoạt động để hệ thống ưu tiên trong mục Dành cho bạn.
                </p>

                <div className="space-y-6">
                  <div>
                    <InterestChipsSelector
                      label="Bạn thích trải nghiệm gì nhất?"
                      options={ACTIVITY_OPTIONS}
                      selected={activities}
                      maxSelect={5}
                      onChange={setActivities}
                    />
                    {activities.includes('Khác') && (
                      <>
                        <label htmlFor="onboarding-other-activity" className="sr-only">
                          Chi tiết hoạt động khác
                        </label>
                        <input
                          id="onboarding-other-activity"
                          type="text"
                          placeholder="Ví dụ: Chèo SUP, ngắm bình minh, làng gốm…"
                          value={otherActivity}
                          onChange={(e) => setOtherActivity(e.target.value)}
                          className="mt-2 w-full rounded-full border border-neutral-300 bg-white px-5 py-2.5 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all"
                        />
                      </>
                    )}
                  </div>

                  <div>
                    <label htmlFor="onboarding-final-notes" className="mb-2.5 block text-[13.5px] font-bold text-neutral-950 leading-[1.6]">
                      Ghi chú thêm cho trợ lý du lịch của bạn (không bắt buộc)
                    </label>
                    <textarea
                      id="onboarding-final-notes"
                      placeholder="Ví dụ: Thích đi nhịp thong thả, ưu tiên phương tiện xanh, tránh chỗ quá đông đúc…"
                      value={finalNotes}
                      onChange={(e) => setFinalNotes(e.target.value)}
                      className="w-full rounded-2xl border border-neutral-200 bg-white p-4 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-800 transition-all resize-none h-24"
                    />
                  </div>
                </div>

                {renderStepFooter(6, true)}
              </div>
            )}

            {step === 7 && (
              <div className="animate-fadeIn">
                <h2 className="font-heading text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-950 mb-3 leading-tight">
                  Chào {firstName.trim() || 'bạn'}, hồ sơ đã sẵn sàng.
                </h2>

                <p className="text-[14px] leading-[1.6] text-neutral-600 mb-6">
                  Các tùy chọn dưới đây sẽ tự động đồng bộ vào Tạo chuyến đi, Dành cho bạn và Trợ lý AI.
                </p>

                {/* Live Profile Sync Summary Card */}
                <div className="mb-7 rounded-2xl border border-neutral-200/90 bg-white p-4 sm:p-5 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
                    <div>
                      <p className="text-sm font-bold text-neutral-950">
                        {currentDerived.fullName || firstName.trim() || 'Du khách GreenTrip'}
                      </p>
                      <p className="text-xs text-neutral-500">
                        Xuất phát từ: <strong className="font-semibold text-neutral-800">{currentDerived.city || 'Chưa chọn'}</strong>
                      </p>
                    </div>
                    <span className="rounded-full bg-neutral-100 px-3 py-1 text-[11.5px] font-semibold text-neutral-700">
                      {currentDerived.personalityLabel}
                    </span>
                  </div>

                  {currentDerived.interests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {currentDerived.interests.map((id) => (
                        <span
                          key={id}
                          className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-800 ring-1 ring-emerald-200"
                        >
                          {getPreferenceLabel(id)}
                        </span>
                      ))}
                    </div>
                  )}

                  {(budget || currentDerived.preferenceText) && (
                    <div className="text-[12.5px] text-neutral-600 space-y-1">
                      {budget && (
                        <p>Ngân sách ưu tiên: <strong className="text-neutral-900">{budget}</strong></p>
                      )}
                      {currentDerived.preferenceText && (
                        <p className="line-clamp-2">Lưu ý riêng: {currentDerived.preferenceText}</p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={savingFinish}
                    onClick={() => void handleFinish()}
                    className="rounded-full px-7 py-3 text-[14px] font-bold text-white transition-all bg-black hover:bg-neutral-800 cursor-pointer shadow-sm active:scale-[0.98] disabled:opacity-60"
                  >
                    {savingFinish ? 'Đang lưu hồ sơ…' : 'Bắt đầu khám phá'}
                  </button>

                  {currentDerived.starterPrompt && onStartTripFromOnboarding && (
                    <button
                      type="button"
                      disabled={savingFinish}
                      onClick={() => void handleCreateTripDirectly()}
                      className="rounded-full px-6 py-3 text-[14px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 ring-1 ring-emerald-200 transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
                    >
                      Tạo chuyến đi ngay
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Column (Famous Da Nang & Hue Landmark Photos) */}
      <div className="hidden lg:flex flex-1 relative h-full overflow-hidden select-none bg-[#FAF8F5]">
        <img
          key={currentShowcase.src}
          src={currentShowcase.src}
          alt={`${currentShowcase.name} — ${currentShowcase.place}`}
          className="h-full w-full object-cover object-center transition-opacity duration-500 animate-fadeIn"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-28 lg:w-36 bg-gradient-to-r from-[#FAF8F5] via-[#FAF8F5]/65 to-transparent z-10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/45 via-black/15 to-transparent z-10"
        />
        <div className="absolute bottom-6 right-6 z-20 inline-flex items-center gap-2 rounded-full bg-black/45 px-4 py-2 text-xs font-medium text-white backdrop-blur-md ring-1 ring-white/20">
          <MapPin size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
          <span>{currentShowcase.name}</span>
          <span className="text-white/65">·</span>
          <span className="text-white/85">{currentShowcase.place}</span>
        </div>
      </div>

      {/* WHO MODAL POPUP */}
      {showWhoModal && (
        <div className="absolute inset-0 z-[110] flex items-center justify-center bg-neutral-950/40 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-[400px] bg-white rounded-[28px] p-6 ring-1 ring-black/[0.06] shadow-[0_24px_64px_rgba(0,0,0,0.22)] mx-4">
            <div className="flex justify-between items-start mb-6">
              <button type="button" onClick={() => setShowWhoModal(false)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer"><X size={18} /></button>
              <div className="text-center">
                <div className="font-bold text-black text-[16px]">Ai</div>
                <div className="text-gray-400 text-[12px] font-light">{adults + children + infants + pets} du khách</div>
              </div>
              <div className="w-8 h-8" />
            </div>

            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Người lớn</div>
                  <div className="text-[12px] text-gray-400 font-light">Từ 13 tuổi trở lên</div>
                </div>
                <div className="flex items-center gap-4">
                  <button type="button" onClick={() => { setAdults(Math.max(1, adults - 1)); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Minus size={14} /></button>
                  <span className="w-4 text-center text-[14px] font-bold">{adults}</span>
                  <button type="button" onClick={() => { setAdults(adults + 1); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Plus size={14} /></button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Trẻ em</div>
                  <div className="text-[12px] text-gray-400 font-light">Độ tuổi 2–12</div>
                </div>
                <div className="flex items-center gap-4">
                  <button type="button" onClick={() => { setChildren(Math.max(0, children - 1)); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Minus size={14} /></button>
                  <span className="w-4 text-center text-[14px] font-bold">{children}</span>
                  <button type="button" onClick={() => { setChildren(children + 1); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Plus size={14} /></button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Trẻ nhỏ</div>
                  <div className="text-[12px] text-gray-400 font-light">Dưới 2 tuổi</div>
                </div>
                <div className="flex items-center gap-4">
                  <button type="button" onClick={() => { setInfants(Math.max(0, infants - 1)); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Minus size={14} /></button>
                  <span className="w-4 text-center text-[14px] font-bold">{infants}</span>
                  <button type="button" onClick={() => { setInfants(infants + 1); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Plus size={14} /></button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Thú cưng</div>
                  <div className="text-[12px] text-gray-400 font-light">Mang theo thú cưng</div>
                </div>
                <div className="flex items-center gap-4">
                  <button type="button" onClick={() => { setPets(Math.max(0, pets - 1)); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Minus size={14} /></button>
                  <span className="w-4 text-center text-[14px] font-bold">{pets}</span>
                  <button type="button" onClick={() => { setPets(pets + 1); setHasSelectedWho(true); }} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Plus size={14} /></button>
                </div>
              </div>
            </div>

            <div className="mt-8 flex justify-end">
              <button type="button" onClick={() => { setHasSelectedWho(true); setShowWhoModal(false); }} className="w-32 bg-black text-white font-bold text-[14px] py-3 rounded-full hover:bg-gray-900 transition-colors cursor-pointer">Cập nhật</button>
            </div>
          </div>
        </div>
      )}

      {/* WHEN MODAL POPUP */}
      {showWhenModal && (
        <div className="absolute inset-0 z-[110] flex items-center justify-center bg-neutral-950/40 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-[620px] bg-white rounded-[28px] p-6 ring-1 ring-black/[0.06] shadow-[0_24px_64px_rgba(0,0,0,0.22)] mx-4">
            <div className="flex justify-between items-center mb-6">
              <button type="button" onClick={() => setShowWhenModal(false)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer"><X size={18} /></button>
              <div className="text-[16px] font-bold text-black">Khi</div>
              <div className="w-8 h-8" />
            </div>

            <div className="flex justify-center mb-6">
              <div className="bg-gray-100 p-1 rounded-full flex gap-1">
                <button type="button" onClick={() => setWhenTab('dates')} className={`px-4 py-1.5 rounded-full text-[13px] font-bold transition-all cursor-pointer ${whenTab === 'dates' ? 'bg-white shadow-sm' : 'text-gray-500 hover:text-black'}`}>Ngày tháng</button>
                <button type="button" onClick={() => setWhenTab('flex')} className={`px-4 py-1.5 rounded-full text-[13px] font-bold transition-all cursor-pointer ${whenTab === 'flex' ? 'bg-white shadow-sm' : 'text-gray-500 hover:text-black'}`}>Linh hoạt</button>
              </div>
            </div>

            {whenTab === 'dates' ? (
              <DateRangeCalendar
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
                onSelectRange={(s, e) => {
                  setRangeStart(s);
                  setRangeEnd(e);
                  if (s && e) {
                    const diffDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
                    setFlexibleDays(Math.min(14, Math.max(1, diffDays)));
                    setHasSelectedWhen(true);
                  }
                }}
                onClear={() => {
                  setRangeStart(null);
                  setRangeEnd(null);
                }}
                onApply={() => {
                  setHasSelectedWhen(true);
                  setShowWhenModal(false);
                }}
                applyLabel="Cập nhật"
              />
            ) : (
              <div className="px-4">
                <div className="text-center mb-8">
                  <div className="text-[14px] font-bold text-black mb-4">Bao nhiêu ngày?</div>
                  <div className="flex items-center justify-center gap-6">
                    <button type="button" onClick={() => { setFlexibleDays(Math.max(1, flexibleDays - 1)); setHasSelectedWhen(true); }} className="w-10 h-10 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Minus size={16} /></button>
                    <div className="w-12 text-center text-[18px] font-bold px-4 py-1 border border-gray-200 rounded-2xl">{flexibleDays}</div>
                    <button type="button" onClick={() => { setFlexibleDays(Math.min(14, flexibleDays + 1)); setHasSelectedWhen(true); }} className="w-10 h-10 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"><Plus size={16} /></button>
                  </div>
                </div>

                <div className="text-center">
                  <div className="text-[14px] font-bold text-black mb-4">Thời điểm dự kiến</div>
                  <div className="flex gap-3 overflow-x-auto pb-4 scrollbar-none justify-center px-2">
                    {[0, 1, 2, 3].map((offset) => {
                      const d = new Date();
                      d.setDate(1);
                      d.setMonth(d.getMonth() + offset);
                      const mText = `Tháng ${d.getMonth() + 1}`;
                      const isSelected = selectedMonth === mText;
                      return (
                        <button
                          key={offset}
                          type="button"
                          onClick={() => {
                            setSelectedMonth(mText);
                            setHasSelectedWhen(true);
                          }}
                          className={`shrink-0 w-24 h-24 border rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-black bg-gray-50 ring-1 ring-black shadow-xs'
                              : 'border-gray-200 hover:border-black bg-white'
                          }`}
                        >
                          <Calendar size={20} className={`mb-2 ${isSelected ? 'text-black' : 'text-gray-400'}`} />
                          <span className="text-[13px] font-bold text-black">{mText}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-8 flex justify-end">
                  <button type="button" onClick={() => { setHasSelectedWhen(true); setShowWhenModal(false); }} className="w-32 bg-black text-white font-bold text-[14px] py-3 rounded-full hover:bg-gray-900 transition-colors cursor-pointer">Cập nhật</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* WHERE MODAL POPUP */}
      {showWhereModal && (
        <div className="absolute inset-0 z-[110] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-[500px] bg-white rounded-3xl p-6 shadow-2xl mx-4 min-h-[280px] flex flex-col">
            <div className="flex justify-between items-center mb-6">
              <button type="button" onClick={() => setShowWhereModal(false)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer"><X size={18} /></button>
              <div className="text-[16px] font-bold text-black">Ở đâu</div>
              <div className="w-8 h-8" />
            </div>

            <div className="relative mb-6">
              <label htmlFor="onboarding-where-target" className="sr-only">
                Vị trí điểm đến
              </label>
              <input
                id="onboarding-where-target"
                type="text"
                placeholder="Điểm đến (Đà Nẵng, Huế…)"
                value={whereTarget}
                onChange={(e) => setWhereTarget(e.target.value)}
                className="w-full rounded-full border border-gray-200 px-5 py-3 pr-44 text-[14px] text-gray-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black transition-all"
              />
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-2">
                <span className="text-[12px] font-bold text-black">Đi bằng ô tô?</span>
                <button
                  type="button"
                  onClick={() => setByCar(!byCar)}
                  aria-label="Đi bằng ô tô"
                  className={`w-9 h-5 rounded-full flex items-center p-0.5 transition-colors cursor-pointer ${byCar ? 'bg-black' : 'bg-gray-200'}`}
                >
                  <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${byCar ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
              </div>
            </div>

            <div className="flex gap-2 mb-8 flex-wrap">
              <button type="button" onClick={() => setWhereTarget('Huế')} className="px-4 py-1.5 rounded-full border border-gray-200 text-[13px] hover:border-black transition-all text-black cursor-pointer">Huế</button>
              <button type="button" onClick={() => setWhereTarget('Đà Nẵng')} className="px-4 py-1.5 rounded-full border border-gray-200 text-[13px] hover:border-black transition-all text-black cursor-pointer">Đà Nẵng</button>
              <button type="button" onClick={() => setWhereTarget('Đà Nẵng & Huế')} className="px-4 py-1.5 rounded-full border border-gray-200 text-[13px] hover:border-black transition-all text-black cursor-pointer">Cả 2 (Đà Nẵng &amp; Huế)</button>
            </div>

            <div className="mt-auto flex justify-end">
              <button
                type="button"
                onClick={() => setShowWhereModal(false)}
                className={`w-32 font-bold text-[14px] py-3 rounded-full transition-colors cursor-pointer ${whereTarget ? 'bg-black text-white hover:bg-gray-900' : 'bg-gray-300 text-white'}`}
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
