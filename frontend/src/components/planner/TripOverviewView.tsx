import '@/styles/workspace-surfaces.css';
// TripOverviewView - Updated with Ideas & 2-Stage PB09 Recommendations
import React, { useState, useMemo, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import {
  ChevronLeft, 
  ChevronRight,
  Clock,
  Utensils,
  Landmark, 
  Sparkles, 
  Lightbulb, 
  Calendar as CalendarIcon, 
  MapPin, 
  Info,
  Heart, 
  Leaf,
  Plus, 
  Car, 
  Mic, 
  X,
  Compass,
  Check,
  Search,
  SlidersHorizontal,
  Trash2,
  Star,
  MessageSquare,
  ReceiptText,
} from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import type { UserProfile } from '@/services/auth';
import { 
  pois as defaultAllPois, 
  normalizePois,
  normalizePoi, 
  normalizeCategory, 
  normalizeCity, 
  getDeterministicImage,
  type Poi,
  type PoiCity,
  type PoiCategory
} from '@/data/pois';
import { getPois, getAllPois } from '@/services/poi';
import { findInvalidProposalStops, proposalRejectionMessage } from '@/utils/copilotPoiGuard';
import { applyCopilotProposalSafely } from '@/utils/copilotApplyGuard';
import {
  evaluateTripFeasibility,
  feasibilityWarningSignature,
  hasSignificantRiskIncrease,
  requiresFeasibilityConfirmation,
  unavailableFeasibilityResult,
  type FeasibilityResult,
} from '@/utils/tripFeasibility';
import FeasibilityWarningDialog, { FeasibilitySummary } from './FeasibilityWarningDialog';
import { fetchJson } from '@/lib/api';
import AiThinkingDisclosure from '@/components/planner/AiThinkingDisclosure';
import AiStreamingShell from '@/components/planner/AiStreamingShell';
import AiPromptComposer from './AiPromptComposer';
import PoiMap from '@/components/poi/PoiMap';
import {
  calendarDaysInclusive,
  canonicalIsoDate,
  currentYearMonthValue,
  dateAt,
  dateKey,
  isValidIsoDate,
  tripWhenLabel,
} from '@/utils/tripDates';
import { AppPillButton } from '@/components/ui';
import PoiDetailSection from '@/components/poi/PoiDetailSection';
import ExplanationModal from '@/components/poi/ExplanationModal';
import type { PlannerRecommendationPoi } from './TripItineraryView';
const TripItineraryView = lazy(() => import('./TripItineraryView'));
import type { RecommendationScoreBreakdown } from '@/services/recommendations';
import TripNotificationsButton from './TripNotificationsButton';
import { evaluateCentralVietnamAdvisories } from '@/utils/centralVietnamAdvisories';
import { useSavedPlaces } from '@/context/SavedPlacesContext';
import { createCopilotRequestScope, streamCopilotChat, type CopilotSuggestedPoi } from '@/services/copilotService';
import {
  createEmptyItinerary,
  getTripItinerary,
  saveTripItinerary,
  stopFromPoi,
  type TripItinerary,
  type ItineraryDay,
  type ItineraryStop,
} from '@/services/itineraryService';
import {
  FormattedCopilotMessage,
  sanitizeCopilotReplyText,
  type CopilotAttachmentSummary,
  type CopilotChatMessageItem,
  type CopilotEntityLookupItem,
} from './copilotMessageMarkdown';
import ChatAttachmentMenu, { AttachmentThumbnail, StagedAttachmentChip } from './ChatAttachmentMenu';
import {
  fileToReadyAttachment,
  getAttachmentPlaceholder,
  getDefaultAttachmentPrompt,
  getPoiGreenScoreExplanation,
  sanitizeQuickReplyChips,
  toAttachmentSummary,
  type ReadyAttachment,
} from './chatAttachmentUtils';
import {
  MODAL_CATEGORY_TABS,
  buildUpdatedTripBudgetFields,
  normalizeCategoryBudgets,
  resolveSemanticBudgetTier,
  type CategoryBudgets,
} from './tripOverviewConstants';
import { TripWhereModal, TripWhenModal, TripWhoModal } from './TripParameterModals';
import TripBudgetModal from './TripBudgetModal';
import PlannerAddIdeasModal from './PlannerAddIdeasModal';
import TripLearnDrawer from './TripLearnDrawer';
import TripHeader from './TripHeader';
import PoiImage from '@/components/ui/PoiImage';
import RagSourceList from './RagSourceList';

export { FormattedCopilotMessage, type CopilotAttachmentSummary, type CopilotChatMessageItem };
export { parseCategoryBudgets, type CategoryBudgets } from './tripOverviewConstants';

export interface TripOverviewViewProps {
  trip: UserTrip;
  allPois?: Poi[];
  currentUser?: UserProfile | null;
  onBack: () => void;
  onOpenItineraryDetails?: () => void;
  onNavigateToTab?: (tab: 'ideas' | 'itinerary' | 'calendar') => void;
  onUpdateTrip?: (updatedTrip: UserTrip) => void;
  isCopilotDrawer?: boolean;
  onCloseCopilot?: () => void;
  initialItineraryPlan?: TripItinerary;
  onApplyItineraryPlan?: (plan: TripItinerary) => Promise<void> | void;
}

type RecommendedPoi = PlannerRecommendationPoi & {
  matchScore?: number;
  recommendationScoreBreakdown?: RecommendationScoreBreakdown | null;
};

interface PendingCopilotProposal {
  plan: TripItinerary | null;
  destination?: string;
  daysCount?: number;
  summary: string[];
}

// Backend always reports deltas; hide the badge when the schedule barely changed.
function hasVisibleGreenImpact(text?: string | null): boolean {
  return Boolean(text) && !/Chênh lệch phát thải:\s*\+?0(?:\.00)?\s*kg CO2e/i.test(text as string);
}

function hasVisibleBudgetImpact(text?: string | null): boolean {
  return Boolean(text) && !/Chênh lệch chi phí:\s*\+?0\s*₫/i.test(text as string);
}

function persistTripChatTranscript(tripId: string, messages: CopilotChatMessageItem[]) {
  try {
    const key = `greentrip_trip_copilot_${tripId}`;
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    const stored = Array.isArray(parsed) ? parsed as CopilotChatMessageItem[] : [];
    const byId = new Map(stored.map((message) => [message.id, message]));
    messages.forEach((message) => byId.set(message.id, message));
    const ordered = Array.from(byId.values()).sort((left, right) => {
      const leftTime = Number(left.id.match(/(\d+)$/)?.[1] || 0);
      const rightTime = Number(right.id.match(/(\d+)$/)?.[1] || 0);
      return leftTime - rightTime;
    });
    localStorage.setItem(key, JSON.stringify(ordered));
  } catch {
    // Keep the in-memory transcript available when browser storage is unavailable.
  }
}

export default function TripOverviewView({
  trip,
  allPois: allPoisProp,
  currentUser,
  onBack,
  onOpenItineraryDetails,
  onNavigateToTab,
  onUpdateTrip,
  isCopilotDrawer = false,
  onCloseCopilot,
  initialItineraryPlan,
  onApplyItineraryPlan,
}: TripOverviewViewProps) {
  const { savedIds, pendingIds, openCollectionPicker, places } = useSavedPlaces();
  const handleOpenSavedCollections = (_poiId: string, poi?: Poi) => {
    if (poi) openCollectionPicker(poi);
  };
  // Bộ dữ liệu POI hoàn chỉnh từ Explore / backend
  const [loadedPois, setLoadedPois] = useState<Poi[]>([]);

  useEffect(() => {
    if (allPoisProp !== undefined) {
      if (allPoisProp.length > 0) {
        setLoadedPois(allPoisProp);
      }
      return;
    }
    getAllPois()
      .then((res) => {
        const normalized = normalizePois(res.items);
        if (normalized.length > 0) {
          setLoadedPois(normalized);
        }
      })
      .catch((err) => {
        console.warn('TripOverviewView: fallback static pois:', err);
      });
  }, [allPoisProp]);

  const allPois = useMemo(() => {
    return loadedPois.length > 0 
      ? loadedPois 
      : (allPoisProp && allPoisProp.length > 0 ? allPoisProp : defaultAllPois);
  }, [loadedPois, allPoisProp]);
  // ─── STATE CỦA 4 POPUP ĐIỀU CHỈNH THÔNG SỐ CHUYẾN ĐI ───
  // 1. Popup Ở đâu
  const [showWhereModal, setShowWhereModal] = useState(false);
  const [whereTarget, setWhereTarget] = useState<string>(trip.destination || 'Đà Nẵng');
  const [byCar, setByCar] = useState(false);

  // 2. Popup Khi
  const [showWhenModal, setShowWhenModal] = useState(false);
  const [whenError, setWhenError] = useState<string | null>(null);
  const [whenTab, setWhenTab] = useState<'dates' | 'flex'>(() => {
    const canonical = canonicalIsoDate(trip.startDate);
    return trip.dateMode === 'flex' ? 'flex' : canonical ? 'dates' : 'flex';
  });
  const [rangeStart, setRangeStart] = useState<Date | null>(() => {
    const canonical = canonicalIsoDate(trip.startDate);
    return canonical ? new Date(`${canonical}T12:00:00`) : null;
  });
  const [rangeEnd, setRangeEnd] = useState<Date | null>(() => {
    const canonical = canonicalIsoDate(trip.startDate);
    return canonical ? new Date(`${dateAt(canonical, Math.max(0, (trip.daysCount || 1) - 1))}T12:00:00`) : null;
  });
  const [flexibleDays, setFlexibleDays] = useState(trip.daysCount || trip.flexibleDays || 4);
  const [selectedMonth, setSelectedMonth] = useState(() => trip.flexibleMonth || currentYearMonthValue());

  // 3. Popup Ai (Du khách)
  const [showWhoModal, setShowWhoModal] = useState(false);
  const [adults, setAdults] = useState(trip.peopleCount || 2);
  const [children, setChildren] = useState(0);
  const [infants, setInfants] = useState(0);
  const [pets, setPets] = useState(0);

  // 4. Popup Ngân sách 3 dòng độc lập (Ăn uống, Lưu trú, Hoạt động)
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showCustomSettings, setShowCustomSettings] = useState(false);
  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudgets>(() =>
    normalizeCategoryBudgets(trip.categoryBudgets, trip.budgetTier),
  );
  const [totalBudgetDraft, setTotalBudgetDraft] = useState<number | null>(() =>
    typeof trip.totalBudget === 'number' && Number.isSafeInteger(trip.totalBudget) && trip.totalBudget >= 0
      ? trip.totalBudget
      : null,
  );

  // Đồng bộ khi trip prop thay đổi
  useEffect(() => {
    const canonical = canonicalIsoDate(trip.startDate);
    const days = trip.daysCount || trip.flexibleDays || 4;
    setWhereTarget(trip.destination);
    setWhenTab(trip.dateMode === 'flex' ? 'flex' : canonical ? 'dates' : 'flex');
    setRangeStart(canonical ? new Date(`${canonical}T12:00:00`) : null);
    setRangeEnd(canonical ? new Date(`${dateAt(canonical, Math.max(0, days - 1))}T12:00:00`) : null);
    setFlexibleDays(days);
    setSelectedMonth(trip.flexibleMonth || (canonical ? canonical.slice(0, 7) : currentYearMonthValue()));
    setWhenError(null);
    setCategoryBudgets(normalizeCategoryBudgets(trip.categoryBudgets, trip.budgetTier));
    setTotalBudgetDraft(
      typeof trip.totalBudget === 'number' && Number.isSafeInteger(trip.totalBudget) && trip.totalBudget >= 0
        ? trip.totalBudget
        : null,
    );
    setAdults(trip.peopleCount || 2);
  }, [trip]);

  // Chat message state (PB14: In-Planner AI Travel Copilot)
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<ReadyAttachment | null>(null);
  const [isPlannerDesktopViewport, setIsPlannerDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const syncViewport = () => setIsPlannerDesktopViewport(media.matches);
    syncViewport();
    media.addEventListener('change', syncViewport);
    return () => media.removeEventListener('change', syncViewport);
  }, []);
  const [streamingText, setStreamingText] = useState('');
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [activeConstraints, setActiveConstraints] = useState<string[]>([]);
  const [tripMemory, setTripMemory] = useState<Record<string, string>>({});
  const [openEcoTipPoiId, setOpenEcoTipPoiId] = useState<string | null>(null);
  const [quickPrompts, setQuickPrompts] = useState<string[]>(() => {
    const dest = (trip.destination || '').toLowerCase();
    if (dest.includes('huế') && !dest.includes('đà nẵng')) {
      return [
        'Quán cafe ngắm hoàng hôn sông Hương?',
        'Đặc sản Cố đô Huế chuẩn vị bản địa?',
        'Lịch trình Huế nhẹ nhàng cho gia đình',
      ];
    }
    if (dest.includes('đà nẵng') && !dest.includes('huế')) {
      return [
        'Quán cafe yên tĩnh nhiều cây xanh ở Đà Nẵng?',
        'Ăn hải sản & đặc sản Đà Nẵng ở đâu ngon?',
        'Phương án đi Bán đảo Sơn Trà & Ngũ Hành Sơn',
      ];
    }
    return [
      'So sánh nhịp độ Đà Nẵng hay Huế hợp gu hơn?',
      'Gợi ý quán cafe chill yên tĩnh không ồn ào',
      'Chia lịch trình Đà Nẵng & Huế theo cụm gần nhau',
    ];
  });
  const requestScope = useRef(createCopilotRequestScope());
  const currentTripId = useRef(trip.id);
  currentTripId.current = trip.id;
  useEffect(() => {
    const scope = requestScope.current;
    setIsAiThinking(false);
    setStreamingText('');
    setStreamingStatus(null);
    return () => scope.cancel();
  }, [trip.id]);

  const [chatMessages, setChatMessages] = useState<CopilotChatMessageItem[]>(() => {
    try {
      const raw = localStorage.getItem(`greentrip_trip_copilot_${trip.id}`);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed as CopilotChatMessageItem[] : [];
    } catch {
      return [];
    }
  });
  const [pendingCopilotProposal, setPendingCopilotProposal] = useState<PendingCopilotProposal | null>(() => {
    try {
      const raw = localStorage.getItem(`greentrip_trip_copilot_proposal_${trip.id}`);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object' && 'summary' in parsed && Array.isArray(parsed.summary)) {
        return parsed as PendingCopilotProposal;
      }
    } catch {
      // Ignore an unavailable or invalid saved proposal.
    }
    return null;
  });

  useEffect(() => {
    persistTripChatTranscript(trip.id, chatMessages);
  }, [chatMessages, trip.id]);

  useEffect(() => {
    try {
      const key = `greentrip_trip_copilot_proposal_${trip.id}`;
      if (pendingCopilotProposal) {
        localStorage.setItem(key, JSON.stringify(pendingCopilotProposal));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // The proposal remains available in memory when browser storage is unavailable.
    }
  }, [pendingCopilotProposal, trip.id]);

  useEffect(() => {
    if (!isCopilotDrawer) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') (onCloseCopilot || onBack)();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isCopilotDrawer, onBack, onCloseCopilot]);

  const handleRemoveMemoryConstraint = (constraintKey: string) => {
    setActiveConstraints((prev) => prev.filter((c) => c !== constraintKey));
    setTripMemory((prev) => {
      const next = { ...prev };
      delete next[constraintKey];
      return next;
    });
  };

  const [actionCardIdx, setActionCardIdx] = useState<0 | 1>(0);
  const [showActionCards, setShowActionCards] = useState<boolean>(false);
  const [showLearnDrawer, setShowLearnDrawer] = useState<boolean>(false);

  // ─── TAB ĐIỀU HƯỚNG CỘT GIỮA CHUẨN EXPLORE (CHAT / LỊCH TRÌNH / Ý TƯỞNG) ───
  const [activeMainTab, setActiveMainTab] = useState<'chat' | 'itinerary' | 'ideas'>('chat');
  const [itineraryPlan, setItineraryPlan] = useState<TripItinerary>(() => initialItineraryPlan || createEmptyItinerary(trip));
  const [selectedItineraryDay, setSelectedItineraryDay] = useState<number | 'all'>('all');
  const [dayTargetForAdd, setDayTargetForAdd] = useState<number>(1);

  // Tải lịch trình chi tiết của chuyến đi
  useEffect(() => {
    let active = true;
    if (initialItineraryPlan?.trip_id === trip.id) {
      setItineraryPlan(initialItineraryPlan);
      return () => {
        active = false;
      };
    }
    getTripItinerary(trip.id).then((p) => {
      if (active && p) {
        setItineraryPlan(p);
      }
    }).catch((err) => {
      if ((err as { status?: number })?.status !== 404) {
        console.warn('Could not load trip itinerary:', err);
      }
    });
    return () => {
      active = false;
    };
  }, [initialItineraryPlan, trip.id]);

  const handleAddPoiToItinerary = (poi: Poi, dayNum: number = 1) => {
    const newStop = stopFromPoi(poi);
    const updatedDays = itineraryPlan.days.map((d) => {
      if (d.day_number === dayNum) {
        const stops = [...d.stops, newStop].map((s, idx) => ({ ...s, sequence: idx }));
        return {
          ...d,
          stops,
        };
      }
      return d;
    });
    const nextPlan = { ...itineraryPlan, days: updatedDays };
    setPendingCopilotProposal({
      plan: nextPlan,
      summary: [`Thêm ${poi.name} vào Ngày ${dayNum}.`],
    });
    setToastMessage('Đã tạo đề xuất; lịch chỉ thay đổi sau khi bạn xác nhận.');
  };

  const handleRemoveStopFromDay = (stopId: string, dayNum: number) => {
    const updatedDays = itineraryPlan.days.map((d) => {
      if (d.day_number === dayNum) {
        return {
          ...d,
          stops: d.stops.filter((s) => s.stop_id !== stopId),
        };
      }
      return d;
    });
    const nextPlan = { ...itineraryPlan, days: updatedDays };
    setPendingCopilotProposal({
      plan: nextPlan,
      summary: [`Xóa một điểm dừng khỏi Ngày ${dayNum}.`],
    });
  };

  const recordCopilotProposalStatus = (text: string) => {
    const message: CopilotChatMessageItem = {
      id: `ai-${Date.now()}`,
      sender: 'ai',
      text,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };
    persistTripChatTranscript(trip.id, [...chatMessages, message]);
    setChatMessages((previous) => [...previous, message]);
  };

  const [tripIdeas, setTripIdeas] = useState<string[]>(() => trip.ideas || []);
  const [isApplyingProposal, setIsApplyingProposal] = useState(false);
  const [pendingFeasibilityAction, setPendingFeasibilityAction] = useState<
    | { kind: 'assistant' | 'manual'; result: FeasibilityResult }
    | { kind: 'add-ideas'; ideas: string[]; addedPois: Poi[]; result: FeasibilityResult }
    | null
  >(null);
  const lastFeasibilitySignatureRef = useRef<string>('');
  const proposalApplyInFlightRef = useRef(false);
  const activeProposalContextRef = useRef({ tripId: trip.id, mounted: true });

  const evaluateIdeas = useCallback((ideaIds: string[], extraPois: Poi[] = []): FeasibilityResult => {
    try {
      const selectedPoiIds = Array.from(new Set(ideaIds));
      const mergedCatalog = [...allPois, ...extraPois];
      const byId = new Map<string, Poi>();
      mergedCatalog.forEach((poi) => {
        if (!byId.has(poi.id)) byId.set(poi.id, poi);
      });
      const confirmedStops = itineraryPlan.days.flatMap((day) =>
        day.stops
          .filter((stop) => stop.stop_type !== 'rest')
          .map((stop) => ({
            poi_id: stop.poi_id,
            stop_id: stop.stop_id,
            title: stop.title,
            day_number: day.day_number,
            duration_minutes: stop.duration_minutes,
            latitude: stop.latitude,
            longitude: stop.longitude,
            city: stop.city,
          })),
      );
      return evaluateTripFeasibility(trip, selectedPoiIds, Array.from(byId.values()), confirmedStops);
    } catch {
      return unavailableFeasibilityResult();
    }
  }, [trip, allPois, itineraryPlan]);

  const showFeasibilityUnavailableNotice = useCallback((result: FeasibilityResult): boolean => {
    if (result.status === 'INSUFFICIENT_DATA' && result.warnings.some((w) => w.code === 'FEASIBILITY_CHECK_UNAVAILABLE')) {
      setToastMessage('Chưa thể hoàn tất đánh giá khả thi; bạn vẫn có thể tiếp tục.');
      return true;
    }
    return false;
  }, []);

  const itineraryFeasibilityResult = useMemo(
    () => evaluateIdeas(tripIdeas),
    [evaluateIdeas, tripIdeas],
  );

  const continueScheduleEntry = useCallback(
    (_kind: 'assistant' | 'manual', result?: FeasibilityResult) => {
      if (result) {
        showFeasibilityUnavailableNotice(result);
      }
      if (onOpenItineraryDetails) {
        onOpenItineraryDetails();
      } else {
        setShowItineraryDrawer(true);
      }
    },
    [onOpenItineraryDetails, showFeasibilityUnavailableNotice],
  );

  const requestScheduleEntry = useCallback(
    (kind: 'assistant' | 'manual') => {
      const result = evaluateIdeas(tripIdeas);
      if (showFeasibilityUnavailableNotice(result)) {
        continueScheduleEntry(kind, result);
        return;
      }
      if (requiresFeasibilityConfirmation(result)) {
        setPendingFeasibilityAction({ kind, result });
        return;
      }
      continueScheduleEntry(kind, result);
    },
    [evaluateIdeas, tripIdeas, showFeasibilityUnavailableNotice, continueScheduleEntry],
  );

  const requestIdeaAddition = useCallback(
    (nextIdeas: string[], extraPois: Poi[] = []): boolean => {
      const before = evaluateIdeas(tripIdeas);
      const after = evaluateIdeas(nextIdeas, extraPois);
      if (showFeasibilityUnavailableNotice(after)) {
        return false;
      }
      const signature = feasibilityWarningSignature(after);
      if (hasSignificantRiskIncrease(before, after) && signature !== lastFeasibilitySignatureRef.current) {
        lastFeasibilitySignatureRef.current = signature;
        setPendingFeasibilityAction({ kind: 'add-ideas', ideas: nextIdeas, addedPois: extraPois, result: after });
        return true;
      }
      return false;
    },
    [evaluateIdeas, tripIdeas, showFeasibilityUnavailableNotice],
  );

  const confirmPendingFeasibilityAction = () => {
    if (!pendingFeasibilityAction) return;
    const action = pendingFeasibilityAction;
    setPendingFeasibilityAction(null);
    if (action.kind === 'add-ideas') {
      setTripIdeas(action.ideas);
      onUpdateTrip?.({ ...trip, ideas: action.ideas });
      return;
    }
    continueScheduleEntry(action.kind, action.result);
  };

  useEffect(() => {
    activeProposalContextRef.current = { tripId: trip.id, mounted: true };
    proposalApplyInFlightRef.current = false;
    setIsApplyingProposal(false);
    return () => {
      activeProposalContextRef.current.mounted = false;
    };
  }, [trip.id]);

  const rejectCopilotProposal = () => {
    if (proposalApplyInFlightRef.current) return;
    setPendingCopilotProposal(null);
    recordCopilotProposalStatus('Bạn đã từ chối đề xuất. Lịch trình hiện tại được giữ nguyên.');
  };

  const confirmCopilotProposal = async () => {
    if (!pendingCopilotProposal) return;
    const proposal = pendingCopilotProposal;
    const targetTripId = trip.id;
    const tokenAtStart =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem('access_token') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('access_token') : null)
        : null;
    const destination = proposal.destination || trip.destination;
    const daysCount = proposal.daysCount || proposal.plan?.days_count || trip.daysCount || 4;
    const isCurrentContext = () => {
      const currentToken =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('access_token') || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('access_token') : null)
          : null;
      return (
        activeProposalContextRef.current.mounted &&
        activeProposalContextRef.current.tripId === targetTripId &&
        currentToken === tokenAtStart
      );
    };

    await applyCopilotProposalSafely({
      proposal,
      inFlightRef: proposalApplyInFlightRef,
      isCurrent: isCurrentContext,
      validatePlan: (plan) =>
        findInvalidProposalStops(
          plan,
          itineraryPlan,
          allPois,
          proposal.destination || plan.destination || trip.destination,
        ),
      onApplyItineraryPlan,
      saveTripItinerary,
      onPendingChange: (pending) => {
        if (activeProposalContextRef.current.mounted && activeProposalContextRef.current.tripId === targetTripId) {
          setIsApplyingProposal(pending);
        }
      },
      onInvalidPlan: (invalidStops) => {
        setPendingCopilotProposal(null);
        const notice = proposalRejectionMessage(invalidStops);
        recordCopilotProposalStatus(notice);
        setToastMessage(notice);
      },
      onCommitted: () => {
        if (proposal.plan) {
          setItineraryPlan(proposal.plan);
        }
        if (proposal.destination || proposal.daysCount) {
          const existingIsoStart = canonicalIsoDate(trip.startDate);
          const preserveDates = trip.dateMode !== 'flex' && Boolean(existingIsoStart);
          const updatedTrip: UserTrip = {
            ...trip,
            destination,
            daysCount,
            ...(preserveDates
              ? { startDate: existingIsoStart || undefined, dateMode: 'dates' as const }
              : proposal.daysCount
                ? {
                    startDate: undefined,
                    dateMode: 'flex' as const,
                    flexibleDays: daysCount,
                    flexibleMonth: selectedMonth,
                    hasExplicitWhen: true,
                  }
                : {}),
            title: `Chuyến đi ${destination} (${daysCount} ngày)`,
          };
          setFlexibleDays(daysCount);
          setWhereTarget(destination);
          onUpdateTrip?.(updatedTrip);
        }
        setPendingCopilotProposal(null);
        recordCopilotProposalStatus('Bạn đã xác nhận áp dụng đề xuất này.');
        setToastMessage('Đã áp dụng đề xuất của GreenTrip AI.');
        setTimeout(() => setToastMessage(null), 3500);
      },
      onError: (message, error) => {
        const errMsg = error instanceof Error ? error.message : '';
        setToastMessage(
          errMsg.includes('quá khứ')
            ? 'Lịch trình đang ở ngày quá khứ — hãy bấm "Dời sang hôm nay" để lưu thay đổi.'
            : message
        );
      },
    });
  };

  // Tự động cuộn xuống khi có tin nhắn mới hoặc AI đang suy nghĩ
  useEffect(() => {
    if (chatMessages.length > 0 || isAiThinking) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, isAiThinking]);

  // Tab con kích hoạt khi bấm vào Ý tưởng hoặc Lịch
  const [activeRightDrawer, setActiveRightDrawer] = useState<'ideas' | 'calendar' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // ─── DANH SÁCH Ý TƯỞNG (IDEAS / WISHLIST) CỦA CHUYẾN ĐI ───
  // tripIdeas state is hoisted above feasibility hooks so evaluateIdeas/useMemo can reference it safely.

  // ─── STATE CHO GỢI Ý ĐỊA ĐIỂM (TOP 10 TỐI ƯU THEO BACKEND PB09) ───
const [recommendedPois, setRecommendedPois] = useState<RecommendedPoi[]>([]);
  const [recCategoryFilter, setRecCategoryFilter] = useState<'all' | 'quan-an' | 'di-tich' | 'canh-quan'>('all');
  const [isLoadingRecommendations, setIsLoadingRecommendations] = useState(false);
  const [recommendationTitle, setRecommendationTitle] = useState('Gợi ý cho bạn');
  const [recommendationSubtitle, setRecommendationSubtitle] = useState('Theo gu và hành trình của bạn.');
  const [explanationPoi, setExplanationPoi] = useState<{ id: string; name: string; snippet?: string } | null>(null);

  // State điều khiển Drawer Ý tưởng đã lưu (giữ nguyên gốc)
  const [showIdeasView, setShowIdeasView] = useState(false);

  // State điều khiển Drawer Lịch trình theo ngày (nhét phần lịch trình vào card chứa y hệt khi mở idea)
  const [showItineraryDrawer, setShowItineraryDrawer] = useState(false);

  // State điều khiển Modal "Thêm vào chuyến đi" (Add to trip)
  const [showAddIdeasModal, setShowAddIdeasModal] = useState(false);
  const [modalTab, setModalTab] = useState<'search' | 'saved' | 'custom'>('search');
  const [modalCity, setModalCity] = useState<'all' | 'Đà Nẵng' | 'Huế'>('all');
  const [modalSearch, setModalSearch] = useState('');
const [modalCategory, setModalCategory] = useState<string>('for-you');
  const [customIdeaInput, setCustomIdeaInput] = useState('');

  // State bản đồ & chọn POI chi tiết
  const [selectedMapPoiId, setSelectedMapPoiId] = useState<string | null>(null);
  const [hoveredMapPoiId, setHoveredMapPoiId] = useState<string | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleDebouncedHover = useCallback((id: string | null) => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (!id) {
      hoverTimerRef.current = setTimeout(() => {
        setHoveredMapPoiId(null);
      }, 120);
      return;
    }
    hoverTimerRef.current = setTimeout(() => {
        setHoveredMapPoiId(id);
      }, 180);
  }, []);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  useEffect(() => {
    if (Array.isArray(trip.ideas)) {
      setTripIdeas(trip.ideas);
    }
  }, [trip.ideas]);

  const handleToggleIdea = (poiId: string) => {
    setTripIdeas((prev) => {
      const next = prev.includes(poiId) ? prev.filter((id) => id !== poiId) : [...prev, poiId];
      if (onUpdateTrip) {
        onUpdateTrip({ ...trip, ideas: next });
      }
      return next;
    });
  };

  // Helper kiểm tra điểm đến linh hoạt
  const isDaNang = (c?: string) => /da\s*nang|đà\s*nẵng/i.test(c || '');
  const isHue = (c?: string) => /hue|huế/i.test(c || '');

  // Lọc POIs trên bản đồ Planner: Đồng bộ theo Copilot AI, Ý tưởng đã lưu & Lộ trình
  
  // 3 địa điểm khởi đầu tiêu biểu cho điểm đến
  const starterPois = useMemo(() => {
    const destCity = isHue(trip.destination) ? 'Huế' : 'Đà Nẵng';
    return allPois.filter((p) => normalizeCity(p.city) === destCity).slice(0, 3);
  }, [allPois, trip.destination]);
  const singleDestinationCity = useMemo<PoiCity | null>(() => {
    const lower = (trip.destination || '').toLowerCase();
    const hasHue = lower.includes('huế') || lower.includes('hue');
    const hasDn = lower.includes('đà nẵng') || lower.includes('da nang');
    if (hasHue && !hasDn) return 'Huế';
    if (hasDn && !hasHue) return 'Đà Nẵng';
    return null;
  }, [trip.destination]);

  const relevantPois = useMemo(() => {
    const map = new Map<string, Poi>();
    const matchesTripCity = (city?: string) =>
      !singleDestinationCity || !city || normalizeCity(city) === singleDestinationCity;

    // 1. POIs do AI Copilot gợi ý trong cuộc hội thoại
    recommendedPois.forEach((p) => {
      if (p.lat && p.lng && matchesTripCity(p.city)) map.set(p.id, p);
    });

    // 2. POIs trong Ý tưởng chuyến đi
    tripIdeas.forEach((id) => {
      const found = allPois.find((p) => p.id === id || p.name.toLowerCase() === id.toLowerCase());
      if (found && found.lat && found.lng && matchesTripCity(found.city)) map.set(found.id, found);
    });

    // 3. POIs trong Lịch trình chuyến đi (nếu có)
    itineraryPlan.days.flatMap((d) => d.stops).forEach((s) => {
      const found = allPois.find((p) => p.id === s.poi_id || p.name.toLowerCase() === s.title.toLowerCase());
      if (found && found.lat && found.lng) {
        map.set(found.id, found);
      } else if (s.latitude && s.longitude) {
        map.set(s.stop_id, {
          id: s.stop_id,
          name: s.title,
          city: (s.city || trip.destination) as PoiCity,
          category: (s.category || 'quan-an') as PoiCategory,
          address: s.address || '',
          lat: s.latitude,
          lng: s.longitude,
          rating: 4.8,
          isGreen: true,
        } as Poi);
      }
    });

    // 4. Nếu chưa có tin nhắn / ý tưởng nào, hiển thị các địa điểm xanh nổi bật của điểm đến
    if (map.size === 0) {
      const destCity = isHue(trip.destination) ? 'Huế' : 'Đà Nẵng';
      allPois.filter((p) => normalizeCity(p.city) === destCity).slice(0, 10).forEach((p) => {
        if (p.lat && p.lng) map.set(p.id, p);
      });
    }

    return Array.from(map.values());
  }, [allPois, tripIdeas, recommendedPois, itineraryPlan, trip.destination, singleDestinationCity]);

  // Bộ lọc danh mục địa điểm gợi ý hiển thị ở cột giữa
  const displayedRecommendedPois = useMemo(() => {
    if (recCategoryFilter === 'all') return recommendedPois;
    return recommendedPois.filter((p) => p.category === recCategoryFilter);
  }, [recommendedPois, recCategoryFilter]);

  // Danh sách các địa điểm trong Ý tưởng chuyến đi (tripIdeas)
  const ideaPois = useMemo(() => {
    return tripIdeas.map((id) => {
      // 1. Tìm trong allPois
      const foundInAll = allPois.find(
        (p) => p.id === id || p.name.toLowerCase() === id.toLowerCase()
      );
      if (foundInAll) return foundInAll;

      // 2. Tìm trong recommendedPois
      const foundInRec = recommendedPois.find(
        (p) => p.id === id || p.name.toLowerCase() === id.toLowerCase()
      );
      if (foundInRec) return foundInRec;

      // 3. Fallback cho custom idea hoặc POI thêm từ bên ngoài
      const cleanName = id.startsWith('custom-') ? id.replace(/^custom-\d+-?/, '') || id : id;
      const hueTrip = isHue(trip.destination);
      return {
        id,
        name: cleanName,
        category: 'canh-quan' as const,
        city: (hueTrip ? 'Huế' : 'Đà Nẵng') as PoiCity,
        lat: hueTrip ? 16.4637 : 16.0544,
        lng: hueTrip ? 107.5909 : 108.2022,
        image: 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/ce249bef-0477-4a46-a19c-735b3db10498.webp',
        description: 'Địa điểm bạn đã thêm vào ý tưởng chuyến đi.',
        rating: 4.8,
        visitDuration: '1–2 giờ',
        isGreen: false,
        ecoScore: 85,
      };
    });
  }, [tripIdeas, allPois, recommendedPois, trip.destination]);

  // POI đang được chọn để mở Card chi tiết lớn (PoiDetailSection) tái sử dụng chuẩn trang Explore
  const selectedPoi = useMemo(() => {
    if (!selectedMapPoiId) return null;
    // 1. Tìm trong allPois để lấy dữ liệu gốc đầy đủ (5 ảnh gallery, địa chỉ, tabs, mô tả...)
    const fullPoi = allPois.find(
      (p) => p.id === selectedMapPoiId || p.name.toLowerCase() === selectedMapPoiId.toLowerCase()
    );
    // 2. Tìm trong recommendedPois để lấy thêm matchScore nếu có
    const recPoi = recommendedPois.find(
      (p) => p.id === selectedMapPoiId || (fullPoi && p.name.toLowerCase() === fullPoi.name.toLowerCase())
    );
    if (fullPoi) {
      return {
        ...fullPoi,
        matchScore: recPoi?.matchScore ?? (fullPoi as RecommendedPoi).matchScore,
      };
    }
    const ideaPoi = ideaPois.find((p) => p.id === selectedMapPoiId || p.name.toLowerCase() === selectedMapPoiId.toLowerCase());
    return recPoi || ideaPoi || relevantPois.find((p) => p.id === selectedMapPoiId) || null;
  }, [allPois, relevantPois, recommendedPois, ideaPois, selectedMapPoiId]);

  // Gọi trực tiếp Backend API (/v1/recommendations/poi) khi Điểm đến, Ngân sách hoặc Ý tưởng thay đổi
  useEffect(() => {
    let isCancelled = false;

    async function fetchBackendRecommendations() {
      setIsLoadingRecommendations(true);
      try {
        const payload = {
          destination: trip.destination || 'Đà Nẵng & Huế',
          interests: Array.from(new Set([
            ...(trip.recommendationTripData?.preferences ?? trip.preferences ?? []),
            ...(trip.preferenceText?.trim() ? [trip.preferenceText.trim()] : []),
          ])),
          budget_tier: categoryBudgets.activities !== 'any' ? categoryBudgets.activities : (categoryBudgets.dining !== 'any' ? categoryBudgets.dining : 'any'),
          trip_days: trip.daysCount || 4,
          ideas: tripIdeas.map((id) => {
            const found = allPois.find((p) => p.id === id);
            return found ? found.name : id;
          }),
          exclude_lodging: true,
          top_k: 10,
          ...(trip.recommendationTripData ? { trip_data: trip.recommendationTripData } : {}),
        };

        interface RecommendedPoiApiItem {
          poi_id?: string;
          name: string;
          category_name?: string | null;
          city?: string | null;
          lat?: number | null;
          lng?: number | null;
          image?: string | null;
          explanation_snippet?: string | null;
          satisfaction_score?: number | null;
          is_green?: boolean | null;
          green_score?: number | null;
          estimated_cost?: number | null;
          match_score?: number | null;
          score_breakdown?: RecommendationScoreBreakdown | null;
        }

        const res = await fetchJson<{ status: string; total: number; data: RecommendedPoiApiItem[] }>(
          '/v1/recommendations/poi',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );

        if (isCancelled) return;

        if (res && res.data && res.data.length > 0) {
          const mapped: RecommendedPoi[] = res.data.map((item, idx) => {
            const foundLocal = allPois.find(
              (p) => p.id === item.poi_id || p.name.toLowerCase() === item.name.toLowerCase()
            );
            const category = normalizeCategory(item.category_name);
            const city = normalizeCity(item.city);
            return {
              ...(foundLocal || {}),
              id: foundLocal?.id || item.poi_id || `rec-${idx}`,
              name: foundLocal?.name || item.name,
              category: foundLocal?.category || category,
              city: foundLocal?.city || city,
              lat: item.lat || foundLocal?.lat || 16.0,
              lng: item.lng || foundLocal?.lng || 108.0,
              image: item.image || foundLocal?.image || getDeterministicImage(item.name, item.poi_id || idx, category, city),
              imageSourceAvailable: Boolean(item.image?.trim()) || foundLocal?.imageSourceAvailable === true,
              description: foundLocal?.description || item.explanation_snippet || 'Địa điểm hấp dẫn cho chuyến đi của bạn.',
              rating: item.satisfaction_score || foundLocal?.rating || 4.6,
              visitDuration: foundLocal?.visitDuration || '1–2 giờ',
              isGreen: typeof item.is_green === 'boolean'
                ? item.is_green
                : (foundLocal?.isGreen ?? (item.green_score ? (item.green_score > 1 ? item.green_score >= 75 : item.green_score >= 0.75) : false)),
              ecoScore: (() => {
                const rawGreen = item.green_score ?? 0.85;
                return Math.round(rawGreen <= 1 ? rawGreen * 100 : rawGreen);
              })(),
              estimatedCost: item.estimated_cost || foundLocal?.estimatedCost || 50000,
              matchScore: typeof item.match_score === 'number' ? Math.round(item.match_score) : undefined,
              recommendationScoreBreakdown: item.score_breakdown,
              recommendationEstimatedCost: item.estimated_cost,
            };
          });

          setRecommendedPois(mapped.slice(0, 10));
          setRecommendationTitle('Gợi ý cho bạn');
          setRecommendationSubtitle('Theo gu và hành trình của bạn.');
          setIsLoadingRecommendations(false);
          return;
        }
      } catch (err) {
        console.warn('Backend recommendation fetch error, using local fallback:', err);
      }

      if (isCancelled) return;

      // Fallback cục bộ nếu backend chưa kịp phản hồi
      const rawPois = allPois;
      const dest = trip.destination || '';
      const hasDn = isDaNang(dest);
      const hasHue = isHue(dest);

      let destinationPois = rawPois;
      if (hasDn && hasHue) destinationPois = rawPois;
      else if (hasHue) destinationPois = rawPois.filter((p) => isHue(p.city));
      else if (hasDn) destinationPois = rawPois.filter((p) => isDaNang(p.city));
      if (destinationPois.length === 0) destinationPois = rawPois;

      // Lọc theo ngân sách riêng từng danh mục (loại lưu trú khỏi gợi ý tham quan/ăn uống)
      const ranked = [...destinationPois].filter((p) => {
        if (p.category === 'luu-tru') return false;
        const cost = p.estimatedCost ?? 0;
        if (p.category === 'quan-an') {
          if (categoryBudgets.dining === '$') return cost <= 120000;
          if (categoryBudgets.dining === '$$') return cost >= 80000 && cost <= 350000;
          if (categoryBudgets.dining === '$$$') return cost >= 300000;
          return true;
        } else {
          if (categoryBudgets.activities === '$') return cost <= 100000;
          if (categoryBudgets.activities === '$$') return cost >= 80000 && cost <= 450000;
          if (categoryBudgets.activities === '$$$') return cost >= 400000;
          return true;
        }
      });
      ranked.sort((a, b) => (b.rating || 0) - (a.rating || 0));

      setRecommendedPois(ranked.slice(0, 10));
      setRecommendationTitle(`Top 10 địa điểm gợi ý cho ${trip.destination}`);
      setRecommendationSubtitle(`Được tối ưu tự động dựa trên mức ngân sách & điểm đến của bạn.`);
      setIsLoadingRecommendations(false);
    }

    void fetchBackendRecommendations();

    return () => {
      isCancelled = true;
    };
  }, [
    trip.destination,
    trip.daysCount,
    trip.preferences,
    trip.preferenceText,
    trip.recommendationTripData,
    categoryBudgets.dining,
    categoryBudgets.lodging,
    categoryBudgets.activities,
    tripIdeas,
  ]);

  const getRecommendationReason = (poi: Poi) => {
    let text = poi.description || 'Địa điểm hấp dẫn cho hành trình của bạn.';
    text = text.replace(/📍\s*/g, '');
    // Làm sạch từ khóa phụ trong ngoặc đơn rườm rà từ scraper/Google Maps
    text = text.replace(/\s*\([^)]*(?:Cây Cầu|Phun Lửa|Độc Nhất|Vô Nhị|check-in|view đẹp|nổi tiếng|Công Viên Biển)[^)]*\)/gi, '');
    text = text.replace(/Cùng khu vực với ['"]?([^'",(]+)['"]?\s*\(trong bán kính ~?([0-9.]+)km\):?(?:\s*[^:]+:)?\s*/gi, 'Cách $1 ~$2km. ');
    text = text.replace(/Thuận tiện kết hợp cùng cụm di chuyển với ['"]?([^'",]+)['"]?:?(?:\s*[^:]+:)?\s*/gi, 'Gần $1. ');
    text = text.replace(/Cùng trung tâm thành phố, rất tiện ghé thăm sau ['"]?([^'",]+)['"]?:?(?:\s*[^:]+:)?\s*/gi, 'Tiện ghé sau $1. ');
    text = text.replace(/Ngay gần\s+([^–-]+)[–-][^.]+\.\s*/gi, 'Ngay gần $1. ');
    text = text.replace(/Cách\s+([^–-]+)[–-][^.]+\s+~([0-9.]+km)/gi, 'Cách $1 ~$2');
    text = text.replace(/Trải nghiệm nổi bật tại\s+[^:]+:\s*/gi, '');
    text = text.replace(/tại\s+Da\s*Nang\s*:\s*/gi, '');
    text = text.replace(/tại\s+Đà\s*Nẵng\s*:\s*/gi, '');
    text = text.replace(/tại\s+Huế\s*:\s*/gi, '');
    text = text.replace(/\(phân khúc[^)]*\):\s*/gi, '');
    text = text.replace(/\(phân khúc[^)]*\)/gi, '');
    text = text.replace(/\(\d+(\.\d+)?\s*[★⭐]?\)/gi, '');
    text = text.replace(/\s{2,}/g, ' ').trim();
    return text;
  };

  // ─── LỌC POIS CHO MODAL "THÊM VÀO CHUYẾN ĐI" (ADD TO TRIP MODAL) ───
  const modalFilteredPois = useMemo(() => {
    let list: Poi[] = [];

    // Tab "Đã thích" (Favorites từ Thiện's SavedPlacesContext & trip.savedPlaces)
    if (modalTab === 'saved') {
      let favSet = new Set<string>();
      try {
        const rawFav = localStorage.getItem('greentrip_favorites');
        if (rawFav) favSet = new Set<string>(JSON.parse(rawFav));
      } catch (e) {
        console.error(e);
      }
      const tripSavedSet = new Set<string>(trip.savedPlaces || []);
      const poisFromAll = allPois.filter(
        (p) => savedIds.has(String(p.id)) || savedIds.has(p.name) || favSet.has(String(p.id)) || favSet.has(p.name) || tripSavedSet.has(String(p.id))
      );
      const normalizedBackendPlaces = (places || [])
        .map((item) => normalizePoi(item, true))
        .filter((p): p is Poi => p !== null && !poisFromAll.some((ap) => String(ap.id) === String(p.id)));
      list = [...poisFromAll, ...normalizedBackendPlaces];
    } else {
      list = allPois;
    }

    // 1. Lọc theo Thành phố
    if (modalCity === 'Đà Nẵng') {
      list = list.filter((p) => isDaNang(p.city));
    } else if (modalCity === 'Huế') {
      list = list.filter((p) => isHue(p.city));
    }

    // 2. Lọc theo Danh mục chuẩn Explore & Mindtrip
    if (modalCategory === 'for-you') {
      list = [...list].sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
    } else if (modalCategory === 'di-tich') {
      list = list.filter((p) => p.category === 'di-tich');
    } else if (modalCategory === 'canh-quan' || modalCategory === 'scenic') {
      list = list.filter((p) => p.category === 'canh-quan');
    } else if (modalCategory === 'chua') {
      list = list.filter((p) => p.category === 'chua');
    } else if (modalCategory === 'quan-an' || modalCategory === 'restaurants') {
      list = list.filter((p) => p.category === 'quan-an');
    } else if (modalCategory === 'luu-tru') {
      list = list.filter((p) => p.category === 'luu-tru');
    } else if (modalCategory === 'experiences') {
      list = list.filter((p) => p.category === 'di-tich' || p.category === 'chua');
    }

    // 3. Lọc theo từ khóa tìm kiếm
    if (modalSearch.trim()) {
      const q = modalSearch.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q)
      );
    }

    return list;
  }, [allPois, places, savedIds, modalCity, modalCategory, modalSearch, modalTab, tripIdeas, isDaNang, isHue, trip.savedPlaces]);

  // Tiêu đề lớn hiển thị (ưu tiên tên riêng người dùng đặt, nếu không fallback theo điểm đến)
  const cleanTitle = trip.title?.trim();
  const isGibberish = !cleanTitle || cleanTitle.length < 3 || cleanTitle.toLowerCase() === 'ư' || cleanTitle.toLowerCase() === 'a';
  const _displayTitle = isGibberish ? `Chuyến đi ${trip.destination || 'Đà Nẵng & Huế'}` : cleanTitle;

  // Rút gọn ngày bắt đầu cho viên thuốc metadata (ví dụ: "Từ 2 thg 11")
  const _formatDateBrief = (dateStr?: string) => {
    if (!dateStr) return 'Từ 2 thg 11';
    const match = dateStr.match(/^(\d+)\s*-\s*\d+\s+thg\s+(\d+)/i);
    if (match) return `Từ ${match[1]} thg ${match[2]}`;
    if (dateStr.toLowerCase().startsWith('từ')) return dateStr;
    const parts = dateStr.split('-');
    if (parts.length > 0 && parts[0].trim()) return `Từ ${parts[0].trim()}`;
    return dateStr;
  };
  const getBudgetBrief = () => {
    const { dining, lodging, activities } = categoryBudgets;
    if (dining === 'any' && lodging === 'any' && activities === 'any') return 'Ngân sách';
    const activeTiers = [dining, lodging, activities].filter((t) => t !== 'any');
    if (activeTiers.length === 0) return 'Ngân sách';
    return Array.from(new Set(activeTiers)).join('/');
  };
  const _budgetBriefText = getBudgetBrief();

  // ─── CÁC HÀM CẬP NHẬT THÔNG SỐ KHI BẤM NÚT "CẬP NHẬT" ───
  // 1. Cập nhật Điểm đến
  const handleSaveWhere = () => {
    const norm = whereTarget.trim() || 'Đà Nẵng';
    const isAutoTitle = !trip.title?.trim() || /^Chuyến đi\b/i.test(trip.title.trim());
    const updated: UserTrip = {
      ...trip,
      destination: norm,
      title: isAutoTitle ? `Chuyến đi ${norm}` : trip.title,
    };
    onUpdateTrip?.(updated);
    setShowWhereModal(false);
  };

  // 2. Cập nhật Thời gian
  const handleSaveWhen = () => {
    setWhenError(null);
    if (whenTab === 'dates') {
      if (!rangeStart) {
        setWhenError('Vui lòng chọn ngày khởi hành.');
        return;
      }
      const effectiveEnd = rangeEnd ?? rangeStart;
      const diffDays = calendarDaysInclusive(rangeStart, effectiveEnd);
      if (diffDays < 1) {
        setWhenError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
        return;
      }
      if (diffDays > 31) {
        setWhenError('Chuyến đi hỗ trợ tối đa 31 ngày.');
        return;
      }
      const isoStart = dateKey(rangeStart);
      if (!isValidIsoDate(isoStart)) {
        setWhenError('Ngày bắt đầu không hợp lệ.');
        return;
      }
      const isAutoTitle = !trip.title?.trim() || /^Chuyến đi\b/i.test(trip.title.trim());
      const updated: UserTrip = {
        ...trip,
        startDate: isoStart,
        dateMode: 'dates',
        daysCount: diffDays,
        flexibleDays: diffDays,
        hasExplicitWhen: true,
        title: isAutoTitle ? `Chuyến đi ${trip.destination}` : trip.title,
      };
      onUpdateTrip?.(updated);
      setShowWhenModal(false);
      return;
    }

    if (!Number.isInteger(flexibleDays) || flexibleDays < 1 || flexibleDays > 31) {
      setWhenError('Số ngày linh hoạt phải từ 1 đến 31.');
      return;
    }
    const isAutoTitle = !trip.title?.trim() || /^Chuyến đi\b/i.test(trip.title.trim());
    const updated: UserTrip = {
      ...trip,
      startDate: undefined,
      dateMode: 'flex',
      daysCount: flexibleDays,
      flexibleDays,
      flexibleMonth: selectedMonth,
      hasExplicitWhen: true,
      title: isAutoTitle ? `Chuyến đi ${trip.destination}` : trip.title,
    };
    onUpdateTrip?.(updated);
    setShowWhenModal(false);
  };

  // 3. Cập nhật Du khách
  const handleSaveWho = () => {
    const totalGuests = Math.max(1, adults + children + infants + pets);
    const updated: UserTrip = {
      ...trip,
      peopleCount: totalGuests,
      hasExplicitWho: true,
    };
    onUpdateTrip?.(updated);
    setShowWhoModal(false);
  };

  // 4. Cập nhật Ngân sách 3 dòng + tổng ngân sách nhóm (B_max)
  const handleSaveBudget = () => {
    const budgetFields = buildUpdatedTripBudgetFields(trip, categoryBudgets, totalBudgetDraft);
    const updated: UserTrip = {
      ...trip,
      ...budgetFields,
    };
    onUpdateTrip?.(updated);
    setShowBudgetModal(false);
  };

  // Kiểm tra địa điểm Copilot đề xuất đã được lưu trong Ý tưởng hay chưa
  const isPoiSavedInIdeas = useCallback(
    (poi: CopilotSuggestedPoi | Poi | { id: string; name: string }) => {
      return tripIdeas.some(
        (id) => id === poi.id || id.toLowerCase() === poi.name.toLowerCase()
      );
    },
    [tripIdeas]
  );

  // Thêm địa điểm được gợi ý vào danh sách Ý tưởng chuyến đi (không tự tạo stop lịch trình)
  const handleAddRecommendedPoi = (poi: Poi) => {
    const alreadySaved = tripIdeas.some(
      (id) => id === poi.id || id.toLowerCase() === poi.name.toLowerCase()
    );
    if (alreadySaved) return;
    const next = [...tripIdeas, poi.id || poi.name];
    if (requestIdeaAddition(next, [poi])) return;
    setTripIdeas(next);
    onUpdateTrip?.({ ...trip, ideas: next });
    setHoveredMapPoiId(poi.id);
    setToastMessage(`Đã thêm "${poi.name}" vào danh sách Ý tưởng!`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Thêm địa điểm do Copilot gợi ý trực tiếp vào Ý tưởng chuyến đi
  const handleSaveCopilotPoiToIdeas = (poi: CopilotSuggestedPoi | Poi) => {
    const matched = allPois.find((p) => p.id === poi.id);
    if (matched) {
      handleAddRecommendedPoi(matched);
      return;
    }
    const alreadySaved = tripIdeas.some(
      (id) => id === poi.id || id.toLowerCase() === poi.name.toLowerCase()
    );
    if (alreadySaved) return;

    const nextIdeas = [...tripIdeas, poi.id || poi.name];
    setTripIdeas(nextIdeas);
    if (onUpdateTrip) {
      onUpdateTrip({
        ...trip,
        ideas: nextIdeas,
      });
    }
    setHoveredMapPoiId(poi.id);
    setToastMessage(`Đã thêm "${poi.name}" vào danh sách Ý tưởng!`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Thêm trực tiếp địa điểm từ thẻ Copilot vào Ngày X trong Kế hoạch chi tiết
  const handleAddCopilotPoiToDay = (p: CopilotSuggestedPoi, targetDayNum: number = 1) => {
    const matchedFullPoi = allPois.find(
      (ap) => ap.id === p.id || ap.name.toLowerCase() === p.name.toLowerCase()
    );
    const poiForStop: Poi = matchedFullPoi || {
      id: p.id,
      name: p.name,
      category: normalizeCategory(p.category),
      city: normalizeCity(p.city || trip.destination),
      lat: p.lat || 16.0615,
      lng: p.lng || 108.2235,
      image: p.image_url || getDeterministicImage(p.name, p.id, normalizeCategory(p.category), trip.destination),
      description: p.kg_explanation || p.swap_reason || p.address,
      address: p.address,
      rating: p.rating || 4.8,
      visitDuration: '1–2 giờ',
      isGreen: (p.green_score || 90) >= 80,
      ecoScore: p.green_score || 90,
      estimatedCost: p.estimated_cost ?? 0,
    };
    handleAddPoiToItinerary(poiForStop, targetDayNum);
    setSelectedMapPoiId(poiForStop.id);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Bảng tra cứu thực thể cho Inline Entity Linking trong tin nhắn Copilot (khóa theo tỉnh khi đi 1 thành phố)
  const chatEntityLookup = useMemo(() => {
    const map = new Map<string, CopilotEntityLookupItem>();
    const matchesCity = (city?: string) =>
      !singleDestinationCity || !city || normalizeCity(city) === singleDestinationCity;

    allPois.forEach((p) => {
      if (matchesCity(p.city)) map.set(p.id, { id: p.id, name: p.name, city: p.city });
    });
    recommendedPois.forEach((p) => {
      if (matchesCity(p.city)) map.set(p.id, { id: p.id, name: p.name, city: p.city });
    });
    chatMessages.forEach((m) => {
      (m.suggestedPois || []).forEach((sp) => {
        const found = allPois.find(
          (ap) => ap.id === sp.id || ap.name.toLowerCase() === sp.name.toLowerCase()
        );
        const cityVal = sp.city || found?.city;
        if (!matchesCity(cityVal)) return;
        const targetId = found ? found.id : sp.id;
        map.set(targetId, { id: targetId, name: sp.name, city: cityVal });
      });
    });
    return Array.from(map.values());
  }, [allPois, recommendedPois, chatMessages, singleDestinationCity]);

  // Đường nối thứ tự điểm dừng (1 -> 2 -> 3) trên PoiMap khi Copilot trả về gợi ý
  const { copilotRouteCoordinates, copilotNumberedOrderMap } = useMemo(() => {
    const lastAiWithPois = [...chatMessages]
      .reverse()
      .find((m) => m.sender === 'ai' && m.suggestedPois && m.suggestedPois.length >= 2);
    const coords: [number, number][] = [];
    const orderMap = new Map<string, number>();
    if (lastAiWithPois && lastAiWithPois.suggestedPois) {
      lastAiWithPois.suggestedPois.forEach((sp, idx) => {
        const matched = relevantPois.find(
          (rp) => rp.id === sp.id || rp.name.toLowerCase() === sp.name.toLowerCase()
        );
        const lat = matched?.lat || sp.lat;
        const lng = matched?.lng || sp.lng;
        const keyId = matched?.id || sp.id;
        if (lat && lng) {
          coords.push([lat, lng]);
          orderMap.set(keyId, idx + 1);
        }
      });
    }
    return { copilotRouteCoordinates: coords, copilotNumberedOrderMap: orderMap };
  }, [chatMessages, relevantPois]);

  // Xử lý gửi tin nhắn trò chuyện với Trợ lý AI Copilot (PB14 + Multimodal Attachments)
  const handleSendChatMessage = async (overridePrompt?: string, readyAttachment?: ReadyAttachment) => {
    const activeAttachment = readyAttachment ?? pendingAttachment ?? undefined;
    const typedPrompt = (overridePrompt ?? chatInput).trim();
    const promptToSend = typedPrompt || (activeAttachment ? getDefaultAttachmentPrompt(activeAttachment) : '');
    if ((!promptToSend && !activeAttachment) || isAiThinking) return;

    const activeRequest = requestScope.current.start();
    const requestTripId = trip.id;
    const isCurrent = () => activeRequest.isCurrent() && currentTripId.current === requestTripId;
    const userMsgId = `user-${Date.now()}`;
    const newUserMsg: CopilotChatMessageItem = {
      id: userMsgId,
      sender: 'user',
      text: promptToSend,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      attachment: activeAttachment ? toAttachmentSummary(activeAttachment) : undefined,
    };

    const historyForRequest = chatMessages.slice(-8).map((m) => ({
      role: m.sender === 'user' ? 'user' : 'assistant',
      content: m.text,
    }));

    persistTripChatTranscript(trip.id, [...chatMessages, newUserMsg]);
    const suggestedPlacesHistory = Array.from(
      new Set(
        chatMessages
          .filter((m) => m.sender === 'ai')
          .flatMap((m) => (m.suggestedPois || []).map((p) => p.name?.trim() || ''))
          .filter(Boolean)
      )
    ).slice(-30);

    const resolvedBudgetTier = typeof resolveSemanticBudgetTier === 'function'
      ? resolveSemanticBudgetTier(categoryBudgets, trip.budgetTier)
      : (trip.budgetTier === 'budget' || trip.budgetTier === 'standard' || trip.budgetTier === 'luxury'
          ? trip.budgetTier
          : 'standard');

    setChatMessages((prev) => [...prev, newUserMsg]);
    setChatInput('');
    setPendingAttachment(null);
    setStreamingText('');
    setStreamingStatus(null);
    setIsAiThinking(true);

    try {
      const res = await streamCopilotChat(
        {
          message: promptToSend,
          attachment: activeAttachment?.payload,
          trip_context: {
            destination: trip.destination || 'Đà Nẵng & Huế',
            days_count: trip.daysCount || 4,
            current_day: dayTargetForAdd || 1,
            traveler_name: currentUser?.full_name?.trim() || undefined,
            companions:
              children + infants > 0
                ? 'Gia đình có trẻ nhỏ'
                : (trip.peopleCount || adults) > 2
                  ? `Nhóm ${trip.peopleCount || adults} người`
                  : undefined,
            saved_ideas: tripIdeas,
            suggested_places: suggestedPlacesHistory,
            total_budget: trip.totalBudget && trip.totalBudget > 0 ? trip.totalBudget : undefined,
            num_people: trip.peopleCount || 2,
            budget_tier: resolvedBudgetTier,
            active_constraints: activeConstraints,
            trip_memory: tripMemory,
            conversation_history: historyForRequest,
            current_itinerary_state: itineraryPlan.days as unknown as Array<Record<string, unknown>>,
          },
        },
        {
          signal: activeRequest.signal,
          onStatus: (statusMsg) => { if (isCurrent()) setStreamingStatus(statusMsg); },
          onDelta: (chunk) => { if (isCurrent()) setStreamingText((prev) => prev + chunk); },
        }
      );

      if (!isCurrent()) return;
      // 1. Đồng bộ Multi-turn Session Memory & Active Constraints (MVP #3)
      if (res.detected_constraints) {
        setActiveConstraints(res.detected_constraints);
      }
      if (res.trip_memory) {
        setTripMemory(res.trip_memory);
      }

      // 2. Đồng bộ gợi ý địa điểm của Copilot lên Bản đồ PoiMap ngay lập tức (MVP #2 & #4)
      if (res.suggested_pois && res.suggested_pois.length > 0) {
        // T079: only catalog-verified POIs reach the map; never synthesize a POI with substitute coordinates.
        const verifiedSuggestions = res.suggested_pois.filter((sp) => allPois.some((ap) => ap.id === sp.id));
        const mappedCopilotPois: Poi[] = verifiedSuggestions.map((sp) => {
          const foundInAll = allPois.find((ap) => ap.id === sp.id)!;
          return {
            ...foundInAll,
            lat: foundInAll.lat ?? sp.lat ?? 0,
            lng: foundInAll.lng ?? sp.lng ?? 0,
            description: sp.kg_explanation || sp.swap_reason || foundInAll.description || sp.address,
            address: sp.address || foundInAll.address || '',
            isGreen: (sp.green_score || foundInAll.ecoScore || 90) >= 80,
            ecoScore: sp.green_score || foundInAll.ecoScore || 90,
            estimatedCost: sp.estimated_cost ?? foundInAll.estimatedCost ?? 0,
          };
        });
        setRecommendedPois(mappedCopilotPois);
      }

      // 3. Đồng bộ Conversational Trip Mutation: cập nhật Header + lưu Itinerary (MVP #1)
      let hasMutated = false;
      let proposalRejectionNotice: string | null = null;
      let proposedPlan: TripItinerary | null = null;
      let proposedDestination: string | undefined;
      let proposedDaysCount: number | undefined;
      if (res.updated_itinerary_state && res.updated_itinerary_state.length > 0) {
        hasMutated = true;
        const seenStopIds = new Set<string>();
        const toHHMM = (raw: unknown): string | null => {
          if (typeof raw !== 'string') return null;
          const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
          if (!m) return null;
          const hh = Number(m[1]);
          const mm = Number(m[2]);
          if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
          return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        };

        const sortedRawDays = [...res.updated_itinerary_state].sort(
          (a, b) => Number(a.day_number || a.day || 0) - Number(b.day_number || b.day || 0)
        );
        const nextDays: ItineraryDay[] = sortedRawDays.map((rawDay, idx) => {
          const dayNum = idx + 1;
          const existingDay = itineraryPlan.days.find((d) => d.day_number === dayNum);
          const rawStops = Array.isArray(rawDay.stops)
            ? (rawDay.stops as Array<Record<string, unknown>>)
            : [];
          const scheduledRanges: Array<[string, string]> = [];
          const normalizedStops: ItineraryStop[] = rawStops.map((st, sIdx) => {
            let stopId = String(st.stop_id || st.poi_id || `mut-d${dayNum}-s${sIdx}`);
            if (seenStopIds.has(stopId)) stopId = `${stopId}-d${dayNum}-s${sIdx}`;
            seenStopIds.add(stopId);

            let startTime = toHHMM(st.start_time);
            let endTime = toHHMM(st.end_time);
            if (!startTime || !endTime || endTime <= startTime) {
              startTime = null;
              endTime = null;
            } else if (scheduledRanges.some(([rs, re]) => startTime! < re && rs < endTime!)) {
              // Avoid 422 overlap rejection when prepending mutated stops into existing day
              startTime = null;
              endTime = null;
            } else {
              scheduledRanges.push([startTime, endTime]);
            }

            const rawDur = Number(st.duration_minutes ?? st.duration_mins);
            const durationMinutes = Number.isFinite(rawDur) && rawDur > 0 && rawDur <= 1440 ? Math.round(rawDur) : 120;
            const rawType = st.stop_type;
            const stopType = rawType === 'rest' || rawType === 'custom' ? rawType : 'poi';
            const rawSource = st.source;
            const source = rawSource === 'idea' || rawSource === 'manual' ? rawSource : 'assistant';

            return {
              stop_id: stopId,
              poi_id: st.poi_id ? String(st.poi_id) : null,
              title: String(st.title || st.name || 'Điểm dừng lịch trình').slice(0, 200),
              city: st.city ? String(st.city) : rawDay.focus_city ? String(rawDay.focus_city) : trip.destination,
              address: st.address ? String(st.address) : null,
              category: st.category ? String(st.category) : 'Điểm tham quan',
              stop_type: stopType,
              source,
              sequence: sIdx,
              duration_minutes: durationMinutes,
              start_time: startTime,
              end_time: endTime,
              comment: st.comment ? String(st.comment) : st.notes ? String(st.notes) : null,
              latitude: typeof st.latitude === 'number' && Number.isFinite(st.latitude) ? st.latitude : null,
              longitude: typeof st.longitude === 'number' && Number.isFinite(st.longitude) ? st.longitude : null,
            };
          });
          return {
            day_id: String(rawDay.day_id || existingDay?.day_id || `${trip.id}-day-${dayNum}`),
            day_number: dayNum,
            date: existingDay?.date ?? null,
            title: String(rawDay.title || `Ngày ${dayNum}: ${rawDay.focus_city || trip.destination}`),
            note: String(rawDay.note || existingDay?.note || ''),
            stops: normalizedStops,
          };
        });
        const nextPlan: TripItinerary = {
          ...itineraryPlan,
          destination: res.updated_destination || trip.destination,
          days_count: nextDays.length,
          days: nextDays,
        };
        const invalidStops = findInvalidProposalStops(nextPlan, itineraryPlan, allPois, nextPlan.destination || trip.destination);
        if (invalidStops.length > 0) {
          proposalRejectionNotice = proposalRejectionMessage(invalidStops);
          hasMutated = false;
        } else {
          proposedPlan = nextPlan;
        }
      }

      if (!proposalRejectionNotice && (res.updated_days_count || res.updated_destination)) {
        hasMutated = true;
        proposedDaysCount = res.updated_days_count || undefined;
        proposedDestination = res.updated_destination || undefined;
      }

      if (hasMutated) {
        const summary = [...(res.mutation_summary || [])];
        if (proposedDestination) summary.push(`Đổi điểm đến thành ${proposedDestination}.`);
        if (proposedDaysCount) summary.push(`Điều chỉnh chuyến đi thành ${proposedDaysCount} ngày.`);
        if (proposedPlan && summary.length === 0) {
          const currentStops = itineraryPlan.days.flatMap((day) => day.stops
            .filter((stop) => stop.stop_type !== 'rest')
            .map((stop) => ({ day: day.day_number, stop, key: stop.poi_id || stop.title.toLocaleLowerCase('vi-VN') })));
          const nextStops = proposedPlan.days.flatMap((day) => day.stops
            .filter((stop) => stop.stop_type !== 'rest')
            .map((stop) => ({ day: day.day_number, stop, key: stop.poi_id || stop.title.toLocaleLowerCase('vi-VN') })));
          const currentKeys = new Set(currentStops.map((item) => item.key));
          const nextKeys = new Set(nextStops.map((item) => item.key));
          const addedStops = nextStops.filter((item) => !currentKeys.has(item.key));
          const removedStops = currentStops.filter((item) => !nextKeys.has(item.key));
          const retimedStops = nextStops.filter((item) => {
            const previous = currentStops.find((candidate) => candidate.key === item.key);
            return previous && (previous.stop.start_time !== item.stop.start_time || previous.day !== item.day);
          });
          if (addedStops.length) summary.push(`Thêm ${addedStops.length} điểm dừng: ${addedStops.slice(0, 3).map(({ stop }) => stop.title).join(', ')}.`);
          if (removedStops.length) summary.push(`Bỏ ${removedStops.length} điểm dừng: ${removedStops.slice(0, 3).map(({ stop }) => stop.title).join(', ')}.`);
          if (retimedStops.length) summary.push(`Đổi ngày hoặc giờ cho ${retimedStops.length} điểm dừng.`);
          if (summary.length === 0) summary.push('Điều chỉnh thứ tự hoặc thông tin các điểm dừng trong lịch trình.');
        }
        setPendingCopilotProposal({
          plan: proposedPlan,
          destination: proposedDestination,
          daysCount: proposedDaysCount,
          summary,
        });
      }

      const rawResolvedTitle = res.trip_memory?.attached_source_title?.trim();
      const titleMatchesCurrentAttachment =
        Boolean(rawResolvedTitle) &&
        Boolean(activeAttachment) &&
        (activeAttachment?.payload.type !== 'link' ||
          res.trip_memory?.attached_source_url === activeAttachment?.payload.url);

      const aiMsgId = `ai-${Date.now()}`;
      const newAiMsg: CopilotChatMessageItem = {
        id: aiMsgId,
        sender: 'ai',
        text: `${sanitizeCopilotReplyText(res.reply_text, promptToSend)}${proposalRejectionNotice ? `\n\n⚠️ ${proposalRejectionNotice}` : ''}`,
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        suggestedPois: res.suggested_pois || [],
        extractedPlaces: res.extracted_places || [],
        receiptBooking: res.receipt_booking ?? null,
        avoidNotice: res.avoid_notice || null,
        greenImpact: res.green_impact_summary || null,
        budgetImpact: res.budget_impact_summary || null,
        sources: res.sources || [],
        actionType: res.action_type,
        factCheckWarning: res.fact_check_warning || null,
        mutationSummary: res.mutation_summary || [],
        updatedDaysCount: res.updated_days_count || null,
        updatedDestination: res.updated_destination || null,
        hasMutatedItinerary: hasMutated,
        reasoningTrace: res.reasoning_trace,
      };

      setChatMessages((prev) => {
        const enriched =
          titleMatchesCurrentAttachment && rawResolvedTitle
            ? prev.map((m) =>
                m.id === userMsgId && m.attachment
                  ? { ...m, attachment: { ...m.attachment, displayTitle: rawResolvedTitle } }
                  : m
              )
            : prev;
        return [...enriched, newAiMsg];
      });

      if (res.next_suggested_prompts && res.next_suggested_prompts.length > 0) {
        setQuickPrompts(res.next_suggested_prompts);
      }
    } catch (err) {
      if (!isCurrent()) return;
      const failedMessage: CopilotChatMessageItem = {
        id: `ai-error-${Date.now()}`,
        sender: 'ai',
        text: err instanceof Error ? err.message : 'Không thể xử lý yêu cầu AI. Lịch trình hiện tại được giữ nguyên.',
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        suggestedPois: [],
      };
      setChatMessages((prev) => [...prev, failedMessage]);
    } finally {
      if (isCurrent()) {
        activeRequest.finish();
        setStreamingText('');
        setStreamingStatus(null);
        setIsAiThinking(false);
      }
    }
  };

  return (
    <div className={`${isCopilotDrawer ? 'planner-ai-panel' : ''} flex-1 min-w-0 w-full h-full bg-white overflow-hidden select-none animate-fadeIn flex flex-col`}>
      {/* ─── THANH HEADER 3 TAB CHUẨN EXPLORE & MOCKUP (TRIPHEADER) ─── */}
      {!isCopilotDrawer && <TripHeader
        trip={trip}
        activeTab="ideas"
        onNavigateToTab={(tab) => {
          if (tab === 'itinerary') {
            requestScheduleEntry('manual');
          } else {
            onNavigateToTab?.(tab);
          }
        }}
        onBack={onBack}
        showCustomSettings={showCustomSettings}
        setShowCustomSettings={setShowCustomSettings}
        onOpenWhere={() => setShowWhereModal(true)}
        onOpenWhen={() => setShowWhenModal(true)}
        onOpenWho={() => setShowWhoModal(true)}
        onOpenBudget={() => {
          setCategoryBudgets(normalizeCategoryBudgets(trip.categoryBudgets, trip.budgetTier));
          setTotalBudgetDraft(
            typeof trip.totalBudget === 'number' && Number.isSafeInteger(trip.totalBudget) && trip.totalBudget >= 0
              ? trip.totalBudget
              : null,
          );
          setShowBudgetModal(true);
        }}
        rightActions={
          <div className="flex items-center gap-2 shrink-0">
            <AppPillButton
              variant="secondary"
              size="md"
              onClick={() => {
                setShowItineraryDrawer(false);
                setShowIdeasView(true);
              }}
              icon={<Lightbulb size={14} className="text-amber-600 shrink-0" aria-hidden="true" />}
              className="min-h-10 px-3.5 group"
              title="Xem danh sách địa điểm đã lưu trong ý tưởng của chuyến đi"
            >
              <span className="hidden sm:inline">Ý tưởng</span>
              <span
                className={`min-w-[20px] h-[20px] px-1.5 rounded-full text-xs font-bold flex items-center justify-center ${
                  tripIdeas.length > 0 ? 'bg-neutral-950 text-white' : 'bg-neutral-200 text-neutral-700'
                }`}
              >
                {tripIdeas.length}
              </span>
            </AppPillButton>
            <TripNotificationsButton
              trip={trip}
              plan={itineraryPlan}
              onUpdateTrip={onUpdateTrip}
              onPlanUpdated={(next) => setItineraryPlan(next)}
              onOpenWhen={() => setShowWhenModal(true)}
              advisories={evaluateCentralVietnamAdvisories(trip, itineraryPlan, allPois)}
            />
            <AppPillButton
              variant="secondary"
              size="md"
              onClick={() => setShowAddIdeasModal(true)}
              aria-label="Thêm địa điểm vào ý tưởng"
              icon={<Plus size={16} aria-hidden="true" />}
              className="w-10 h-10 px-0"
              title="Thêm địa điểm vào ý tưởng"
            >
              <span className="sr-only">Thêm địa điểm vào ý tưởng</span>
            </AppPillButton>
            <button
              type="button"
              onClick={() => requestScheduleEntry('manual')}
              className="sr-only"
            >
              Xem lịch theo ngày
            </button>
          </div>
        }
      />}

      {/* ─── NỘI DUNG CHÍNH: BỐ CỤC CHUẨN TRANG EXPLORE (CỘT GIỮA + BẢN ĐỒ FLEX-1) ─── */}
      <div className={`flex-1 min-w-0 w-full min-h-0 overflow-hidden ${isCopilotDrawer ? 'flex flex-col' : 'flex items-stretch'}`}>
        
        {/* ────── CỘT GIỮA: AI COPILOT CHAT WORKSPACE (CHIỀU RỘNG CHUẨN EXPLORE) ────── */}
        <div
          className={`${isCopilotDrawer
            ? 'w-full min-w-0 flex-1'
            : isMapExpanded ? 'hidden' : 'w-full min-w-0 md:w-[560px] lg:w-[620px] xl:w-[660px] shrink-0'
          } h-full gt-trip-copilot-surface flex flex-col justify-between px-4 md:pl-6 lg:pl-[36px] md:pr-5 pt-3.5 ${isCopilotDrawer ? 'pb-4' : 'pb-20 md:pb-5 border-r border-neutral-200/80'} select-none transition-[width] duration-300 ease-in-out`}
        >
          {/* Header Chat: chỉ hiện ở chế độ toàn trang; khi nhúng trong tab Trợ lý AI thì ẩn để tiết kiệm không gian */}
          {!isCopilotDrawer && (
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-2 border-b border-neutral-100 shrink-0">
              <h3 className="text-[15px] font-bold text-neutral-950 tracking-tight flex items-center gap-2">
                <span>Trợ lý chuyến đi</span>
              </h3>
              <span className="text-xs text-neutral-600 font-medium truncate">
                Đồng bộ bản đồ &amp; lịch trình
              </span>
            </div>
          )}

          {/* MVP #3: Removable Session Memory Badges (Bộ nhớ ngữ cảnh xuyên suốt) */}
          {(() => {
            const hiddenMemoryKeys = new Set([
              'attached_source',
              'attached_source_title',
              'attached_source_url',
              'processed_receipts',
              'suggested_places',
            ]);
            const visibleEntries = Object.entries(tripMemory).filter(
              ([key, label]) => !hiddenMemoryKeys.has(key) && Boolean(label?.trim())
            );
            if (visibleEntries.length === 0) return null;
            return (
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5 pb-2 border-b border-gray-100 shrink-0">
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider mr-0.5">
                  AI đang ghi nhớ:
                </span>
                {visibleEntries.map(([key, label]) => (
                  <span
                    key={key}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/90 text-emerald-900 text-xs font-medium shadow-2xs"
                  >
                    <span>{label}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMemoryConstraint(key)}
                      aria-label={`Gỡ bỏ ràng buộc ${label}`}
                      className="w-5 h-5 rounded-full hover:bg-emerald-200/80 flex items-center justify-center text-emerald-700 hover:text-emerald-950 cursor-pointer ml-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      title="Gỡ bỏ ràng buộc này"
                    >
                      <X size={10} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            );
          })()}

          {/* Mindtrip Action Cards (1 / 2 & 2 / 2): Gợi ý bước tiếp theo gọn gàng */}
          {showActionCards && !isAiThinking && (
            <div
              className="rounded-2xl border border-emerald-200/80 bg-emerald-50/45 px-3.5 py-2.5 mb-2.5 shrink-0 shadow-2xs"
              role="region"
              aria-label="Gợi ý bước tiếp theo"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                  <Compass size={14} className="text-emerald-700 shrink-0" />
                  <span>Gợi ý tiếp theo ({actionCardIdx + 1} / 2)</span>
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setActionCardIdx((prev) => (prev === 0 ? 1 : 0))}
                    aria-label="Xem thẻ gợi ý trước"
                    className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-neutral-700 hover:bg-emerald-100/70 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionCardIdx((prev) => (prev === 0 ? 1 : 0))}
                    aria-label="Xem thẻ gợi ý tiếp theo"
                    className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-neutral-700 hover:bg-emerald-100/70 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowActionCards(false)}
                    aria-label="Ẩn thẻ gợi ý bước tiếp theo"
                    className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              {actionCardIdx === 0 ? (
                <div className="mt-1 space-y-2">
                  <div>
                    <p className="text-xs font-bold text-neutral-900 leading-snug">
                      Lịch trình {trip.destination || 'Đà Nẵng & Huế'} đã sẵn sàng đồng bộ
                    </p>
                    <p className="text-xs text-neutral-600 leading-relaxed">
                      Xem nhanh điểm di sản tiêu biểu hoặc mở cẩm nang phong thủy, trang phục &amp; mẹo đi lại bản địa.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <AppPillButton
                      variant="secondary"
                      size="md"
                      icon={<MapPin size={14} className="text-emerald-700 shrink-0" aria-hidden="true" />}
                      onClick={() => {
                        const preferred = relevantPois[0] || allPois[0];
                        setShowLearnDrawer(false);
                        setShowIdeasView(false);
                        setShowItineraryDrawer(false);
                        if (preferred) setSelectedMapPoiId(preferred.id);
                      }}
                      className="min-h-[38px]"
                    >
                      Xem điểm tiêu biểu
                    </AppPillButton>
                    <AppPillButton
                      variant="brand"
                      size="md"
                      icon={<Info size={14} className="shrink-0" aria-hidden="true" />}
                      onClick={() => {
                        setSelectedMapPoiId(null);
                        setShowIdeasView(false);
                        setShowItineraryDrawer(false);
                        setShowLearnDrawer(true);
                      }}
                      className="min-h-[38px]"
                    >
                      Tìm hiểu Huế – Đà Nẵng
                    </AppPillButton>
                  </div>
                </div>
              ) : (
                <div className="mt-1 space-y-2">
                  <div>
                    <p className="text-xs font-bold text-neutral-900 leading-snug">
                      Sẵn sàng khám phá thêm ý tưởng du lịch xanh?
                    </p>
                    <p className="text-xs text-neutral-600 leading-relaxed">
                      Duyệt danh sách điểm ăn chay, làng sinh thái &amp; di tích bản địa để thêm vào Ý tưởng trước khi xếp giờ.
                    </p>
                  </div>
                  <div>
                    <AppPillButton
                      variant="primary"
                      size="md"
                      icon={<Plus size={14} className="shrink-0" aria-hidden="true" />}
                      onClick={() => setShowAddIdeasModal(true)}
                      className="min-h-[38px]"
                    >
                      Thêm ý tưởng
                    </AppPillButton>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Luồng tin nhắn chat (cuộn độc lập bên trong) */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3.5 auto-hide-scrollbar">
            {/* Trạng thái chào mừng kiểu Perplexity / Claude khi chưa có tin nhắn */}
            {chatMessages.length === 0 && (() => {
              const starterPrompts = sanitizeQuickReplyChips(quickPrompts, '');
              return (
                <div className={`planner-ai-welcome flex flex-col items-center text-center px-2 sm:px-4 ${isCopilotDrawer ? 'py-4' : 'h-full justify-center py-8'}`}>
                  <div className={`${isCopilotDrawer ? 'w-11 h-11 mb-2.5' : 'w-14 h-14 mb-3.5'} rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700 shadow-[0_4px_16px_rgba(5,150,105,0.08)]`}>
                    <Sparkles size={isCopilotDrawer ? 18 : 22} aria-hidden="true" />
                  </div>
                  <h4 className={`${isCopilotDrawer ? 'text-base' : 'text-xl'} font-bold text-neutral-950 tracking-tight`}>
                    Trợ lý GreenTrip AI
                  </h4>
                  <p className={`${isCopilotDrawer ? 'text-xs mt-1' : 'text-sm mt-1.5'} text-neutral-600 max-w-[380px] leading-relaxed`}>
                    Hỏi bất kỳ điều gì để tìm quán ăn bản địa, điểm check-in xanh và gợi ý ý tưởng cho chuyến đi{' '}
                    <strong className="font-semibold text-neutral-900">{trip.destination}</strong>.
                  </p>

                  {starterPrompts.length > 0 && (
                    <div className={isCopilotDrawer ? 'grid grid-cols-1 gap-1.5 w-full mt-4' : 'grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-[500px] mt-6'}>
                      {starterPrompts.map((q, qIdx) => {
                        const spanFull =
                          !isCopilotDrawer && starterPrompts.length % 2 === 1 && qIdx === starterPrompts.length - 1;
                        return (
                          <button
                            key={q}
                            type="button"
                            onClick={() => handleSendChatMessage(q)}
                            className={`${
                              spanFull ? 'sm:col-span-2' : ''
                            } ${isCopilotDrawer ? 'min-h-[40px] px-3 py-2 rounded-xl' : 'min-h-[48px] px-3.5 py-2.5 rounded-2xl'} gt-trip-ai-prompt text-left text-xs font-semibold text-neutral-800 transition-[background-color,border-color,box-shadow] cursor-pointer flex items-center justify-between gap-2 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700`}
                          >
                            <span className="leading-snug">{q}</span>
                            <ChevronRight
                              size={14}
                              className="text-neutral-500 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-[transform,color] shrink-0"
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Các tin nhắn chat thực tế giữa người dùng và AI */}
            {chatMessages.map((msg, idx) => (
              <div
                key={msg.id || idx}
                className={`p-3.5 rounded-2xl text-[13px] leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-neutral-900 text-white ml-auto max-w-[85%]'
                    : 'gt-trip-ai-message text-neutral-800 w-full space-y-2.5'
                }`}
              >
                {msg.sender === 'user' ? (
                  <div className="space-y-2">
                    {msg.attachment && (
                      <div className="rounded-xl bg-white/15 border border-white/20 p-2 flex items-center gap-2.5">
                        <AttachmentThumbnail
                          previewUrl={msg.attachment.previewUrl}
                          alt={msg.attachment.displayTitle}
                          type={msg.attachment.type}
                          tone="dark"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate max-w-[220px]">
                            {msg.attachment.displayTitle}
                          </p>
                          <p className="text-xs text-white/85 truncate">{msg.attachment.subtitle}</p>
                        </div>
                      </div>
                    )}
                    <div className="whitespace-pre-line">{msg.text}</div>
                  </div>
                ) : (
                  <>
                    {msg.reasoningTrace && (
                      <AiThinkingDisclosure
                        isThinking={false}
                        doneLabel={
                          msg.hasMutatedItinerary
                            ? 'Đã đồng bộ cập nhật lịch trình'
                            : 'Đã phân tích gợi ý'
                        }
                        reasoningText={msg.reasoningTrace}
                        className="mb-1.5"
                      />
                    )}
                    <FormattedCopilotMessage
                      text={msg.text}
                      hasVisualCards={Boolean(msg.suggestedPois?.length)}
                      entityLookup={chatEntityLookup}
                      preferredCity={trip.destination}
                      onHoverPoi={handleDebouncedHover}
                      onSelectPoi={(poiId) => setSelectedMapPoiId(poiId)}
                    />
                  </>
                )}

                {/* Cảnh báo đính chính địa lý / Fact-Check Guardrail */}
                {msg.factCheckWarning && (
                  <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-300/80 text-amber-950 text-xs flex items-start gap-2">
                    <span className="shrink-0 mt-0.5">🧭</span>
                    <span className="leading-relaxed font-medium">{msg.factCheckWarning}</span>
                  </div>
                )}

                {/* Cảnh báo an toàn / Lưu ý tránh mưa */}
                {msg.avoidNotice && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                    <span className="shrink-0 mt-0.5">⚠️</span>
                    <span className="leading-relaxed">{msg.avoidNotice}</span>
                  </div>
                )}

                {/* MVP #1: Tóm tắt thao tác sửa lịch trình & Nút [Xem kế hoạch chi tiết (X ngày)] chuẩn Mindtrip */}
                {(msg.hasMutatedItinerary || (msg.mutationSummary && msg.mutationSummary.length > 0)) && (
                  <div className="p-3 rounded-xl bg-emerald-50/90 border border-emerald-200 text-emerald-950 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold flex items-center gap-1.5 text-emerald-900">
                        <Check size={14} className="text-emerald-700 shrink-0" />
                        <span>Đề xuất chỉnh sửa lịch trình · Chờ bạn xác nhận</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (isCopilotDrawer) {
                            onCloseCopilot?.();
                            return;
                          }
                          setShowIdeasView(false);
                          setShowItineraryDrawer(true);
                        }}
                        className="min-h-9 px-3.5 py-1.5 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      >
                        <Compass size={13} className="text-emerald-400 shrink-0" />
                        <span>
                          {isCopilotDrawer
                            ? 'Về lịch trình'
                            : `Xem kế hoạch (${msg.updatedDaysCount || itineraryPlan.days.length || trip.daysCount || 4} ngày)`}
                        </span>
                        <ChevronRight size={12} />
                      </button>
                    </div>
                    {msg.mutationSummary && msg.mutationSummary.length > 0 && (
                      <ul className="space-y-1 pl-1 text-xs text-emerald-900/90">
                        {msg.mutationSummary.map((line, mIdx) => (
                          <li key={mIdx} className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold">•</span>
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Nguồn tham khảo RAG (Citations) */}
                {msg.sources && msg.sources.length > 0 && (
                  <RagSourceList sources={msg.sources} />
                )}

                {/* Tác động xanh & Ngân sách */}
                {(hasVisibleGreenImpact(msg.greenImpact) || hasVisibleBudgetImpact(msg.budgetImpact)) && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {hasVisibleGreenImpact(msg.greenImpact) && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs">
                        <Leaf size={12} className="text-emerald-600 shrink-0" />
                        <span>{msg.greenImpact}</span>
                      </div>
                    )}
                    {hasVisibleBudgetImpact(msg.budgetImpact) && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-800 text-xs">
                        <span className="text-blue-600 font-bold shrink-0">₫</span>
                        <span>{msg.budgetImpact}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Thẻ xác nhận đặt chỗ / vé (từ Hóa đơn đính kèm) */}
                {msg.receiptBooking && (
                  <div
                    data-testid="receipt-booking-card"
                    className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-3 flex items-start gap-2.5 text-xs"
                  >
                    <div className="w-8 h-8 rounded-lg bg-emerald-800 text-white flex items-center justify-center shrink-0">
                      <ReceiptText size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-emerald-950">
                        {msg.receiptBooking.is_duplicate
                          ? 'Hóa đơn đã có trong hành trình (không thêm trùng)'
                          : 'Đã trích xuất xác nhận đặt chỗ'}
                      </p>
                      <p className="font-semibold text-neutral-900 truncate">{msg.receiptBooking.title}</p>
                      <p className="text-neutral-700">
                        {msg.receiptBooking.city}
                        {msg.receiptBooking.time_str ? ` · ${msg.receiptBooking.time_str}` : ''}
                        {msg.receiptBooking.date_str ? ` · ${msg.receiptBooking.date_str}` : ''}
                        {msg.receiptBooking.checkout_str ? ` → ${msg.receiptBooking.checkout_str}` : ''}
                      </p>
                    </div>
                  </div>
                )}

                {/* Thẻ gợi ý địa điểm từ Copilot (MVP #5: KG Explanation + Giá chuẩn đơn vị + Nút đôi [+ Ý tưởng] & [+ Ngày X]) */}
                {msg.suggestedPois && msg.suggestedPois.length > 0 && (
                  <div className="space-y-2 pt-1 w-full">
                    {msg.suggestedPois.map((p, pIdx) => {
                      const isSaved = isPoiSavedInIdeas(p);
                      const ecoReason = getPoiGreenScoreExplanation(p);
                      const isEcoOpen = openEcoTipPoiId === p.id;
                      const img = p.image_url || getDeterministicImage(p.name, p.id, normalizeCategory(p.category), trip.destination);
                      const matchedExtracted = msg.extractedPlaces?.find((ep) => {
                        const epNorm = ep.name.toLowerCase();
                        const poiNorm = p.name.toLowerCase();
                        return epNorm.includes(poiNorm) || poiNorm.includes(epNorm);
                      });
                      return (
                        <div
                          key={p.id}
                          onMouseEnter={() => handleDebouncedHover(p.id)}
                          onMouseLeave={() => {
                            handleDebouncedHover(null);
                            setOpenEcoTipPoiId((prev) => (prev === p.id ? null : prev));
                          }}
                          onClick={() => setSelectedMapPoiId(p.id)}
                          className={`relative p-3 rounded-2xl border border-black/[0.05] bg-white hover:shadow-[0_4px_14px_rgba(0,0,0,0.06)] transition-[box-shadow,border-color] flex ${
                            isCopilotDrawer ? 'flex-col gap-2.5' : 'flex-col sm:flex-row gap-2.5 items-start sm:items-center justify-between'
                          } shadow-[0_1px_3px_rgba(0,0,0,0.04)] group w-full cursor-pointer`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 w-full">
                            <div className="relative shrink-0">
                              <PoiImage
                                src={img}
                                alt={p.name}
                                poiId={p.id}
                                poiName={p.name}
                                category={normalizeCategory(p.category)}
                                city={normalizeCity(trip.destination)}
                                className="w-12 h-12 rounded-lg object-cover shrink-0 border border-gray-200/60"
                              />
                              <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-black text-white text-xs font-extrabold flex items-center justify-center shadow-xs">
                                {pIdx + 1}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h5 className="font-bold text-[13px] text-gray-900 truncate group-hover:text-emerald-800 transition-colors">
                                  {p.name}
                                </h5>
                                {matchedExtracted?.timestamp && (
                                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-neutral-900 text-white font-medium shrink-0">
                                    {matchedExtracted.timestamp}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  data-testid="poi-green-score-badge"
                                  aria-label={`Điểm xanh ${p.green_score || 90}/100: ${ecoReason}`}
                                  aria-expanded={isEcoOpen}
                                  title="Bấm để xem giải thích 4 trụ cột Điểm xanh"
                                  onMouseEnter={() => setOpenEcoTipPoiId(p.id)}
                                  onFocus={() => setOpenEcoTipPoiId(p.id)}
                                  onBlur={() =>
                                    setOpenEcoTipPoiId((prev) => (prev === p.id ? null : prev))
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenEcoTipPoiId((prev) => (prev === p.id ? null : p.id));
                                    setExplanationPoi({
                                      id: p.id,
                                      name: p.name,
                                      snippet: p.kg_explanation || p.swap_reason || undefined,
                                    });
                                  }}
                                  className="text-xs px-2 py-0.5 rounded-full bg-emerald-100/90 hover:bg-emerald-200 text-emerald-900 font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                >
                                  🌱 {p.green_score || 90}/100
                                </button>
                                {p.rating && (
                                  <span className="text-xs font-semibold text-amber-700 flex items-center gap-0.5 shrink-0">
                                    <Star size={11} className="fill-amber-500 text-amber-500" />
                                    {p.rating}
                                  </span>
                                )}
                              </div>
                              {isEcoOpen && (
                                <p
                                  role="tooltip"
                                  data-testid="poi-green-score-tooltip"
                                  className="mt-1 rounded-lg bg-emerald-950 text-emerald-50 px-2.5 py-1.5 text-xs leading-snug"
                                >
                                  🌱 {ecoReason}
                                </p>
                              )}
                              <p className="text-xs text-neutral-600 line-clamp-2 mt-0.5">
                                {p.kg_explanation || p.swap_reason || p.address}
                              </p>
                              {p.eco_practices && p.eco_practices.length > 0 && (
                                <p className="text-xs text-emerald-800 line-clamp-1 mt-0.5">
                                  ✓ {p.eco_practices[0]}
                                </p>
                              )}
                              {(p.price_range_display || p.budget_delta) && (
                                <p className="text-xs font-medium text-neutral-600 mt-0.5">
                                  💰 {p.price_range_display || p.budget_delta}
                                </p>
                              )}
                            </div>
                          </div>

                          <div
                            className={`flex items-center gap-1.5 shrink-0 ${isCopilotDrawer ? 'w-full justify-end pt-1 border-t border-black/[0.05]' : 'self-end sm:self-center'}`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleAddCopilotPoiToDay(p, dayTargetForAdd || 1)}
                              className="min-h-8 px-3 rounded-full text-xs font-semibold border border-black/[0.08] bg-[#F5F5F7] hover:bg-neutral-200/80 text-[#1D1D1F] transition cursor-pointer flex items-center gap-1 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                              title={`Tạo đề xuất thêm vào Ngày ${dayTargetForAdd || 1}; cần xác nhận trước khi áp dụng`}
                            >
                              <CalendarIcon size={12} className="text-[#047857]" />
                              <span>Ngày {dayTargetForAdd || 1}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSaveCopilotPoiToIdeas(p)}
                              disabled={isSaved}
                              className={`min-h-8 px-3 rounded-full text-xs font-semibold transition cursor-pointer flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                                isSaved
                                  ? 'bg-emerald-50 text-[#047857] cursor-default'
                                  : 'bg-[#1D1D1F] hover:bg-neutral-800 text-white active:scale-95'
                              }`}
                            >
                              {isSaved ? (
                                <>
                                  <Check size={12} className="text-[#047857]" />
                                  <span>Đã lưu</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={12} />
                                  <span>Ý tưởng</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            {pendingCopilotProposal && (
              <section className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 shadow-2xs" aria-label="Đề xuất lịch trình đang chờ xác nhận">
                <div className="flex items-start gap-2">
                  <Sparkles size={16} className="mt-0.5 shrink-0 text-amber-800" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold">Đề xuất của GreenTrip AI</h4>
                    <p className="mt-0.5 text-xs leading-5">Lịch trình và thông tin chuyến đi chưa thay đổi. Xem nội dung rồi xác nhận để áp dụng.</p>
                  </div>
                </div>
                {(pendingCopilotProposal.summary.length > 0 || pendingCopilotProposal.plan) && (
                  <ul className="mt-2 space-y-1 text-xs leading-5">
                    {pendingCopilotProposal.summary.map((item, index) => <li key={`${index}-${item}`}>• {item}</li>)}
                    {pendingCopilotProposal.plan?.days.flatMap((day) => day.stops
                      .filter((stop) => stop.stop_type !== 'rest')
                      .map((stop) => ({ day: day.day_number, stop })))
                      .slice(0, 8)
                      .map(({ day, stop }) => (
                        <li key={`${day}-${stop.stop_id}`} className="pl-3 text-amber-900">
                          Ngày {day}{stop.start_time ? ` · ${stop.start_time}` : ''}: {stop.title}
                        </li>
                      ))}
                  </ul>
                )}
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <AppPillButton
                    variant="secondary"
                    size="md"
                    disabled={isApplyingProposal}
                    onClick={rejectCopilotProposal}
                    className="min-h-10 border-amber-800 bg-transparent text-amber-950 hover:bg-amber-100 hover:border-amber-900"
                  >
                    Từ chối
                  </AppPillButton>
                  <AppPillButton
                    variant="brand"
                    size="md"
                    disabled={isApplyingProposal}
                    onClick={() => void confirmCopilotProposal()}
                    className="min-h-10"
                  >
                    {isApplyingProposal ? 'Đang áp dụng...' : 'Xác nhận và áp dụng'}
                  </AppPillButton>
                </div>
              </section>
            )}

            {isAiThinking && (
              <div className="gt-trip-ai-message p-3.5 w-full">
                <AiStreamingShell
                  isStreaming={isAiThinking}
                  hasContent={Boolean(streamingText)}
                  statusText={streamingStatus || 'Trợ lý GreenTrip AI đang suy nghĩ & cập nhật lịch trình…'}
                >
                  {streamingText ? (
                    <FormattedCopilotMessage
                      text={streamingText}
                      entityLookup={chatEntityLookup}
                      preferredCity={trip.destination}
                      onHoverPoi={handleDebouncedHover}
                      onSelectPoi={(poiId) => setSelectedMapPoiId(poiId)}
                    />
                  ) : null}
                </AiStreamingShell>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Chip gợi ý tiếp theo khi đã có hội thoại — 1 hàng cuộn ngang gọn để không che câu trả lời AI */}
          {chatMessages.length > 0 && (() => {
            const lastAiText =
              [...chatMessages].reverse().find((m) => m.sender === 'ai')?.text || '';
            const chips = sanitizeQuickReplyChips(quickPrompts, lastAiText);
            if (chips.length === 0) return null;
            return (
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar w-full pt-1.5 pb-1.5 shrink-0">
                {chips.map((q) => (
                  <AppPillButton
                    key={q}
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSendChatMessage(q)}
                    className="bg-neutral-50 font-medium truncate max-w-[260px]"
                    title={q}
                  >
                    {q}
                  </AppPillButton>
                ))}
              </div>
            );
          })()}

          {/* Ô nhập tin nhắn floating ghim đáy (+ Pop-up Đính kèm Đa phương thức) */}
          <div className="w-full shrink-0 relative pt-1">
            <ChatAttachmentMenu
              isOpen={isAttachMenuOpen}
              onClose={() => setIsAttachMenuOpen(false)}
              onSelectAttachment={(ready) => {
                setPendingAttachment(ready);
                setTimeout(() => chatInputRef.current?.focus(), 0);
              }}
            />

            <AiPromptComposer
              textareaRef={chatInputRef}
              value={chatInput}
              onChange={setChatInput}
              onSubmit={() => void handleSendChatMessage()}
              isGenerating={isAiThinking}
              canSend={Boolean(chatInput.trim() || pendingAttachment)}
              placeholder={getAttachmentPlaceholder(
                pendingAttachment,
                'Bắt đầu một cuộc trò chuyện mới cho chuyến đi này...'
              )}
              ariaLabel="Nhập câu hỏi cho Trợ lý GreenTrip AI"
              topSlot={
                pendingAttachment ? (
                  <StagedAttachmentChip
                    attachment={pendingAttachment}
                    onRemove={() => setPendingAttachment(null)}
                  />
                ) : null
              }
              onPaste={(e) => {
                const file = e.clipboardData?.files?.[0];
                if (!file) return;
                e.preventDefault();
                void fileToReadyAttachment(file, 'file')
                  .then((ready) => setPendingAttachment(ready))
                  .catch((err) => {
                    setToastMessage(err instanceof Error ? err.message : 'Không thể đọc ảnh đã dán.');
                    setTimeout(() => setToastMessage(null), 3500);
                  });
              }}
              onDropFile={(file) => {
                void fileToReadyAttachment(file, 'file')
                  .then((ready) => {
                    setPendingAttachment(ready);
                    setTimeout(() => chatInputRef.current?.focus(), 0);
                  })
                  .catch((err) => {
                    setToastMessage(err instanceof Error ? err.message : 'Không thể đọc tệp đính kèm.');
                    setTimeout(() => setToastMessage(null), 3500);
                  });
              }}
              leftActions={
                <button
                  type="button"
                  onClick={() => setIsAttachMenuOpen((prev) => !prev)}
                  aria-label="Đính kèm ảnh, tệp hoặc đường dẫn"
                  aria-expanded={isAttachMenuOpen}
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                    isAttachMenuOpen
                      ? 'bg-neutral-900 text-white rotate-45'
                      : 'text-gray-700 hover:text-black hover:bg-gray-100'
                  }`}
                  title="Tải ảnh/tệp hoặc thêm đường dẫn"
                >
                  <Plus size={18} />
                </button>
              }
              rightActions={
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleSendChatMessage('Tư vấn phương tiện di chuyển xanh tiết kiệm CO2 cho chuyến đi');
                    }}
                    aria-label="Tư vấn phương tiện di chuyển xanh"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-gray-600 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    title="Phương tiện di chuyển xanh"
                  >
                    <Car size={17} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSendChatMessage('Gợi ý trải nghiệm văn hóa và đặc sản bản địa hôm nay');
                    }}
                    aria-label="Gợi ý trải nghiệm văn hóa bản địa"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-gray-600 hover:text-black hover:bg-gray-100 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    title="Gợi ý bản địa"
                  >
                    <Mic size={17} />
                  </button>
                </>
              }
            />
          </div>
        </div>

        {/* ────── CỘT PHẢI: MAP SECTION CHUẨN TRANG EXPLORE (FLEX-1, PADDING & BORDER KHỚP 100%) ────── */}
        {!isCopilotDrawer && <section
          className="hidden md:block flex-1 h-full relative bg-white overflow-hidden"
          data-purpose="right-panel-container"
        >
          <div className="w-full h-full pl-3 pr-6 lg:pr-[36px] py-4 pb-6">
            <div className="w-full h-full rounded-[22px] overflow-hidden border border-neutral-200/80 shadow-[0_6px_24px_rgba(28,25,23,0.06)] relative [transform:translateZ(0)]">
              {isPlannerDesktopViewport && (
                <PoiMap
                  pois={relevantPois}
                  selectedPoiId={selectedMapPoiId}
                  hoveredPoiId={hoveredMapPoiId}
                  onSelectPoi={setSelectedMapPoiId}
                  onHoverPoi={setHoveredMapPoiId}
                  showMapLoader={false}
                  isExpanded={isMapExpanded}
                  onToggleExpand={() => {
                    setIsMapExpanded((prev) => !prev);
                    setTimeout(() => {
                      window.dispatchEvent(new Event('resize'));
                    }, 200);
                  }}
                  favorites={savedIds}
                  pendingFavorites={pendingIds}
                  onToggleFavorite={handleOpenSavedCollections}
                  addedTrips={new Set(tripIdeas)}
                  onToggleAddTrip={handleToggleIdea}
                  routeCoordinates={copilotRouteCoordinates.length >= 2 ? copilotRouteCoordinates : undefined}
                  numberedOrderMap={copilotNumberedOrderMap.size > 0 ? copilotNumberedOrderMap : undefined}
                />
              )}
            </div>
          </div>
        </section>}
      </div>

      {/* ─── MODAL 1-4: THÔNG SỐ CHUYẾN ĐI (Ở ĐÂU / KHI / AI / NGÂN SÁCH) ─── */}
      {showWhereModal && (
        <TripWhereModal
          whereTarget={whereTarget}
          onChangeWhereTarget={setWhereTarget}
          byCar={byCar}
          onToggleByCar={() => setByCar(!byCar)}
          onClose={() => setShowWhereModal(false)}
          onSave={handleSaveWhere}
        />
      )}

      {showWhenModal && (
        <TripWhenModal
          whenTab={whenTab}
          onChangeWhenTab={(tab) => {
            setWhenError(null);
            setWhenTab(tab);
          }}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          onChangeRangeStart={(d) => {
            setWhenError(null);
            setRangeStart(d);
          }}
          onChangeRangeEnd={(d) => {
            setWhenError(null);
            setRangeEnd(d);
          }}
          flexibleDays={flexibleDays}
          onChangeFlexibleDays={(d) => {
            setWhenError(null);
            setFlexibleDays(d);
          }}
          selectedMonth={selectedMonth}
          onChangeSelectedMonth={setSelectedMonth}
          errorMessage={whenError}
          onClose={() => {
            setWhenError(null);
            setShowWhenModal(false);
          }}
          onSave={handleSaveWhen}
        />
      )}

      {showWhoModal && (
        <TripWhoModal
          adults={adults}
          childrenCount={children}
          infants={infants}
          pets={pets}
          onChangeAdults={setAdults}
          onChangeChildren={setChildren}
          onChangeInfants={setInfants}
          onChangePets={setPets}
          onClose={() => setShowWhoModal(false)}
          onSave={handleSaveWho}
        />
      )}

      {showBudgetModal && (
        <TripBudgetModal
          categoryBudgets={categoryBudgets}
          onChangeCategoryBudgets={setCategoryBudgets}
          totalBudget={totalBudgetDraft}
          onChangeTotalBudget={setTotalBudgetDraft}
          onClose={() => setShowBudgetModal(false)}
          onSave={handleSaveBudget}
        />
      )}

      {/* ─── MODAL PHỤ CHO Ý TƯỞNG & LỊCH ─── */}
      {activeRightDrawer && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fadeIn"
          onClick={() => setActiveRightDrawer(null)}
        >
          <div 
            className="w-full max-w-[540px] bg-white rounded-3xl p-6 sm:p-7 shadow-2xl relative border border-gray-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-5">
              <h3 className="font-bold text-[17px] text-gray-950">
                {activeRightDrawer === 'ideas' && '💡 Ý tưởng & Điểm gợi ý'}
                {activeRightDrawer === 'calendar' && '📅 Khung thời gian chuyến đi'}
              </h3>
              <button 
                onClick={() => setActiveRightDrawer(null)} 
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-gray-100 text-gray-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Nội dung Lịch */}
            {activeRightDrawer === 'calendar' && (
              <div className="space-y-3">
                <p className="text-xs text-gray-500">Khung thời gian cho chuyến đi:</p>
                <div className="p-4 bg-gray-50 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <CalendarIcon size={20} className="text-emerald-700" />
                    <div>
                      <div className="text-[14px] font-bold text-gray-900">{tripWhenLabel(trip)}</div>
                      <div className="text-xs text-gray-500">{trip.destination} • {trip.daysCount} ngày</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRightDrawer(null);
                      requestScheduleEntry('assistant');
                    }}
                    className="text-xs font-bold text-black underline cursor-pointer"
                  >
                    Xem chi tiết ngày
                  </button>
                </div>
                {(itineraryFeasibilityResult.status === 'TIGHT' || itineraryFeasibilityResult.status === 'LIKELY_INFEASIBLE') && (
                  <FeasibilitySummary result={itineraryFeasibilityResult} />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {pendingFeasibilityAction && (
        <FeasibilityWarningDialog
          result={pendingFeasibilityAction.result}
          confirmLabel="Vẫn mở lịch trình"
          onConfirm={confirmPendingFeasibilityAction}
          onCancel={() => setPendingFeasibilityAction(null)}
        />
      )}

      {/* ─── MODAL "THÊM VÀO CHUYẾN ĐI" (ADD TO TRIP MODAL CHUẨN MINDTRIP COMPACT) ─── */}
      {showAddIdeasModal && (
        <PlannerAddIdeasModal
          modalTab={modalTab}
          onChangeTab={setModalTab}
          modalCity={modalCity}
          onChangeCity={setModalCity}
          modalSearch={modalSearch}
          onChangeSearch={setModalSearch}
          modalCategory={modalCategory}
          onChangeCategory={setModalCategory}
          categoryTabs={MODAL_CATEGORY_TABS}
          filteredPois={modalFilteredPois}
          savedIdsSize={savedIds.size}
          customIdeaInput={customIdeaInput}
          onChangeCustomIdeaInput={setCustomIdeaInput}
          onClose={() => setShowAddIdeasModal(false)}
          isPoiAdded={(poiId) => tripIdeas.includes(poiId)}
          onTogglePoi={(poi) => handleToggleIdea(poi.id)}
          onSelectPoi={(poiId) => {
            setSelectedMapPoiId(poiId);
            setShowAddIdeasModal(false);
          }}
          onResetFilters={() => {
            setModalCategory('for-you');
            setModalSearch('');
            setModalCity('all');
          }}
          onSubmitCustomIdea={() => {
            const name = customIdeaInput.trim();
            if (!name) return;
            const found = allPois.find((p) => p.name.toLowerCase() === name.toLowerCase());
            const customId = found ? found.id : `custom-${name}`;
            handleToggleIdea(customId);
            setCustomIdeaInput('');
            setShowAddIdeasModal(false);
            setShowIdeasView(true);
          }}
        />
      )}

      {/* ─── 1. GIAO DIỆN Ý TƯỞNG ĐÃ LƯU (GIỮ NGUYÊN GỐC CHUẨN MINDTRIP THEO ẢNH) ─── */}
      {showIdeasView && !showItineraryDrawer && !selectedPoi && (
        <div 
          className="fixed inset-y-0 right-0 w-full sm:w-[620px] lg:w-[calc(50vw)] xl:w-[calc(50vw)] z-50 bg-white rounded-l-[24px] border-l border-gray-200/90 shadow-[-16px_0_40px_rgba(0,0,0,0.08),-4px_0_12px_rgba(0,0,0,0.04)] flex flex-col overflow-hidden animate-slideInRight"
        >
          {/* Top Bar: Nút Đóng (X), Quay lại (<), Nút Thêm ý tưởng (+) */}
          <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIdeasView(false)}
                aria-label="Đóng ý tưởng"
                className="w-10 h-10 rounded-full border border-neutral-200 hover:border-neutral-950 flex items-center justify-center text-neutral-700 hover:text-neutral-950 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                title="Đóng ý tưởng"
              >
                <X size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setShowIdeasView(false)}
                aria-label="Quay lại"
                className="w-10 h-10 rounded-full border border-neutral-200 hover:border-neutral-950 flex items-center justify-center text-neutral-700 hover:text-neutral-950 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                title="Quay lại"
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowAddIdeasModal(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-gray-200 hover:border-black text-[13px] font-semibold text-gray-900 hover:bg-gray-50 transition cursor-pointer active:scale-95 shadow-2xs"
            >
              <Plus size={14} />
              <span>Thêm ý tưởng</span>
            </button>
          </div>

          {/* Drawer Title Section */}
          <div className="px-6 pt-4 pb-2">
            <h2 className="text-[28px] sm:text-[32px] font-extrabold text-gray-950 tracking-tight leading-tight">
              Ý tưởng đã lưu
            </h2>
            <p className="text-[13.5px] text-gray-500 mt-1">
              {ideaPois.length} địa điểm bạn đã lưu cho chuyến đi
            </p>
          </div>

          {/* Drawer Body: Empty State vs Cards Grid */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-4 auto-hide-scrollbar">
            {ideaPois.length === 0 ? (
              /* Empty State với đồ họa 3 polaroids chuẩn Mindtrip */
              <div className="h-full min-h-[380px] flex flex-col items-center justify-center text-center py-12 px-4">
                <div className="relative w-64 h-48 mb-6 flex items-center justify-center select-none pointer-events-none">
                  {/* Left card: Sea / Beach (Tilted left) */}
                  <div className="absolute w-[110px] h-[135px] bg-white p-2 rounded-2xl shadow-lg border border-gray-100 transform -rotate-12 -translate-x-12 translate-y-3 z-0">
                    <img
                      src="https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/3868bb63-75e2-41a7-98fb-1b24501dc40b.webp"
                      alt="Biển Mỹ Khê"
                      width={94}
                      height={95}
                      loading="lazy"
                      className="w-full h-[95px] object-cover rounded-xl"
                    />
                  </div>
                  {/* Right card: Scenic mountain (Tilted right) */}
                  <div className="absolute w-[110px] h-[135px] bg-white p-2 rounded-2xl shadow-lg border border-gray-100 transform rotate-12 translate-x-12 translate-y-2 z-0">
                    <img
                      src="https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/f0a00581-4ed0-4210-ae87-9cd3484afa11.webp"
                      alt="Cầu Rồng & Núi Non"
                      width={94}
                      height={95}
                      loading="lazy"
                      className="w-full h-[95px] object-cover rounded-xl"
                    />
                  </div>
                  {/* Center card: Di tích Cố Đô (Straight / Slight tilt) */}
                  <div className="relative z-10 w-[115px] h-[140px] bg-white p-2 rounded-2xl shadow-xl border border-gray-200 transform -rotate-2">
                    <img
                      src="https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/bdbe010b-df8e-452b-978f-6a4318baca2b.webp"
                      alt="Đại Nội Huế"
                      width={99}
                      height={100}
                      loading="lazy"
                      className="w-full h-[100px] object-cover rounded-xl"
                    />
                  </div>
                </div>

                <h3 className="text-[20px] font-bold text-gray-950 mb-2">
                  Thêm địa điểm bạn muốn đến.
                </h3>
                <p className="text-[14px] text-gray-500 max-w-sm mb-7 leading-relaxed">
                  Có ý tưởng gì không? Thêm vào đây. Hãy xem đây là danh sách "có thể ghé thăm" của bạn.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddIdeasModal(true)}
                  className="px-6 py-2.5 rounded-full bg-black text-white text-[13.5px] font-bold hover:bg-neutral-800 transition cursor-pointer active:scale-95 shadow-xs"
                >
                  + Thêm ý tưởng
                </button>
              </div>
            ) : (
              /* Danh sách ý tưởng: Lưới 2 cột card ảnh lớn chuẩn Mindtrip */
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-6">
                {ideaPois.map((poi) => (
                  <div
                    key={poi.id}
                    onClick={() => setSelectedMapPoiId(poi.id)}
                    className="group relative aspect-[4/3] rounded-2xl overflow-hidden cursor-pointer shadow-2xs hover:shadow-md transition-shadow duration-300 border border-neutral-200/80 bg-neutral-100"
                  >
                    <PoiImage
                      src={poi.image}
                      alt={poi.name}
                      poiId={poi.id}
                      poiName={poi.name}
                      category={poi.category}
                      city={poi.city}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/10 transition-opacity" />

                    {/* Huy hiệu Địa điểm xanh góc trên bên trái */}
                    {poi.isGreen && (
                      <div className="absolute top-3 left-3 z-10 bg-emerald-950/80 text-emerald-200 border border-emerald-400/40 text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow-md backdrop-blur-md flex items-center gap-1 pointer-events-none">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span>🌱 Địa điểm xanh</span>
                      </div>
                    )}

                    {/* Nút hành động góc trên: Xóa khỏi ý tưởng */}
                    <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleIdea(poi.id);
                        }}
                        className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/70 backdrop-blur-md flex items-center justify-center text-red-500 transition cursor-pointer"
                        title="Xóa khỏi ý tưởng"
                      >
                        <Heart size={15} className="fill-red-500 text-red-500" />
                      </button>
                    </div>

                    {/* Thông tin địa điểm ở góc dưới */}
                    <div className="absolute inset-x-0 bottom-0 p-3.5 z-10 flex flex-col justify-end text-left">
                      <h4 className="text-[15px] font-bold text-white leading-tight drop-shadow-sm truncate" title={poi.name}>
                        {poi.name}
                      </h4>
                      <div className="flex items-center gap-1.5 text-[12px] text-white/80 font-medium mt-1 truncate">
                        <span>
                          {poi.category === 'quan-an' 
                            ? 'Ẩm thực' 
                            : poi.category === 'di-tich' 
                            ? 'Di tích' 
                            : poi.category === 'canh-quan' 
                            ? 'Cảnh quan' 
                            : poi.category === 'luu-tru'
                            ? 'Lưu trú'
                            : 'Tâm linh'} • {poi.city}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── 2. GIAO DIỆN LỊCH TRÌNH THEO NGÀY (CARD CHỨA Y HỆT KHI MỞ Ý TƯỞNG THEO YÊU CẦU) ─── */}
      {showItineraryDrawer && !showIdeasView && !selectedPoi && (
        <Suspense fallback={<div role="status" className="fixed inset-y-0 right-0 z-50 flex w-full items-center justify-center bg-white text-sm text-neutral-700 sm:w-[620px]">Đang mở lịch trình…</div>}>
        <TripItineraryView
          trip={trip}
          allPois={allPoisProp || allPois}
          recommendations={recommendedPois}
          recommendationsLoading={isLoadingRecommendations}
          onBack={() => setShowItineraryDrawer(false)}
          onClose={() => setShowItineraryDrawer(false)}
          isDrawerMode={true}
          onUpdateTrip={(updatedTrip) => {
            if (updatedTrip.ideas) {
              setTripIdeas(updatedTrip.ideas);
            }
            if (onUpdateTrip) onUpdateTrip(updatedTrip);
          }}
        />
        </Suspense>
      )}

      {/* ─── GIAO DIỆN CHI TIẾT ĐỊA ĐIỂM (DRAWER TOÀN CHIỀU CAO CHUẨN TRANG EXPLORE) ─── */}
      {selectedPoi && (
        <div 
          className="fixed inset-y-0 right-0 w-full sm:w-[620px] lg:w-[calc(50vw)] xl:w-[calc(50vw)] z-50 bg-white rounded-l-[24px] border-l border-gray-200/90 shadow-[-16px_0_40px_rgba(0,0,0,0.08),-4px_0_12px_rgba(0,0,0,0.04)] flex flex-col overflow-hidden animate-slideInRight"
        >
          <PoiDetailSection
            poi={selectedPoi}
            isFavorite={savedIds.has(selectedPoi.id)}
            isFavoritePending={pendingIds.has(selectedPoi.id)}
            isAddedToTrip={tripIdeas.includes(selectedPoi.id)}
            onClose={() => setSelectedMapPoiId(null)}
            onToggleFavorite={handleOpenSavedCollections}
            onToggleAddTrip={handleToggleIdea}
            onViewOnMap={() => {
              setHoveredMapPoiId(selectedPoi.id);
              setSelectedMapPoiId(null);
            }}
            onAskCopilot={(question) => {
              setSelectedMapPoiId(null);
              void handleSendChatMessage(question);
            }}
            nearbyPois={allPois
              .filter(
                (p) =>
                  normalizeCity(p.city) === normalizeCity(selectedPoi.city) &&
                  p.id !== selectedPoi.id
              )
              .slice(0, 3)}
            onSelectNearbyPoi={(poiId) => setSelectedMapPoiId(poiId)}
          />
        </div>
      )}

      {/* ─── NGĂN CẨM NANG VĂN HÓA & DU LỊCH XANH HUẾ – ĐÀ NẴNG (MINDTRIP LEARN PRIMER) ─── */}
      {showLearnDrawer && !selectedPoi && (
        <TripLearnDrawer
          onClose={() => setShowLearnDrawer(false)}
          onAskCopilot={(prompt) => {
            void handleSendChatMessage(prompt);
          }}
        />
      )}

      {/* Explanation Modal (KG + AI) */}
      {explanationPoi && (
        <ExplanationModal
          poiId={explanationPoi.id}
          poiName={explanationPoi.name}
          explanationSnippet={explanationPoi.snippet}
          isOpen={Boolean(explanationPoi)}
          onClose={() => setExplanationPoi(null)}
        />
      )}

      {/* ─── TOAST THÔNG BÁO THÀNH CÔNG ─── */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-neutral-900 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-sm font-semibold animate-slideUp border border-white/10">
          <Check size={18} className="text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-gray-400 hover:text-white cursor-pointer"
            aria-label="Đóng thông báo"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
