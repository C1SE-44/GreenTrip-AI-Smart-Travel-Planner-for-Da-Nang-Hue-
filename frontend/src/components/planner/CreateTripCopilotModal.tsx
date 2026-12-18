import React, { useEffect, useRef, useState } from 'react';
import { X, Minus, Plus, Calendar, Loader2 } from 'lucide-react';
import DateRangeCalendar from './DateRangeCalendar';
import type { UserTrip } from '@/pages/ExplorePage';
import { validateTripParameters } from '@/services/tripService';
import { getTripCoverFallback } from '@/components/explore/exploreUtils';

export interface CreateTripCopilotModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTrip?: (trip: UserTrip, options?: { openInItinerary?: boolean }) => boolean | void;
  onCreated?: (trip: UserTrip, options?: { openInItinerary?: boolean }) => boolean | void;
  initialPrompt?: string;
  initialChatHistory?: CopilotTripMessage[];
  initialItineraryOutline?: CopilotDayOutline[];
  defaultOpenItinerary?: boolean;
}

import {
  buildDefaultMindtripItinerary,
  buildDefaultMindtripConversation,
  type CopilotDayOutline,
  type CopilotTripMessage,
} from './copilotTripData';
import { extractTripIntentFromPrompt, type ExtractedTripIntent } from '@/utils/vietnamesePromptExtractor';
import { extractPreferenceIdsFromText } from './preferenceKeywords';
import { deriveOnboardingDefaults, readOnboardingProfile } from '@/utils/onboardingProfile';
import TripPreferencesModal, { TRIP_INTERESTS } from './TripPreferencesModal';

export { buildDefaultMindtripItinerary, buildDefaultMindtripConversation };

function estimatePacing(days: number): { level: 'Relaxed' | 'Balanced' | 'Fast'; label: string } {
  const pointsPerDay = 4 / days;
  if (pointsPerDay <= 3) return { level: 'Relaxed', label: '🌿 Thong thả' };
  if (pointsPerDay <= 5) return { level: 'Balanced', label: '⚖️ Cân bằng' };
  return { level: 'Fast', label: '⚡ Dày đặc' };
}

export default function CreateTripCopilotModal({
  isOpen,
  onClose,
  onCreateTrip,
  onCreated,
  initialPrompt,
  initialChatHistory,
  initialItineraryOutline,
  defaultOpenItinerary = false,
}: CreateTripCopilotModalProps) {
  const [tripPrompt, setTripPrompt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [openDirectlyToItinerary, setOpenDirectlyToItinerary] = useState(defaultOpenItinerary);

  // 1. WHERE STATE (Ở đâu: Huế, Đà Nẵng, Cả 2 — để trống cho tới khi người dùng chọn hoặc nhập prompt)
  const [whereTarget, setWhereTarget] = useState<string>('');
  const [byCar, setByCar] = useState(false);
  const [showWhereModal, setShowWhereModal] = useState(false);

  // 2. WHEN STATE (Khi: Ngày tháng vs Linh hoạt — mặc định mở tab Ngày tháng)
  const [whenTab, setWhenTab] = useState<'dates' | 'flex'>('dates');
  const [rangeStart, setRangeStart] = useState<Date | null>(null);
  const [rangeEnd, setRangeEnd] = useState<Date | null>(null);

  // Tab Linh hoạt: Số ngày và chọn tháng (chưa chọn cho tới khi người dùng chọn hoặc nhập prompt)
  const [flexibleDays, setFlexibleDays] = useState(4);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [hasSelectedWhen, setHasSelectedWhen] = useState(false);
  const [showWhenModal, setShowWhenModal] = useState(false);

  // 3. WHO STATE (Ai: Số lượng du khách)
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [infants, setInfants] = useState(0);
  const [pets, setPets] = useState(0);
  const [hasSelectedWho, setHasSelectedWho] = useState(false);
  const [showWhoModal, setShowWhoModal] = useState(false);
  const [extractedIntent, setExtractedIntent] = useState<ExtractedTripIntent | null>(null);

  // 4. BUDGET TIER STATE (Tiết kiệm, Tiêu chuẩn, Cao cấp + số tiền cụ thể)
  const [budgetTier, setBudgetTier] = useState<'budget' | 'standard' | 'luxury' | null>(null);
  const [customBudgetVnd, setCustomBudgetVnd] = useState<number | null>(null);
  const diningTier: string = 'any';
  const lodgingTier: string = 'any';
  const activitiesTier: string = 'any';
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [preferenceText, setPreferenceText] = useState('');
  const [showInterestsModal, setShowInterestsModal] = useState(false);
  const manualFieldsRef = useRef({ where: false, when: false, who: false, budget: false, interests: false });

  // Bộ bóc tách thông số tự nhiên tức thì từ prompt chuẩn Mindtrip AI
  const toggleInterest = (interestId: string) => {
    manualFieldsRef.current.interests = true;
    setSelectedInterests((current) => current.includes(interestId)
      ? current.filter((interest) => interest !== interestId)
      : [...current, interestId]);
  };

  const confirmWhenSelection = () => {
    manualFieldsRef.current.when = true;
    setHasSelectedWhen(true);
  };

  const confirmWhoSelection = () => {
    manualFieldsRef.current.who = true;
    setHasSelectedWho(true);
  };

  const resetUnselectedPromptFields = (forceResetAll = false) => {
    if (forceResetAll || !manualFieldsRef.current.where) {
      setWhereTarget('');
    }
    if (forceResetAll || !manualFieldsRef.current.when) {
      setHasSelectedWhen(false);
      setRangeStart(null);
      setRangeEnd(null);
      setSelectedMonth('');
      setFlexibleDays(4);
    }
    if (forceResetAll || !manualFieldsRef.current.who) {
      setHasSelectedWho(false);
      setAdults(2);
      setChildren(0);
      setInfants(0);
      setPets(0);
    }
    if (forceResetAll || !manualFieldsRef.current.budget) {
      setBudgetTier(null);
      setCustomBudgetVnd(null);
    }
    if (forceResetAll || !manualFieldsRef.current.interests) {
      setSelectedInterests([]);
      setPreferenceText('');
    }
  };

  const handlePromptChange = (val: string) => {
    const text = val.slice(0, 2000);
    setTripPrompt(text);

    if (!text.trim()) {
      setExtractedIntent(null);
      resetUnselectedPromptFields();
      return;
    }

    const intent = extractTripIntentFromPrompt(text);
    setExtractedIntent(intent);

    // 1. Chỉ cập nhật Ở đâu khi prompt nhắc rõ địa điểm
    if (!manualFieldsRef.current.where) {
      setWhereTarget(intent.hasExplicitDestination ? intent.routeDisplay : '');
    }

    // 2. Chỉ cập nhật Khi khi prompt nhắc rõ ngày/thời lượng/tháng
    if (!manualFieldsRef.current.when) {
      if (intent.hasExplicitWhen) {
        setHasSelectedWhen(true);
        setFlexibleDays(intent.days);
        if (intent.whenMode === 'dates' && intent.startDate && intent.endDate) {
          setWhenTab('dates');
          setRangeStart(intent.startDate);
          setRangeEnd(intent.endDate);
        } else if (intent.whenMode === 'month_duration' || intent.whenMode === 'month_only') {
          setWhenTab('flex');
          setSelectedMonth(intent.monthLabel || '');
        } else {
          setWhenTab('flex');
          setSelectedMonth('');
        }
      } else {
        setHasSelectedWhen(false);
        setRangeStart(null);
        setRangeEnd(null);
        setSelectedMonth('');
        setFlexibleDays(4);
      }
    }

    // 3. Chỉ cập nhật Ai khi prompt nhắc rõ số người/đoàn đi
    if (!manualFieldsRef.current.who) {
      if (intent.hasExplicitGuests) {
        setHasSelectedWho(true);
        setAdults(intent.guests.adults);
        setChildren(intent.guests.children);
        setInfants(intent.guests.infants);
        setPets(intent.guests.pets);
      } else {
        setHasSelectedWho(false);
        setAdults(2);
        setChildren(0);
        setInfants(0);
        setPets(0);
      }
    }

    // 4. Chỉ cập nhật Ngân sách khi prompt nhắc rõ mức chi tiêu hoặc số tiền
    if (!manualFieldsRef.current.budget) {
      if (intent.hasExplicitBudget) {
        setBudgetTier(intent.budgetTier);
        setCustomBudgetVnd(intent.budgetAmountVnd);
      } else {
        setBudgetTier(null);
        setCustomBudgetVnd(null);
      }
    }

    // 5. Tự động nhận diện từ khóa sở thích từ prompt nhập liệu
    if (!manualFieldsRef.current.interests) {
      setSelectedInterests(extractPreferenceIdsFromText(text));
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialPrompt && initialPrompt.trim()) {
      handlePromptChange(initialPrompt);
      return;
    }
    const onboarding = deriveOnboardingDefaults(readOnboardingProfile());
    if (onboarding.interests.length > 0 && !manualFieldsRef.current.interests) {
      setSelectedInterests(onboarding.interests);
    }
    if (onboarding.budgetTier && !manualFieldsRef.current.budget) {
      setBudgetTier(onboarding.budgetTier);
    }
    if (onboarding.preferenceText) {
      setPreferenceText((current) => current.trim() ? current : onboarding.preferenceText);
    }
  }, [isOpen, initialPrompt]);

  if (!isOpen) return null;

  const totalGuests = adults + children + infants + pets;
  const hasWhereSelected = Boolean(whereTarget.trim());
  const destinationDisplay = hasWhereSelected ? whereTarget.trim() : 'Chưa chọn';
  
  // Format chuỗi hiển thị cho mục "Khi"
  const getWhenDisplay = () => {
    if (whenTab === 'dates' && rangeStart && rangeEnd) {
      const sDay = rangeStart.getDate();
      const sMon = rangeStart.getMonth() + 1;
      const eDay = rangeEnd.getDate();
      const eMon = rangeEnd.getMonth() + 1;
      if (sMon === eMon) {
        return `${sDay} – ${eDay} thg ${sMon} (${flexibleDays} ngày)`;
      }
      return `${sDay}/${sMon} – ${eDay}/${eMon} (${flexibleDays} ngày)`;
    }
    if (selectedMonth) {
      return `${flexibleDays} ngày trong ${selectedMonth}`;
    }
    if (!hasSelectedWhen) return 'Chưa chọn';
    if (extractedIntent && extractedIntent.cityLegs.length >= 2 && extractedIntent.days === flexibleDays) {
      return extractedIntent.whenDisplay;
    }
    return `${flexibleDays} ngày`;
  };

  const whenDisplay = getWhenDisplay();

  const getWhoDisplay = () => {
    if (!hasSelectedWho) return 'Chưa chọn';
    if (
      extractedIntent &&
      extractedIntent.guests.adults === adults &&
      extractedIntent.guests.children === children &&
      extractedIntent.guests.infants === infants &&
      extractedIntent.guests.pets === pets
    ) {
      return extractedIntent.whoDisplay;
    }
    const parts: string[] = [`${adults} người lớn`];
    if (children > 0) parts.push(`${children} trẻ em`);
    if (infants > 0) parts.push(`${infants} em bé`);
    if (pets > 0) parts.push(`${pets} thú cưng`);
    return parts.join(', ');
  };

  const whoDisplay = getWhoDisplay();

  const getBudgetDisplay = () => {
    if (!budgetTier && !(customBudgetVnd && customBudgetVnd > 0)) {
      return 'Chưa chọn';
    }
    const tierText =
      budgetTier === 'budget'
        ? '$ Tiết kiệm'
        : budgetTier === 'luxury'
        ? '$$$ Cao cấp'
        : budgetTier === 'standard'
        ? '$$ Tiêu chuẩn'
        : null;
    if (customBudgetVnd && customBudgetVnd > 0) {
      const millions = customBudgetVnd / 1_000_000;
      const amountLabel =
        customBudgetVnd >= 1_000_000
          ? `${Number.isInteger(millions) ? millions : millions.toFixed(1).replace(/\.0$/, '').replace('.', ',')} triệu ₫`
          : `${Math.round(customBudgetVnd / 1_000)}k ₫`;
      return tierText ? `${amountLabel} (${tierText})` : amountLabel;
    }
    return tierText ?? 'Chưa chọn';
  };
  const budgetDisplay = getBudgetDisplay();
  const hasWhenSelected = whenDisplay !== 'Chưa chọn';
  const hasWhoSelected = whoDisplay !== 'Chưa chọn';
  const hasBudgetSelected = budgetDisplay !== 'Chưa chọn';

  const getInterestDisplay = () => {
    if (selectedInterests.length === 0) {
      const freeText = preferenceText.trim();
      if (!freeText) return 'Chưa chọn';
      return freeText.length > 28 ? `${freeText.slice(0, 28)}…` : freeText;
    }
    const labels = selectedInterests
      .map((interestId) => TRIP_INTERESTS.find((interest) => interest.id === interestId)?.label)
      .filter((label) => label !== undefined);
    const summary = labels.slice(0, 2).join(', ');
    return labels.length > 2 ? `${summary} +${labels.length - 2}` : summary;
  };
  const interestDisplay = getInterestDisplay();

  const handleClearDates = () => {
    setRangeStart(null);
    setRangeEnd(null);
  };

  // Normalizer cho Backend FastAPI (Chấp nhận: 'Đà Nẵng', 'Huế', 'Đà Nẵng & Huế')
  const getNormalizedDestination = (): 'Đà Nẵng' | 'Huế' | 'Đà Nẵng & Huế' => {
    const s = whereTarget.trim().toLowerCase();
    if ((s.includes('đà nẵng') || s.includes('da nang')) && (s.includes('huế') || s.includes('hue'))) {
      return 'Đà Nẵng & Huế';
    }
    if (s.includes('cả') || s.includes('both') || s.includes('2') || s.includes('hai')) {
      return 'Đà Nẵng & Huế';
    }
    if (s.includes('huế') || s.includes('hue')) {
      return 'Huế';
    }
    if (s.includes('đà nẵng') || s.includes('da nang') || s.includes('danang')) {
      return 'Đà Nẵng';
    }
    return 'Đà Nẵng & Huế';
  };

  // 3 tháng giới hạn theo đúng yêu cầu: "ở cái trang 2 chỉ phạm vi 3 tháng thôi thay vì 6 tháng"
  const threeMonthsList = [
    { id: 'm1', label: 'Tháng 11' },
    { id: 'm2', label: 'Tháng 12' },
    { id: 'm3', label: 'Tháng 1' },
  ];

  // Gửi thông số sang Backend API FastAPI để xác thực & sinh lịch trình
  const handleCreate = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);

    const normDest = getNormalizedDestination();
    const validDays = normDest === 'Đà Nẵng & Huế' ? Math.max(2, flexibleDays) : Math.max(1, flexibleDays);
    const validPeople = Math.max(1, adults + children);
    const enteredTotalBudget = typeof customBudgetVnd === 'number'
      && Number.isSafeInteger(customBudgetVnd)
      && customBudgetVnd > 0
      ? customBudgetVnd
      : undefined;

    const startDateStr = whenTab === 'dates' && rangeStart
      ? `${rangeStart.getFullYear()}-${String(rangeStart.getMonth() + 1).padStart(2, '0')}-${String(rangeStart.getDate()).padStart(2, '0')}`
      : null;

    const resolvedBudgetTier = budgetTier ?? 'standard';
    const resolvedStartDateLabel = hasWhenSelected ? whenDisplay : undefined;
    const mergedInterests = Array.from(new Set([
      ...selectedInterests,
      ...extractPreferenceIdsFromText(preferenceText),
      ...extractPreferenceIdsFromText(tripPrompt),
    ]));

    try {
      const backendResponse = await validateTripParameters({
        destination: normDest,
        days: validDays,
        budget_tier: resolvedBudgetTier,
        dining_tier: diningTier !== 'any' ? (diningTier === '$' ? 'budget' : diningTier === '$$$' ? 'luxury' : 'standard') : undefined,
        lodging_tier: lodgingTier !== 'any' ? (lodgingTier === '$' ? 'budget' : lodgingTier === '$$$' ? 'luxury' : 'standard') : undefined,
        activities_tier: activitiesTier !== 'any' ? (activitiesTier === '$' ? 'budget' : activitiesTier === '$$$' ? 'luxury' : 'standard') : undefined,
        num_people: validPeople,
        start_date: startDateStr,
        preferences: mergedInterests,
      });

      const validatedData = backendResponse.data;

      const title = tripPrompt.trim()
        ? (tripPrompt.trim().length > 50 ? tripPrompt.trim().slice(0, 50) + '...' : tripPrompt.trim())
        : `Hành trình ${normDest} ${validDays} ngày`;

      const coverImage = getTripCoverFallback(normDest);

      const newTrip: UserTrip = {
        id: 'trip_' + Date.now(),
        title,
        destination: normDest,
        byCar,
        startDate: resolvedStartDateLabel,
        daysCount: validDays,
        peopleCount: Math.max(1, totalGuests),
        hasExplicitWhen: hasWhenSelected,
        hasExplicitWho: hasWhoSelected,
        coverImage,
        createdAt: new Date().toISOString(),
        status: 'upcoming',
        prompt: tripPrompt.trim(),
        preferences: mergedInterests,
        preferenceText: preferenceText.trim() || undefined,
        budgetTier: budgetTier ?? undefined,
        totalBudget: enteredTotalBudget,
        recommendationTripData: validatedData,
        // Only a selected package supplies an outline; normal new trips start empty.
        itineraryOutline: initialItineraryOutline?.length ? initialItineraryOutline : [],
        copilotChatHistory: [
          ...(initialChatHistory ?? []),
          ...buildDefaultMindtripConversation(
            normDest,
            validDays,
            Math.max(1, totalGuests),
            tripPrompt.trim(),
            extractedIntent
          ),
        ],
        matchedPois: validatedData.matched_pois || [],
        costBreakdown: validatedData.cost_breakdown,
        pacingLevel: validatedData.pacing_level,
        pacingLabel: validatedData.pacing_label,
      };

      const cb = onCreateTrip || onCreated;
      let closeAfterCreate = true;
      if (cb) {
        const result = cb(newTrip, { openInItinerary: openDirectlyToItinerary });
        if (result === false) closeAfterCreate = false;
      }
      if (closeAfterCreate) onClose();
    } catch (err: unknown) {
      console.warn('Backend API notification, falling back smoothly:', err);

      const title = tripPrompt.trim()
        ? (tripPrompt.trim().length > 50 ? tripPrompt.trim().slice(0, 50) + '...' : tripPrompt.trim())
        : `Hành trình ${normDest} ${validDays} ngày`;

      const coverImage = getTripCoverFallback(normDest);
      const pacing = estimatePacing(validDays);

      const newTrip: UserTrip = {
        id: 'trip_' + Date.now(),
        title,
        destination: normDest,
        byCar,
        startDate: resolvedStartDateLabel,
        daysCount: validDays,
        peopleCount: Math.max(1, totalGuests),
        hasExplicitWhen: hasWhenSelected,
        hasExplicitWho: hasWhoSelected,
        coverImage,
        createdAt: new Date().toISOString(),
        status: 'upcoming',
        prompt: tripPrompt.trim(),
        preferences: mergedInterests,
        preferenceText: preferenceText.trim() || undefined,
        budgetTier: budgetTier ?? undefined,
        totalBudget: enteredTotalBudget,
        pacingLevel: pacing.level,
        pacingLabel: pacing.label,
        itineraryOutline: initialItineraryOutline?.length ? initialItineraryOutline : [],
        copilotChatHistory: [
          ...(initialChatHistory ?? []),
          ...buildDefaultMindtripConversation(
            normDest,
            validDays,
            Math.max(1, totalGuests),
            tripPrompt.trim(),
            extractedIntent
          ),
        ],
      };

      const cb = onCreateTrip || onCreated;
      let closeAfterCreate = true;
      if (cb) {
        const result = cb(newTrip, { openInItinerary: openDirectlyToItinerary });
        if (result === false) closeAfterCreate = false;
      }
      if (closeAfterCreate) onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-[600] flex items-center justify-center bg-neutral-950/40 backdrop-blur-md p-4 animate-fadeIn select-none"
      onClick={onClose}
    >
      <div 
        className="w-full max-h-[calc(100dvh-2rem)] max-w-[520px] overflow-y-auto auto-hide-scrollbar bg-white rounded-[28px] px-6 sm:px-7 pt-6 pb-6 shadow-[0_24px_64px_rgba(0,0,0,0.22)] relative ring-1 ring-black/[0.06]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-full flex items-center justify-center bg-black/[0.05] text-neutral-700 hover:bg-black/[0.09] transition absolute top-5 right-5 cursor-pointer"
          title="Đóng"
          aria-label="Đóng"
        >
          <X size={18} strokeWidth={2.2} />
        </button>


        <h2 className="text-[19px] sm:text-[20px] font-bold text-[#1D1D1F] text-center tracking-tight mb-5 px-8 leading-[1.3]">
          Tạo chuyến đi
        </h2>

        <div className="mb-4">
          <textarea
            placeholder="Ví dụ: 3 ngày ở Đà Nẵng và Huế, thích ngắm cảnh, ẩm thực..."
            value={tripPrompt}
            onChange={(e) => handlePromptChange(e.target.value)}
            className="w-full rounded-2xl border border-black/[0.08] bg-[#F5F5F7] px-3.5 py-3 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-[#1D1D1F] focus:bg-white focus:outline-none transition-all resize-none h-[106px] leading-relaxed"
          />
          {/* Bộ đếm ký tự: căn phải gọn gàng dưới ô nhập */}
          <div className="flex items-center justify-end mt-[6px]">
            <span className="text-[11px] text-gray-400 font-mono shrink-0">
              {tripPrompt.length} / 2000
            </span>
          </div>
        </div>

        {/* Dòng chữ gợi ý: cách bộ đếm 70px (mt-[16px]), màu xám trung bình #666666 */}
        <p className="text-[13px] text-[#666666] mt-[16px] mb-[12px] font-normal">
          Chi tiết chuyến đi
        </p>

        {/* 3 Detail Rows: cao mỗi hàng 81px (h-[44px], -17%), khoảng cách giữa các hàng 16px (space-y-[9px], -27%), viền #c8c8c8, padding trái nhãn 31px (pl-[17px]), padding phải 31px (pr-[17px]), đã bỏ mũi tên ">" */}
        <div className="space-y-[9px]">
          {/* 1. Ở ĐÂU (Where) */}
          <button
            type="button"
            onClick={() => setShowWhereModal(true)}
            className="w-full h-[44px] flex items-center justify-between pl-[17px] pr-[17px] rounded-[14px] border border-[#c8c8c8] hover:border-gray-400 transition-colors bg-white cursor-pointer group text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-[13.5px] font-bold text-black">Điểm đến</span>
            </div>
            <div className="flex items-center">
              <span
                className={`text-[12.5px] px-2.5 py-0.5 rounded-full border ${
                  hasWhereSelected
                    ? 'font-semibold text-emerald-800 bg-emerald-50 border-emerald-100'
                    : 'font-medium text-neutral-600 bg-neutral-100 border-neutral-200'
                }`}
              >
                {destinationDisplay}
              </span>
            </div>
          </button>

          {/* 2. KHI (When) */}
          <button
            type="button"
            onClick={() => setShowWhenModal(true)}
            className="w-full h-[44px] flex items-center justify-between pl-[17px] pr-[17px] rounded-[14px] border border-[#c8c8c8] hover:border-gray-400 transition-colors bg-white cursor-pointer group text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-[13.5px] font-bold text-black">Thời gian</span>
            </div>
            <div className="flex items-center">
              <span
                className={`text-[12.5px] px-2.5 py-0.5 rounded-full border ${
                  hasWhenSelected
                    ? 'font-semibold text-emerald-800 bg-emerald-50 border-emerald-100'
                    : 'font-medium text-neutral-600 bg-neutral-100 border-neutral-200'
                }`}
              >
                {whenDisplay}
              </span>
            </div>
          </button>

          {/* 3. AI (Who) */}
          <button
            type="button"
            onClick={() => setShowWhoModal(true)}
            className="w-full h-[44px] flex items-center justify-between pl-[17px] pr-[17px] rounded-[14px] border border-[#c8c8c8] hover:border-gray-400 transition-colors bg-white cursor-pointer group text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-[13.5px] font-bold text-black">Số khách</span>
            </div>
            <div className="flex items-center">
              <span
                className={`text-[12.5px] px-2.5 py-0.5 rounded-full border ${
                  hasWhoSelected
                    ? 'font-semibold text-emerald-800 bg-emerald-50 border-emerald-100'
                    : 'font-medium text-neutral-600 bg-neutral-100 border-neutral-200'
                }`}
              >
                {whoDisplay}
              </span>
            </div>
          </button>

          {/* 4. NGÂN SÁCH (Budget Tiers - Chuẩn Mentor) */}
          <button
            type="button"
            onClick={() => setShowBudgetModal(true)}
            className="w-full h-[44px] flex items-center justify-between pl-[17px] pr-[17px] rounded-[14px] border border-[#c8c8c8] hover:border-gray-400 transition-colors bg-white cursor-pointer group text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-[13.5px] font-bold text-black">Ngân sách</span>
            </div>
            <div className="flex items-center">
              <span
                className={`text-[12.5px] px-2.5 py-0.5 rounded-full border ${
                  hasBudgetSelected
                    ? 'font-semibold text-emerald-800 bg-emerald-50 border-emerald-100'
                    : 'font-medium text-neutral-600 bg-neutral-100 border-neutral-200'
                }`}
              >
                {budgetDisplay}
              </span>
            </div>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowInterestsModal(true)}
          className="mt-[9px] w-full h-[44px] flex items-center justify-between pl-[17px] pr-[17px] rounded-[14px] border border-[#c8c8c8] hover:border-gray-400 transition-colors bg-white cursor-pointer group text-left"
        >
          <span className="text-[13.5px] font-bold text-black">Sở thích</span>
          <span
            className={`max-w-[65%] truncate text-[12.5px] px-2.5 py-0.5 rounded-full border ${
              interestDisplay !== 'Chưa chọn'
                ? 'font-semibold text-emerald-800 bg-emerald-50 border-emerald-100'
                : 'font-medium text-neutral-600 bg-neutral-100 border-neutral-200'
            }`}
          >
            {interestDisplay}
          </span>
        </button>

        {errorMessage && (
          <p className="mt-3 text-xs text-red-500 text-center font-medium">
            {errorMessage}
          </p>
        )}

        <div className="mt-[32px] flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex min-h-[40px] items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={openDirectlyToItinerary}
              onChange={(e) => setOpenDirectlyToItinerary(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 text-emerald-800 focus:ring-emerald-700"
            />
            <span>Mở ngay Lịch trình &amp; Bản đồ</span>
          </label>
          <button
            type="button"
            onClick={handleCreate}
            disabled={!whereTarget.trim() || isSubmitting}
            title={!whereTarget.trim() ? 'Hãy nhập hoặc chọn điểm đến ở mục Ở đâu' : undefined}
            className={`min-w-[166px] h-[40px] px-5 rounded-full text-[14px] font-bold transition-all shadow-xs flex items-center justify-center gap-2 ${
              whereTarget.trim() && !isSubmitting
                ? 'bg-black text-white hover:bg-neutral-800 active:scale-95 cursor-pointer'
                : 'bg-[#E5E7EB] text-neutral-600 cursor-not-allowed'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="animate-spin text-gray-500" />
                <span>Đang xử lý qua AI...</span>
              </>
            ) : (
              <span>Tạo chuyến đi</span>
            )}
          </button>
        </div>
      </div>
      {/* ─── POPUP CON 1: Ở ĐÂU (ĐÀ NẴNG, HUẾ, CẢ HAI) ─── */}
      {showWhereModal && (
        <div 
          className="absolute inset-0 z-[110] flex items-center justify-center bg-black/40 backdrop-blur-xs animate-fadeIn"
          onClick={(e) => { e.stopPropagation(); setShowWhereModal(false); }}
        >
          <div 
            className="w-full max-w-[480px] bg-white rounded-3xl p-6 sm:p-7 shadow-2xl mx-4 flex flex-col border border-gray-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-6">
              <button 
                onClick={() => setShowWhereModal(false)} 
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
              <div className="text-[16px] font-bold text-black">Điểm đến</div>
              <div className="w-8"></div>
            </div>

            {/* Input + Ô tô toggle chuẩn OnboardingModal */}
            <div className="relative mb-5">
              <input
                type="text"
                placeholder="Vị trí"
                value={whereTarget}
                onChange={(e) => {
                  const value = e.target.value;
                  manualFieldsRef.current.where = Boolean(value.trim());
                  setWhereTarget(value);
                }}
                className="w-full rounded-full border border-gray-200 px-5 py-3 pr-36 text-[14px] font-light text-gray-900 focus:border-black focus:outline-none focus:ring-1 focus:ring-black transition-all"
              />
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-2">
                <span className="text-[12px] font-bold text-black">Đi bằng ô tô?</span>
                <button 
                  type="button"
                  onClick={() => setByCar(!byCar)} 
                  className={`w-9 h-5 rounded-full flex items-center p-0.5 transition-colors cursor-pointer ${byCar ? 'bg-black' : 'bg-gray-200'}`}
                >
                  <div className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${byCar ? 'translate-x-4' : 'translate-x-0'}`}></div>
                </button>
              </div>
            </div>

            {/* 3 Nút chọn vị trí: Huế, Đà Nẵng, Cả 2 */}
            <div className="flex gap-2 mb-6 flex-wrap">
              <button 
                type="button"
                onClick={() => {
                  manualFieldsRef.current.where = true;
                  setWhereTarget('Huế');
                }} 
                className={`px-4 py-2 rounded-full border text-[13px] font-semibold transition-all cursor-pointer ${
                  whereTarget === 'Huế' ? 'bg-black text-white border-black shadow-xs' : 'border-gray-200 text-gray-800 hover:border-black'
                }`}
              >
                Huế
              </button>
              <button 
                type="button"
                onClick={() => {
                  manualFieldsRef.current.where = true;
                  setWhereTarget('Đà Nẵng');
                }} 
                className={`px-4 py-2 rounded-full border text-[13px] font-semibold transition-all cursor-pointer ${
                  whereTarget === 'Đà Nẵng' ? 'bg-black text-white border-black shadow-xs' : 'border-gray-200 text-gray-800 hover:border-black'
                }`}
              >
                Đà Nẵng
              </button>
              <button 
                type="button"
                onClick={() => {
                  manualFieldsRef.current.where = true;
                  setWhereTarget('Đà Nẵng & Huế');
                }} 
                className={`px-4 py-2 rounded-full border text-[13px] font-semibold transition-all cursor-pointer ${
                  whereTarget === 'Đà Nẵng & Huế' ? 'bg-black text-white border-black shadow-xs' : 'border-gray-200 text-gray-800 hover:border-black'
                }`}
              >
                Đà Nẵng &amp; Huế
              </button>
            </div>

            <div className="mt-auto flex justify-end">
              <button 
                type="button"
                onClick={() => setShowWhereModal(false)} 
                className="w-full sm:w-32 font-bold text-[14px] py-3 rounded-full bg-black text-white hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Cập nhật
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── POPUP CON 2: KHI (CHUẨN MINDTRIP: DUAL CALENDAR & 3 THÁNG LINH HOẠT) ─── */}
      {showWhenModal && (
        <div 
          className="absolute inset-0 z-[110] flex items-center justify-center bg-black/40 backdrop-blur-xs animate-fadeIn"
          onClick={(e) => { e.stopPropagation(); setShowWhenModal(false); }}
        >
          <div 
            className="w-full max-w-[620px] bg-white rounded-3xl p-6 sm:p-7 shadow-2xl mx-4 border border-gray-100 flex flex-col relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Nút X đóng */}
            <button 
              onClick={() => setShowWhenModal(false)} 
              className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer absolute top-6 left-6"
            >
              <X size={18} />
            </button>

            {/* Header: Title Khi + Pill switch Ngày tháng / Linh hoạt */}
            <div className="flex flex-col items-center mb-6">
              <div className="text-[17px] font-bold text-black mb-3">Thời gian</div>
              <div className="bg-gray-100 p-1 rounded-full flex gap-1">
                <button 
                  type="button"
                  onClick={() => setWhenTab('dates')} 
                  className={`px-5 py-1.5 rounded-full text-[13px] font-bold transition-all cursor-pointer ${
                    whenTab === 'dates' ? 'bg-white shadow-xs text-black' : 'text-gray-500 hover:text-black'
                  }`}
                >
                  Ngày tháng
                </button>
                <button 
                  type="button"
                  onClick={() => setWhenTab('flex')} 
                  className={`px-5 py-1.5 rounded-full text-[13px] font-bold transition-all cursor-pointer ${
                    whenTab === 'flex' ? 'bg-white shadow-xs text-black' : 'text-gray-500 hover:text-black'
                  }`}
                >
                  Linh hoạt
                </button>
              </div>
            </div>

            {/* TRANG 1: TAB NGÀY THÁNG */}
            {whenTab === 'dates' && (
              <DateRangeCalendar
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
                onSelectRange={(s, e) => {
                  setRangeStart(s);
                  setRangeEnd(e);
                  if (s && e) {
                    const diffDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
                    setFlexibleDays(Math.min(14, Math.max(1, diffDays)));
                    confirmWhenSelection();
                  }
                }}
                onClear={handleClearDates}
                onApply={() => {
                  confirmWhenSelection();
                  setShowWhenModal(false);
                }}
                applyLabel="Cập nhật"
              />
            )}

            {/* TRANG 2: TAB LINH HOẠT (ĐÚNG PHẠM VI 3 THÁNG THEO YÊU CẦU CỦA BẠN) */}
            {whenTab === 'flex' && (
              <div className="pt-2">
                {/* 1. Bao nhiêu ngày? */}
                <div className="text-center mb-7">
                  <div className="text-[15px] font-bold text-gray-950 mb-3.5">
                    Bao nhiêu ngày?
                  </div>
                  <div className="flex items-center justify-center gap-4">
                    <button 
                      type="button"
                      onClick={() => {
                        setFlexibleDays(Math.max(1, flexibleDays - 1));
                        confirmWhenSelection();
                      }} 
                      className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center hover:border-black transition cursor-pointer text-gray-700"
                    >
                      <Minus size={15}/>
                    </button>
                    <div className="w-20 py-2 border border-gray-300 rounded-full text-center font-bold text-[16px] text-black">
                      {flexibleDays}
                    </div>
                    <button 
                      type="button"
                      onClick={() => {
                        setFlexibleDays(Math.min(14, flexibleDays + 1));
                        confirmWhenSelection();
                      }} 
                      className="w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center hover:border-black transition cursor-pointer text-gray-700"
                    >
                      <Plus size={15}/>
                    </button>
                  </div>
                </div>

                {/* 2. Du lịch bất cứ lúc nào (Chỉ trong phạm vi 3 tháng) */}
                <div className="text-center mb-8">
                  <div className="text-[15px] font-bold text-gray-950 mb-4">
                    Tháng dự kiến
                  </div>
                  <div className="flex justify-center gap-3.5">
                    {threeMonthsList.map((m) => {
                      const isSelected = selectedMonth === m.label;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedMonth(m.label);
                            confirmWhenSelection();
                          }}
                          className={`w-[110px] h-[105px] border rounded-2xl flex flex-col items-center justify-center cursor-pointer transition-all ${
                            isSelected
                              ? 'border-black bg-gray-50 ring-1 ring-black shadow-xs'
                              : 'border-gray-200 hover:border-gray-400 bg-white'
                          }`}
                        >
                          <Calendar size={22} className={`mb-2.5 ${isSelected ? 'text-black' : 'text-gray-400'}`} />
                          <span className={`text-[13px] ${isSelected ? 'font-bold text-black' : 'font-medium text-gray-700'}`}>
                            {m.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Footer Trang 2: Nút Cập nhật góc phải */}
                <div className="flex justify-end pt-2">
                  <button 
                    type="button"
                    onClick={() => {
                      confirmWhenSelection();
                      setShowWhenModal(false);
                    }} 
                    className="px-8 py-3 bg-black text-white font-bold text-[14px] rounded-full hover:bg-neutral-800 transition active:scale-95 cursor-pointer shadow-xs"
                  >
                    Cập nhật
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── POPUP CON 3: AI (SỐ LƯỢNG NGƯỜI) ─── */}
      {showWhoModal && (
        <div 
          className="absolute inset-0 z-[110] flex items-center justify-center bg-black/40 backdrop-blur-xs animate-fadeIn"
          onClick={(e) => { e.stopPropagation(); setShowWhoModal(false); }}
        >
          <div 
            className="w-full max-w-[420px] bg-white rounded-3xl p-6 sm:p-7 shadow-2xl mx-4 border border-gray-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start mb-6">
              <button 
                onClick={() => setShowWhoModal(false)} 
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
              <div className="text-center">
                <div className="font-bold text-black text-[16px]">Số khách</div>
                <div className="text-gray-400 text-[12px] font-light">{totalGuests} du khách</div>
              </div>
              <div className="w-8 h-8"></div>
            </div>

            <div className="space-y-4 mb-6">
              {/* Người lớn */}
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Người lớn</div>
                  <div className="text-[12px] text-gray-400 font-light">Từ 13 tuổi trở lên</div>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    onClick={() => {
                      setAdults(Math.max(1, adults - 1));
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Minus size={14}/>
                  </button>
                  <span className="w-5 text-center text-[14px] font-bold">{adults}</span>
                  <button 
                    type="button"
                    onClick={() => {
                      setAdults(adults + 1);
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Plus size={14}/>
                  </button>
                </div>
              </div>

              {/* Những đứa trẻ */}
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Trẻ em</div>
                  <div className="text-[12px] text-gray-400 font-light">Độ tuổi 2–12</div>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    onClick={() => {
                      setChildren(Math.max(0, children - 1));
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Minus size={14}/>
                  </button>
                  <span className="w-5 text-center text-[14px] font-bold">{children}</span>
                  <button 
                    type="button"
                    onClick={() => {
                      setChildren(children + 1);
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Plus size={14}/>
                  </button>
                </div>
              </div>

              {/* Trẻ sơ sinh */}
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Trẻ sơ sinh</div>
                  <div className="text-[12px] text-gray-400 font-light">Dưới 2 tuổi</div>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    onClick={() => {
                      setInfants(Math.max(0, infants - 1));
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Minus size={14}/>
                  </button>
                  <span className="w-5 text-center text-[14px] font-bold">{infants}</span>
                  <button 
                    type="button"
                    onClick={() => {
                      setInfants(infants + 1);
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Plus size={14}/>
                  </button>
                </div>
              </div>

              {/* Thú cưng */}
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[14px] font-bold text-black">Thú cưng</div>
                  <div className="text-[12px] text-gray-400 font-light underline">Bạn có mang theo thú cưng không?</div>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    onClick={() => {
                      setPets(Math.max(0, pets - 1));
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Minus size={14}/>
                  </button>
                  <span className="w-5 text-center text-[14px] font-bold">{pets}</span>
                  <button 
                    type="button"
                    onClick={() => {
                      setPets(pets + 1);
                      confirmWhoSelection();
                    }} 
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:border-gray-400 cursor-pointer"
                  >
                    <Plus size={14}/>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button 
                type="button"
                onClick={() => {
                  confirmWhoSelection();
                  setShowWhoModal(false);
                }} 
                className="w-full sm:w-32 bg-black text-white font-bold text-[14px] py-3 rounded-full hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Cập nhật
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── POPUP CON 4: NGÂN SÁCH (HẠNG CHI TIÊU & SỐ TIỀN CỤ THỂ) ─── */}
      {showBudgetModal && (
        <div 
          className="absolute inset-0 z-[110] flex items-center justify-center bg-black/40 backdrop-blur-xs animate-fadeIn"
          onClick={(e) => { e.stopPropagation(); setShowBudgetModal(false); }}
        >
          <div 
            className="w-full max-w-[440px] bg-white rounded-3xl p-6 sm:p-7 shadow-2xl mx-4 border border-gray-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-6">
              <button 
                onClick={() => setShowBudgetModal(false)} 
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
              <div className="text-center">
                <div className="font-bold text-black text-[16px]">Ngân sách</div>
                <div className="text-gray-400 text-[12px] font-light">{budgetDisplay}</div>
              </div>
              <div className="w-8 h-8"></div>
            </div>

            <div className="space-y-3 mb-5">
              {([
                { id: 'budget', label: 'Tiết kiệm', desc: 'Khoảng 650.000 ₫/khách/ngày' },
                { id: 'standard', label: 'Tiêu chuẩn', desc: 'Khoảng 1,3 triệu ₫/khách/ngày' },
                { id: 'luxury', label: 'Cao cấp', desc: 'Từ 2,8 triệu ₫/khách/ngày' },
              ] as const).map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    manualFieldsRef.current.budget = true;
                    setBudgetTier(tier.id);
                  }}
                  className={`w-full text-left px-4 py-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                    budgetTier === tier.id
                      ? 'border-black bg-gray-50 ring-1 ring-black'
                      : 'border-gray-200 hover:border-gray-400 bg-white'
                  }`}
                >
                  <div>
                    <div className="text-[14px] font-bold text-black">{tier.label}</div>
                    <div className="text-[12px] text-gray-500 mt-0.5">{tier.desc}</div>
                  </div>
                  <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                    budgetTier === tier.id ? 'border-black bg-black' : 'border-gray-300'
                  }`}>
                    {budgetTier === tier.id && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                </button>
              ))}
            </div>

            <div className="mb-6">
              <label className="block text-[12.5px] font-bold text-gray-800 mb-1.5">
                Tổng ngân sách (₫, tùy chọn)
              </label>
              <input
                type="number"
                min={500000}
                step={500000}
                placeholder="Ví dụ: 10000000 (10 triệu ₫)"
                value={customBudgetVnd || ''}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  const nextAmount = Number.isFinite(val) && val > 0 ? val : null;
                  manualFieldsRef.current.budget = nextAmount !== null || budgetTier !== null;
                  setCustomBudgetVnd(nextAmount);
                }}
                className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-[13.5px] text-gray-900 focus:border-black focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button 
                type="button"
                onClick={() => setShowBudgetModal(false)} 
                className="w-full sm:w-32 bg-black text-white font-bold text-[14px] py-3 rounded-full hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Cập nhật
              </button>
            </div>
          </div>
        </div>
      )}
      {showInterestsModal && (
        <TripPreferencesModal
          nested
          selectedInterests={selectedInterests}
          preferenceText={preferenceText}
          onToggleInterest={toggleInterest}
          onChangePreferenceText={setPreferenceText}
          onAutoSelectInterests={(matchedIds) => {
            setSelectedInterests((current) => Array.from(new Set([...current, ...matchedIds])));
          }}
          onClose={() => setShowInterestsModal(false)}
          onSave={() => setShowInterestsModal(false)}
        />
      )}
    </div>
  );
}


// Compatibility export
export const CreateTripMindtripModal = CreateTripCopilotModal;
export type { CreateTripCopilotModalProps as CreateTripMindtripModalProps };
