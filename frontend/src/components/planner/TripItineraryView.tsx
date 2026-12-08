import PlannerSwitch from './PlannerSwitch';
import PlannerModeNavigation from './PlannerModeNavigation';
import PlannerEmptyOnboardingCard from './PlannerEmptyOnboardingCard';
import type { PlannerPreviewStopData } from './PlannerMapPoiSheet';
import { buildAutoDayTheme, getDayColor, stepPreviewStopIndex } from './plannerDayPalette';
import { AppPillButton } from '@/components/ui';
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Clock,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Check,
  X,
  Coffee,
  RefreshCw,
  Car,
  MoreHorizontal,
  MessageCircle,
  Eraser,
  FileText,
  Pencil,
  Lightbulb,
  MapPin,
  AlertTriangle,
  Route as RouteIcon,
  CloudRain,
  RotateCcw,
  Share2,
  Download,
  Sparkles,
  Briefcase,
  SlidersHorizontal,
  Search,
} from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import { rankPoisForYou } from '@/components/explore/exploreUtils';
import {
  fetchPoiRecommendations,
  type RecommendationBudgetTier,
  type RecommendationRequest,
  type RecommendedPoiRecord,
} from '@/services/recommendations';
import {
  uniqueTripRecommendationPois,
  updateTripIdeaIds,
  type TripIdeaSelectionAction,
} from './tripIdeaSelection';
import {
  type Poi,
  type PoiCategory,
  type PoiCity,
  evaluateCrowdProfile,
  evaluateLocalAuthentic,
  getDeterministicImage,
  isTimeInCrowdPeakWindow,
  normalizeCategory,
  normalizeCity,
  normalizePoi,
  normalizePois,
} from '@/data/pois';
import { getPoisByIds } from '@/services/poi';
import ExplanationModal from '@/components/poi/ExplanationModal';
import { useSavedPlaces } from '@/context/SavedPlacesContext';
import EcoPackingChecklistModal from '@/components/planner/EcoPackingChecklistModal';
import { downloadTripIcs } from '@/utils/tripExportAndChecklist';
import TripNotificationsButton from '@/components/planner/TripNotificationsButton';
import { evaluateCentralVietnamAdvisories } from '@/utils/centralVietnamAdvisories';
import { extractTripMetadata } from '@/utils/accountTrips';
import {
  createEmptyItinerary,
  buildItineraryFromOutline,
  hydrateItineraryWithPois,
  matchPoiForStop,
  getTripItinerary,
  saveTripItineraryWithStatus,
  type ItinerarySaveResult,
  cachePendingItinerary,
  clearConflictItineraryDraft,
  getConflictItineraryDraft,
  hasConflictItineraryDraft,
  hasPendingItinerarySync,
  hasItineraryAccountSession,
  stopFromPoi,
  alignItineraryToTrip,
  normalizeLegacyLunchBreaks,
  minutesFromTime,
  findRestSlot,
  insertRestInOrder,
  updateDateRangeWithDays,
  getRoutePositionsForStops,
  calculateStopsPathKm,
  getRouteCoordinateCoverage,
  removePoiStopsFromItinerary,
  mergeAssistantStopsIntoIdeas,
  dailyVisitStopTarget,
  optimizeDayRouteOrder,
  optimizeItineraryRouteOrder,
  estimateCarbonFootprint,
  formatCarbonAmount,
  detectSameDayIntercityConflict,
  checkStopOpeningHours,
  isPoiOutdoor,
  suggestIndoorAlternativesForDay,
  suggestNearbyAlternativesForStop,
  computeTripBudgetSummary,
  computeTripBudgetBreakdown,
  computeDayFatigue,
  computeItineraryResearchMetrics,
  optimizeItineraryWithTradeoff,
  clearOverlappingVisitTimes,
  dailyVisitCapacity,
  excludeDismissedPois,
  pacingForTrip,
  selectAutomaticPois,
  optimizeDays,
  buildFallbackRoadCorridor,
  type OptimizationTradeoffMode,
  type RouteTransportMode,
  type TripItinerary,
  type ItineraryDay,
  type ItineraryStop,
} from '@/services/itineraryService';
import {
  getPoiImage,
  getPoiVisitDurationMinutes,
  displayDateVi,
  formatCategoryLabel,
  formatTripDateRange,
} from './tripItineraryUtils';
import ItineraryCarbonBudgetPanel from './ItineraryCarbonBudgetPanel';
import TransportOptionsPanel, { useTransportWorkspace } from './TransportOptionsPanel';
import { TransportContext } from './transportContext';
import TransportSegmentRow from './TransportSegmentRow';
import { computeTripHybridMetrics, type DayMeasuredRoute } from './tripRouteMetrics';
import ItineraryMapPanel from './ItineraryMapPanel';
import ItineraryAddPlacesModal from './ItineraryAddPlacesModal';
import TripDayEditorModal from './TripDayEditorModal';
import TripHeader from './TripHeader';
import { TripWhereModal, TripWhenModal, TripWhoModal } from './TripParameterModals';
import TripBudgetModal from './TripBudgetModal';
import TripPreferencesModal from './TripPreferencesModal';
import { parseCategoryBudgets, type CategoryBudgets } from './tripOverviewConstants';
import { dateAt, tripStartDate, vietnamNow } from '@/utils/tripDates';
import PoiImage from '@/components/ui/PoiImage';
import PoiDetailSection from '@/components/poi/PoiDetailSection';
import type { RecommendationScoreBreakdown } from '@/services/recommendations';
import { exportTripPdf, type ValidatedTripData } from '@/services/tripService';
import RecommendationPoiCard from './RecommendationPoiCard';
import PlannerTripPanel from './PlannerTripPanel';
import {
  addSubmittedTripSearch,
  addViewedTripPoi,
  hasTripRecommendationSignals,
  rankTripRelatedPois,
  readTripRecommendationSignals,
  saveTripRecommendationSignals,
  type TripRecommendationSignals,
} from './tripRelatedRecommendations';

export type PlannerRecommendationPoi = Poi & {
  recommendationScoreBreakdown?: RecommendationScoreBreakdown | null;
  recommendationEstimatedCost?: number | null;
  recommendationExplanationSnippet?: string | null;
};

interface FetchedRecommendationPage {
  contextKey: string;
  pois: PlannerRecommendationPoi[];
}

interface RecommendationPageInfo {
  contextKey: string;
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
  snapshotId: string;
}

function mapRecommendationRecords(
  records: RecommendedPoiRecord[],
  allPois: Poi[],
  fallbackDestination: string,
): PlannerRecommendationPoi[] {
  return records.flatMap((item, index): PlannerRecommendationPoi[] => {
    const name = item.name?.trim();
    if (!name) return [];
    const found = allPois.find((poi) => poi.id === String(item.poi_id));
    const lat = typeof item.lat === 'number' ? item.lat : found?.lat;
    const lng = typeof item.lng === 'number' ? item.lng : found?.lng;
    if (lat == null || lng == null) return [];
    const category = found?.category || normalizeCategory(item.category_name);
    const city = found?.city || normalizeCity(item.city || fallbackDestination);
    const greenScore = item.green_score == null
      ? found?.ecoScore ?? 85
      : Math.round(item.green_score <= 1 ? item.green_score * 100 : item.green_score);
    return [{
      ...(found || {}),
      id: found?.id || String(item.poi_id || `recommended-${index}`),
      name,
      city,
      category,
      lat,
      lng,
      image: item.image || found?.image || getDeterministicImage(name, item.poi_id || index, category, city),
      imageSourceAvailable: Boolean(item.image?.trim()) || found?.imageSourceAvailable === true,
      description: found?.description || item.explanation_snippet || 'Địa điểm được gợi ý cho chuyến đi của bạn.',
      rating: item.satisfaction_score ?? found?.rating ?? 4.5,
      matchScore: item.match_score == null ? found?.matchScore : Math.round(item.match_score),
      estimatedCost: item.estimated_cost ?? found?.estimatedCost ?? null,
      isGreen: item.is_green ?? found?.isGreen ?? false,
      ecoScore: greenScore,
      visitDuration: found?.visitDuration || '1–2 giờ',
      recommendationScoreBreakdown: item.score_breakdown,
      recommendationEstimatedCost: item.estimated_cost,
      recommendationExplanationSnippet: item.explanation_snippet,
    }];
  });
}

function normalizeRecommendationBudgetTier(value?: string): RecommendationBudgetTier | undefined {
  if (value === 'any' || value === 'budget' || value === 'standard' || value === 'upgrade' || value === 'luxury') {
    return value;
  }
  return undefined;
}

function categoryBudgetToRecommendationTier(value: string): ValidatedTripData['budget_tier'] | undefined {
  if (value === '$') return 'budget';
  if (value === '$$') return 'standard';
  if (value === '$$$') return 'luxury';
  return undefined;
}

function hasUserEnteredBudget(value?: number | null): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function withUpdatedRecommendationData(trip: UserTrip, categoryBudgets?: CategoryBudgets): UserTrip {
  const previous = trip.recommendationTripData;
  if (!previous) return trip;

  const days = Math.max(1, trip.daysCount || previous.days);
  const people = Math.max(1, trip.peopleCount || previous.num_people);
  const tier = previous.budget_tier;
  const totalBudget = hasUserEnteredBudget(trip.totalBudget) ? trip.totalBudget : null;
  const categoryTier = categoryBudgets
    ? categoryBudgetToRecommendationTier(
        categoryBudgets.activities !== 'any' ? categoryBudgets.activities : categoryBudgets.dining,
      )
    : undefined;
  const startDate = tripStartDate(trip.startDate);
  const minBudget = 200_000 * days * people;
  const budgetData = totalBudget === null ? {} : {
    total_budget: totalBudget,
    daily_budget_per_person: totalBudget / (days * people),
    min_recommended_budget: minBudget,
    is_budget_sufficient: totalBudget >= minBudget,
    budget_warning: totalBudget >= minBudget ? null : `Ngân sách thấp hơn mức tham khảo ${minBudget.toLocaleString('vi-VN')} VNĐ.`,
  };

  return {
    ...trip,
    totalBudget: totalBudget ?? undefined,
    recommendationTripData: {
      ...previous,
      destination: trip.destination,
      days,
      num_people: people,
      budget_tier: categoryTier ?? tier,
      preferences: trip.preferences ?? [],
      start_date: startDate,
      end_date: startDate ? dateAt(startDate, days - 1) : null,
      ...budgetData,
    },
  };
}

function poiMatchesDestination(poi: Poi, destination: string): boolean {
  const includesDaNang = /đà\s*nẵng|da\s*nang/i.test(destination);
  const includesHue = /huế|hue/i.test(destination);
  const inDaNang = /đà\s*nẵng|da\s*nang/i.test(poi.city);
  const inHue = /huế|hue/i.test(poi.city);
  return (!includesDaNang && !includesHue) || (includesDaNang && inDaNang) || (includesHue && inHue);
}

type IdeasCategoryFilter = 'all' | 'sightseeing' | 'dining' | 'cafe' | 'lodging';

const IDEAS_CATEGORY_PILLS: Array<{ id: IdeasCategoryFilter; label: string }> = [
  { id: 'all', label: 'Dành cho bạn' },
  { id: 'sightseeing', label: 'Tham quan' },
  { id: 'dining', label: 'Ẩm thực' },
  { id: 'cafe', label: 'Cà phê' },
  { id: 'lodging', label: 'Lưu trú' },
];

function matchesIdeasFilter(poi: Poi, categoryFilter: IdeasCategoryFilter, searchQuery: string): boolean {
  const query = searchQuery.trim().toLocaleLowerCase('vi-VN');
  if (query) {
    const haystack = `${poi.name} ${poi.city} ${poi.address || ''}`.toLocaleLowerCase('vi-VN');
    if (!haystack.includes(query)) return false;
  }
  if (categoryFilter === 'all') return true;
  const isCafe = poi.category !== 'luu-tru' && Boolean(
    poi.sub_category?.includes('cafe')
      || poi.sub_category?.includes('coffee')
      || /coffee|cafe|cà phê|tiệm trà|workspace/i.test(poi.name),
  );
  if (categoryFilter === 'cafe') return isCafe;
  if (categoryFilter === 'dining') return poi.category === 'quan-an' && !isCafe;
  if (categoryFilter === 'lodging') return poi.category === 'luu-tru';
  return poi.category === 'canh-quan' || poi.category === 'di-tich' || poi.category === 'chua';
}

function dayPeriodLabel(startTime?: string | null): string | null {
  if (!startTime) return null;
  const hour = Number(startTime.split(':')[0]);
  if (!Number.isFinite(hour)) return null;
  if (hour < 11) return 'Buổi sáng';
  if (hour < 14) return 'Buổi trưa';
  if (hour < 18) return 'Buổi chiều';
  return 'Buổi tối';
}

export interface TripItineraryViewProps {
  trip: UserTrip;
  allPois?: Poi[];
  recommendations?: Poi[];
  recommendationsLoading?: boolean;
  onBack: () => void;
  onUpdateTrip?: (updatedTrip: UserTrip) => void;
  onPersistTripMetadata?: (
    updatedTrip: UserTrip,
    options?: { itineraryAlreadySaved?: boolean },
  ) => Promise<void>;
  isDrawerMode?: boolean;
  onClose?: () => void;
  initialFocus?: 'ideas' | 'itinerary';
  activeTab?: 'ideas' | 'itinerary';
  selectedDay?: number | 'all';
  onSelectDay?: (day: number | 'all') => void;
  onOpenCopilot?: (plan: TripItinerary) => void;
  renderCopilotPanel?: (currentPlan: TripItinerary, onClose: () => void) => React.ReactNode;
  externalCopilotPlan?: TripItinerary | null;
  onExternalCopilotPlanConsumed?: (plan: TripItinerary) => void;
  onNavigateToCalendar?: () => void;
  onNavigateToTab?: (tab: 'ideas' | 'itinerary' | 'calendar') => void;
}

export default function TripItineraryView({
  trip,
  allPois = [],
  recommendations,
  recommendationsLoading = false,
  onBack,
  onUpdateTrip,
  onPersistTripMetadata,
  isDrawerMode = false,
  onClose,
  initialFocus,
  activeTab = 'itinerary',
  selectedDay,
  onSelectDay,
  onOpenCopilot,
  renderCopilotPanel,
  externalCopilotPlan,
  onExternalCopilotPlanConsumed,
  onNavigateToCalendar,
  onNavigateToTab,
}: TripItineraryViewProps) {
  // ─── 0. Hệ thống địa điểm đã lưu (Favorites / Đã thích) của Thiện ───
  const navigate = useNavigate();
  const { savedIds, pendingIds, openCollectionPicker, places } = useSavedPlaces();

  // Đếm số lượng địa điểm đã thích từ hệ thống Đã lưu
  const savedCount = useMemo(() => {
    let count = savedIds.size;
    try {
      const rawFav = localStorage.getItem('greentrip_favorites');
      if (rawFav) {
        const parsed = JSON.parse(rawFav) as string[];
        count = Math.max(count, parsed.length);
      }
    } catch {
      // ignore parsing errors
    }
    return count;
  }, [savedIds]);

  // ─── 1. Quản lý trạng thái Lịch trình (TripItinerary Plan) ───
  const [plan, setPlan] = useState<TripItinerary>(() => createEmptyItinerary(trip));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSchedulePreview, setIsSchedulePreview] = useState(false);
  const [saveSyncStatus, setSaveSyncStatus] = useState<'synced' | 'local' | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [saveErrorAction, setSaveErrorAction] = useState<'retry' | 'repair' | 'login' | 'reload' | 'conflict-draft' | null>(null);

  // Tham chiếu tự động lưu
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveVersion = useRef(0);
  const pendingSave = useRef<{ itinerary: TripItinerary; version: number } | null>(null);
  const activeSave = useRef<Promise<ItinerarySaveResult | null> | null>(null);
  const hasUnsyncedDraft = useRef(false);
  const localDraftAvailable = useRef(false);
  const syncedVersion = useRef(0);
  const latestPlan = useRef(plan);
  const savedPlan = useRef(createEmptyItinerary(trip));
  const previewBasePlan = useRef<TripItinerary | null>(null);
  const isSchedulePreviewRef = useRef(false);
  const currentTrip = useRef(trip);
  currentTrip.current = trip;
  const latestAllPois = useRef(allPois);
  latestAllPois.current = allPois;

  // ─── 2. Quản lý Ý tưởng (Ideas List) ───
  const [tripIdeas, setTripIdeas] = useState<string[]>(() => {
    if (Array.isArray(trip.ideas)) return trip.ideas;
    return [];
  });
  // Keep the latest selection available to another click before React commits this render.
  const tripIdeasRef = useRef(tripIdeas);
  const [ideasSearchQuery, setIdeasSearchQuery] = useState('');
  const [ideasCategoryFilter, setIdeasCategoryFilter] = useState<IdeasCategoryFilter>('all');
  const [tripRecommendationSession, setTripRecommendationSession] = useState<{
    tripId: string;
    signals: TripRecommendationSignals;
  }>(() => ({ tripId: trip.id, signals: readTripRecommendationSignals(trip.id) }));
  const [fetchedRecommendationPage, setFetchedRecommendationPage] = useState<FetchedRecommendationPage>({
    contextKey: '',
    pois: [],
  });
  const [recommendationPageInfo, setRecommendationPageInfo] = useState<RecommendationPageInfo | null>(null);
  const [isFetchingRecommendations, setIsFetchingRecommendations] = useState(false);
  const [isFetchingMoreRecommendations, setIsFetchingMoreRecommendations] = useState(false);
  const [recommendationFetchError, setRecommendationFetchError] = useState(false);
  const [recommendationMoreError, setRecommendationMoreError] = useState(false);
  const [recommendationRefreshNotice, setRecommendationRefreshNotice] = useState('');
  const [hasAttemptedRecommendations, setHasAttemptedRecommendations] = useState(false);
  const [recommendationRetryKey, setRecommendationRetryKey] = useState(0);
  const [explanationPoi, setExplanationPoi] = useState<PlannerRecommendationPoi | null>(null);
  const [selectedDetailPoiId, setSelectedDetailPoiId] = useState<string | null>(null);
  const [detailPoiLookup, setDetailPoiLookup] = useState<{
    poiId: string;
    status: 'loading' | 'ready' | 'not_found' | 'error';
    poi: Poi | null;
  } | null>(null);
  const [detailRetryKey, setDetailRetryKey] = useState(0);
  const detailRequestVersionRef = useRef(0);
  const detailReturnFocusRef = useRef<HTMLElement | null>(null);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);
  const [isMobileDetailViewport, setIsMobileDetailViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false,
  );
  const [pacingOverride, setPacingOverride] = useState<'Relaxed' | 'Balanced' | 'Fast' | null>(null);
  const [assistantInsight, setAssistantInsight] = useState('');
  const [smartScheduleUndoPlan, setSmartScheduleUndoPlan] = useState<TripItinerary | null>(null);
  const [dismissedRecommendationIds, setDismissedRecommendationIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(`greentrip_dismissed_recommendations_${trip.id}`);
      return stored ? JSON.parse(stored) as string[] : [];
    } catch {
      return [];
    }
  });
  const recommendationRequestVersionRef = useRef(0);
  const isFetchingMoreRecommendationsRef = useRef(false);
  const recommendationMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setTripRecommendationSession({
      tripId: trip.id,
      signals: readTripRecommendationSignals(trip.id),
    });
  }, [trip.id]);

  const updateTripRecommendationSignals = useCallback((
    update: (current: TripRecommendationSignals) => TripRecommendationSignals,
  ) => {
    const currentSignals = tripRecommendationSession.tripId === trip.id
      ? tripRecommendationSession.signals
      : readTripRecommendationSignals(trip.id);
    const signals = update(currentSignals);
    saveTripRecommendationSignals(trip.id, signals);
    setTripRecommendationSession({ tripId: trip.id, signals });
  }, [trip.id, tripRecommendationSession]);

  const recordTripSearch = useCallback((query: string) => {
    updateTripRecommendationSignals((current) => addSubmittedTripSearch(current, query));
  }, [updateTripRecommendationSignals]);

  const recordViewedTripPoi = useCallback((poiId: string) => {
    updateTripRecommendationSignals((current) => addViewedTripPoi(current, poiId));
  }, [updateTripRecommendationSignals]);

  const openPoiDetail = useCallback((poiId: string, trigger?: HTMLElement) => {
    if (trigger) detailReturnFocusRef.current = trigger;
    setSelectedDetailPoiId(poiId);
    window.setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
  }, []);

  const closePoiDetail = useCallback(() => {
    setSelectedDetailPoiId(null);
    window.requestAnimationFrame(() => {
      detailReturnFocusRef.current?.focus();
      detailReturnFocusRef.current = null;
      window.dispatchEvent(new Event('resize'));
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(max-width: 767px)');
    const updateViewport = (event: MediaQueryList | MediaQueryListEvent) => {
      setIsMobileDetailViewport(event.matches);
    };
    updateViewport(media);
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    if (!selectedDetailPoiId) {
      detailRequestVersionRef.current += 1;
      setDetailPoiLookup(null);
      return;
    }

    const requestVersion = ++detailRequestVersionRef.current;
    const fromCurrentCatalogue = allPois.find((poi) => poi.id === selectedDetailPoiId && poi.detailEvidence);
    if (fromCurrentCatalogue) {
      setDetailPoiLookup({ poiId: selectedDetailPoiId, status: 'ready', poi: fromCurrentCatalogue });
      return () => {
        if (detailRequestVersionRef.current === requestVersion) detailRequestVersionRef.current += 1;
      };
    }

    setDetailPoiLookup({ poiId: selectedDetailPoiId, status: 'loading', poi: null });
    void getPoisByIds([selectedDetailPoiId]).then((records) => {
      if (detailRequestVersionRef.current !== requestVersion) return;
      const fullPoi = normalizePois(records).find((poi) => poi.id === selectedDetailPoiId) ?? null;
      setDetailPoiLookup({
        poiId: selectedDetailPoiId,
        status: fullPoi ? 'ready' : 'not_found',
        poi: fullPoi,
      });
    }).catch(() => {
      if (detailRequestVersionRef.current !== requestVersion) return;
      setDetailPoiLookup({ poiId: selectedDetailPoiId, status: 'error', poi: null });
    });

    return () => {
      if (detailRequestVersionRef.current === requestVersion) detailRequestVersionRef.current += 1;
    };
  }, [allPois, detailRetryKey, selectedDetailPoiId]);

  const activeDetailLookup = selectedDetailPoiId
    ? detailPoiLookup?.poiId === selectedDetailPoiId
      ? detailPoiLookup
      : { poiId: selectedDetailPoiId, status: 'loading' as const, poi: null }
    : null;

  const handleDetailPanelKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePoiDetail();
      return;
    }
    if (!isMobileDetailViewport || event.key !== 'Tab' || !detailDialogRef.current) return;

    const focusable = Array.from(detailDialogRef.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ));
    if (focusable.length === 0) {
      event.preventDefault();
      detailDialogRef.current.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }, [closePoiDetail, isMobileDetailViewport]);

  useEffect(() => {
    if (!selectedDetailPoiId) return;
    const focusFrame = window.requestAnimationFrame(() => detailDialogRef.current?.focus());
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !explanationPoi) closePoiDetail();
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', onEscape);
    };
  }, [closePoiDetail, explanationPoi, selectedDetailPoiId]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(`greentrip_dismissed_recommendations_${trip.id}`);
      setDismissedRecommendationIds(stored ? JSON.parse(stored) as string[] : []);
    } catch {
      setDismissedRecommendationIds([]);
    }
  }, [trip.id]);

  useEffect(() => {
    try {
      localStorage.setItem(`greentrip_dismissed_recommendations_${trip.id}`, JSON.stringify(dismissedRecommendationIds));
    } catch {
      // Keep this preference best-effort when browser storage is unavailable.
    }
  }, [dismissedRecommendationIds, trip.id]);

  const [collapsedDays, setCollapsedDays] = useState<Set<number>>(new Set());
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);

  // Đóng Drawer Tùy chỉnh bằng phím Escape
  useEffect(() => {
    if (!showAdvancedOptions) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowAdvancedOptions(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAdvancedOptions]);
  const [showEmptySchedulePrompt, setShowEmptySchedulePrompt] = useState(false);
  const [showDistances, setShowDistances] = useState(true);
  const [preferLocalAuthentic, setPreferLocalAuthentic] = useState(false);
  const [isChecklistModalOpen, setIsChecklistModalOpen] = useState(false);
  const [transportMode, setTransportMode] = useState<RouteTransportMode>('motorcycle');
  const [optimizeFeedback, setOptimizeFeedback] = useState<string | null>(null);
  const [showGuestSyncPrompt, setShowGuestSyncPrompt] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [rainSwapBackup, setRainSwapBackup] = useState<{
    dayNumber: number;
    previousStops: ItineraryStop[];
    message: string;
  } | null>(null);
  const [nearbyPickerTarget, setNearbyPickerTarget] = useState<{
    dayNumber: number;
    stopId: string;
  } | null>(null);
  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [selectedMapPoiId, setSelectedMapPoiId] = useState<string | null>(null);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [rightPaneTab, setRightPaneTab] = useState<'map' | 'transport' | 'ai'>('map');
  const [showTripMenu, setShowTripMenu] = useState(false);
  const [showDayPickerMenu, setShowDayPickerMenu] = useState(false);
  const [showDrawerTransport, setShowDrawerTransport] = useState(false);
  const [dayRouteMetrics, setDayRouteMetrics] = useState<Record<number, DayMeasuredRoute>>({});

  useEffect(() => {
    setDayRouteMetrics({});
  }, [trip.id]);

  const handleDayRouteMetrics = useCallback(
    (dayNumber: number, metrics: DayMeasuredRoute) => {
      setDayRouteMetrics((prev) => {
        const current = prev[dayNumber];
        const sameSegments =
          (current?.segmentDistancesKm?.length ?? 0) === (metrics.segmentDistancesKm?.length ?? 0) &&
          (current?.segmentDistancesKm ?? []).every((v, i) => v === metrics.segmentDistancesKm?.[i]);
        if (
          current &&
          current.distanceKm === metrics.distanceKm &&
          current.durationSec === metrics.durationSec &&
          current.stopsCount === metrics.stopsCount &&
          current.isFallback === metrics.isFallback &&
          sameSegments
        ) {
          return prev;
        }
        return { ...prev, [dayNumber]: metrics };
      });
    },
    []
  );
  const transportWorkspace = useTransportWorkspace({
    trip,
    itinerary: plan,
    disabled: isLoading || isSaving,
    onTripUpdate: onUpdateTrip,
  });
  const [ideasRightPanelMode, setIdeasRightPanelMode] = useState<'map' | 'trip'>('map');
  const [tripPanelSection, setTripPanelSection] = useState<'ideas' | 'itinerary'>('ideas');
  const [showCustomSettings, setShowCustomSettings] = useState(false);
  const [headerModal, setHeaderModal] = useState<'where' | 'when' | 'who' | 'budget' | 'preferences' | null>(null);
  const [whereDraft, setWhereDraft] = useState(trip.destination);
  const [byCarDraft, setByCarDraft] = useState(false);
  const [whenTabDraft, setWhenTabDraft] = useState<'dates' | 'flex'>('flex');
  const [rangeStartDraft, setRangeStartDraft] = useState<Date | null>(null);
  const [rangeEndDraft, setRangeEndDraft] = useState<Date | null>(null);
  const [flexibleDaysDraft, setFlexibleDaysDraft] = useState(trip.daysCount || 4);
  const [selectedMonthDraft, setSelectedMonthDraft] = useState(trip.flexibleMonth || 'Tháng 11');
  const [peopleDraft, setPeopleDraft] = useState(trip.peopleCount || 2);
  const [childrenDraft, setChildrenDraft] = useState(0);
  const [infantsDraft, setInfantsDraft] = useState(0);
  const [petsDraft, setPetsDraft] = useState(0);
  const [categoryBudgetDraft, setCategoryBudgetDraft] = useState<CategoryBudgets>(() => parseCategoryBudgets(trip.budgetTier));
  const [totalBudgetDraft, setTotalBudgetDraft] = useState<number | null>(
    hasUserEnteredBudget(trip.totalBudget) ? trip.totalBudget : null,
  );
  const [preferencesDraft, setPreferencesDraft] = useState<string[]>(trip.preferences ?? []);
  const [preferenceTextDraft, setPreferenceTextDraft] = useState(trip.preferenceText ?? '');
  const [isSavingTripMetadata, setIsSavingTripMetadata] = useState(false);
  const [tripMetadataError, setTripMetadataError] = useState('');
  const [pendingTripMetadata, setPendingTripMetadata] = useState<UserTrip | null>(null);
  const recommendationTrip = pendingTripMetadata ?? trip;
  const latestTripRef = useRef(recommendationTrip);
  latestTripRef.current = recommendationTrip;
  const recommendationRequest = useMemo<RecommendationRequest>(() => {
    const preferenceText = recommendationTrip.preferenceText?.trim();
    const interests = Array.from(new Set([
      ...(recommendationTrip.preferences ?? []),
      ...(preferenceText ? [preferenceText] : []),
    ]));
    const budgetTier = recommendationTrip.recommendationTripData?.budget_tier
      ?? normalizeRecommendationBudgetTier(recommendationTrip.budgetTier);
    const hasBudget = hasUserEnteredBudget(recommendationTrip.totalBudget);
    return {
      destination: recommendationTrip.destination || 'Đà Nẵng & Huế',
      interests,
      ...(budgetTier ? { budget_tier: budgetTier } : {}),
      exclude_lodging: true,
      trip_days: recommendationTrip.daysCount || plan.days.length,
      top_k: 10,
      offset: 0,
      ...(hasBudget && recommendationTrip.recommendationTripData
        ? { trip_data: recommendationTrip.recommendationTripData }
        : {}),
    };
  }, [
    plan.days.length,
    recommendationTrip.budgetTier,
    recommendationTrip.daysCount,
    recommendationTrip.destination,
    recommendationTrip.preferenceText,
    recommendationTrip.preferences,
    recommendationTrip.recommendationTripData,
    recommendationTrip.totalBudget,
  ]);
  const recommendationContextKey = JSON.stringify({ tripId: trip.id, request: recommendationRequest });
  const recommendationContextKeyRef = useRef(recommendationContextKey);
  recommendationContextKeyRef.current = recommendationContextKey;

  // Bộ lọc xem ngày đồng bộ xuyên suốt 3 chế độ Planner (Gợi ý / Kế hoạch chi tiết / Lịch)
  const [mapDayFilter, setMapDayFilterState] = useState<number | 'all'>(() =>
    selectedDay !== undefined ? selectedDay : 1
  );
  const mapDayFilterRef = useRef(mapDayFilter);
  mapDayFilterRef.current = mapDayFilter;
  const setMapDayFilter = useCallback(
    (next: number | 'all' | ((prev: number | 'all') => number | 'all')) => {
      const resolved = typeof next === 'function' ? next(mapDayFilterRef.current) : next;
      setMapDayFilterState(resolved);
      onSelectDay?.(resolved);
    },
    [onSelectDay]
  );
  useEffect(() => {
    if (selectedDay !== undefined) {
      setMapDayFilterState(selectedDay);
    }
  }, [selectedDay]);

  // Ref cuộn cột chính: tự reset về top=0 khi đổi tab hoặc đổi ngày để không bị cắt thanh điều hướng
  const mainScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab, mapDayFilter]);

  // Thao tác nhanh cho từng thẻ Ideas & Ngày
  const recommendationsSectionRef = useRef<HTMLDivElement>(null);
  const itinerarySectionRef = useRef<HTMLDivElement>(null);
  const [activeMenuStopId, setActiveMenuStopId] = useState<string | null>(null);
  const [activeDayMenuNumber, setActiveDayMenuNumber] = useState<number | null>(null);
  const [dayEditor, setDayEditor] = useState<{ dayNumber: number; field: 'title' | 'note' } | null>(null);
  const [dayEditorValue, setDayEditorValue] = useState('');
  const [activeDayAddModal, setActiveDayAddModal] = useState<number | null>(null);

  // Chỉnh sửa giờ & Ghi chú (Notes / Comments)
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [editStartTime, setEditStartTime] = useState('08:00');
  const [editEndTime, setEditEndTime] = useState('09:30');
  const [editingNoteStopId, setEditingNoteStopId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  // Modal Thêm địa điểm vào Ý tưởng / Ngày (Chuẩn 1:1 TripOverviewView & Mindtrip)
  const [showAddIdeasModal, setShowAddIdeasModal] = useState(false);
  const [modalTab, setModalTab] = useState<'search' | 'ideas' | 'saved' | 'custom'>('search');
  const [modalSearch, setModalSearch] = useState('');
  const [modalCity, setModalCity] = useState<'all' | 'Đà Nẵng' | 'Huế'>('all');
  const [modalCategory, setModalCategory] = useState<string>('for-you');
  const [customIdeaInput, setCustomIdeaInput] = useState('');

  useEffect(() => {
    if (activeDayMenuNumber === null) return;
    const closeMenu = () => setActiveDayMenuNumber(null);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('click', closeMenu);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('click', closeMenu);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [activeDayMenuNumber]);

  // Tiêu đề chuyến đi rõ ràng (tự động loại bỏ chữ 'ư', câu chat hoặc chuỗi ngắn)
  const displayTitle = useMemo(() => {
    const clean = trip.title?.trim();
    if (clean && clean.length > 2 && clean.toLowerCase() !== 'ư' && clean.toLowerCase() !== 'a' && !clean.toLowerCase().startsWith('bắt đầu')) {
      return clean;
    }
    return `Chuyến đi ${trip.destination || 'Đà Nẵng & Huế'}`;
  }, [trip.title, trip.destination]);

  // Phụ đề gọn (không bị lặp '4 ngày 4 ngày')
  const displaySubtitle = useMemo(() => {
    let dates = trip.startDate || 'Tháng 11/2026';
    dates = dates.replace(/\s*\(\d+\s*ngày\)/gi, '').trim();
    return `${trip.destination || 'Đà Nẵng & Huế'} • ${dates} (${plan.days.length} ngày)`;
  }, [trip.destination, trip.startDate, plan.days.length]);

  const poiById = useMemo(() => new Map(allPois.map((poi) => [poi.id, poi])), [allPois]);

  // ─── 3. Đồng bộ danh sách POI từ `tripIdeas` ───
  const ideaPois = useMemo(() => {
    const resolved = tripIdeas
      .map((id) => {
        const found = poiById.get(id)
          ?? allPois.find((poi) => poi.name.toLocaleLowerCase('vi-VN') === id.toLocaleLowerCase('vi-VN'));
        if (found) return found;
        if (id.startsWith('custom-')) {
          const customName = id.replace(/^custom-/, '');
          return {
            id,
            name: customName,
            city: /hue|huế/i.test(trip.destination) ? 'Huế' : 'Đà Nẵng',
            category: 'quan-an' as PoiCategory,
            image: 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/17c7f7b4-2b14-4939-a1f6-4da042a320a7.webp',
            address: 'Địa điểm tự thêm',
            description: 'Địa điểm do bạn thêm vào chuyến đi.',
            lat: 16.0678,
            lng: 108.2208,
            rating: 4.8,
            visitDuration: '1.0 giờ',
            ecoScore: 85,
            isGreen: true,
          } as Poi;
        }
        return null;
      })
      .filter((p): p is Poi => p !== null);
    return Array.from(new Map(resolved.map((poi) => [poi.id, poi])).values());
  }, [tripIdeas, allPois, poiById, trip.destination]);

  const fetchedRecommendations = fetchedRecommendationPage.contextKey === recommendationContextKey
    ? fetchedRecommendationPage.pois
    : [];
  const recommendationResults: PlannerRecommendationPoi[] = recommendations ?? fetchedRecommendations;
  const scheduleRecommendations: Poi[] = recommendationResults;
  const currentRecommendationPage = recommendationPageInfo?.contextKey === recommendationContextKey
    ? recommendationPageInfo
    : null;
  const recommendationHasMore = recommendations === undefined && currentRecommendationPage?.hasMore === true;
  const tripRecommendationSignals = useMemo(
    () => (tripRecommendationSession.tripId === trip.id
      ? tripRecommendationSession.signals
      : { submittedSearches: [], viewedPoiIds: [] }),
    [tripRecommendationSession, trip.id],
  );
  const hasForYouSignals = hasTripRecommendationSignals(
    tripRecommendationSignals,
    ideaPois.length,
  );
  const forYouSignalSources = [
    ideaPois.length > 0 ? 'địa điểm bạn đã thêm' : '',
    tripRecommendationSignals.viewedPoiIds.length > 0 ? 'địa điểm bạn đã xem' : '',
    tripRecommendationSignals.submittedSearches.length > 0 ? 'từ khóa tìm kiếm đã gửi' : '',
  ].filter(Boolean);
  const forYouDescription = forYouSignalSources.length > 0
    ? `Dựa trên ${forYouSignalSources.join(', ')} trong chuyến đi này.`
    : 'Tìm kiếm, mở hoặc thêm địa điểm để nhận gợi ý liên quan cho chuyến đi này.';
  const forYouPois = useMemo(() => {
    const destination = trip.destination || '';
    const includesDaNang = /đà\s*nẵng|da\s*nang/i.test(destination);
    const includesHue = /huế|hue/i.test(destination);
    const inDestination = allPois.filter((poi) =>
      (!includesDaNang && !includesHue)
      || (includesDaNang && /đà\s*nẵng|da\s*nang/i.test(poi.city))
      || (includesHue && /huế|hue/i.test(poi.city)),
    );
    const excludedNames = new Set([
      ...ideaPois.map((poi) => poi.name),
      ...recommendationResults.map((poi) => poi.name),
    ].map((name) => name.trim().toLocaleLowerCase('vi-VN')));
    const excludedIds = new Set([
      ...ideaPois.map((poi) => poi.id),
      ...recommendationResults.map((poi) => poi.id),
      ...tripRecommendationSignals.viewedPoiIds,
    ]);
    const candidates = inDestination.filter((poi) => !excludedIds.has(poi.id)
      && !excludedNames.has(poi.name.trim().toLocaleLowerCase('vi-VN')));
    const selectedPoiIds = new Set(ideaPois.map((poi) => poi.id));
    const baseline = rankPoisForYou(candidates, allPois, selectedPoiIds);
    return rankTripRelatedPois(
      baseline,
      allPois,
      selectedPoiIds,
      new Set(tripRecommendationSignals.viewedPoiIds),
      tripRecommendationSignals.submittedSearches,
    ).filter(({ poi }) => matchesIdeasFilter(poi, ideasCategoryFilter, ideasSearchQuery));
  }, [allPois, ideaPois, recommendationResults, trip.destination, tripRecommendationSignals, ideasCategoryFilter, ideasSearchQuery]);
  const ideasMapPois = useMemo(() => {
    const byId = new Map<string, Poi>();
    [...ideaPois, ...recommendationResults, ...forYouPois.map((item) => item.poi)].forEach((poi) => {
      if (Number.isFinite(poi.lat) && Number.isFinite(poi.lng)) byId.set(poi.id, poi);
    });
    return Array.from(byId.values());
  }, [ideaPois, recommendationResults, forYouPois]);
  const hasPlannedStops = plan.days.some((day) => day.stops.some((stop) => stop.stop_type !== 'rest'));
  const recommendationCards = useMemo(() => {
    return uniqueTripRecommendationPois(recommendationResults).filter((poi) =>
      matchesIdeasFilter(poi, ideasCategoryFilter, ideasSearchQuery),
    );
  }, [recommendationResults, ideasCategoryFilter, ideasSearchQuery]);
  const selectedTripPoiIds = useMemo(() => new Set([
    ...tripIdeas,
    ...ideaPois.map((poi) => poi.id),
  ]), [ideaPois, tripIdeas]);
  const isScheduleRecommendationsLoading = recommendationsLoading
    || (recommendations === undefined && (isFetchingRecommendations || (!hasAttemptedRecommendations && allPois.length > 0)));
  const pacingLevel = pacingOverride || pacingForTrip(trip);

  // ─── 4. Tự động lưu và tải từ Backend / LocalStorage ───
  const saveSnapshot = useCallback(async (snapshot: TripItinerary, version: number): Promise<ItinerarySaveResult | null> => {
    setIsSaving(true);
    try {
      const payload: TripItinerary = {
        ...snapshot,
        metadata: snapshot.metadata ?? extractTripMetadata(latestTripRef.current),
      };
      const result = await saveTripItineraryWithStatus(payload);
      if (result.syncStatus === 'synced') syncedVersion.current = Math.max(syncedVersion.current, version);
      if (version === saveVersion.current) {
        savedPlan.current = result.itinerary;
        latestPlan.current = result.itinerary;
        setPlan((prev) => ({ ...prev, updated_at: result.itinerary.updated_at }));
        if (result.syncStatus === 'synced') {
          hasUnsyncedDraft.current = false;
          localDraftAvailable.current = false;
          setSaveSyncStatus('synced');
          setHasUnsavedChanges(false);
          setErrorMessage('');
          setSaveErrorAction(null);
        } else if (result.syncStatus === 'guest') {
          hasUnsyncedDraft.current = true;
          localDraftAvailable.current = true;
          setSaveSyncStatus('local');
          setHasUnsavedChanges(true);
          setErrorMessage('Đã lưu nháp trên thiết bị này. Đăng nhập để đồng bộ lịch lên tài khoản.');
          setSaveErrorAction('login');
        } else {
          hasUnsyncedDraft.current = true;
          localDraftAvailable.current = true;
          setSaveSyncStatus('local');
          setHasUnsavedChanges(true);
          setErrorMessage(result.syncMessage || 'Đã lưu bản nháp trên thiết bị này nhưng chưa đồng bộ lên máy chủ. Kiểm tra kết nối rồi thử lưu lại.');
          setSaveErrorAction('retry');
        }
      }
      return result;
    } catch (cause) {
      if (version === saveVersion.current) {
        console.warn('Lỗi lưu lịch trình:', cause);
        const apiError = cause as { status?: number; detail?: string; message?: string };
        const detailText = apiError.detail || apiError.message || '';
        const isConflict = apiError.status === 409;
        const hasBackup = isConflict ? hasConflictItineraryDraft(snapshot.trip_id) : false;
        const isOverlap = apiError.status === 422 && /khung giờ bị trùng/i.test(detailText);
        const isScheduleValidation =
          apiError.status === 422 || /quá khứ|khung giờ bị trùng|ngày bắt đầu/i.test(detailText);
        hasUnsyncedDraft.current = true;
        if (isConflict) {
          localDraftAvailable.current = hasBackup || hasPendingItinerarySync(snapshot.trip_id);
        }
        setSaveSyncStatus('local');
        setHasUnsavedChanges(true);
        setErrorMessage(
          isConflict
            ? (hasBackup
                ? 'Không thể lưu vì chuyến đi đã được cập nhật ở phiên khác. Bản nháp của bạn đã được giữ an toàn trên thiết bị — hãy tải bản mới nhất để tránh ghi đè dữ liệu mới.'
                : 'Không thể lưu vì chuyến đi đã được cập nhật ở phiên khác. Không thể ghi bản sao dự phòng trên thiết bị; hãy giữ nguyên tab này hoặc sao chép thay đổi trước khi tải lại.')
            : isOverlap
              ? detailText || 'Một số hoạt động đang bị trùng giờ. Hãy chỉnh giờ hoặc dùng chức năng tự sửa.'
              : isScheduleValidation
                ? detailText || 'Thời gian hoạt động không hợp lệ. Vui lòng chọn thời gian từ hiện tại trở đi.'
                : apiError.status === 401
                  ? 'Phiên đăng nhập đã hết hạn. Bản nháp còn trên thiết bị; đăng nhập lại để đồng bộ.'
                  : apiError.status === 403
                    ? 'Tài khoản hiện tại không có quyền sửa lịch này. Bản nháp còn trên thiết bị.'
                    : `Chưa đồng bộ được lịch với máy chủ. Bản nháp ${localDraftAvailable.current ? 'còn trên thiết bị' : 'chưa lưu được trên thiết bị'}${apiError.message ? `: ${apiError.message}` : '.'}`
        );
        setSaveErrorAction(isOverlap ? 'repair' : apiError.status === 401 ? 'login' : isConflict ? 'reload' : isScheduleValidation ? null : 'retry');
      }
      return null;
    } finally {
      if (version === saveVersion.current) setIsSaving(false);
    }
  }, []);

  const flushPendingSave = useCallback(async () => {
    let lastResult: ItinerarySaveResult | null = null;
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    while (pendingSave.current || activeSave.current) {
      if (activeSave.current) {
        const result = await activeSave.current;
        if (result) lastResult = result;
        continue;
      }
      const queued = pendingSave.current;
      if (!queued) return lastResult;
      pendingSave.current = null;
      const request = saveSnapshot(queued.itinerary, queued.version);
      activeSave.current = request;
      const result = await request;
      if (result) lastResult = result;
      if (activeSave.current === request) activeSave.current = null;
    }
    return lastResult;
  }, [saveSnapshot]);

  const persistPlan = useCallback((nextPlan: TripItinerary, saveDuringSchedulePreview = false) => {
    latestPlan.current = nextPlan;
    setPlan(nextPlan);
    if (isSchedulePreviewRef.current && !saveDuringSchedulePreview) return;

    const version = ++saveVersion.current;
    pendingSave.current = { itinerary: nextPlan, version };
    localDraftAvailable.current = cachePendingItinerary(nextPlan);
    hasUnsyncedDraft.current = true;
    setSmartScheduleUndoPlan(null);
    setHasUnsavedChanges(true);
    setSaveSyncStatus(localDraftAvailable.current ? 'local' : null);
    setErrorMessage('');
    setSaveErrorAction(null);

    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void flushPendingSave();
    }, 350);
  }, [flushPendingSave]);

  const persistTripMetadata = async (
    updatedTrip: UserTrip,
    itineraryAlreadySaved = false,
  ) => {
    if (onPersistTripMetadata) {
      await onPersistTripMetadata(updatedTrip, { itineraryAlreadySaved });
      return;
    }
    onUpdateTrip?.(updatedTrip);
  };

  const closeTripMetadataModal = () => {
    setHeaderModal(null);
    setTripMetadataError('');
  };

  const openTripMetadataModal = (modal: NonNullable<typeof headerModal>) => {
    const start = tripStartDate(trip.startDate);
    const startDate = start ? new Date(`${start}T12:00:00`) : null;
    const days = trip.daysCount || 4;
    setWhereDraft(trip.destination || 'Đà Nẵng & Huế');
    setByCarDraft(false);
    setWhenTabDraft(startDate ? 'dates' : 'flex');
    setRangeStartDraft(startDate);
    setRangeEndDraft(start ? new Date(`${dateAt(start, days - 1)}T12:00:00`) : null);
    setFlexibleDaysDraft(days);
    setSelectedMonthDraft(trip.flexibleMonth || (startDate ? `Tháng ${startDate.getMonth() + 1}` : 'Tháng 11'));
    setPeopleDraft(trip.peopleCount || 2);
    setChildrenDraft(0);
    setInfantsDraft(0);
    setPetsDraft(0);
    setCategoryBudgetDraft(parseCategoryBudgets(trip.budgetTier));
    setTotalBudgetDraft(hasUserEnteredBudget(trip.totalBudget) ? trip.totalBudget : null);
    setPreferencesDraft(trip.preferences ?? []);
    setPreferenceTextDraft(trip.preferenceText ?? '');
    setTripMetadataError('');
    setHeaderModal(modal);
  };

  const commitTripMetadata = async (nextTrip: UserTrip, categories?: CategoryBudgets) => {
    const scheduleInputsChanged = nextTrip.destination !== trip.destination
      || nextTrip.daysCount !== trip.daysCount
      || nextTrip.startDate !== trip.startDate;

    if (hasPlannedStops && scheduleInputsChanged) {
      if (!isSchedulePreviewRef.current) {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = null;
        saveVersion.current += 1;
        pendingSave.current = null;
        previewBasePlan.current = plan;
        isSchedulePreviewRef.current = true;
        setIsSchedulePreview(true);
      }

      const overrides = { ...(nextTrip.localMetadataOverrides ?? {}) };
      delete overrides.daysCount;
      if (nextTrip.startDate && !tripStartDate(nextTrip.startDate)) {
        overrides.startDate = nextTrip.startDate;
      } else {
        delete overrides.startDate;
      }
      const targetTrip = withUpdatedRecommendationData({
        ...nextTrip,
        localMetadataOverrides: overrides,
      }, categories);
      const emptyPlan = createEmptyItinerary(targetTrip);
      const existingDays = [...plan.days].sort((a, b) => a.day_number - b.day_number);
      const baseDays = emptyPlan.days.map((day, index) => {
        const existing = existingDays[index];
        const preservedStops = existing?.stops.filter((stop) =>
          stop.stop_type === 'rest' || (!stop.poi_id && stop.stop_type !== 'custom' && stop.source === 'manual'),
        ) ?? [];
        return {
          ...day,
          day_id: existing?.day_id || day.day_id,
          title: existing?.title || day.title,
          note: existing?.note || day.note,
          stops: preservedStops,
        };
      });
      const selectedPois = new Map(ideaPois.map((poi) => [poi.id, poi]));
      plan.days.flatMap((day) => day.stops)
        .filter((stop) => Boolean(stop.poi_id))
        .forEach((stop) => {
          const poi = allPois.find((item) => item.id === stop.poi_id);
          if (poi) selectedPois.set(poi.id, poi);
        });
      const eligibleSelectedPois = Array.from(selectedPois.values())
        .filter((poi) => poiMatchesDestination(poi, targetTrip.destination));
      const previewPacing = pacingOverride || pacingForTrip(targetTrip);
      const capacity = dailyVisitCapacity(previewPacing);
      const targetTripWithValidBudget = hasUserEnteredBudget(targetTrip.totalBudget)
        ? targetTrip
        : { ...targetTrip, totalBudget: undefined };
      const selection = selectAutomaticPois(baseDays, eligibleSelectedPois, [], targetTripWithValidBudget, previewPacing, capacity);
      const scheduled = optimizeDays(baseDays, selection.selected, capacity, targetTrip.itineraryOutline || []);
      const routed = optimizeItineraryRouteOrder(scheduled.days, new Map(allPois.map((poi) => [poi.id, poi])));
      const nextPlan: TripItinerary = {
        ...emptyPlan,
        days: routed.days,
        days_count: routed.days.length,
      };

      setPendingTripMetadata(targetTrip);
      setHeaderModal(null);
      setTripMetadataError('');
      setAssistantInsight(
        `${scheduled.unassignedCount > 0 ? `${scheduled.unassignedCount} địa điểm vẫn ở danh sách Trip để bạn xử lý. ` : ''}Đây là bản xem trước; lịch đã lưu chỉ thay đổi khi bạn chọn “Sử dụng lịch trình này”.`,
      );
      persistPlan(nextPlan);
      return;
    }

    setIsSavingTripMetadata(true);
    setTripMetadataError('');
    try {
      const overrides = { ...(nextTrip.localMetadataOverrides ?? {}) };
      if (nextTrip.daysCount) overrides.daysCount = nextTrip.daysCount;
      if (nextTrip.startDate && !tripStartDate(nextTrip.startDate)) {
        overrides.startDate = nextTrip.startDate;
      } else {
        delete overrides.startDate;
      }
      const updatedTrip = withUpdatedRecommendationData({
        ...nextTrip,
        localMetadataOverrides: overrides,
      }, categories);
      await persistTripMetadata(updatedTrip);
      setHeaderModal(null);
    } catch (cause) {
      const error = cause as { detail?: string; message?: string };
      setTripMetadataError(error.detail || error.message || 'Không thể lưu thông tin chuyến đi. Vui lòng thử lại.');
    } finally {
      setIsSavingTripMetadata(false);
    }
  };

  const handleSaveWhere = () => {
    const destination = whereDraft.trim() || trip.destination;
    const generatedTitle = !trip.title?.trim() || /^Chuyến đi\b/i.test(trip.title.trim());
    void commitTripMetadata({
      ...trip,
      destination,
      title: generatedTitle ? `Chuyến đi ${destination}` : trip.title,
    });
  };

  const handleSaveWhen = () => {
    const days = whenTabDraft === 'dates' && rangeStartDraft && rangeEndDraft
      ? Math.max(1, Math.round((rangeEndDraft.getTime() - rangeStartDraft.getTime()) / 86_400_000) + 1)
      : whenTabDraft === 'dates' && rangeStartDraft
        ? trip.daysCount || flexibleDaysDraft
        : flexibleDaysDraft;
    const startDate = whenTabDraft === 'dates' && rangeStartDraft
      ? `${rangeStartDraft.getFullYear()}-${String(rangeStartDraft.getMonth() + 1).padStart(2, '0')}-${String(rangeStartDraft.getDate()).padStart(2, '0')}`
      : `${days} ngày • ${selectedMonthDraft}`;
    const updatedTrip = withUpdatedRecommendationData({
      ...trip,
      startDate,
      daysCount: days,
      flexibleDays: days,
      flexibleMonth: selectedMonthDraft,
      hasExplicitWhen: true,
      localMetadataOverrides: { ...(trip.localMetadataOverrides ?? {}), daysCount: days },
    });
    void commitTripMetadata(updatedTrip);
  };

  const handleSaveWho = () => {
    const peopleCount = Math.max(1, peopleDraft + childrenDraft + infantsDraft + petsDraft);
    void commitTripMetadata(withUpdatedRecommendationData({ ...trip, peopleCount, hasExplicitWho: true }));
  };

  const handleSaveBudget = () => {
    const budgetTier = `dining:${categoryBudgetDraft.dining};lodging:${categoryBudgetDraft.lodging};activities:${categoryBudgetDraft.activities}`;
    const totalBudget = hasUserEnteredBudget(totalBudgetDraft) ? totalBudgetDraft : undefined;
    void commitTripMetadata(withUpdatedRecommendationData({
      ...trip,
      budgetTier,
      totalBudget,
    }, categoryBudgetDraft), categoryBudgetDraft);
  };

  const handleSavePreferences = () => {
    void commitTripMetadata(withUpdatedRecommendationData({
      ...trip,
      preferences: preferencesDraft,
      preferenceText: preferenceTextDraft.trim(),
    }));
  };

  const cancelSchedulePreview = useCallback(() => {
    if (!isSchedulePreviewRef.current || isSaving || isSavingTripMetadata) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    saveVersion.current += 1;
    const baseline = previewBasePlan.current ?? savedPlan.current;
    previewBasePlan.current = null;
    isSchedulePreviewRef.current = false;
    setIsSchedulePreview(false);
    setErrorMessage('');
    setSaveErrorAction(null);
    setPendingTripMetadata(null);
    latestPlan.current = baseline;
    setPlan(baseline);
    const hasPriorEdits = JSON.stringify(baseline) !== JSON.stringify(savedPlan.current);
    setHasUnsavedChanges(hasPriorEdits);
    if (hasPriorEdits) persistPlan(baseline);
  }, [isSaving, isSavingTripMetadata, persistPlan]);

  const confirmSchedulePreview = async () => {
    if (!isSchedulePreviewRef.current || isSaving) return;
    setErrorMessage('');
    setSaveErrorAction(null);
    try {
      persistPlan(latestPlan.current, true);
      const result = await flushPendingSave();
      if (!result) return;

      const saved = result.itinerary;
      savedPlan.current = saved;
      latestPlan.current = saved;
      setPlan(saved);
      if (pendingTripMetadata) {
        previewBasePlan.current = saved;
        setIsSavingTripMetadata(true);
        try {
          await persistTripMetadata(pendingTripMetadata, true);
        } finally {
          setIsSavingTripMetadata(false);
        }
      }
      previewBasePlan.current = null;
      isSchedulePreviewRef.current = false;
      setIsSchedulePreview(false);
      setPendingTripMetadata(null);
      setTripMetadataError('');
    } catch (cause) {
      const error = cause as { detail?: string; message?: string };
      setTripMetadataError(error.detail || error.message || 'Không thể lưu thông tin chuyến đi. Vui lòng thử lại.');
    }
  };

  // Tải kế hoạch khi mở trang
  useEffect(() => {
    let isCancelled = false;
    async function loadData() {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const saved = await getTripItinerary(trip.id);
        if (isCancelled) return;
        const normalized = normalizeLegacyLunchBreaks(saved);
        const aligned = alignItineraryToTrip(normalized.itinerary, currentTrip.current);
        savedPlan.current = aligned.itinerary;
        latestPlan.current = aligned.itinerary;
        setPlan(aligned.itinerary);
        const hasPendingDraft = hasPendingItinerarySync(trip.id);
        hasUnsyncedDraft.current = hasPendingDraft;
        localDraftAvailable.current = hasPendingDraft;
        setSaveSyncStatus(hasPendingDraft ? 'local' : 'synced');
        setHasUnsavedChanges(hasPendingDraft);
        if (hasPendingDraft) {
          if (hasItineraryAccountSession()) {
            persistPlan(aligned.itinerary);
            setErrorMessage('Đã khôi phục bản nháp. GreenTrip đang thử đồng bộ lịch lên tài khoản…');
            setSaveErrorAction(null);
          } else {
            setErrorMessage('Đã khôi phục bản nháp trên thiết bị. Trang này đang ở chế độ Khách; hãy đăng nhập trên tab này để đồng bộ lịch lên tài khoản.');
            setSaveErrorAction('login');
          }
        } else if (hasConflictItineraryDraft(trip.id)) {
          setErrorMessage('Đã tải bản mới nhất từ máy chủ. Bạn vẫn còn một bản nháp chưa đồng bộ từ lần xung đột trước được giữ an toàn trên thiết bị.');
          setSaveErrorAction('conflict-draft');
        }
      } catch {
        if (isCancelled) return;
        const fresh = buildItineraryFromOutline(currentTrip.current, latestAllPois.current);
        const aligned = alignItineraryToTrip(fresh, currentTrip.current);
        savedPlan.current = aligned.itinerary;
        latestPlan.current = aligned.itinerary;
        setPlan(aligned.itinerary);
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    }
    void loadData();
    return () => {
      isCancelled = true;
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      void flushPendingSave();
    };
  }, [trip.id, flushPendingSave, persistPlan]);

  useEffect(() => {
    const incomingIdeas = Array.isArray(trip.ideas) ? trip.ideas : [];
    tripIdeasRef.current = incomingIdeas;
    setTripIdeas((current) => {
      const hasSameIdeas = current.length === incomingIdeas.length
        && current.every((idea, index) => idea === incomingIdeas[index]);
      return hasSameIdeas ? current : incomingIdeas;
    });
  }, [trip.id, trip.ideas]);

  useEffect(() => {
    if (!externalCopilotPlan || externalCopilotPlan.trip_id !== trip.id) return;
    persistPlan(externalCopilotPlan);
    onExternalCopilotPlanConsumed?.(externalCopilotPlan);
  }, [externalCopilotPlan, onExternalCopilotPlanConsumed, persistPlan, trip.id]);

  // Hydrate stops with real coordinates/ids once allPois finishes loading asynchronously
  useEffect(() => {
    if (isLoading || allPois.length === 0) return;
    setPlan((prev) => {
      const hydrated = hydrateItineraryWithPois(prev, allPois);
      if (!hydrated.changed) return prev;
      latestPlan.current = hydrated.itinerary;
      return hydrated.itinerary;
    });
  }, [allPois, isLoading]);

  useEffect(() => {
    const requestVersion = ++recommendationRequestVersionRef.current;
    recommendationMoreAbortRef.current?.abort();
    recommendationMoreAbortRef.current = null;
    isFetchingMoreRecommendationsRef.current = false;
    setIsFetchingMoreRecommendations(false);
    setRecommendationPageInfo(null);
    setRecommendationMoreError(false);

    if (recommendations !== undefined || !allPois.length) {
      setRecommendationFetchError(false);
      setIsFetchingRecommendations(false);
      if (recommendations !== undefined) setHasAttemptedRecommendations(true);
      return;
    }

    const controller = new AbortController();
    const contextKey = recommendationContextKey;
    async function fetchRecommendations() {
      setRecommendationFetchError(false);
      setIsFetchingRecommendations(true);
      setHasAttemptedRecommendations(false);
      setFetchedRecommendationPage({ contextKey, pois: [] });
      try {
        const response = await fetchPoiRecommendations(recommendationRequest, controller.signal);
        if (controller.signal.aborted
          || requestVersion !== recommendationRequestVersionRef.current
          || recommendationContextKeyRef.current !== contextKey) return;
        const mapped = mapRecommendationRecords(
          response.data,
          allPois,
          recommendationRequest.destination || 'Đà Nẵng & Huế',
        );
        setRecommendationFetchError(false);
        setFetchedRecommendationPage({
          contextKey,
          pois: uniqueTripRecommendationPois(mapped),
        });
        setRecommendationPageInfo({
          contextKey,
          total: response.total,
          hasMore: response.has_more,
          nextOffset: response.next_offset,
          snapshotId: response.snapshot_id,
        });
        setRecommendationRefreshNotice('');
      } catch (error) {
        if (!controller.signal.aborted && requestVersion === recommendationRequestVersionRef.current) {
          console.warn('TripItineraryView: PB09 recommendation request failed.', error);
          setRecommendationFetchError(true);
          setFetchedRecommendationPage({ contextKey, pois: [] });
        }
      } finally {
        if (!controller.signal.aborted && requestVersion === recommendationRequestVersionRef.current) {
          setIsFetchingRecommendations(false);
          setHasAttemptedRecommendations(true);
        }
      }
    }
    void fetchRecommendations();
    return () => {
      controller.abort();
      recommendationMoreAbortRef.current?.abort();
      if (recommendationRequestVersionRef.current === requestVersion) {
        recommendationRequestVersionRef.current += 1;
      }
    };
  }, [
    allPois,
    recommendations,
    recommendationContextKey,
    recommendationRequest,
    recommendationRetryKey,
  ]);

  const handleLoadMoreRecommendations = useCallback(async () => {
    const page = currentRecommendationPage;
    if (!page?.hasMore || page.nextOffset === null || isFetchingMoreRecommendationsRef.current) return;

    const requestVersion = recommendationRequestVersionRef.current;
    const contextKey = recommendationContextKey;
    if (recommendationContextKeyRef.current !== contextKey) return;

    const controller = new AbortController();
    recommendationMoreAbortRef.current = controller;
    isFetchingMoreRecommendationsRef.current = true;
    setIsFetchingMoreRecommendations(true);
    setRecommendationMoreError(false);

    try {
      const response = await fetchPoiRecommendations({
        ...recommendationRequest,
        offset: page.nextOffset,
        snapshot_id: page.snapshotId,
      }, controller.signal);
      if (controller.signal.aborted
        || requestVersion !== recommendationRequestVersionRef.current
        || recommendationContextKeyRef.current !== contextKey) return;

      const mapped = mapRecommendationRecords(
        response.data,
        allPois,
        recommendationRequest.destination || 'Đà Nẵng & Huế',
      );
      setFetchedRecommendationPage((current) => current.contextKey !== contextKey
        ? current
        : {
            contextKey,
            pois: uniqueTripRecommendationPois([...current.pois, ...mapped]),
          });
      setRecommendationPageInfo({
        contextKey,
        total: response.total,
        hasMore: response.has_more,
        nextOffset: response.next_offset,
        snapshotId: response.snapshot_id,
      });
    } catch (error) {
      if (!controller.signal.aborted
        && requestVersion === recommendationRequestVersionRef.current
        && recommendationContextKeyRef.current === contextKey) {
        const status = typeof error === 'object' && error !== null && 'status' in error
          ? error.status
          : undefined;
        if (status === 409) {
          recommendationRequestVersionRef.current += 1;
          setFetchedRecommendationPage({ contextKey: '', pois: [] });
          setRecommendationPageInfo(null);
          setRecommendationRefreshNotice('Danh sách gợi ý đã thay đổi. Đang tải lại để giữ thứ tự nhất quán.');
          setRecommendationRetryKey((current) => current + 1);
        } else {
          setRecommendationMoreError(true);
        }
      }
    } finally {
      if (recommendationMoreAbortRef.current === controller) {
        recommendationMoreAbortRef.current = null;
        isFetchingMoreRecommendationsRef.current = false;
        setIsFetchingMoreRecommendations(false);
      }
    }
  }, [
    allPois,
    currentRecommendationPage,
    recommendationContextKey,
    recommendationRequest,
  ]);

  // Keep an unscheduled trip's local plan in step with metadata without creating an itinerary save.
  useEffect(() => {
    if (!isLoading) {
      const aligned = alignItineraryToTrip(latestPlan.current, trip);
      if (aligned.changed) {
        latestPlan.current = aligned.itinerary;
        setPlan(aligned.itinerary);
        if (hasPlannedStops) {
          persistPlan(aligned.itinerary);
        } else {
          savedPlan.current = aligned.itinerary;
          setHasUnsavedChanges(false);
        }
      }
    }
  }, [hasPlannedStops, isLoading, persistPlan, trip, plan.days.length]);

  useEffect(() => {
    if (initialFocus === 'ideas' || (initialFocus === 'itinerary' && !isLoading && hasPlannedStops)) {
      const timer = setTimeout(() => {
        mainScrollRef.current?.scrollTo({ top: 0 });
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [initialFocus, isLoading, hasPlannedStops]);

  // ─── 5. Thao tác THỦ CÔNG (Manual Planning First) ───

  // Thêm ý tưởng vào ngày cụ thể
  const handleAddIdeaToDay = (dayNumber: number, poi: Poi, targetIndex?: number) => {
    if (poi.category === 'luu-tru') return;
    setDismissedRecommendationIds((current) => current.filter((id) => id !== poi.id));
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;

      const stops = [...day.stops];
      const newStop = stopFromPoi(poi, 'manual');

      const dur = getPoiVisitDurationMinutes(poi);
      newStop.duration_minutes = dur;

      let startMinutes = 8 * 60; // 08:00 sáng
      const prevStop = stops.length > 0 ? stops[stops.length - 1] : null;

      if (prevStop && prevStop.end_time) {
        const [h, m] = prevStop.end_time.split(':').map(Number);
        startMinutes = (h || 8) * 60 + (m || 0) + 15;
      }

      const now = vietnamNow();
      if (day.date === now.date && startMinutes < now.minutes + 15) {
        startMinutes = Math.min(22 * 60, now.minutes + 15);
      }

      const startH = Math.min(22, Math.floor(startMinutes / 60));
      const startM = startMinutes % 60;
      const endTotalM = startMinutes + dur;
      const endH = Math.min(23, Math.floor(endTotalM / 60));
      const endM = endTotalM % 60;

      newStop.start_time = `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;
      newStop.end_time = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;

      if (typeof targetIndex === 'number' && targetIndex >= 0 && targetIndex <= stops.length) {
        stops.splice(targetIndex, 0, newStop);
      } else {
        stops.push(newStop);
      }

      return { ...day, stops: stops.map((s, idx) => ({ ...s, sequence: idx })) };
    });

    // Đảm bảo poi cũng có mặt trong kho Ideas
    if (!tripIdeas.includes(poi.id)) {
      handleToggleIdeaInTrip(poi.id, 'add');
    }

    const nextPlan = { ...plan, days: nextDays };
    persistPlan(nextPlan);
  };

  // Di chuyển điểm dừng giữa các ngày
  const handleMoveStopBetweenDays = (
    stopId: string,
    fromDayNumber: number,
    toDayNumber: number
  ) => {
    let movingStop: ItineraryStop | undefined;

    const cleanedDays = plan.days.map((day) => {
      if (day.day_number !== fromDayNumber) return day;
      const found = day.stops.find((s) => s.stop_id === stopId);
      if (found) movingStop = { ...found, source: found.source === 'assistant' ? 'manual' : found.source };
      return {
        ...day,
        stops: day.stops.filter((s) => s.stop_id !== stopId).map((s, idx) => ({ ...s, sequence: idx })),
      };
    });

    if (!movingStop) return;

    const targetDay = plan.days.find((d) => d.day_number === toDayNumber);
    const targetDate = targetDay?.date || (plan.start_date ? dateAt(plan.start_date, toDayNumber - 1) : null);
    const dur = movingStop.duration_minutes || 90;
    const targetExistingStops = targetDay?.stops || [];
    const prevStop = targetExistingStops.length > 0 ? targetExistingStops[targetExistingStops.length - 1] : null;

    let startMinutes = 8 * 60;
    if (prevStop && prevStop.end_time) {
      const [h, m] = prevStop.end_time.split(':').map(Number);
      startMinutes = (h || 8) * 60 + (m || 0) + 15;
    }
    const now = vietnamNow();
    if (targetDate === now.date && startMinutes < now.minutes + 15) {
      startMinutes = Math.min(22 * 60, now.minutes + 15);
    }
    const startH = Math.min(22, Math.floor(startMinutes / 60));
    const startM = startMinutes % 60;
    const endTotalM = startMinutes + dur;
    const endH = Math.min(23, Math.floor(endTotalM / 60));
    const endM = endTotalM % 60;

    movingStop.start_time = `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;
    movingStop.end_time = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;

    const nextDays = cleanedDays.map((day) => {
      if (day.day_number !== toDayNumber) return day;
      const stops = [...day.stops, movingStop!];
      return { ...day, stops: stops.map((s, idx) => ({ ...s, sequence: idx })) };
    });

    persistPlan({ ...plan, days: nextDays });
    setActiveMenuStopId(null);
  };

  // Bỏ địa điểm khỏi ngày (vẫn giữ trong kho Ideas)
  const handleRemovePoiFromDay = (poiId: string) => {
    setDismissedRecommendationIds((current) => [...new Set([...current, poiId])]);
    const nextDays = plan.days.map((day) => ({
      ...day,
      stops: day.stops
        .filter((s) => s.poi_id !== poiId && s.stop_id !== poiId)
        .map((s, idx) => ({ ...s, sequence: idx })),
    }));
    persistPlan({ ...plan, days: nextDays });
  };

  // Đổi thứ tự điểm dừng trong ngày
  const handleMoveStop = (dayNumber: number, stopIndex: number, direction: 'up' | 'down') => {
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      const targetIndex = direction === 'up' ? stopIndex - 1 : stopIndex + 1;
      if (targetIndex < 0 || targetIndex >= day.stops.length) return day;

      const stops = [...day.stops];
      const temp = stops[stopIndex];
      stops[stopIndex] = stops[targetIndex];
      stops[targetIndex] = temp;
      [stops[stopIndex], stops[targetIndex]] = [
        { ...stops[stopIndex], source: stops[stopIndex].source === 'assistant' ? 'manual' : stops[stopIndex].source },
        { ...stops[targetIndex], source: stops[targetIndex].source === 'assistant' ? 'manual' : stops[targetIndex].source },
      ];

      return { ...day, stops: stops.map((s, idx) => ({ ...s, sequence: idx })) };
    });

    persistPlan({ ...plan, days: nextDays });
  };

  // Xóa hẳn điểm dừng khỏi ngày
  const handleDeleteStop = (dayNumber: number, stopId: string) => {
    const removed = plan.days.find((day) => day.day_number === dayNumber)?.stops.find((stop) => stop.stop_id === stopId);
    if (removed?.poi_id) {
      setDismissedRecommendationIds((current) => [...new Set([...current, removed.poi_id!])]);
    }
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      return {
        ...day,
        stops: day.stops.filter((s) => s.stop_id !== stopId).map((s, idx) => ({ ...s, sequence: idx })),
      };
    });
    persistPlan({ ...plan, days: nextDays });
    setActiveMenuStopId(null);
  };

  // Lưu chỉnh sửa giờ tham quan
  const handleSaveEditTime = (dayNumber: number, stopId: string) => {
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      const stops = day.stops.map((s) => {
        if (s.stop_id !== stopId) return s;
        const dur = Math.max(15, minutesFromTime(editEndTime) - minutesFromTime(editStartTime));
        return {
          ...s,
          source: s.source === 'assistant' ? 'manual' : s.source,
          start_time: editStartTime,
          end_time: editEndTime,
          duration_minutes: dur,
        };
      });
      return { ...day, stops };
    });
    persistPlan({ ...plan, days: nextDays });
    setEditingStopId(null);
  };

  // Lưu ghi chú cho điểm dừng
  const handleSaveNote = (dayNumber: number, stopId: string) => {
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      const stops = day.stops.map((s) => {
        if (s.stop_id !== stopId) return s;
        return { ...s, source: s.source === 'assistant' ? 'manual' : s.source, comment: noteInput.trim() || null };
      });
      return { ...day, stops };
    });
    persistPlan({ ...plan, days: nextDays });
    setEditingNoteStopId(null);
  };

  // Thêm khoảng nghỉ 90 phút không trùng khung giờ hiện có
  const handleAddLunchBreak = (dayNumber: number) => {
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      const slot =
        findRestSlot(day, '11:00–15:00', 90) ?? findRestSlot(day, '09:00–20:00', 90);
      const isAfternoon = Boolean(slot?.start && slot.start >= '14:30');
      const restStop: ItineraryStop = {
        stop_id: `rest-${dayNumber}-${Date.now()}`,
        poi_id: null,
        title: isAfternoon ? 'Nghỉ chiều & Cà phê thư giãn' : 'Nghỉ trưa & Thưởng thức ẩm thực',
        city: day.stops.find((s) => s.city)?.city || null,
        address: null,
        category: 'quan-an',
        stop_type: 'rest',
        source: 'manual',
        start_time: slot?.start ?? null,
        end_time: slot?.end ?? null,
        duration_minutes: 90,
        sequence: day.stops.length,
        latitude: null,
        longitude: null,
        comment: 'Khoảng thời gian nghỉ ngơi thư giãn và thưởng thức ẩm thực địa phương.',
      };
      const stops = [...day.stops];
      insertRestInOrder(stops, restStop);
      return { ...day, stops: stops.map((s, idx) => ({ ...s, sequence: idx })) };
    });
    persistPlan({ ...plan, days: nextDays });
  };

  // Thu gọn / mở rộng ngày
  const toggleDayCollapse = (dayNumber: number) => {
    setCollapsedDays((prev) => {
      const next = new Set(prev);
      if (next.has(dayNumber)) next.delete(dayNumber);
      else next.add(dayNumber);
      return next;
    });
  };

  const usedPoiIds = useMemo(
    () =>
      new Set(
        plan.days.flatMap((d) =>
          d.stops.map((s) => s.poi_id).filter((id): id is string => Boolean(id))
        )
      ),
    [plan.days]
  );

  const unscheduledIdeas = useMemo(
    () => ideaPois.filter((poi) => poi.category !== 'luu-tru' && !usedPoiIds.has(poi.id)),
    [ideaPois, usedPoiIds]
  );

  const budgetSummary = useMemo(
    () =>
      computeTripBudgetSummary(
        plan.days,
        poiById,
        trip.peopleCount || 1,
        hasUserEnteredBudget(trip.totalBudget) ? trip.totalBudget : null
      ),
    [plan.days, poiById, trip.peopleCount, trip.totalBudget]
  );

  const budgetBreakdown = useMemo(
    () =>
      computeTripBudgetBreakdown(
        plan.days,
        poiById,
        trip.peopleCount || 1,
        trip.accommodationPlan?.groups
      ),
    [plan.days, poiById, trip.peopleCount, trip.accommodationPlan?.groups]
  );

  const formatVnd = useCallback(
    (amount: number) => `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} ₫`,
    []
  );

  const advisories = useMemo(
    () => evaluateCentralVietnamAdvisories(trip, plan, allPois),
    [trip, plan, allPois],
  );

  const formatShortStopLocation = useCallback((address?: string | null, city?: string | null): string => {
    const cleanCity = city?.trim() || trip.destination || '';
    const raw = address?.trim();
    if (!raw) return cleanCity;
    const parts = raw
      .split(',')
      .map((part) => part.trim().replace(/\s+\d{5,6}$/, ''))
      .filter((part) => part && !/^(việt\s*nam|vietnam|\d{5,6})$/i.test(part));
    if (parts.length <= 2) return parts.join(', ');
    // Show neighborhood/district + city (last 2 meaningful segments)
    return parts.slice(-2).join(', ');
  }, [trip.destination]);

  const handleSelectOutlineDay = (dayChoice: number | 'all') => {
    setMapDayFilter(dayChoice);
    if (typeof dayChoice === 'number') {
      setCollapsedDays((prev) => {
        if (!prev.has(dayChoice)) return prev;
        const next = new Set(prev);
        next.delete(dayChoice);
        return next;
      });
    }
  };

  // Thống kê tổng quãng đường, phát thải CO₂ (Hybrid SSOT) và cảnh báo giờ mở cửa toàn chuyến
  const tripRouteSummary = useMemo(() => {
    let openingConflictCount = 0;
    let intercityConflictCount = 0;

    for (const day of plan.days) {
      if (detectSameDayIntercityConflict(day, poiById)) {
        intercityConflictCount += 1;
      }
      for (const stop of day.stops) {
        if (stop.stop_type === 'rest') continue;
        const matched = stop.poi_id ? poiById.get(stop.poi_id) : undefined;
        const check = checkStopOpeningHours(stop, matched, day.date);
        if (check.status === 'closed' || check.status === 'outside_hours') {
          openingConflictCount += 1;
        }
      }
    }

    const hybrid = computeTripHybridMetrics(
      plan.days,
      poiById,
      transportMode,
      dayRouteMetrics,
      transportWorkspace.response,
      transportWorkspace.confirmed,
      trip.peopleCount || 1,
    );
    const routeCoverage = getRouteCoordinateCoverage(plan.days, poiById);
    return {
      totalRoadKm: hybrid.totalRoadKm,
      carbon: hybrid.carbon,
      perDay: hybrid.perDay,
      hasSavedLegOverrides: hybrid.hasSavedLegOverrides,
      hasUnavailableLegEmissions: hybrid.hasUnavailableLegEmissions,
      routeCoverage,
      hasMeasurableDistance: routeCoverage.measurableLegs > 0,
      openingConflictCount,
      intercityConflictCount,
    };
  }, [
    plan.days,
    poiById,
    transportMode,
    dayRouteMetrics,
    transportWorkspace.response,
    transportWorkspace.confirmed,
    trip.peopleCount,
  ]);

  const [tradeoffMode, setTradeoffMode] = useState<OptimizationTradeoffMode>('fast');
  const [lastOptimizeUndo, setLastOptimizeUndo] = useState<{
    days: ItineraryDay[];
    transportMode: RouteTransportMode;
  } | null>(null);

  const researchMetrics = useMemo(
    () => computeItineraryResearchMetrics(plan.days, poiById, transportMode, trip.peopleCount || 1),
    [plan.days, poiById, transportMode, trip.peopleCount]
  );

  // Tối ưu cụm điểm giảm zig-zag cho toàn bộ các ngày (có lưu snapshot Hoàn tác)
  const handleOptimizeAllDays = () => {
    const coverage = getRouteCoordinateCoverage(plan.days, poiById);
    if (coverage.optimizableDays === 0) {
      setOptimizeFeedback(
        coverage.coordinateStops < coverage.totalStops
          ? `Chưa thể tối ưu: cần ít nhất 3 điểm có tọa độ trong cùng một ngày. Hiện có tọa độ cho ${coverage.coordinateStops}/${coverage.totalStops} địa điểm.`
          : 'Chưa thể tối ưu: cần ít nhất 3 điểm có tọa độ trong cùng một ngày.'
      );
      return;
    }
    const prevSnapshot = {
      days: plan.days.map((day) => ({ ...day, stops: day.stops.map((stop) => ({ ...stop })) })),
      transportMode,
    };
    const res = optimizeItineraryRouteOrder(plan.days, poiById);
    if (res.reorderedDaysCount > 0) {
      if (!window.confirm('Xem trước thứ tự và giờ đề xuất:\n' + res.days.map(day => 'Ngày ' + day.day_number + ': ' + day.stops.map(stop => stop.title + ' ' + (stop.start_time || '') + '–' + (stop.end_time || '')).join(' → ')).join('\n') + '\nÁp dụng tối ưu?')) return;
      setLastOptimizeUndo(prevSnapshot);
      persistPlan({ ...plan, days: res.days });
      const savedCarbon = estimateCarbonFootprint(res.totalSavedKm * 1000, transportMode, trip.peopleCount || 1);
      setOptimizeFeedback(
        `Đã gom cụm tránh đi zig-zag ở ${res.reorderedDaysCount} ngày: ${res.totalBeforeKm.toFixed(1)} → ${res.totalAfterKm.toFixed(1)} km (giảm ${res.totalSavedKm.toFixed(1)} km · ${formatCarbonAmount(savedCarbon.co2Grams)}).`
      );
    } else {
      setOptimizeFeedback('Thứ tự các điểm hiện tại đã tối ưu theo cụm gần nhất, chưa phát hiện đoạn vòng lặp.');
    }
  };

  // Tối ưu đa mục tiêu theo chế độ đánh đổi (Nhanh nhất / Tiết kiệm / Xanh & Ít đông) + Hoàn tác
  const handleApplyTradeoffOptimize = (mode: OptimizationTradeoffMode) => {
    const prevSnapshot = {
      days: plan.days.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s })) })),
      transportMode,
    };
    const res = optimizeItineraryWithTradeoff(
      plan.days,
      allPois,
      mode,
      transportMode,
      trip.peopleCount || 2
    );
    const changed = res.days.flatMap((day) => day.stops.filter((stop, index) => JSON.stringify(stop) !== JSON.stringify(plan.days.find((old) => old.day_number === day.day_number)?.stops[index])).map((stop) => 'Ngày ' + day.day_number + ': ' + stop.title));
    if (!window.confirm('Xem trước phương án ' + (mode === 'fast' ? 'Nhanh nhất' : mode === 'budget' ? 'Tiết kiệm' : 'Xanh & ít đông') + '\n' + res.summaryText + '\nSố liệu là mô hình ước tính, chưa gồm phương tiện riêng từng chặng.\n' + (changed.join('\n') || 'Không đổi địa điểm.') + '\nMặc định đề xuất: ' + res.recommendedTransportMode + '\nÁp dụng thay đổi? Các lựa chọn từng chặng không bị ghi đè; cần xác nhận lại nếu lịch đổi.')) return;
    setTradeoffMode(mode);
    setLastOptimizeUndo(prevSnapshot);
    if (res.recommendedTransportMode !== transportMode) {
      setTransportMode(res.recommendedTransportMode);
    }
    persistPlan({ ...plan, days: res.days });
    setOptimizeFeedback(res.summaryText);
  };

  const handleUndoOptimize = () => {
    if (!lastOptimizeUndo) return;
    persistPlan({ ...plan, days: lastOptimizeUndo.days });
    setTransportMode(lastOptimizeUndo.transportMode);
    setLastOptimizeUndo(null);
    setOptimizeFeedback('Đã hoàn tác về phương án lịch trình và phương tiện trước đó.');
  };

  // Dời nhanh điểm trùng giờ cao điểm sang khung sáng sớm vắng khách (07:30)
  const handleShiftStopOffPeak = (dayNumber: number, stopId: string) => {
    const nextDays = plan.days.map((d) => {
      if (d.day_number !== dayNumber) return d;
      const updatedStops = d.stops.map((s) => {
        if (s.stop_id !== stopId) return s;
        const dur = Math.max(45, s.duration_minutes || 90);
        const endMins = 7 * 60 + 30 + dur;
        const hh = String(Math.floor(endMins / 60)).padStart(2, '0');
        const mm = String(endMins % 60).padStart(2, '0');
        return {
          ...s,
          start_time: '07:30',
          end_time: `${hh}:${mm}`,
          comment: s.comment ? `${s.comment} · Đã dời sớm tránh giờ cao điểm` : 'Đã dời sớm 07:30 để tránh giờ cao điểm',
        };
      });
      return { ...d, stops: updatedStops };
    });
    persistPlan({ ...plan, days: nextDays });
    setOptimizeFeedback('Đã dời điểm tham quan sang khung 07:30 sáng sớm để tránh giờ cao điểm.');
  };

  // Tối ưu cụm điểm giảm zig-zag cho một ngày cụ thể
  const handleOptimizeSingleDay = (dayNumber: number) => {
    const targetDay = plan.days.find((d) => d.day_number === dayNumber);
    if (!targetDay) return;
    const coverage = getRouteCoordinateCoverage([targetDay], poiById);
    if (coverage.optimizableDays === 0) {
      setOptimizeFeedback(
        coverage.coordinateStops < coverage.totalStops
          ? `Chưa thể tối ưu Ngày ${dayNumber}: cần ít nhất 3 điểm có tọa độ trong cùng ngày. Hiện có tọa độ cho ${coverage.coordinateStops}/${coverage.totalStops} địa điểm.`
          : `Chưa thể tối ưu Ngày ${dayNumber}: cần ít nhất 3 điểm có tọa độ trong ngày.`
      );
      return;
    }
    const res = optimizeDayRouteOrder(targetDay, poiById);
    if (res.reordered) {
      if (!window.confirm('Thứ tự / giờ mới: ' + res.day.stops.map(stop => stop.title + ' ' + (stop.start_time || '') + '–' + (stop.end_time || '')).join(' → ') + '\nÁp dụng thay đổi ngày này?')) return;
      const nextDays = plan.days.map((d) => (d.day_number === dayNumber ? res.day : d));
      persistPlan({ ...plan, days: nextDays });
      const savedCarbon = estimateCarbonFootprint(res.savedKm * 1000, transportMode, trip.peopleCount || 1);
      setOptimizeFeedback(
        `Đã tối ưu Ngày ${dayNumber}: ${res.beforeKm.toFixed(1)} → ${res.afterKm.toFixed(1)} km (giảm ${res.savedKm.toFixed(1)} km · ${formatCarbonAmount(savedCarbon.co2Grams)}).`
      );
    } else {
      setOptimizeFeedback(`Ngày ${dayNumber} đã được sắp xếp theo thứ tự gần nhất.`);
    }
  };

  // Lưu & Chia sẻ (Soft-Prompt cho khách chưa đăng nhập)
  const handleSaveAndShare = async () => {
    if (isSchedulePreviewRef.current) return;
    const token =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem('access_token') || sessionStorage.getItem('access_token')
        : null;
    if (!token) {
      setShowGuestSyncPrompt(true);
      return;
    }
    setIsSaving(true);
    try {
      await flushPendingSave();
      if (hasUnsyncedDraft.current) {
        setErrorMessage('Lịch đã được giữ dưới dạng bản nháp trên thiết bị nhưng chưa đồng bộ. Hãy thử lưu lại trước khi chia sẻ.');
        setSaveErrorAction('retry');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined') {
        await navigator.clipboard.writeText(window.location.href).catch(() => {});
      }
      setSyncFeedback('Đã đồng bộ lịch trình & sao chép liên kết chia sẻ.');
      window.setTimeout(() => setSyncFeedback(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  // Xuất PDF từ endpoint /my-trips/{trip_id}/export
  const handleExportPdf = async () => {
    if (isSchedulePreviewRef.current || isExportingPdf) return;
    const token =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem('access_token') || sessionStorage.getItem('access_token')
        : null;
    if (!token) {
      setShowGuestSyncPrompt(true);
      return;
    }
    setIsExportingPdf(true);
    setErrorMessage('');
    try {
      await flushPendingSave();
      if (hasUnsyncedDraft.current) {
        setErrorMessage('Lịch trình chưa đồng bộ lên máy chủ. Hãy lưu lại trước khi xuất PDF.');
        setSaveErrorAction('retry');
        return;
      }
      await exportTripPdf(trip.id, plan.title || trip.title);
      setSyncFeedback('Đã tải xuống lịch trình PDF.');
      window.setTimeout(() => setSyncFeedback(null), 3500);
    } catch (cause) {
      setErrorMessage(
        cause instanceof Error && cause.message
          ? cause.message
          : 'Không thể xuất lịch trình PDF. Vui lòng thử lại.',
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Đổi điểm ngoài trời sang điểm trong nhà khi trời mưa (1-tap + Hoàn tác)
  const handleSwapRainyDay = (dayNumber: number) => {
    const targetDay = plan.days.find((d) => d.day_number === dayNumber);
    if (!targetDay) return;
    const maxAdditionalCostPerPerson =
      budgetSummary.maxBudget !== null
        ? Math.max(0, (budgetSummary.remaining ?? 0) / Math.max(1, trip.peopleCount || 1))
        : null;
    const swaps = suggestIndoorAlternativesForDay(
      targetDay,
      allPois,
      usedPoiIds,
      trip.destination,
      { maxAdditionalCostPerPerson }
    );
    if (swaps.length === 0) {
      setOptimizeFeedback(
        `Ngày ${dayNumber} chưa tìm thấy điểm trong nhà phù hợp (giờ mở cửa/nhịp độ) chưa có trong lịch trình.`
      );
      return;
    }

    const farSwap = swaps.find((s) => s.distanceKm > 10);
    const farWarning = farSwap
      ? ` Lưu ý: điểm thay thế cách khoảng ${farSwap.distanceKm.toFixed(1)} km — kiểm tra thêm đường đi nếu mưa lớn.`
      : '';

    const swapByStopId = new Map(swaps.map((s) => [s.originalStop.stop_id, s]));
    const nextDays = plan.days.map((d) => {
      if (d.day_number !== dayNumber) return d;
      return {
        ...d,
        stops: d.stops.map((st, idx) => {
          const match = swapByStopId.get(st.stop_id);
          if (!match) return st;
          const rep = match.replacement;
          return {
            ...st,
            poi_id: rep.id,
            title: rep.name,
            city: rep.city,
            address: rep.address || null,
            category: rep.category,
            stop_type: 'poi' as const,
            source: 'assistant' as const,
            sequence: idx,
            comment: null,
            latitude: Number.isFinite(rep.lat) ? rep.lat : null,
            longitude: Number.isFinite(rep.lng) ? rep.lng : null,
          };
        }),
      };
    });

    setRainSwapBackup({
      dayNumber,
      previousStops: targetDay.stops,
      message: `Đã đổi ${swaps.length} điểm ngoài trời sang không gian trong nhà cho Ngày ${dayNumber}.${farWarning}`,
    });
    persistPlan({ ...plan, days: nextDays });
  };

  const handleUndoRainSwap = () => {
    if (!rainSwapBackup) return;
    const nextDays = plan.days.map((d) =>
      d.day_number === rainSwapBackup.dayNumber
        ? { ...d, stops: rainSwapBackup.previousStops }
        : d
    );
    persistPlan({ ...plan, days: nextDays });
    setRainSwapBackup(null);
  };

  // Đổi 1 điểm dừng sang điểm gợi ý gần đó
  const handleSwapStopToNearby = (
    dayNumber: number,
    stopId: string,
    replacement: Poi
  ) => {
    const nextDays = plan.days.map((d) => {
      if (d.day_number !== dayNumber) return d;
      return {
        ...d,
        stops: d.stops.map((st) => {
          if (st.stop_id !== stopId) return st;
          return {
            ...st,
            poi_id: replacement.id,
            title: replacement.name,
            city: replacement.city,
            address: replacement.address || null,
            category: replacement.category,
            stop_type: 'poi' as const,
            source: 'assistant' as const,
            comment: null,
            latitude: Number.isFinite(replacement.lat) ? replacement.lat : null,
            longitude: Number.isFinite(replacement.lng) ? replacement.lng : null,
          };
        }),
      };
    });
    persistPlan({ ...plan, days: nextDays });
    setNearbyPickerTarget(null);
  };

  const openDayEditor = (dayNumber: number, field: 'title' | 'note') => {
    const day = plan.days.find((item) => item.day_number === dayNumber);
    setDayEditor({ dayNumber, field });
    setDayEditorValue(field === 'title' ? day?.title || '' : day?.note || '');
    setActiveDayMenuNumber(null);
  };

  const saveDayEditor = () => {
    if (!dayEditor) return;
    const value = dayEditor.field === 'title' ? dayEditorValue.trim().slice(0, 200) : dayEditorValue.trim().slice(0, 2000);
    const nextDays = plan.days.map((day) => day.day_number === dayEditor.dayNumber
      ? { ...day, [dayEditor.field]: value }
      : day);
    persistPlan({ ...plan, days: nextDays });
    setDayEditor(null);
  };

  const shiftDate = (value: string | null, amount: number): string | null => {
    if (!value) return null;
    const date = new Date(`${value}T12:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    date.setDate(date.getDate() + amount);
    return date.toISOString().slice(0, 10);
  };

  const insertDay = (anchorDayNumber: number, position: 'before' | 'after') => {
    if (plan.days.length >= 31) return;
    const anchor = plan.days.find((day) => day.day_number === anchorDayNumber);
    if (!anchor) return;
    const insertAt = position === 'before' ? anchorDayNumber - 1 : anchorDayNumber;
    const newDate = position === 'before' ? shiftDate(anchor.date, anchorDayNumber === 1 ? -1 : 0) : shiftDate(anchor.date, 1);
    const newDay: ItineraryDay = {
      day_id: globalThis.crypto?.randomUUID?.() || `${plan.trip_id}-day-${Date.now()}`,
      day_number: insertAt + 1,
      date: newDate,
      title: '',
      note: '',
      stops: [],
    };
    const nextDays = [...plan.days];
    nextDays.splice(insertAt, 0, newDay);
    const normalizedDays = nextDays.map((day, index) => {
      const shifted = position === 'before'
        ? day.day_id !== newDay.day_id && day.day_number >= anchorDayNumber
        : day.day_id !== newDay.day_id && day.day_number > anchorDayNumber;
      return {
        ...day,
        day_number: index + 1,
        date: shifted ? shiftDate(day.date, 1) : day.date,
      };
    });
    const startDate = normalizedDays[0]?.date || plan.start_date;
    persistPlan({ ...plan, start_date: startDate, days_count: normalizedDays.length, days: normalizedDays });
    setActiveDayMenuNumber(null);
    if (onUpdateTrip) {
      const dateLabel = position === 'before' && anchorDayNumber === 1 && startDate
        ? formatTripDateRange(startDate, normalizedDays.length)
        : updateDateRangeWithDays(trip.startDate, normalizedDays.length);
      onUpdateTrip({
        ...trip,
        daysCount: normalizedDays.length,
        startDate: dateLabel,
      });
    }
  };

  const clearDay = (dayNumber: number) => {
    const nextDays = plan.days.map((day) => day.day_number === dayNumber ? { ...day, stops: [] } : day);
    persistPlan({ ...plan, days: nextDays });
    setActiveDayMenuNumber(null);
  };

  // Thêm ngày mới vào lịch
  const handleAddDay = () => {
    if (plan.days.length >= 31) return;
    const nextNumber = plan.days.length + 1;
    const nextDays = [
      ...plan.days,
      {
        day_id: globalThis.crypto?.randomUUID?.() || `${plan.trip_id}-day-${Date.now()}`,
        day_number: nextNumber,
        date: null,
        title: '',
        note: '',
        stops: [],
      },
    ];
    persistPlan({ ...plan, days_count: nextDays.length, days: nextDays });
    setShowAdvancedOptions(false);

    // Đồng bộ ngược ra UserTrip: daysCount & startDate (ví dụ: du lịch từ 1-5, thêm 1 ngày thành 1-6)
    if (onUpdateTrip) {
      const nextDateStr = updateDateRangeWithDays(trip.startDate, nextDays.length);
      onUpdateTrip({
        ...trip,
        daysCount: nextDays.length,
        startDate: nextDateStr,
      });
    }
  };

  // Xóa ngày khỏi lịch
  const handleDeleteDay = (dayNumber: number) => {
    if (plan.days.length <= 1) return;
    const filteredDays = plan.days.filter((d) => d.day_number !== dayNumber);
    const nextDays = filteredDays.map((day, idx) => ({
      ...day,
      day_number: idx + 1,
      date: dayNumber > 1 && day.day_number > dayNumber ? shiftDate(day.date, -1) : day.date,
    }));
    const startDate = nextDays[0]?.date || plan.start_date;
    persistPlan({ ...plan, start_date: startDate, days_count: nextDays.length, days: nextDays });

    // Đồng bộ ngược ra UserTrip: daysCount & startDate
    if (onUpdateTrip) {
      const nextDateStr = dayNumber === 1 && startDate
        ? formatTripDateRange(startDate, nextDays.length)
        : updateDateRangeWithDays(trip.startDate, nextDays.length);
      onUpdateTrip({
        ...trip,
        daysCount: nextDays.length,
        startDate: nextDateStr,
      });
    }
  };

  // Thao tác với kho Ý tưởng
  const handleToggleIdeaInTrip = (poiId: string, action: TripIdeaSelectionAction = 'toggle') => {
    const poi = poiById.get(poiId)
      ?? allPois.find((item) => item.name.toLocaleLowerCase('vi-VN') === poiId.toLocaleLowerCase('vi-VN'));
    const currentIdeas = tripIdeasRef.current;
    const nextIdeas = updateTripIdeaIds(currentIdeas, poiId, poi?.id, poi?.name, action);
    if (nextIdeas === currentIdeas) return;

    const wasSelected = currentIdeas.some((ideaId) => ideaId === poiId || ideaId === poi?.id
      || Boolean(poi && ideaId.toLocaleLowerCase('vi-VN') === poi.name.toLocaleLowerCase('vi-VN')));
    if (!wasSelected) {
      setDismissedRecommendationIds((current) => current.includes(poiId)
        ? current.filter((id) => id !== poiId)
        : current);
    }

    tripIdeasRef.current = nextIdeas;
    setTripIdeas(nextIdeas);
    onUpdateTrip?.({ ...trip, ideas: nextIdeas });
  };

  const handleRemoveIdeaFromTrip = (poiId: string) => {
    const poi = poiById.get(poiId)
      ?? allPois.find((item) => item.id === poiId || item.name === poiId)
      ?? ideaPois.find((item) => item.id === poiId || item.name === poiId);
    handleToggleIdeaInTrip(poiId, 'remove');
    setDismissedRecommendationIds((current) => [...new Set([...current, poiId])]);
    setSmartScheduleUndoPlan(null);

    const removed = removePoiStopsFromItinerary(plan.days, poiId, poi?.name);
    if (removed.removedCount > 0) {
      persistPlan({ ...plan, days: removed.days });
      setAssistantInsight(`Đã gỡ ${poi?.name || 'địa điểm'} khỏi Ý tưởng và ${removed.removedCount} vị trí trong lịch. GreenTrip sẽ không tự gợi ý lại điểm này.`);
    } else {
      setAssistantInsight(`Đã gỡ ${poi?.name || 'địa điểm'} khỏi Ý tưởng. GreenTrip sẽ không tự gợi ý lại điểm này.`);
    }
  };

  const runSmartSchedule = (requestedPacing: 'Relaxed' | 'Balanced' | 'Fast' = pacingLevel) => {
    if (isLoading) return;
    setPacingOverride(requestedPacing);
    const capacity = dailyVisitCapacity(requestedPacing);
    const baseDays = plan.days.map((day) => ({
      ...day,
      // Keep previous assistant picks so later runs can add new ideas safely.
      stops: day.stops.map((stop) => ({ ...stop })),
    }));
    const previousPlan: TripItinerary = {
      ...plan,
      days: plan.days.map((day) => ({ ...day, stops: day.stops.map((stop) => ({ ...stop })) })),
    };
    const dismissed = new Set(dismissedRecommendationIds);
    const availableIdeas = excludeDismissedPois(ideaPois, dismissed);
    const availableRecommendations = excludeDismissedPois(scheduleRecommendations, dismissed);
    const tripWithValidBudget = hasUserEnteredBudget(trip.totalBudget)
      ? trip
      : { ...trip, totalBudget: undefined };
    const selection = selectAutomaticPois(
      baseDays,
      availableIdeas,
      availableRecommendations,
      tripWithValidBudget,
      requestedPacing,
      capacity,
    );
    const pacingText = requestedPacing === 'Relaxed' ? 'Thong thả' : requestedPacing === 'Fast' ? 'Dày đặc' : 'Cân bằng';
    const targetPerDay = requestedPacing === 'Relaxed' ? 2 : requestedPacing === 'Fast' ? 5 : 3;
    const limitingReasons = [
      selection.limits.target > 0 ? `Đã đạt mục tiêu khoảng ${selection.targetStops} địa điểm cho ${plan.days.length} ngày ở nhịp ${pacingText}.` : '',
      selection.limits.budget > 0 ? `${selection.limits.budget} gợi ý vượt ngân sách hoạt động còn lại.` : '',
      selection.limits.time > 0 ? `${selection.limits.time} gợi ý vượt thời lượng tham quan còn lại theo nhịp ${pacingText}.` : '',
      selection.limits.destination > 0 ? `${selection.limits.destination} gợi ý nằm ngoài điểm đến của chuyến đi.` : '',
      selection.limits.category > 0 ? `${selection.limits.category} gợi ý bị lược bớt để giữ lịch đa dạng.` : '',
    ].filter(Boolean).join(' ');

    const previousStopIds = new Set(plan.days.flatMap((day) => day.stops.map((stop) => stop.stop_id)));
    const previousPoiIds = new Set(
      plan.days.flatMap((day) => day.stops.map((stop) => stop.poi_id).filter((id): id is string => Boolean(id))),
    );
    const result = optimizeDays(
      baseDays,
      selection.selected,
      capacity,
      trip.itineraryOutline || [],
      dailyVisitStopTarget(requestedPacing),
      trip.destination,
    );
    const newVisitStops = result.days
      .flatMap((day) => day.stops)
      .filter(
        (stop) =>
          stop.stop_type !== 'rest'
          && !previousStopIds.has(stop.stop_id)
          && (!stop.poi_id || !previousPoiIds.has(stop.poi_id)),
      );
    if (hasPlannedStops && newVisitStops.length === 0) {
      setAssistantInsight(
        `Chưa thể tự xếp thêm địa điểm mới — lịch hiện tại vẫn được giữ nguyên.${limitingReasons ? ` ${limitingReasons}` : ` Nhịp ${pacingText} hiện giới hạn khoảng ${targetPerDay} điểm/ngày và tối đa ${(capacity / 60).toLocaleString('vi-VN')} giờ tham quan.`} Bạn có thể bấm “+ Thêm” trực tiếp ở mục Ý tưởng chưa xếp hoặc chuyển nhịp sang “Dày đặc” trong Tùy chỉnh.`,
      );
      return;
    }

    const nextPlan = { ...plan, days: result.days };
    persistPlan(nextPlan);
    setSmartScheduleUndoPlan(previousPlan);

    const placedCount = result.days.reduce((total, day) => total + day.stops.filter((stop) => stop.stop_type !== 'rest').length, 0);
    const restCount = result.days.reduce((total, day) => total + day.stops.filter((stop) => stop.stop_type === 'rest').length, 0);
    const addedRecommendationIds = new Set(selection.added.map((poi) => poi.id));
    const nextIdeas = mergeAssistantStopsIntoIdeas(
      tripIdeas,
      result.days.flatMap((day) => day.stops),
    );
    if (nextIdeas.length !== tripIdeas.length) setTripIdeas(nextIdeas);
    onUpdateTrip?.({ ...trip, pacingLevel: requestedPacing, ideas: nextIdeas });
    const placedRecommendationCount = newVisitStops
      .filter((stop) => stop.poi_id && addedRecommendationIds.has(stop.poi_id)).length;
    const availableIdeaIds = new Set(availableIdeas.map((poi) => poi.id));
    const placedIdeaCount = newVisitStops
      .filter((stop) => stop.poi_id && availableIdeaIds.has(stop.poi_id)).length;
    const knownCostPois = selection.selected.filter((poi) => poi.estimatedCost != null && Number.isFinite(poi.estimatedCost));
    const unknownCostCount = selection.selected.length - knownCostPois.length;
    const groupSize = Math.max(1, trip.peopleCount || 1);
    const costMessage = unknownCostCount > 0
      ? knownCostPois.length > 0
        ? ` Có dữ liệu giá cho ${knownCostPois.length} địa điểm, khoảng ${selection.selectedCost.toLocaleString('vi-VN')} VNĐ cho ${groupSize} người; ${unknownCostCount} địa điểm chưa có dữ liệu giá nên chi phí thực tế có thể cao hơn.`
        : ` Chưa có dữ liệu giá cho ${unknownCostCount} địa điểm nên GreenTrip chưa thể ước tính tổng chi phí.`
      : ` Ước tính ${selection.selectedCost.toLocaleString('vi-VN')} VNĐ cho ${groupSize} người theo dữ liệu giá hiện có.`;
    const newSelectionSummary = [
      placedIdeaCount ? `${placedIdeaCount} ý tưởng của bạn` : '',
      placedRecommendationCount ? `${placedRecommendationCount} gợi ý mới` : '',
    ].filter(Boolean).join(' và ');
    const pickedMessage = newSelectionSummary
      ? ` Lần này đã thêm ${newSelectionSummary} vào lịch.${costMessage}`
      : selection.selected.length
        ? ` Không có điểm mới phù hợp để thêm; ${selection.selected.length} địa điểm trong Ý tưởng đã được giữ nguyên.${costMessage}`
      : ' Không có địa điểm mới để thêm; GreenTrip giữ các hoạt động hiện tại.';
    const paceMessage = `Nhịp ${pacingText} đặt mục tiêu khoảng ${targetPerDay} điểm/ngày và tối đa ${(capacity / 60).toLocaleString('vi-VN')} giờ tham quan; lịch vẫn giới hạn 1 quán cà phê/ngày.`;
    setAssistantInsight(
      `Đã xếp ${placedCount} địa điểm${restCount ? ` và giữ ${restCount} khoảng nghỉ` : ''}.${pickedMessage} GreenTrip ưu tiên khung giờ phù hợp, gom các điểm gần nhau và giữ giờ bạn đã tự đặt. ${paceMessage}${result.unassignedCount ? ` Còn ${result.unassignedCount} địa điểm chưa xếp do giới hạn số điểm/ngày, giờ tham quan hoặc số quán cà phê.` : ''}${limitingReasons ? ` ${limitingReasons}` : ''} Khoảng cách gần nhau là đường chim bay; thời gian di chuyển thực tế có thể lâu hơn.`,
    );
  };

  const handlePacingChange = (level: 'Relaxed' | 'Balanced' | 'Fast') => {
    setPacingOverride(level);
    onUpdateTrip?.({ ...trip, pacingLevel: level });
    setAssistantInsight('Đã chọn nhịp độ. Bấm “Xếp thêm địa điểm” để áp dụng; các điểm và giờ bạn đã sửa được giữ nguyên.');
  };

  const handleUndoSmartSchedule = () => {
    if (!smartScheduleUndoPlan || isLoading) return;
    const previousPlan = smartScheduleUndoPlan;
    persistPlan(previousPlan);
    setAssistantInsight('Đã hoàn tác lần xếp lịch thông minh gần nhất.');
  };

  const handleSmartScheduleClick = () => {
    if (isLoading || isSaving) return;
    if (!ideaPois.length && !hasPlannedStops) {
      setShowEmptySchedulePrompt(true);
      return;
    }
    setShowEmptySchedulePrompt(false);
    runSmartSchedule();
  };

  const handleConfirmSmartSuggestions = () => {
    if (isScheduleRecommendationsLoading) return;
    if (!scheduleRecommendations.length) {
      setRecommendationRetryKey((value) => value + 1);
      return;
    }
    setShowEmptySchedulePrompt(false);
    runSmartSchedule(pacingLevel);
  };

  const handleOpenPlacesFromEmptyPrompt = () => {
    setShowEmptySchedulePrompt(false);
    setActiveDayAddModal(null);
    setModalTab('search');
    setShowAddIdeasModal(true);
  };

  // Thêm địa điểm tự tạo
  const handleAddCustomIdea = () => {
    const name = customIdeaInput.trim();
    if (!name) return;
    const customId = `custom-${name}`;
    if (activeDayAddModal) {
      const customPoi: Poi = {
        id: customId,
        name,
        city: /hue|huế/i.test(trip.destination) ? 'Huế' : 'Đà Nẵng',
        category: 'quan-an',
        image: 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/ff000b3f-3970-4eb9-9ba4-32a800f2d800.webp',
        address: 'Địa điểm tự thêm',
        description: '',
        lat: 16.0678,
        lng: 108.2208,
        rating: 4.8,
        visitDuration: '1.0 giờ',
        ecoScore: 85,
        isGreen: true,
      };
      handleAddIdeaToDay(activeDayAddModal, customPoi);
    } else {
      handleToggleIdeaInTrip(customId, 'add');
    }
    setCustomIdeaInput('');
    setShowAddIdeasModal(false);
  };

  const retrySave = () => {
    if (isSchedulePreviewRef.current) {
      void confirmSchedulePreview();
      return;
    }
    persistPlan(latestPlan.current);
  };

  // Dời nhanh toàn bộ lịch trình sang bắt đầu từ ngày mai (giải quyết lỗi giờ quá khứ 1 chạm)
  const handleShiftTripToTomorrow = () => {
    const todayIso = vietnamNow().date;
    const tomorrowIso = dateAt(todayIso, 1);
    const nextDays = plan.days.map((day, idx) => ({
      ...day,
      date: dateAt(tomorrowIso, idx),
    }));
    const nextPlan: TripItinerary = {
      ...plan,
      start_date: tomorrowIso,
      days: nextDays,
    };
    setErrorMessage('');
    setSaveErrorAction(null);
    persistPlan(nextPlan);
    if (onUpdateTrip) {
      onUpdateTrip({
        ...trip,
        startDate: formatTripDateRange(tomorrowIso, nextDays.length),
      });
    }
  };

  const reloadLatestAfterConflict = async () => {
    setIsSaving(true);
    try {
      const fresh = await getTripItinerary(trip.id);
      const normalized = normalizeLegacyLunchBreaks(fresh);
      const aligned = alignItineraryToTrip(normalized.itinerary, currentTrip.current);
      savedPlan.current = aligned.itinerary;
      latestPlan.current = aligned.itinerary;
      setPlan(aligned.itinerary);
      hasUnsyncedDraft.current = false;
      localDraftAvailable.current = false;
      setSaveSyncStatus('synced');
      setHasUnsavedChanges(false);
      if (hasConflictItineraryDraft(trip.id)) {
        setErrorMessage('Đã tải bản mới nhất từ máy chủ. Bản nháp chưa đồng bộ của bạn vẫn được giữ an toàn trên thiết bị — bạn có thể chỉnh tiếp hoặc khôi phục bản nháp để xem và lưu lại.');
        setSaveErrorAction('conflict-draft');
      } else {
        setErrorMessage('');
        setSaveErrorAction(null);
      }
    } catch {
      setErrorMessage('Không thể tải lại bản mới nhất từ máy chủ. Bản nháp của bạn vẫn đang được giữ trên thiết bị.');
    } finally {
      setIsSaving(false);
    }
  };

  const restoreConflictDraft = () => {
    const draft = getConflictItineraryDraft(trip.id);
    if (!draft) {
      setErrorMessage('');
      setSaveErrorAction(null);
      return;
    }
    const restoredPlan: TripItinerary = {
      ...draft.itinerary,
      updated_at: savedPlan.current.updated_at,
      expected_updated_at: undefined,
    };
    latestPlan.current = restoredPlan;
    setPlan(restoredPlan);
    hasUnsyncedDraft.current = true;
    localDraftAvailable.current = true;
    setHasUnsavedChanges(true);
    setSaveSyncStatus('local');
    setErrorMessage('Đã khôi phục bản nháp trên nền phiên bản mới nhất. Hãy kiểm tra rồi bấm "Thử lưu lại" để lưu thay đổi lên máy chủ.');
    setSaveErrorAction('retry');
  };

  const discardConflictDraft = () => {
    clearConflictItineraryDraft(trip.id);
    setErrorMessage('');
    setSaveErrorAction(null);
  };

  const repairConflictingTimes = () => {
    const repaired = clearOverlappingVisitTimes(latestPlan.current);
    if (!repaired.repairedCount) {
      setErrorMessage('Không còn khung giờ trùng để tự sửa. Bạn có thể chỉnh giờ từng địa điểm bên dưới.');
      setSaveErrorAction(null);
      return;
    }
    setAssistantInsight(`Đã gỡ ${repaired.repairedCount} khung giờ bị trùng. Địa điểm và ghi chú vẫn được giữ; bạn có thể đặt lại giờ cho điểm vừa gỡ.`);
    persistPlan(repaired.plan);
  };

  const finishAfterSaving = async (leave: () => void, options?: { isTabSwitch?: boolean }) => {
    if (isSchedulePreviewRef.current) {
      if (isSaving || isSavingTripMetadata) return;
      cancelSchedulePreview();
    }
    await flushPendingSave();
    const skipConfirmOnTabSwitch = Boolean(options?.isTabSwitch && localDraftAvailable.current);
    const shouldSkipDraftConfirm = Boolean(localDraftAvailable.current || skipConfirmOnTabSwitch);
    if (hasUnsyncedDraft.current && !shouldSkipDraftConfirm) {
      const draftMessage = localDraftAvailable.current
        ? 'Lịch chưa đồng bộ lên máy chủ. Bản nháp vẫn được giữ trên trình duyệt này; khi mở lại lịch, bạn có thể thử đồng bộ lần nữa. Đóng lịch trình?'
        : 'Lịch chưa đồng bộ lên máy chủ và không lưu được bản nháp trên thiết bị. Đóng có thể làm mất thay đổi. Đóng lịch trình?';
      if (typeof window === 'undefined' || !window.confirm(draftMessage)) return;
    }
    onUpdateTrip?.({ ...trip, ideas: tripIdeas });
    leave();
  };

  // Đợi thao tác lưu đang chờ trước khi rời lịch trình.
  const handleDone = () => {
    void finishAfterSaving(() => (onClose ? onClose() : onBack()));
  };

  // ─── 6. Lọc POI hiển thị trên Bản đồ tương tác theo Bộ lọc ngày nổi ───
  const mapPois = useMemo(() => {
    const displayedDays =
      mapDayFilter === 'all'
        ? plan.days
        : plan.days.filter((d) => d.day_number === mapDayFilter);

    const stopsPois: Poi[] = [];
    displayedDays.forEach((day) => {
      day.stops.forEach((stop) => {
        if (stop.stop_type === 'rest') return;
        const matched = allPois.find((p) => p.id === stop.poi_id);
        if (matched) {
          stopsPois.push(matched);
        } else if (stop.latitude != null && stop.longitude != null) {
          stopsPois.push({
            id: stop.poi_id || stop.stop_id,
            name: stop.title,
            city: (stop.city as PoiCity) || 'Đà Nẵng',
            category: (stop.category as PoiCategory) || 'quan-an',
            image: 'https://ydqzobtzakttljslkiez.supabase.co/storage/v1/object/public/poi-images/cce05cd8-9e38-460a-b60c-485fb94261e2.webp',
            address: stop.address || '',
            description: '',
            lat: stop.latitude,
            lng: stop.longitude,
            rating: 4.8,
            visitDuration: '1.5 giờ',
            ecoScore: 85,
            isGreen: true,
          });
        }
      });
    });
    return stopsPois;
  }, [plan.days, mapDayFilter, allPois]);

  // Danh sách stops hợp lệ (có tọa độ) theo ngày đang chọn hoặc tất cả các ngày
  const currentFilteredStops = useMemo(() => {
    const displayedDays =
      mapDayFilter === 'all'
        ? plan.days
        : plan.days.filter((d) => d.day_number === mapDayFilter);

    const stopsList: { latitude: number; longitude: number; poi_id?: string; stop_id: string; title: string }[] = [];
    displayedDays.forEach((day) => {
      day.stops.forEach((stop) => {
        if (stop.stop_type === 'rest') return;
        const matched = allPois.find((p) => p.id === stop.poi_id);
        const lat = matched?.lat ?? stop.latitude;
        const lng = matched?.lng ?? stop.longitude;
        if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
          stopsList.push({
            stop_id: stop.stop_id,
            poi_id: stop.poi_id || stop.stop_id,
            title: stop.title,
            latitude: lat,
            longitude: lng,
          });
        }
      });
    });
    return stopsList;
  }, [plan.days, mapDayFilter, allPois]);

  // Bảng đánh số thứ tự (Numbered Markers 1, 2, 3...) theo ngày
  const numberedOrderMap = useMemo(() => {
    const orderMap = new Map<string, number>();
    currentFilteredStops.forEach((s, idx) => {
      const order = idx + 1;
      if (s.poi_id) orderMap.set(String(s.poi_id), order);
      if (s.stop_id) orderMap.set(String(s.stop_id), order);
      if (s.title) orderMap.set(s.title, order);
    });
    return orderMap;
  }, [currentFilteredStops]);

  const dayColorByPoiId = useMemo(() => {
    const colorMap = new Map<string, string>();
    const scopedDays =
      mapDayFilter === 'all'
        ? plan.days
        : plan.days.filter((d) => d.day_number === mapDayFilter);
    scopedDays.forEach((day) => {
      const hex = getDayColor(day.day_number).hex;
      day.stops.forEach((stop) => {
        if (stop.stop_type === 'rest') return;
        if (stop.poi_id) colorMap.set(String(stop.poi_id), hex);
        if (stop.stop_id) colorMap.set(String(stop.stop_id), hex);
        if (stop.title) colorMap.set(stop.title, hex);
      });
    });
    return colorMap;
  }, [plan.days, mapDayFilter]);

  const navigablePreviewStops = useMemo(() => {
    const scopedDays =
      mapDayFilter === 'all'
        ? plan.days
        : plan.days.filter((d) => d.day_number === mapDayFilter);
    const items: Array<{
      poi: Poi;
      stop: ItineraryDay['stops'][number];
      dayNumber: number;
      orderInDay: number;
      stopKey: string;
    }> = [];
    scopedDays.forEach((day) => {
      let order = 0;
      day.stops.forEach((stop) => {
        if (stop.stop_type === 'rest') return;
        order += 1;
        const matched =
          (stop.poi_id ? poiById.get(stop.poi_id) : undefined) ??
          matchPoiForStop(stop.poi_id, stop.title, allPois) ??
          mapPois.find((p) => p.id === stop.poi_id || p.id === stop.stop_id || p.name === stop.title);
        if (matched) {
          items.push({
            poi: matched,
            stop,
            dayNumber: day.day_number,
            orderInDay: order,
            stopKey: stop.poi_id || stop.stop_id,
          });
        }
      });
    });
    return items;
  }, [plan.days, mapDayFilter, poiById, allPois, mapPois]);

  const activePreviewStop = useMemo<PlannerPreviewStopData | null>(() => {
    if (!selectedMapPoiId || navigablePreviewStops.length === 0) return null;
    const idx = navigablePreviewStops.findIndex(
      (item) =>
        item.poi.id === selectedMapPoiId ||
        item.stop.poi_id === selectedMapPoiId ||
        item.stop.stop_id === selectedMapPoiId,
    );
    if (idx < 0) return null;
    const hit = navigablePreviewStops[idx];
    return {
      poi: hit.poi,
      stop: hit.stop,
      dayNumber: hit.dayNumber,
      orderInDay: hit.orderInDay,
      index: idx,
      total: navigablePreviewStops.length,
    };
  }, [selectedMapPoiId, navigablePreviewStops]);

  const handleStepPreview = useCallback(
    (delta: -1 | 1) => {
      if (!activePreviewStop || navigablePreviewStops.length === 0) return;
      const nextIdx = stepPreviewStopIndex(activePreviewStop.index, delta, navigablePreviewStops.length);
      const nextItem = navigablePreviewStops[nextIdx];
      if (!nextItem) return;
      setSelectedMapPoiId(nextItem.poi.id);
      recordViewedTripPoi(nextItem.poi.id);
      setCollapsedDays((prev) => {
        if (!prev.has(nextItem.dayNumber)) return prev;
        const next = new Set(prev);
        next.delete(nextItem.dayNumber);
        return next;
      });
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          document.getElementById(`planner-stop-${nextItem.stopKey}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        });
      }
    },
    [activePreviewStop, navigablePreviewStops, recordViewedTripPoi],
  );

  // Tọa độ vẽ đường Polyline thực tế (chuẩn OSRM / backend)
  const [routeCoordinates, setRouteCoordinates] = useState<[number, number][]>([]);
  const [routeDurationText, setRouteDurationText] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isMounted = true;
    if (currentFilteredStops.length < 2) {
      setRouteCoordinates([]);
      setRouteDurationText(undefined);
      return;
    }

    // Hiển thị ngay lộ trình hành lang đường bộ thực tế (0ms) để không bị đứt đoạn hay cắt ngang vịnh biển
    const instantCorridor = buildFallbackRoadCorridor(currentFilteredStops);
    if (instantCorridor.coordinates.length >= 2) {
      setRouteCoordinates(instantCorridor.coordinates);
      setRouteDurationText(instantCorridor.durationText);
    }

    const dayNum = typeof mapDayFilter === 'number' ? mapDayFilter : undefined;
    getRoutePositionsForStops(currentFilteredStops, trip.id, dayNum)
      .then((res) => {
        if (isMounted && res?.coordinates && res.coordinates.length >= 2) {
          const coords = Array.isArray(res) ? res : res.coordinates;
          const durText = Array.isArray(res) ? undefined : res.durationText;
          setRouteCoordinates(coords);
          setRouteDurationText(durText);
        }
      })
      .catch(() => {
        // Giữ nguyên instantCorridor an toàn trên đất liền
      });

    return () => {
      isMounted = false;
    };
  }, [currentFilteredStops, trip.id, mapDayFilter]);

  const isDaNang = useCallback((c?: string) => /da\s*nang|đà\s*nẵng/i.test(c || ''), []);
  const isHue = useCallback((c?: string) => /hue|huế/i.test(c || ''), []);

  // Lọc danh sách POI cho Modal "Thêm vào chuyến đi" chuẩn 1:1 TripOverviewView
  const modalFilteredPois = useMemo(() => {
    let list: Poi[] = [];

    if (modalTab === 'ideas') {
      list = ideaPois;
    } else if (modalTab === 'saved') {
      let favSet = new Set<string>();
      try {
        const rawFav = localStorage.getItem('greentrip_favorites');
        if (rawFav) favSet = new Set<string>(JSON.parse(rawFav));
      } catch (e) {
        console.error(e);
      }
      const poisFromAll = allPois.filter(
        (p) => savedIds.has(String(p.id)) || savedIds.has(p.name) || favSet.has(String(p.id)) || favSet.has(p.name)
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
    }

    // 3. Lọc theo từ khóa tìm kiếm
    if (modalSearch.trim()) {
      const q = modalSearch.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.address || '').toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q)
      );
    }

    return list;
  }, [allPois, ideaPois, places, savedIds, modalCity, modalCategory, modalSearch, modalTab, isDaNang, isHue]);

  const detailPoi = activeDetailLookup?.status === 'ready' ? activeDetailLookup.poi : null;
  const detailPanel = selectedDetailPoiId && activeDetailLookup ? (
    <div
      ref={detailDialogRef}
      role="dialog"
      aria-modal={isMobileDetailViewport || undefined}
      aria-label={detailPoi ? `Chi tiết ${detailPoi.name}` : 'Chi tiết địa điểm'}
      tabIndex={-1}
      onKeyDown={handleDetailPanelKeyDown}
      className="flex h-full min-h-0 flex-col bg-white outline-none"
    >
      {detailPoi ? (
        <PoiDetailSection
          key={detailPoi.id}
          poi={detailPoi}
          plannerEvidenceMode
          isFavorite={savedIds.has(detailPoi.id)}
          isFavoritePending={pendingIds.has(detailPoi.id)}
          isAddedToTrip={selectedTripPoiIds.has(detailPoi.id)}
          onClose={closePoiDetail}
          onToggleFavorite={(_id, selectedPoi) => {
            if (selectedPoi) openCollectionPicker(selectedPoi);
          }}
          onViewOnMap={() => {
            setSelectedMapPoiId(detailPoi.id);
            closePoiDetail();
          }}
          onToggleAddTrip={(poiId) => handleToggleIdeaInTrip(
            poiId,
            selectedTripPoiIds.has(poiId) ? 'remove' : 'add',
          )}
          onExplain={() => {
            setExplanationPoi(recommendationResults.find((poi) => poi.id === detailPoi.id) ?? detailPoi);
          }}
        />
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex min-h-16 shrink-0 items-center justify-between border-b border-neutral-200 px-4 sm:px-6">
            <h2 className="text-base font-bold text-neutral-950">Chi tiết địa điểm</h2>
            <button
              type="button"
              onClick={closePoiDetail}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              aria-label="Đóng chi tiết địa điểm"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center" aria-live="polite">
            {activeDetailLookup.status === 'loading' ? (
              <>
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-neutral-200 border-t-emerald-800" aria-hidden="true" />
                <p className="text-sm font-medium text-neutral-800">Đang tải thông tin địa điểm…</p>
              </>
            ) : activeDetailLookup.status === 'error' ? (
              <>
                <p className="text-sm text-neutral-800">Chưa tải được thông tin địa điểm.</p>
                <button
                  type="button"
                  onClick={() => setDetailRetryKey((value) => value + 1)}
                  className="min-h-11 rounded-full border border-neutral-300 px-4 text-sm font-semibold text-neutral-900 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  Thử lại
                </button>
              </>
            ) : (
              <p className="text-sm text-neutral-800">Không tìm thấy dữ liệu chi tiết cho địa điểm này.</p>
            )}
          </div>
        </div>
      )}
    </div>
  ) : undefined;

  return (
    <TransportContext.Provider value={transportWorkspace}>
    <div
      onClick={() => {
        setActiveMenuStopId(null);
        setShowTripMenu(false);
        setShowDayPickerMenu(false);
      }}
      className={
        isDrawerMode
          ? "no-print fixed inset-y-0 right-0 w-full sm:w-[620px] lg:w-[calc(50vw)] xl:w-[calc(50vw)] z-50 bg-white rounded-l-[24px] border-l border-gray-200/90 shadow-[-16px_0_40px_rgba(0,0,0,0.08),-4px_0_12px_rgba(0,0,0,0.04)] flex flex-col overflow-hidden animate-slideInRight select-none"
          : "planner-workspace flex flex-col flex-1 min-w-0 min-h-0 h-full w-full bg-white text-gray-900 select-none overflow-hidden animate-fadeIn print-scroll-unlock"
      }
    >
      {/* ─── TOP HEADER (DRAWER MODE HOẶC FULL PAGE CHUẨN MINDTRIP) ─── */}
      {isDrawerMode ? (
        <header className="no-print px-6 py-4 bg-white border-b border-gray-100 flex items-center justify-between shrink-0 z-30">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void finishAfterSaving(() => (onClose ? onClose() : onBack()))}
              aria-label="Đóng lịch trình"
              className="w-10 h-10 rounded-full border border-neutral-200 hover:border-neutral-950 flex items-center justify-center text-neutral-700 hover:text-neutral-950 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title="Đóng lịch trình"
            >
              <X size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void finishAfterSaving(() => (onClose ? onClose() : onBack()))}
              aria-label="Quay lại"
              className="w-10 h-10 rounded-full border border-neutral-200 hover:border-neutral-950 flex items-center justify-center text-neutral-700 hover:text-neutral-950 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title="Quay lại"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="text-xs text-neutral-600 hidden sm:flex items-center gap-1 font-medium">
              {isSaving ? (
                <span className="flex items-center gap-1 text-amber-800">
                  <RefreshCw size={12} className="animate-spin" aria-hidden="true" /> Đang lưu…
                </span>
              ) : hasUnsavedChanges ? (
                <span className="text-amber-700">
                  {saveSyncStatus === 'local' ? 'Chưa đồng bộ' : 'Chưa lưu'}
                </span>
              ) : (
                <span className="text-emerald-700 flex items-center gap-1">
                  <Check size={13} /> Đã lưu
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveDayAddModal(null);
                setModalTab('search');
                setShowAddIdeasModal(true);
              }}
              className="flex items-center gap-1 px-3.5 py-1.5 rounded-full border border-gray-200 hover:border-black text-[12.5px] font-semibold text-gray-900 hover:bg-gray-50 transition cursor-pointer active:scale-95 shadow-2xs"
              title="Thêm ý tưởng mới"
            >
              <Plus size={13} />
              <span>Thêm ý tưởng</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isSchedulePreview || isExportingPdf}
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 rounded-full border border-gray-200 bg-white hover:border-black hover:bg-gray-50 text-xs font-bold text-gray-900 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title="Xuất lịch trình PDF"
            >
              <Download size={13} aria-hidden="true" />
              <span>{isExportingPdf ? 'Đang xuất...' : 'Xuất PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAndShare}
              disabled={isSchedulePreview}
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 rounded-full border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-900 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title="Lưu & Chia sẻ lịch trình"
            >
              <Share2 size={13} aria-hidden="true" />
              <span>Lưu &amp; Chia sẻ</span>
            </button>

            <button
              type="button"
              onClick={handleDone}
              className="min-h-[40px] px-4 rounded-full bg-black hover:bg-neutral-800 text-white text-xs font-bold transition cursor-pointer shadow-xs active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              title="Xong và đóng lịch trình"
            >
              Xong
            </button>
          </div>
        </header>
      ) : (
        <TripHeader
          trip={recommendationTrip}
          activeTab={activeTab}
          onNavigateToTab={(tab) => {
            void finishAfterSaving(() => {
              if (tab === 'calendar' && onNavigateToCalendar) onNavigateToCalendar();
              else onNavigateToTab?.(tab);
            }, { isTabSwitch: true });
          }}
          onBack={() => void finishAfterSaving(onBack)}
          onOpenWhere={isSchedulePreview ? undefined : () => openTripMetadataModal('where')}
          onOpenWhen={isSchedulePreview ? undefined : () => openTripMetadataModal('when')}
          onOpenWho={isSchedulePreview ? undefined : () => openTripMetadataModal('who')}
          onOpenBudget={isSchedulePreview ? undefined : () => openTripMetadataModal('budget')}
          onOpenPreferences={isSchedulePreview ? undefined : () => openTripMetadataModal('preferences')}
          showCustomSettings={showCustomSettings}
          setShowCustomSettings={setShowCustomSettings}
          isSaving={isSaving || isSavingTripMetadata}
          saveError={
            tripMetadataError ||
            (saveErrorAction === 'login' ? null : errorMessage) ||
            null
          }
          onRetrySave={
            saveErrorAction === 'retry'
              ? retrySave
              : /quá khứ/i.test(errorMessage)
                ? handleShiftTripToTomorrow
                : undefined
          }
          daysCount={plan.days.length}
          rightActions={
            <div className="flex items-center gap-1.5 shrink-0">
              {(activeTab === 'itinerary' || activeTab === 'ideas') && (
                <label className="planner-context-picker lg:hidden relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#37664f]" title="Danh sách, bản đồ và di chuyển">
                  <MapPin size={15} aria-hidden="true" />
                  <select aria-label="Không gian làm việc" value={!isMapExpanded ? 'list' : activeTab === 'itinerary' && rightPaneTab === 'transport' ? 'transport' : 'map'}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    onChange={(event) => {
                      const pane = event.target.value;
                      if (activeTab === 'ideas') setIdeasRightPanelMode('map');
                      setIsMapExpanded(pane !== 'list');
                      if (pane !== 'list') setRightPaneTab(pane === 'transport' ? 'transport' : 'map');
                      setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                    }}>
                    <option value="list">Danh sách</option>
                    <option value="map">Bản đồ</option>
                    {activeTab === 'itinerary' && <option value="transport">Di chuyển</option>}
                  </select>
                </label>
              )}
              {activeTab === 'ideas' && ideasRightPanelMode === 'map' && isMapExpanded && (
                <button
                  type="button"
                  onClick={() => setIsMapExpanded(false)}
                  className="md:hidden min-h-9 rounded-full border border-black/[0.08] px-2.5 text-xs font-semibold text-[#1D1D1F] hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  aria-label="Quay lại danh sách địa điểm"
                  title="Quay lại danh sách địa điểm"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
              )}

              {(renderCopilotPanel || onOpenCopilot) && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab === 'itinerary' && renderCopilotPanel) {
                      setRightPaneTab((prev) => (prev === 'ai' ? 'map' : 'ai'));
                      if (window.matchMedia('(max-width: 1023px)').matches) setIsMapExpanded(true);
                    } else {
                      onOpenCopilot?.(latestPlan.current);
                    }
                  }}
                  aria-pressed={activeTab === 'itinerary' && rightPaneTab === 'ai'}
                  className={`min-h-10 lg:min-h-9 min-w-10 lg:min-w-0 inline-flex items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                    activeTab === 'itinerary' && rightPaneTab === 'ai'
                      ? 'bg-[#047857] text-white shadow-xs'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] border border-black/[0.06] hover:bg-neutral-200/70'
                  }`}
                  aria-label="Trợ lý AI"
                  title="Mở Trợ lý AI"
                >
                  <MessageCircle size={13} aria-hidden="true" />
                  <span className="hidden sm:inline">Trợ lý AI</span>
                </button>
              )}

              <TripNotificationsButton
                trip={trip}
                plan={plan}
                onUpdateTrip={onUpdateTrip}
                onPlanUpdated={(next) => {
                  latestPlan.current = next;
                  setPlan(next);
                }}
                advisories={advisories}
                onOpenChecklist={() => setIsChecklistModalOpen(true)}
                onAddHueDay={handleAddDay}
                onSwapOutdoorForRain={() => {
                  const targetDay =
                    plan.days.find(
                      (d) =>
                        suggestIndoorAlternativesForDay(d, allPois, usedPoiIds, trip.destination).length > 0
                    ) || plan.days[0];
                  if (targetDay) {
                    handleSwapRainyDay(targetDay.day_number);
                  }
                }}
              />

              {/* Single clean Trip Menu (Budget, Preferences, Packing, Export PDF, Share) */}
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setShowTripMenu((prev) => !prev)}
                  aria-expanded={showTripMenu}
                  aria-label="Chi tiết và thao tác chuyến đi"
                  title="Chi tiết chuyến đi, Xuất PDF & Chia sẻ"
                  className={`w-10 h-10 lg:w-9 lg:h-9 rounded-full border flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                    showTripMenu
                      ? 'bg-[#1D1D1F] text-white border-[#1D1D1F]'
                      : 'bg-white border-black/[0.08] text-[#1D1D1F] hover:bg-[#F5F5F7]'
                  }`}
                >
                  <MoreHorizontal size={16} aria-hidden="true" />
                </button>

                {showTripMenu && (
                  <div
                    role="menu"
                    className="absolute right-0 top-11 z-50 w-56 rounded-2xl bg-white border border-black/[0.08] shadow-[0_14px_38px_rgba(0,0,0,0.16)] p-1.5 text-xs animate-fadeIn"
                  >
                    <div className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-600">
                      Chi tiết chuyến đi
                    </div>
                    {!isSchedulePreview && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowTripMenu(false);
                            openTripMetadataModal('budget');
                          }}
                          className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] flex items-center gap-2 cursor-pointer"
                        >
                          <Briefcase size={13} className="text-[#6E6E73]" aria-hidden="true" />
                          <span>Ngân sách chuyến đi</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setShowTripMenu(false);
                            openTripMetadataModal('preferences');
                          }}
                          className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] flex items-center gap-2 cursor-pointer"
                        >
                          <Sparkles size={13} className="text-[#6E6E73]" aria-hidden="true" />
                          <span>Sở thích &amp; phong cách</span>
                        </button>
                      </>
                    )}
                    <div className="my-1 border-t border-black/[0.06]" />
                    <div className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-neutral-600">
                      Công cụ chuyến đi
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowTripMenu(false);
                        setIsChecklistModalOpen(true);
                      }}
                      className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] flex items-center gap-2 cursor-pointer"
                    >
                      <Check size={13} className="text-[#047857]" aria-hidden="true" />
                      <span>Hành trang xanh</span>
                    </button>
                    {hasPlannedStops && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowTripMenu(false);
                          handleOptimizeAllDays();
                        }}
                        className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] flex items-center gap-2 cursor-pointer"
                      >
                        <RouteIcon size={13} className="text-[#047857]" aria-hidden="true" />
                        <span>Tối ưu đường đi</span>
                      </button>
                    )}
                    <div className="my-1 border-t border-black/[0.06]" />
                    <div className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-neutral-600">
                      Xuất lịch trình
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSchedulePreview || isExportingPdf}
                      onClick={() => {
                        setShowTripMenu(false);
                        void handleExportPdf();
                      }}
                      className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Download size={13} className="text-[#6E6E73]" aria-hidden="true" />
                      <span>{isExportingPdf ? 'Đang xuất PDF…' : 'Xuất file PDF'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSchedulePreview}
                      onClick={() => {
                        setShowTripMenu(false);
                        downloadTripIcs(plan, trip);
                      }}
                      className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Download size={13} className="text-[#6E6E73]" aria-hidden="true" />
                      <span>Xuất lịch (.ics)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowTripMenu(false);
                        setCollapsedDays(new Set());
                        setTimeout(() => window.print(), 120);
                      }}
                      className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] flex items-center gap-2 cursor-pointer"
                    >
                      <FileText size={13} className="text-[#6E6E73]" aria-hidden="true" />
                      <span>In lịch trình</span>
                    </button>
                    <div className="my-1 border-t border-black/[0.06]" />
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isSchedulePreview}
                      onClick={() => {
                        setShowTripMenu(false);
                        void handleSaveAndShare();
                      }}
                      className="w-full min-h-9 px-3 rounded-xl text-left font-semibold text-[#047857] hover:bg-emerald-50 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Share2 size={13} aria-hidden="true" />
                      <span>Lưu &amp; Chia sẻ</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          }
        />
      )}

      {/* Guest Soft-Prompt & Sync Feedback Banner (non-blocking) */}
      {showGuestSyncPrompt && (
        <div
          role="dialog"
          aria-label="Đăng nhập để đồng bộ và chia sẻ lịch trình"
          className="no-print px-4 sm:px-6 py-3 bg-amber-50/90 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3 shrink-0"
        >
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-neutral-900">
              Đăng nhập để đồng bộ &amp; chia sẻ lịch trình
            </p>
            <p className="text-xs text-neutral-700 mt-0.5">
              Bạn vẫn có thể chỉnh sửa, xuất .ics và in PDF tự do ở chế độ khách.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/login', { state: { returnTo: '/planner' } })}
              className="min-h-[40px] px-4 rounded-full bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              Đăng nhập / Tạo tài khoản
            </button>
            <button
              type="button"
              onClick={() => setShowGuestSyncPrompt(false)}
              className="min-h-[40px] px-3.5 rounded-full border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-semibold text-neutral-800 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              Tiếp tục dùng khách
            </button>
          </div>
        </div>
      )}

      {syncFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="no-print px-4 sm:px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900 shrink-0"
        >
          <span>{syncFeedback}</span>
          <button
            type="button"
            onClick={() => setSyncFeedback(null)}
            aria-label="Đóng thông báo đồng bộ"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-neutral-600 hover:text-neutral-900 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="mx-4 sm:mx-5 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/90 bg-amber-50/85 px-3.5 py-2 text-xs text-amber-950">
          <span className="min-w-0 flex-1 leading-snug">{errorMessage}</span>
          {/quá khứ/i.test(errorMessage) ? (
            <button
              type="button"
              onClick={handleShiftTripToTomorrow}
              className="min-h-8 rounded-full bg-[#1D1D1F] hover:bg-neutral-800 px-3.5 font-semibold text-white transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              Dời lịch sang ngày mai
            </button>
          ) : saveErrorAction === 'repair' ? (
            <button type="button" onClick={repairConflictingTimes} className="min-h-10 rounded-full bg-amber-100 px-3 font-semibold text-amber-950 hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800">Sửa giờ trùng</button>
          ) : saveErrorAction === 'retry' ? (
            <button type="button" onClick={retrySave} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"><RefreshCw size={14} />Thử lưu lại</button>
          ) : saveErrorAction === 'reload' ? (
            <button type="button" onClick={() => void reloadLatestAfterConflict()} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-amber-100 px-3 font-semibold text-amber-950 hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"><RefreshCw size={14} />Tải bản mới nhất</button>
          ) : saveErrorAction === 'conflict-draft' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={restoreConflictDraft} className="min-h-10 rounded-full bg-amber-100 px-3 font-semibold text-amber-950 hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800">Khôi phục bản nháp</button>
              <button type="button" onClick={discardConflictDraft} className="min-h-10 rounded-full px-3 font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800">Bỏ bản nháp</button>
            </div>
          ) : saveErrorAction === 'login' ? (
            <button type="button" onClick={() => setShowGuestSyncPrompt(true)} className="min-h-8 rounded-full bg-amber-100 px-3 font-semibold text-amber-950 hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800">Đăng nhập để đồng bộ</button>
          ) : null}
          <button
            type="button"
            onClick={() => setErrorMessage('')}
            aria-label="Đóng thông báo lỗi"
            className="h-7 w-7 shrink-0 rounded-full text-amber-800 hover:bg-amber-200/60 inline-flex items-center justify-center transition cursor-pointer"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Drawer Title Section */}
      {isDrawerMode && (
        <div className="px-6 pt-3.5 pb-2.5 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
          <div>
            <h2 className="text-[24px] sm:text-[26px] font-extrabold text-gray-950 tracking-tight leading-tight">
              Lịch trình chi tiết
            </h2>
            <p className="text-[13px] text-gray-500 mt-0.5 font-medium">
              {displayTitle} • {plan.days.length} ngày
            </p>
          </div>
        </div>
      )}

          {/* Thanh chuyển chế độ xem workspace gọn gàng (thay thế sidebar Planner thứ 2) */}
          {!isDrawerMode && (
            <div className="planner-mode-row no-print px-4 sm:px-6 shrink-0 flex flex-wrap items-center justify-between gap-2.5">
              <PlannerModeNavigation activeMode={activeTab} onNavigate={(mode) => void finishAfterSaving(() => {
                if (mode === 'calendar' && onNavigateToCalendar) onNavigateToCalendar();
                else onNavigateToTab?.(mode);
              }, { isTabSwitch: true })} />

              {activeTab === 'ideas' && (
                <div className="planner-mode-actions flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIdeasRightPanelMode((current) => current === 'trip' ? 'map' : 'trip');
                      if (window.matchMedia('(max-width: 1023px)').matches) setIsMapExpanded(true);
                      setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                    }}
                    aria-pressed={ideasRightPanelMode === 'trip'}
                    aria-label={`Ý tưởng chuyến đi: ${ideaPois.length} địa điểm đã chọn`}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                      ideasRightPanelMode === 'trip'
                        ? 'bg-neutral-950 text-white border border-neutral-950 shadow-xs'
                        : 'bg-white text-neutral-900 border border-neutral-200 hover:border-neutral-950 hover:bg-neutral-50'
                    }`}
                  >
                    <Briefcase size={13} aria-hidden="true" />
                    <span>Ý tưởng</span>
                    <span className={`inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums ${
                      ideasRightPanelMode === 'trip' ? 'bg-white/20 text-white' : 'bg-emerald-700 text-white'
                    }`}>
                      {ideaPois.length}
                    </span>
                  </button>
                </div>
              )}

              {activeTab === 'itinerary' && (
                <div className="planner-mode-actions flex items-center gap-2">
                  <AppPillButton
                    variant="primary"
                    size="md"
                    onClick={handleSmartScheduleClick}
                    disabled={isLoading || isSaving || (isScheduleRecommendationsLoading && (ideaPois.length > 0 || hasPlannedStops))}
                    aria-describedby="smart-schedule-help"
                    aria-busy={isScheduleRecommendationsLoading && (ideaPois.length > 0 || hasPlannedStops)}
                    icon={<Sparkles size={13} aria-hidden="true" />}
                  >
                    <span>{hasPlannedStops ? 'Xếp thêm địa điểm' : ideaPois.length ? 'Sắp xếp thông minh' : 'Gợi ý & xếp lịch'}</span>
                  </AppPillButton>
                  <AppPillButton
                    variant={showAdvancedOptions ? 'tinted' : 'secondary'}
                    size="md"
                    onClick={() => setShowAdvancedOptions((current) => !current)}
                    aria-expanded={showAdvancedOptions}
                    aria-controls="itinerary-advanced-options"
                    icon={<SlidersHorizontal size={13} aria-hidden="true" />}
                  >
                    <span>Tùy chỉnh</span>
                    <ChevronDown size={13} className={showAdvancedOptions ? 'rotate-180 transition-transform' : 'transition-transform'} aria-hidden="true" />
                  </AppPillButton>
                </div>
              )}
              <p className="sr-only" id="smart-schedule-help">
                Xếp các địa điểm bạn đã chọn. Bấm lại để xếp các ý tưởng mới; địa điểm đã có trong lịch được giữ nguyên. Nếu chưa có ý tưởng, GreenTrip sẽ hỏi trước khi thêm gợi ý vào lịch.
              </p>
            </div>
          )}

      {/* ─── NỘI DUNG CHÍNH: 2 CỘT TRAVEL WORKSPACE ─── */}
      <div className={isDrawerMode ? "flex-1 w-full min-h-0 overflow-hidden flex flex-col" : `flex-1 min-h-0 flex flex-col lg:flex-row items-stretch overflow-hidden ${activeTab === 'ideas' || activeTab === 'itinerary' ? 'bg-white' : 'bg-[#F5F5F7]'} print-scroll-unlock`}>
        {/* ════════════════════════════════════════════════════════
            CỘT CHÍNH: ĐIỀU HƯỚNG WORKSPACE + LỊCH TRÌNH / GỢI Ý
        ════════════════════════════════════════════════════════ */}
        <div
          ref={mainScrollRef}
          className={`planner-list-pane ${isDrawerMode ? 'w-full bg-[#F5F5F7]' : (isMapExpanded ? 'hidden' : (activeTab === 'ideas' || activeTab === 'itinerary') ? 'w-full lg:w-[596px] 2xl:w-[652px] shrink-0 bg-white' : 'w-full flex-1 min-w-0 bg-[#F5F5F7] lg:border-r lg:border-black/[0.06]')} flex flex-col h-full overflow-y-auto px-4 sm:px-6 lg:px-7 py-4 ${isDrawerMode ? '' : 'pb-28 lg:pb-6'} auto-hide-scrollbar select-none transition-[width] duration-300 ease-in-out print-scroll-unlock print-full-width`}
        >
          {/* Header chỉ hiển thị khi In / Lưu PDF */}
          <div className="hidden print:block mb-5 pb-3 border-b-2 border-neutral-900">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              GreenTrip AI • Lịch trình du lịch xanh
            </p>
            <h1 className="text-xl font-extrabold text-neutral-950 mt-1">{displayTitle}</h1>
            <p className="text-xs text-neutral-700 mt-1">{displaySubtitle}</p>
          </div>

          {/* PB09 recommendations and the existing Explore for-you suggestions */}
          {activeTab === 'ideas' && (
            <section ref={recommendationsSectionRef} className="no-print shrink-0 space-y-5" aria-label="Gợi ý địa điểm">
              {/* Thanh tìm kiếm & pill lọc danh mục chuẩn Mindtrip Explore */}
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="relative flex min-w-0 flex-1 items-center">
                    <Search size={17} className="pointer-events-none absolute left-4 text-neutral-500" aria-hidden="true" />
                    <input
                      type="text"
                      value={ideasSearchQuery}
                      onChange={(e) => setIdeasSearchQuery(e.target.value)}
                      placeholder="Tìm kiếm địa điểm gợi ý..."
                      aria-label="Tìm kiếm địa điểm gợi ý"
                      className="h-[44px] w-full rounded-full border border-transparent bg-[#F3F4F6] pl-11 pr-10 text-[14px] text-neutral-950 placeholder:text-neutral-500 transition focus:border-neutral-300 focus:bg-white focus:outline-none"
                    />
                    {ideasSearchQuery && (
                      <button
                        type="button"
                        aria-label="Xóa từ khóa tìm kiếm gợi ý"
                        onClick={() => setIdeasSearchQuery('')}
                        className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-neutral-600 transition hover:bg-neutral-200/70 hover:text-neutral-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDayAddModal(null);
                      setModalTab('search');
                      setShowAddIdeasModal(true);
                    }}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-4 text-[13px] font-semibold text-neutral-900 transition hover:bg-neutral-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <SlidersHorizontal size={15} aria-hidden="true" />
                    <span>Khám phá thêm</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar" role="group" aria-label="Lọc nhanh loại địa điểm">
                  {IDEAS_CATEGORY_PILLS.map((pill) => {
                    const isActive = ideasCategoryFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setIdeasCategoryFilter(pill.id)}
                        className={`inline-flex min-h-[40px] shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                          isActive
                            ? 'bg-neutral-950 text-white shadow-2xs'
                            : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950'
                        }`}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <section aria-label="Địa điểm phù hợp với chuyến đi của bạn" aria-live="polite">
                <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[18px] font-bold tracking-tight text-neutral-950">Đề xuất cho chuyến đi</h3>
                  <span className="text-xs font-medium text-neutral-600">
                    Tham quan, ẩm thực &amp; trải nghiệm xanh
                  </span>
                </div>

                {isScheduleRecommendationsLoading ? (
                  <div className="planner-recommendation-grid" role="status" aria-label="Đang tải gợi ý địa điểm">
                    <span className="sr-only">Đang tải gợi ý địa điểm…</span>
                    {[0, 1, 2, 3].map((slot) => (
                      <div key={slot} className="space-y-2.5">
                        <div className="aspect-[1.05/1] w-full animate-pulse rounded-[20px] bg-neutral-100" />
                        <div className="space-y-1.5">
                          <div className="h-4 w-3/4 animate-pulse rounded-full bg-neutral-100" />
                          <div className="h-3.5 w-1/2 animate-pulse rounded-full bg-neutral-100" />
                          <div className="h-3.5 w-1/3 animate-pulse rounded-full bg-neutral-100" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : recommendationFetchError ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5">
                    <p className="text-sm text-amber-950">Chưa tải được gợi ý địa điểm phù hợp. Bạn có thể thử lại hoặc tự khám phá thêm.</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setRecommendationRetryKey((value) => value + 1)}
                        className="min-h-10 rounded-full border border-amber-800 px-3.5 text-sm font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"
                      >
                        Thử tải lại gợi ý
                      </button>
                      <button
                        type="button"
                        onClick={() => { setModalTab('search'); setShowAddIdeasModal(true); }}
                        className="min-h-10 rounded-full bg-neutral-950 px-3.5 text-sm font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      >
                        Khám phá địa điểm
                      </button>
                    </div>
                  </div>
                ) : recommendationResults.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 px-4 py-3.5">
                    <p className="text-sm text-neutral-700">Chưa có địa điểm phù hợp với thông tin chuyến đi này. Bạn vẫn có thể tìm và chọn địa điểm khác.</p>
                    <button
                      type="button"
                      onClick={() => { setModalTab('search'); setShowAddIdeasModal(true); }}
                      className="min-h-10 rounded-full bg-neutral-950 px-4 text-sm font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      Khám phá địa điểm
                    </button>
                  </div>
                ) : recommendationCards.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 px-4 py-3.5">
                    <p className="text-sm text-neutral-700">Không có địa điểm gợi ý nào khớp bộ lọc hiện tại.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setIdeasSearchQuery('');
                        setIdeasCategoryFilter('all');
                      }}
                      className="min-h-10 rounded-full border border-neutral-300 bg-white px-4 text-sm font-semibold text-neutral-900 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer"
                    >
                      Xóa bộ lọc
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="planner-recommendation-grid">
                      {recommendationCards.map((poi) => (
                        <RecommendationPoiCard
                          key={poi.id}
                          poi={poi}
                          estimatedCost={poi.recommendationEstimatedCost}
                          isAdded={selectedTripPoiIds.has(poi.id)}
                          onOpenDetail={(poiId, trigger) => openPoiDetail(poiId, trigger)}
                          onHover={setHoveredStopId}
                          onExplain={() => {
                            recordViewedTripPoi(poi.id);
                            setExplanationPoi(poi);
                          }}
                          onAdd={() => handleToggleIdeaInTrip(poi.id, 'add')}
                        />
                      ))}
                    </div>
                    {recommendationRefreshNotice && (
                      <p className="mt-3 text-center text-sm text-neutral-700" role="status" aria-live="polite">
                        {recommendationRefreshNotice}
                      </p>
                    )}
                    {recommendationHasMore ? (
                      <div className="mt-5 flex flex-col items-center gap-2">
                        {recommendationMoreError && (
                          <p className="text-sm text-amber-900" role="alert">
                            Chưa tải được các địa điểm tiếp theo. Những kết quả đã tải vẫn được giữ nguyên.
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => { void handleLoadMoreRecommendations(); }}
                          disabled={isFetchingMoreRecommendations}
                          aria-busy={isFetchingMoreRecommendations}
                          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 text-sm font-semibold text-neutral-900 hover:border-neutral-950 hover:bg-neutral-50 disabled:cursor-wait disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 cursor-pointer transition"
                        >
                          {isFetchingMoreRecommendations && <RefreshCw size={15} className="animate-spin" aria-hidden="true" />}
                          {isFetchingMoreRecommendations
                            ? 'Đang tải thêm địa điểm…'
                            : recommendationMoreError ? 'Thử tải thêm' : 'Xem thêm địa điểm'}
                        </button>
                      </div>
                    ) : currentRecommendationPage && currentRecommendationPage.total > 0 ? (
                      <p className="mt-4 text-center text-xs text-neutral-600" role="status">
                        Đã hiển thị hết các địa điểm đủ điều kiện.
                      </p>
                    ) : null}
                  </>
                )}
              </section>

              <section className="border-t border-neutral-200/80 pt-5" aria-label="Có thể bạn sẽ thích">
                <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[18px] font-bold tracking-tight text-neutral-950">Có thể bạn sẽ thích</h3>
                  {hasForYouSignals && forYouPois.length > 0 && (
                    <span className="text-xs text-neutral-600 truncate">{forYouDescription}</span>
                  )}
                </div>
                {allPois.length === 0 ? (
                  <p className="text-xs text-neutral-600" role="status">
                    Chưa có dữ liệu địa điểm để hiển thị gợi ý.
                  </p>
                ) : !hasForYouSignals ? (
                  <p className="text-xs text-neutral-600" role="status">
                    Chọn thêm vài địa điểm ở trên để GreenTrip gợi ý các điểm liên quan gần đó.
                  </p>
                ) : forYouPois.length === 0 ? (
                  <p className="text-xs text-neutral-600" role="status">
                    Chưa tìm thấy địa điểm liên quan thêm cho chuyến đi này.
                  </p>
                ) : (
                  <div className="planner-recommendation-grid">
                    {forYouPois.map(({ poi, reason }) => (
                      <RecommendationPoiCard
                        key={poi.id}
                        poi={poi}
                        estimatedCost={poi.estimatedCost}
                        reason={reason}
                        isAdded={selectedTripPoiIds.has(poi.id)}
                        onOpenDetail={(poiId, trigger) => openPoiDetail(poiId, trigger)}
                        onHover={setHoveredStopId}
                        onExplain={() => setExplanationPoi(poi)}
                        onAdd={() => handleToggleIdeaInTrip(poi.id, 'add')}
                      />
                    ))}
                  </div>
                )}
              </section>
            </section>
          )}
          {/* ────────────────────────────────────────────────────────
              2. PHẦN LỊCH TRÌNH THEO NGÀY (ITINERARY TIMELINE)
          ──────────────────────────────────────────────────────── */}
          {activeTab === 'itinerary' && (
          <section ref={itinerarySectionRef} className={`shrink-0 flex flex-col ${isDrawerMode ? 'mt-5' : 'mt-0'}`}>
            {isDrawerMode && (
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <h2 className="flex items-center gap-2 text-lg font-bold text-neutral-950 tracking-tight">
                  <span>Lịch trình</span>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-700">
                    {plan.days.length} ngày
                  </span>
                </h2>
                <div className="no-print flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSmartScheduleClick}
                    disabled={isLoading || isSaving || (isScheduleRecommendationsLoading && (ideaPois.length > 0 || hasPlannedStops))}
                    aria-busy={isScheduleRecommendationsLoading && (ideaPois.length > 0 || hasPlannedStops)}
                    className="flex min-h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer transition"
                  >
                    <Sparkles size={13} aria-hidden="true" />
                    <span>{hasPlannedStops ? 'Xếp thêm địa điểm' : ideaPois.length ? 'Sắp xếp thông minh' : 'Gợi ý & xếp lịch'}</span>
                  </button>
                  {hasPlannedStops && (
                    <button
                      type="button"
                      onClick={() => setShowDrawerTransport((current) => !current)}
                      aria-expanded={showDrawerTransport}
                      className={`flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold cursor-pointer transition ${
                        showDrawerTransport
                          ? 'border-[#047857] bg-emerald-50 text-[#047857]'
                          : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-neutral-50'
                      }`}
                    >
                      <Car size={13} aria-hidden="true" />
                      <span>Di chuyển</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAdvancedOptions((current) => !current)}
                    aria-expanded={showAdvancedOptions}
                    aria-controls="itinerary-advanced-options"
                    className="flex min-h-9 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-neutral-50 cursor-pointer transition"
                  >
                    <SlidersHorizontal size={13} aria-hidden="true" />
                    <span>Tùy chỉnh</span>
                    <ChevronDown size={13} className={showAdvancedOptions ? 'rotate-180 transition-transform' : 'transition-transform'} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* Dải tab ngày 1 hàng duy nhất, cuộn ngang mượt có fade mép phải + Chọn ngày nhanh */}
            {(!isDrawerMode || plan.days.length > 1) && (
              <div className="planner-day-toolbar no-print shrink-0 mb-4 flex items-center gap-2" aria-label="Chọn nhanh ngày">
                <div className="relative flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 pr-8 auto-hide-scrollbar">
                    <button
                      type="button"
                      aria-pressed={mapDayFilter === 'all'}
                      onClick={() => handleSelectOutlineDay('all')}
                      style={mapDayFilter === 'all' ? { backgroundColor: '#111827', color: '#FFFFFF' } : undefined}
                      className={`min-h-[40px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                        mapDayFilter === 'all'
                          ? 'bg-neutral-950 text-white shadow-xs'
                          : 'bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-300 hover:text-neutral-950'
                      }`}
                    >
                      Tất cả ngày
                    </button>
                    {plan.days.map((d) => {
                      const stopCount = d.stops.filter((s) => s.stop_type !== 'rest').length;
                      const active = mapDayFilter === d.day_number;
                      const dayColor = getDayColor(d.day_number);
                      return (
                        <button
                          key={`jump-${d.day_number}`}
                          type="button"
                          aria-pressed={active}
                          title={`Ngày ${d.day_number}${d.title ? ` · ${d.title}` : ''} (${stopCount} điểm dừng)`}
                          onClick={() => handleSelectOutlineDay(d.day_number)}
                          style={active ? { backgroundColor: dayColor.hex, color: '#FFFFFF' } : undefined}
                          className={`min-h-[40px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                            active
                              ? 'text-white shadow-xs'
                              : 'bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-300 hover:bg-neutral-50'
                          }`}
                        >
                          <i
                            aria-hidden="true"
                            className="planner-day-dot"
                            style={{ backgroundColor: active ? '#FFFFFF' : dayColor.hex }}
                          />
                          <span>Ngày {d.day_number}</span>
                          {stopCount > 0 && (
                            <span
                              className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums ${
                                active ? 'bg-white/20 text-white' : 'bg-neutral-100 text-neutral-700'
                              }`}
                            >
                              {stopCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {/* Fade mờ tự nhiên ở mép phải để không bị cắt cụt chữ "Ngày 7" */}
                  <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white via-white/85 to-transparent" />
                </div>

                {plan.days.length < 31 && (
                  <button
                    type="button"
                    onClick={handleAddDay}
                    title="Thêm ngày mới"
                    className="min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition cursor-pointer inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>Thêm ngày</span>
                  </button>
                )}

                {/* Công tắc Khoảng cách (Mindtrip/Wanderlog) + Thu gọn/Mở rộng tất cả */}
                {hasPlannedStops && (
                  <div className="planner-day-quick-toggles flex items-center gap-1.5 shrink-0 pl-2 border-l border-neutral-200">
                    <button
                      type="button"
                      aria-pressed={showDistances}
                      onClick={() => setShowDistances((prev) => !prev)}
                      title={showDistances ? 'Ẩn khoảng cách giữa các điểm' : 'Hiện khoảng cách giữa các điểm'}
                      style={showDistances ? { backgroundColor: '#ECFDF5', color: '#065F46', borderColor: '#A7F3D0' } : undefined}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      <RouteIcon size={13} aria-hidden="true" />
                      <span>Khoảng cách</span>
                    </button>
                    {plan.days.length > 1 && mapDayFilter === 'all' && (() => {
                      const allDaysCollapsed = plan.days.every((d) => collapsedDays.has(d.day_number));
                      return (
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedDays(
                              allDaysCollapsed ? new Set() : new Set(plan.days.map((d) => d.day_number)),
                            )
                          }
                          title={allDaysCollapsed ? 'Mở rộng tất cả ngày' : 'Thu gọn tất cả ngày'}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                        >
                          {allDaysCollapsed ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronUp size={13} aria-hidden="true" />}
                          <span>{allDaysCollapsed ? 'Mở rộng' : 'Thu gọn'}</span>
                        </button>
                      );
                    })()}
                  </div>
                )}

                {/* Nút nhảy nhanh ngày (khi chuyến đi dài 6-20+ ngày) */}
                {plan.days.length > 5 && (
                  <div className="relative shrink-0 pl-2 border-l border-neutral-200" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setShowDayPickerMenu((prev) => !prev)}
                      aria-expanded={showDayPickerMenu}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-full bg-white border border-neutral-200 px-3 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      title="Chọn nhanh ngày bất kỳ"
                    >
                      <span>Chọn ngày</span>
                      <ChevronDown size={13} aria-hidden="true" />
                    </button>
                    {showDayPickerMenu && (
                      <div className="absolute right-0 top-11 z-50 w-56 max-h-72 overflow-y-auto auto-hide-scrollbar rounded-2xl bg-white border border-neutral-200 shadow-[0_14px_38px_rgba(0,0,0,0.14)] p-1.5 text-xs animate-fadeIn">
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectOutlineDay('all');
                            setShowDayPickerMenu(false);
                          }}
                          className={`w-full min-h-9 px-3 rounded-xl text-left font-semibold flex items-center justify-between cursor-pointer ${
                            mapDayFilter === 'all' ? 'bg-neutral-950 text-white' : 'text-neutral-900 hover:bg-neutral-100'
                          }`}
                        >
                          <span>Tất cả ngày</span>
                          <span className="text-xs opacity-80">{plan.days.length} ngày</span>
                        </button>
                        <div className="my-1 border-t border-neutral-100" />
                        {plan.days.map((d) => {
                          const stopCount = d.stops.filter((s) => s.stop_type !== 'rest').length;
                          const active = mapDayFilter === d.day_number;
                          return (
                            <button
                              key={`pick-${d.day_number}`}
                              type="button"
                              onClick={() => {
                                handleSelectOutlineDay(d.day_number);
                                setShowDayPickerMenu(false);
                              }}
                              className={`w-full min-h-9 px-3 rounded-xl text-left font-medium flex items-center justify-between gap-2 cursor-pointer ${
                                active ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'text-neutral-900 hover:bg-neutral-100'
                              }`}
                            >
                              <span className="truncate">
                                Ngày {d.day_number}{d.title ? ` · ${d.title}` : ''}
                              </span>
                              <span className="text-xs text-neutral-600 shrink-0 tabular-nums">{stopCount} điểm</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Dải Ý tưởng chưa xếp vào lịch (chuẩn Wanderlog — bấm 1 chạm đưa vào ngày đang xem) */}
            {!isDrawerMode && unscheduledIdeas.length > 0 && (() => {
              const targetDayNum = typeof mapDayFilter === 'number' ? mapDayFilter : (plan.days[0]?.day_number || 1);
              return (
                <section
                  aria-label="Ý tưởng chưa xếp vào lịch"
                  className="no-print mb-4 rounded-2xl border border-neutral-200/90 bg-neutral-50/75 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Lightbulb size={15} className="shrink-0 text-emerald-700" aria-hidden="true" />
                      <h3 className="text-xs font-bold text-neutral-900">
                        Ý tưởng chưa xếp vào lịch ({unscheduledIdeas.length})
                      </h3>
                    </div>
                    <span className="text-xs text-neutral-600">
                      Bấm 1 chạm để đưa vào <strong className="text-neutral-900">Ngày {targetDayNum}</strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {unscheduledIdeas.slice(0, 6).map((idea) => {
                      const costText = idea.estimatedCost === 0
                        ? 'Miễn phí'
                        : idea.estimatedCost && idea.estimatedCost > 0
                          ? `~${formatVnd(idea.estimatedCost)}`
                          : null;
                      return (
                        <div
                          key={idea.id}
                          className="inline-flex max-w-full items-center gap-2 rounded-full border border-neutral-200 bg-white py-1 pl-3 pr-1.5 text-xs shadow-2xs"
                        >
                          <button
                            type="button"
                            onClick={(e) => openPoiDetail(idea.id, e.currentTarget)}
                            className="min-w-0 truncate font-semibold text-neutral-900 hover:text-emerald-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded"
                            title={`Xem chi tiết ${idea.name}`}
                          >
                            {idea.name}
                          </button>
                          {costText && (
                            <span className="hidden sm:inline shrink-0 text-neutral-600">· {costText}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAddIdeaToDay(targetDayNum, idea)}
                            aria-label={`Thêm ${idea.name} vào Ngày ${targetDayNum}`}
                            className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full bg-emerald-700 px-2.5 text-xs font-semibold text-white transition hover:bg-emerald-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                          >
                            <Plus size={12} aria-hidden="true" />
                            <span>Ngày {targetDayNum}</span>
                          </button>
                        </div>
                      );
                    })}
                    {unscheduledIdeas.length > 6 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDayAddModal(targetDayNum);
                          setModalTab('ideas');
                          setShowAddIdeasModal(true);
                        }}
                        className="inline-flex min-h-[34px] items-center rounded-full border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                      >
                        +{unscheduledIdeas.length - 6} điểm khác
                      </button>
                    )}
                  </div>
                </section>
              );
            })()}

            {!hasPlannedStops && !showEmptySchedulePrompt && (
              <PlannerEmptyOnboardingCard
                destination={trip.destination}
                isBusy={isLoading || isSaving}
                onPickStarter={(scenario) => {
                  setPreferLocalAuthentic(scenario === 'hue-heritage');
                  handleSmartScheduleClick();
                }}
                onBrowseSuggestions={() => {
                  if (onNavigateToTab) {
                    onNavigateToTab('ideas');
                  } else {
                    handleOpenPlacesFromEmptyPrompt();
                  }
                }}
                onSmartSchedule={handleSmartScheduleClick}
                onAddManual={() => {
                  setActiveDayAddModal(plan.days[0]?.day_number || 1);
                  setShowAddIdeasModal(true);
                }}
              />
            )}

            {showEmptySchedulePrompt && (
              <section className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4" aria-label="Chọn cách bắt đầu lịch trình" aria-live="polite">
                <h3 className="text-sm font-bold text-emerald-950">Chuyến đi chưa có địa điểm trong Ý tưởng</h3>
                <p className="mt-1 text-sm leading-5 text-emerald-950">
                  Bạn muốn GreenTrip chọn địa điểm phù hợp với điểm đến và xếp vào lịch, hay tự chọn từng nơi?
                </p>
                {isScheduleRecommendationsLoading && <p className="mt-2 text-sm text-emerald-950" role="status">Đang tải danh sách địa điểm gợi ý…</p>}
                {!isScheduleRecommendationsLoading && recommendationFetchError && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                    <span>Không kết nối được dịch vụ gợi ý. GreenTrip có thể thử lại hoặc bạn tự chọn từ danh mục địa điểm đã tải.</span>
                    <button type="button" onClick={() => setRecommendationRetryKey((value) => value + 1)} className="min-h-10 rounded-full px-3 font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800">Thử lại</button>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmSmartSuggestions}
                    disabled={isScheduleRecommendationsLoading || !scheduleRecommendations.length}
                    className="min-h-10 rounded-full bg-neutral-950 px-4 text-xs font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Có, gợi ý &amp; xếp lịch
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenPlacesFromEmptyPrompt}
                    className="min-h-10 rounded-full border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Tự thêm địa điểm
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEmptySchedulePrompt(false)}
                    className="min-h-10 rounded-full px-4 text-xs font-semibold text-neutral-700 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    Để sau
                  </button>
                </div>
              </section>
            )}

            {assistantInsight && (
              <div className="mb-3 rounded-2xl bg-white border border-black/[0.05] shadow-[0_1px_3px_rgba(0,0,0,0.05)] px-3.5 py-2.5 text-xs text-[#1D1D1F]" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <details className="min-w-0 flex-1 group">
                    <summary className="cursor-pointer list-none inline-flex items-center gap-1.5 font-semibold text-[#1D1D1F] hover:text-[#047857] [&::-webkit-details-marker]:hidden">
                      <span className="inline-block h-2 w-2 rounded-full bg-[#047857]" aria-hidden="true" />
                      <span>Đã xếp lịch</span>
                      <span className="font-medium text-[#047857]">· Vì sao GreenTrip xếp như vậy?</span>
                    </summary>
                    <p className="mt-2 pt-2 border-t border-black/[0.05] text-xs leading-relaxed text-[#6E6E73]">
                      {assistantInsight}
                    </p>
                  </details>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {smartScheduleUndoPlan && (
                      <button
                        type="button"
                        onClick={handleUndoSmartSchedule}
                        disabled={isLoading}
                        className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#F5F5F7] hover:bg-neutral-200/80 px-3 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        <span>Hoàn tác</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAssistantInsight('')}
                      aria-label="Đóng thông báo xếp lịch"
                      className="min-h-10 min-w-10 rounded-full text-neutral-600 hover:bg-black/[0.05] hover:text-[#1D1D1F] inline-flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {isSchedulePreview && (
              <section className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3" aria-live="polite">
                <div>
                  <h3 className="text-sm font-bold text-amber-950">Bản xem trước · Chưa lưu</h3>
                  <p className="text-sm text-amber-900">Bạn có thể chỉnh sửa phương án. Lịch đã lưu chỉ đổi khi bạn sử dụng bản xem trước này.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={cancelSchedulePreview}
                    disabled={isSaving || isSavingTripMetadata}
                    className="min-h-10 rounded-full border border-amber-800 px-4 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"
                  >
                    Hủy bản xem trước
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmSchedulePreview()}
                    disabled={isSaving || isSavingTripMetadata}
                    className="min-h-10 rounded-full bg-emerald-900 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    {isSaving || isSavingTripMetadata ? 'Đang lưu...' : 'Sử dụng lịch trình này'}
                  </button>
                </div>
              </section>
            )}

            {/* Slide-over Drawer Tùy chỉnh: Portal ra document.body với z-50 trên lớp Map đã isolate */}
            {typeof document !== 'undefined' &&
              createPortal(
                <div
                  hidden={!showAdvancedOptions}
                  id="itinerary-advanced-options"
                  role="dialog"
                  aria-modal={showAdvancedOptions ? 'true' : undefined}
                  aria-label="Tùy chỉnh hành trình" data-planner-surface="customization"
                  className={`${showAdvancedOptions ? 'flex' : 'hidden'} no-print fixed inset-0 z-50 justify-end bg-black/30 backdrop-blur-[2px]`}
                  onClick={() => setShowAdvancedOptions(false)}
                >
                  <section
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-[400px] h-full bg-white shadow-[-16px_0_48px_rgba(0,0,0,0.16)] border-l border-black/[0.06] flex flex-col overflow-hidden animate-slideInRight"
                  >
                <div className="shrink-0 flex items-center justify-between gap-2 px-5 py-4 border-b border-black/[0.06]">
                  <div>
                    <h3 className="text-sm font-bold text-[#1D1D1F]">Tùy chỉnh hành trình</h3>
                    <p className="text-xs text-neutral-600 mt-0.5">Nhịp độ, phương tiện và ưu tiên xếp lịch</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedOptions(false)}
                    aria-label="Đóng bảng tùy chỉnh"
                    className="w-8 h-8 rounded-full hover:bg-black/[0.05] inline-flex items-center justify-center text-[#6E6E73] hover:text-[#1D1D1F] transition cursor-pointer"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 auto-hide-scrollbar">
                  {/* ─── NHÓM 1: NHỊP ĐỘ ─── */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1D1D1F]">Nhịp độ</span>
                      <span className="text-xs text-neutral-600" id="pacing-help">
                        {pacingLevel === 'Relaxed' ? 'Thêm đến 2 điểm/ngày' : pacingLevel === 'Fast' ? 'Thêm đến 5 điểm/ngày' : 'Thêm đến 3 điểm/ngày'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 rounded-full bg-black/[0.06] p-1" role="group" aria-label="Chọn nhịp chuyến đi">
                      {([
                        ['Relaxed', 'Thong thả', 'Thêm đến 2 điểm/ngày'],
                        ['Balanced', 'Cân bằng', 'Thêm đến 3 điểm/ngày'],
                        ['Fast', 'Dày đặc', 'Thêm đến 5 điểm/ngày'],
                      ] as const).map(([level, label, target]) => (
                        <button
                          key={level}
                          type="button"
                          aria-pressed={pacingLevel === level}
                          disabled={isLoading || isSaving}
                          onClick={() => handlePacingChange(level)}
                          title={target}
                          aria-describedby="pacing-help"
                          className={`min-h-8 rounded-full px-2 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 ${
                            pacingLevel === level
                              ? 'bg-white text-[#1D1D1F] shadow-[0_1px_3px_rgba(0,0,0,0.09)]'
                              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="planner-setting-toggles">
                      <label className="planner-setting-row"><span>Hiện chặng di chuyển</span><PlannerSwitch label="Hiện chặng di chuyển" checked={showDistances} onToggle={() => setShowDistances((current) => !current)} /></label>
                      <label className="planner-setting-row"><span>Ưu tiên bản địa, ít đông</span><PlannerSwitch label="Ưu tiên bản địa, ít đông" checked={preferLocalAuthentic} onToggle={() => setPreferLocalAuthentic((current) => !current)} /></label>
                    </div>
                  </div>

                  {/* ─── NHÓM 2 & 3: DI CHUYỂN + ƯU TIÊN + PHÂN TÍCH (TÁCH RIÊNG) ─── */}
                  {hasPlannedStops ? (
                    <ItineraryCarbonBudgetPanel
                      totalRoadKm={tripRouteSummary.totalRoadKm}
                      carbon={tripRouteSummary.carbon}
                      hasMeasurableDistance={tripRouteSummary.hasMeasurableDistance}
                      routeCoordinateCount={tripRouteSummary.routeCoverage.coordinateStops}
                      routeStopCount={tripRouteSummary.routeCoverage.totalStops}
                      openingConflictCount={tripRouteSummary.openingConflictCount}
                      transportMode={transportMode}
                      onChangeTransportMode={setTransportMode}
                      onOptimizeAllDays={handleOptimizeAllDays}
                      intercityConflictCount={tripRouteSummary.intercityConflictCount}
                      tradeoffMode={tradeoffMode}
                      onApplyTradeoffOptimize={handleApplyTradeoffOptimize}
                      canUndoOptimize={Boolean(lastOptimizeUndo)}
                      onUndoOptimize={handleUndoOptimize}
                      researchMetrics={researchMetrics}
                      budgetSummary={budgetSummary}
                      budgetBreakdown={budgetBreakdown}
                      onOpenBudget={isSchedulePreview ? undefined : () => {
                        setShowAdvancedOptions(false);
                        openTripMetadataModal('budget');
                      }}
                      peopleCount={trip.peopleCount || 1}
                      formatVnd={formatVnd}
                      optimizeFeedback={optimizeFeedback}
                      onDismissOptimizeFeedback={() => setOptimizeFeedback(null)}
                    />
                  ) : (
                    <p className="text-xs leading-5 text-[#6E6E73] border-t border-black/[0.06] pt-3">
                      Thông tin phương tiện, ưu tiên tuyến và chi phí sẽ hiện sau khi lịch có địa điểm.
                    </p>
                  )}

                  {!isDrawerMode && (
                    <div className="border-t border-black/[0.06] pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAdvancedOptions(false);
                          setRightPaneTab('transport');
                          if (window.matchMedia('(max-width: 1023px)').matches) setIsMapExpanded(true);
                        }}
                        className="w-full min-h-9 inline-flex items-center justify-center gap-2 rounded-xl bg-[#F5F5F7] hover:bg-neutral-200/70 px-3 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer"
                      >
                        <Car size={13} className="text-[#047857]" aria-hidden="true" />
                        <span>Mở bảng so sánh phương tiện chi tiết</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="shrink-0 px-5 py-3 border-t border-black/[0.06] bg-white flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedOptions(false)}
                    className="min-h-9 px-5 rounded-full bg-[#1D1D1F] hover:bg-neutral-800 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    Xong
                  </button>
                </div>
              </section>
            </div>,
                document.body
              )}

            {/* Trong isDrawerMode chỉ mở TransportOptionsPanel khi người dùng bấm nút Di chuyển để Ngày 1 hiện ngay đầu khung */}
            {isDrawerMode && showDrawerTransport && hasPlannedStops && (
              <div className="mb-3">
                <TransportOptionsPanel
                  trip={trip}
                  itinerary={plan}
                  disabled={isLoading || isSaving}
                  onTripUpdate={onUpdateTrip}
                />
              </div>
            )}

            <div className="space-y-4 pb-10">
              {(typeof mapDayFilter === 'number'
                ? plan.days.filter((d) => d.day_number === mapDayFilter)
                : plan.days
              ).map((day) => {
                const hasStops = day.stops.length > 0;
                const isCollapsed = collapsedDays.has(day.day_number);
                const hasLunchBreak = day.stops.some((s) => s.stop_type === 'rest');
                const nonRestCount = day.stops.filter((s) => s.stop_type !== 'rest').length;
                const dayHybrid = tripRouteSummary.perDay[day.day_number];
                const dayRoadKm = dayHybrid?.totalRoadKm ?? calculateStopsPathKm(day.stops, poiById, true);
                const dayCo2Grams = dayHybrid?.co2Grams ?? estimateCarbonFootprint(dayRoadKm * 1000, transportMode, trip.peopleCount || 1).co2Grams;
                const dayFatigue = computeDayFatigue(day, poiById);
                const dayColor = getDayColor(day.day_number);
                const autoTheme = !day.title ? buildAutoDayTheme(day.stops, poiById) : null;
                const hasOutdoorStop = day.stops.some(
                  (s) => s.stop_type !== 'rest' && isPoiOutdoor(s.poi_id ? poiById.get(s.poi_id) : undefined, s)
                );

                return (
                  <div
                    key={day.day_id || `day-${day.day_number}`}
                    id={`planner-day-${day.day_number}`}
                    className="scroll-mt-3 border-b border-neutral-100 pb-4"
                  >
                    {/* Header Ngày chuẩn Apple tối giản — không cục đen, không nút trùng lặp */}
                    <div
                      onClick={() => toggleDayCollapse(day.day_number)}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 cursor-pointer group select-none"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={(event) => { event.stopPropagation(); toggleDayCollapse(day.day_number); }}
                          aria-label={isCollapsed ? `Mở rộng Ngày ${day.day_number}` : `Thu gọn Ngày ${day.day_number}`}
                          className="h-10 w-10 -ml-2 rounded-full text-neutral-600 hover:bg-neutral-100 group-hover:text-neutral-950 inline-flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                          title={isCollapsed ? 'Mở rộng ngày' : 'Thu gọn ngày'}
                          aria-expanded={!isCollapsed}
                        >
                          {isCollapsed ? <ChevronRight size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                        </button>
                        <h3 className="planner-day-title text-[16px] font-bold tracking-tight text-neutral-950 flex flex-wrap items-center gap-2">
                          <span
                            className="inline-flex h-6 items-center rounded-full px-2.5 text-xs font-bold text-white"
                            style={{ backgroundColor: dayColor.hex }}
                          >
                            Ngày {day.day_number}
                          </span>
                          {day.title && <span className="font-bold text-[15px] text-neutral-950">{day.title}</span>}
                          {!day.title && autoTheme && (
                            <button
                              type="button"
                              onClick={(event) => { event.stopPropagation(); openDayEditor(day.day_number, 'title'); }}
                              title="Bấm để đặt tiêu đề riêng cho ngày này"
                              className="font-bold text-[15px] text-neutral-950 hover:text-emerald-800 text-left cursor-pointer transition"
                            >
                              {autoTheme}
                            </button>
                          )}
                          {!day.title && !autoTheme && (
                            <button type="button" onClick={(event) => { event.stopPropagation(); openDayEditor(day.day_number, 'title'); }} className="font-medium text-xs text-neutral-600 hover:text-neutral-950 cursor-pointer">
                              + Thêm tiêu đề
                            </button>
                          )}
                          {day.date && (
                            <span className="font-medium text-xs text-neutral-600">
                              · {displayDateVi(day.date)}
                            </span>
                          )}
                        </h3>
                      </div>

                      <div className="flex w-full lg:w-auto items-center justify-between lg:justify-end gap-1.5">
                        {day.stops.filter((stop) => stop.stop_type !== 'rest').length > 0 && (
                          <div
                            className="planner-day-metrics-inline min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-full bg-neutral-100/90 px-3 py-1 text-xs font-medium text-neutral-700 tabular-nums"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <span>{day.stops.filter((stop) => stop.stop_type !== 'rest').length} điểm</span>
                            {dayRoadKm > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMapDayFilter(day.day_number);
                                  }}
                                  title={`Lọc bản đồ theo Ngày ${day.day_number} · Nhịp ${dayFatigue.fatigueHours.toFixed(1)}h`}
                                  className="inline-flex items-center gap-1 rounded px-1 font-semibold text-emerald-800 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                >
                                  <span>{dayRoadKm.toFixed(1)} km</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatCarbonAmount(dayCo2Grams)}</span>
                                </button>
                              </>
                            )}
                            {(() => {
                              const dayBudget = budgetBreakdown.perDayCosts.find((item) => item.dayNumber === day.day_number)?.cost || 0;
                              if (dayBudget <= 0) return null;
                              return (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    ~{formatVnd(dayBudget)}
                                    {trip.peopleCount && trip.peopleCount > 1 ? ` (${trip.peopleCount} khách)` : ''}
                                  </span>
                                </>
                              );
                            })()}
                          </div>
                        )}
                        <div className="relative" onClick={(event) => event.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setActiveDayMenuNumber(activeDayMenuNumber === day.day_number ? null : day.day_number)}
                            className="w-10 h-10 rounded-full text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                            title={`Tùy chọn Ngày ${day.day_number}`}
                            aria-label={`Tùy chọn Ngày ${day.day_number}`}
                            aria-expanded={activeDayMenuNumber === day.day_number}
                          >
                            <MoreHorizontal size={18} />
                          </button>
                          {activeDayMenuNumber === day.day_number && (
                            <div className="absolute right-0 top-10 z-50 w-56 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl text-sm" role="menu">
                              <button type="button" role="menuitem" onClick={() => openDayEditor(day.day_number, 'title')} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100">
                                <Pencil size={16} /> Thêm/sửa tiêu đề
                              </button>
                              <button type="button" role="menuitem" onClick={() => openDayEditor(day.day_number, 'note')} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100">
                                <MessageCircle size={16} /> Thêm/sửa ghi chú
                              </button>
                              <button type="button" role="menuitem" disabled={plan.days.length >= 31} onClick={() => insertDay(day.day_number, 'before')} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100 disabled:opacity-50">
                                <ChevronUp size={16} /> Thêm ngày trước
                              </button>
                              <button type="button" role="menuitem" disabled={plan.days.length >= 31} onClick={() => insertDay(day.day_number, 'after')} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100 disabled:opacity-50">
                                <ChevronDown size={16} /> Thêm ngày sau
                              </button>
                              {hasOutdoorStop && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    handleSwapRainyDay(day.day_number);
                                    setActiveDayMenuNumber(null);
                                  }}
                                  className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100"
                                >
                                  <CloudRain size={16} className="text-[#047857]" /> Đổi điểm trong nhà
                                </button>
                              )}
                              <button type="button" role="menuitem" disabled={!hasStops} onClick={() => clearDay(day.day_number)} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-700 hover:bg-gray-100 disabled:opacity-50">
                                <Eraser size={16} /> Xóa hoạt động trong ngày
                              </button>
                              {plan.days.length > 1 && (
                                <>
                                  <div className="my-1 border-t border-gray-200" />
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      if (day.stops.length === 0 || window.confirm(`Bạn có chắc muốn xóa Ngày ${day.day_number}? Các địa điểm trong ngày này vẫn được lưu trong kho Ý tưởng.`)) handleDeleteDay(day.day_number);
                                      setActiveDayMenuNumber(null);
                                    }}
                                    className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 size={16} /> Xóa ngày
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {day.note && !isCollapsed && (
                      <p className="mb-2 ml-8 flex items-start gap-2 text-sm leading-5 text-gray-700">
                        <MessageCircle size={15} className="mt-0.5 shrink-0 text-gray-500" />
                        <span>{day.note}</span>
                      </p>
                    )}

                    {/* Nội dung ngày khi mở rộng */}
                    {!isCollapsed && (
                      <div className="planner-day-timeline mt-2 space-y-1">
                        {rainSwapBackup?.dayNumber === day.day_number && (
                          <div
                            role="status"
                            aria-live="polite"
                            className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.05] bg-white px-3.5 py-2 text-xs text-[#1D1D1F] font-medium shadow-[0_1px_3px_rgba(0,0,0,0.05)]"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-[#047857]" aria-hidden="true" />
                              {rainSwapBackup.message}
                            </span>
                            <button
                              type="button"
                              onClick={handleUndoRainSwap}
                              className="min-h-8 inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] hover:bg-neutral-200/80 px-3 text-xs font-semibold text-[#1D1D1F] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                            >
                              <RotateCcw size={12} aria-hidden="true" />
                              <span>Hoàn tác</span>
                            </button>
                          </div>
                        )}
                        {!hasStops ? (
                          /* Trạng thái chưa có điểm: Đúng 1 nút + Thêm (Chuẩn Ảnh 1, 4) */
                          <div className="no-print py-1 pl-4">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveDayAddModal(day.day_number);
                                setModalTab(ideaPois.length > 0 ? 'ideas' : 'search');
                                setModalCategory('for-you');
                                setModalSearch('');
                                setShowAddIdeasModal(true);
                              }}
                              className="inline-flex items-center gap-1.5 h-8 px-4 rounded-full border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 transition cursor-pointer shadow-2xs"
                            >
                              <Plus size={13} />
                              <span>Thêm</span>
                            </button>
                          </div>
                        ) : (
                          <>
                            {day.stops.map((stop, sIdx) => {
                              const isRest = stop.stop_type === 'rest';
                              const visitStopNumber = isRest
                                ? 0
                                : day.stops.slice(0, sIdx + 1).filter((candidate) => candidate.stop_type !== 'rest').length;
                              const matchedPoi = isRest
                                ? undefined
                                : (stop.poi_id ? poiById.get(stop.poi_id) : undefined) ??
                                  matchPoiForStop(stop.poi_id, stop.title, allPois);
                              const openingCheck = checkStopOpeningHours(stop, matchedPoi, day.date);
                              const isEditingTime = editingStopId === stop.stop_id;
                              const isEditingNote = editingNoteStopId === stop.stop_id;
                              const isMenuOpen = activeMenuStopId === stop.stop_id;

                              const nextStop = day.stops.slice(sIdx + 1).find((candidate) => candidate.stop_type !== 'rest');
                              const nextMatchedPoi = nextStop
                                ? (nextStop.poi_id ? poiById.get(nextStop.poi_id) : undefined) ??
                                  matchPoiForStop(nextStop.poi_id, nextStop.title, allPois)
                                : undefined;
                              const nonRestLegIndex = day.stops.slice(0, sIdx).filter((candidate) => candidate.stop_type !== 'rest').length;
                              const transitDistKm =
                                nextStop && !isRest && nextStop.stop_type !== 'rest'
                                  ? dayHybrid?.legs[nonRestLegIndex]?.distanceKm ?? null
                                  : null;

                              const stopKey = stop.poi_id || stop.stop_id;
                              const isSelectedStop = Boolean(selectedMapPoiId && (selectedMapPoiId === stop.poi_id || selectedMapPoiId === stop.stop_id));
                              return (
                                <React.Fragment key={stop.stop_id || `stop-${sIdx}`}>
                                  {/* Thẻ lịch trình trong ngày (Chuẩn Wanderlog + Traveloka: Ảnh 68px + Số thứ tự + Khung giờ + Buổi/Danh mục/Giá + Chi tiết) */}
                                  <div
                                    id={`planner-stop-${stopKey}`}
                                    data-selected={isSelectedStop}
                                    onClick={() => {
                                      if (!isRest) {
                                        setSelectedMapPoiId(stopKey);
                                        if (mapDayFilter !== day.day_number) {
                                          setMapDayFilter(day.day_number);
                                        }
                                      }
                                    }}
                                    onMouseEnter={() => setHoveredStopId(stopKey)}
                                    onMouseLeave={() => setHoveredStopId(null)}
                                    className={`planner-stop-card print-avoid-break scroll-mt-24 min-h-[84px] rounded-2xl p-3 flex items-center gap-3.5 transition-[background-color,border-color,box-shadow] relative group ${
                                      isRest
                                        ? 'bg-amber-50/75 border border-amber-200/70'
                                        : isSelectedStop
                                          ? 'bg-emerald-50/40 border border-emerald-700/45 ring-2 ring-emerald-700/15 cursor-pointer'
                                          : 'bg-white border border-neutral-200/90 hover:border-neutral-300 hover:bg-neutral-50/60 cursor-pointer'
                                    }`}
                                  >
                                    {/* Ảnh nhỏ trong thẻ: 68 x 68px + huy hiệu số thứ tự >= 12px */}
                                    {isRest ? (
                                      <div className="w-[68px] h-[68px] rounded-xl bg-amber-100 flex items-center justify-center text-amber-800 shrink-0">
                                        <Coffee size={22} />
                                      </div>
                                    ) : (
                                      <div className="relative w-[68px] h-[68px] shrink-0">
                                        <div className="w-full h-full rounded-xl overflow-hidden bg-neutral-100 border border-neutral-200/70">
                                          <PoiImage
                                            src={getPoiImage(matchedPoi)}
                                            alt={stop.title}
                                            poiId={stop.poi_id || stop.stop_id}
                                            poiName={stop.title}
                                            category={matchedPoi?.category}
                                            city={matchedPoi?.city}
                                            className="w-full h-full object-cover pointer-events-none"
                                          />
                                        </div>
                                        <span
                                          className="planner-stop-number no-print absolute top-1 left-1 min-w-[22px] h-[22px] px-1 rounded-md text-white text-xs font-bold flex items-center justify-center ring-2 ring-white shadow-xs tabular-nums"
                                          style={{ backgroundColor: dayColor.hex, color: '#FFFFFF' }}
                                        >
                                          {visitStopNumber}
                                        </span>
                                      </div>
                                    )}

                                    {/* Nội dung điểm dừng */}
                                    <div className="flex-1 min-w-0 flex flex-col justify-center self-stretch">
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <h4 className="planner-stop-title min-w-0 flex-1 font-bold text-[14.5px] text-neutral-950 truncate leading-snug">
                                            {stop.title}
                                          </h4>
                                          {!isEditingTime && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setEditingStopId(stop.stop_id);
                                                setEditStartTime(stop.start_time || '08:00');
                                                setEditEndTime(stop.end_time || '09:30');
                                              }}
                                              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-neutral-100 hover:bg-neutral-200/80 px-2.5 py-0.5 text-xs text-neutral-800 hover:text-neutral-950 font-semibold cursor-pointer group/time tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 transition"
                                              title="Bấm để sửa khung giờ"
                                            >
                                              <Clock size={12} className="text-neutral-500 group-hover/time:text-neutral-950" aria-hidden="true" />
                                              <span>
                                                {stop.start_time || '08:00'} – {stop.end_time || '09:30'}
                                              </span>
                                            </button>
                                          )}
                                        </div>

                                        {/* Giờ tham quan khi đang sửa */}
                                        {isEditingTime && (
                                          <div className="flex flex-wrap items-center gap-1.5 mt-1" onClick={(e) => e.stopPropagation()}>
                                            <input
                                              type="time"
                                              name="stop_start_time"
                                              aria-label="Giờ bắt đầu"
                                              value={editStartTime}
                                              onChange={(e) => setEditStartTime(e.target.value)}
                                              className="text-xs border border-neutral-300 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                            />
                                            <span className="text-xs text-neutral-600">–</span>
                                            <input
                                              type="time"
                                              name="stop_end_time"
                                              aria-label="Giờ kết thúc"
                                              value={editEndTime}
                                              onChange={(e) => setEditEndTime(e.target.value)}
                                              className="text-xs border border-neutral-300 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleSaveEditTime(day.day_number, stop.stop_id)}
                                              className="min-h-8 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 px-3 rounded-full cursor-pointer"
                                            >
                                              Lưu
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setEditingStopId(null)}
                                              className="min-h-8 text-xs font-medium text-neutral-600 hover:text-neutral-950 px-2.5 rounded-full cursor-pointer"
                                            >
                                              Hủy
                                            </button>
                                          </div>
                                        )}

                                        <p
                                          className="text-xs text-neutral-600 mt-0.5 truncate"
                                          title={stop.address || stop.city || trip.destination}
                                        >
                                          {formatShortStopLocation(stop.address, stop.city)}
                                        </p>

                                        {!isRest && (() => {
                                          const periodText = dayPeriodLabel(stop.start_time);
                                          const categoryText = matchedPoi ? formatCategoryLabel(matchedPoi.category) : (stop.category ? formatCategoryLabel(stop.category) : null);
                                          const costText = matchedPoi?.estimatedCost === 0
                                            ? 'Miễn phí'
                                            : matchedPoi?.estimatedCost && matchedPoi.estimatedCost > 0
                                              ? `~${formatVnd(matchedPoi.estimatedCost)}`
                                              : null;
                                          if (!periodText && !categoryText && !costText) return null;
                                          return (
                                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                                              {periodText && (
                                                <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700">
                                                  {periodText}
                                                </span>
                                              )}
                                              {categoryText && (
                                                <span className="rounded-full bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 font-medium text-emerald-900">
                                                  {categoryText}
                                                </span>
                                              )}
                                              {costText && (
                                                <span className="font-semibold text-neutral-900 tabular-nums">
                                                  {costText}
                                                </span>
                                              )}
                                            </div>
                                          );
                                        })()}

                                        {(openingCheck.status === 'closed' || openingCheck.status === 'outside_hours') &&
                                          openingCheck.warningMessage && (
                                            <div
                                              role="status" title={openingCheck.warningMessage}
                                              className="mt-1.5 inline-flex items-start gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-950"
                                            >
                                              <AlertTriangle size={13} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                                              <span className="leading-snug">{openingCheck.warningMessage}</span>
                                            </div>
                                          )}

                                        {!isRest && matchedPoi && (() => {
                                          const crowd = evaluateCrowdProfile(matchedPoi);
                                          const inPeak = isTimeInCrowdPeakWindow(stop.start_time, crowd);
                                          const isCrowded = crowd.level === 'high' || evaluateLocalAuthentic(matchedPoi).isCrowded;
                                          if (!isCrowded && !inPeak) return null;
                                          return (
                                            <div className="no-print mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                              {isCrowded && (
                                                <span
                                                  className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${
                                                    inPeak
                                                      ? 'border-rose-300 bg-rose-50 text-rose-900'
                                                      : 'border-amber-200 bg-amber-50/90 text-amber-900'
                                                  }`}
                                                  title={crowd.offPeakTip || (crowd.peakHours ? `Đông khách (${crowd.peakHours})` : 'Điểm phổ biến thường đông vào khung giờ cao điểm')}
                                                >
                                                  {inPeak
                                                    ? `Đông ${crowd.peakHours?.split('(')[0]?.trim() || 'cao điểm'}`
                                                    : crowd.peakHours
                                                      ? `Đông ${crowd.peakHours.split('(')[0].trim()}`
                                                      : 'Đông khách'}
                                                </span>
                                              )}
                                              {inPeak && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleShiftStopOffPeak(day.day_number, stop.stop_id)}
                                                  className="text-xs font-medium text-amber-900 hover:text-neutral-950 cursor-pointer"
                                                >
                                                  Dời sang 07:30
                                                </button>
                                              )}
                                              {isCrowded && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setPreferLocalAuthentic(true);
                                                    setNearbyPickerTarget({
                                                      dayNumber: day.day_number,
                                                      stopId: stop.stop_id,
                                                    });
                                                  }}
                                                  className="text-xs font-medium text-[#047857] hover:text-[#065F46] cursor-pointer"
                                                >
                                                  Đổi điểm ít đông
                                                </button>
                                              )}
                                            </div>
                                          );
                                        })()}
                                      </div>

                                      {/* Ghi chú Note */}
                                      {stop.comment && !isEditingNote && (
                                        <div
                                          onClick={() => {
                                            setEditingNoteStopId(stop.stop_id);
                                            setNoteInput(stop.comment || '');
                                          }}
                                          className="mt-1.5 p-2 rounded-xl bg-amber-50/80 border border-amber-200/70 text-amber-950 text-xs flex items-start gap-1.5 cursor-pointer hover:bg-amber-100/80 transition"
                                          title="Bấm để sửa bình luận"
                                        >
                                          <FileText size={13} className="text-amber-700 shrink-0 mt-0.5" />
                                          <span className="leading-snug">{stop.comment}</span>
                                        </div>
                                      )}

                                      {isEditingNote && (
                                        <div className="mt-2 space-y-1.5">
                                          <textarea
                                            name="stop_note"
                                            aria-label="Ghi chú cho điểm dừng"
                                            value={noteInput}
                                            onChange={(e) => setNoteInput(e.target.value)}
                                            placeholder="Nhập ghi chú cho điểm này…"
                                            rows={2}
                                            className="w-full text-xs p-2 rounded-xl border border-neutral-300 focus:border-neutral-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                          />
                                          <div className="flex justify-end gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => setEditingNoteStopId(null)}
                                              className="min-h-10 text-xs px-3 py-1 rounded-lg text-neutral-700 hover:bg-gray-100 cursor-pointer"
                                            >
                                              Hủy
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleSaveNote(day.day_number, stop.stop_id)}
                                              className="min-h-10 text-xs px-3.5 py-1 rounded-lg bg-black text-white font-bold cursor-pointer"
                                            >
                                              Lưu ghi chú
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>

                                    {/* Menu thao tác góc phải (Chi tiết + ↑ ↓ khi hover + Menu khác) */}
                                    <div className="planner-stop-actions relative shrink-0 flex items-center gap-1 self-start">
                                      {!isRest && matchedPoi && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openPoiDetail(matchedPoi.id, e.currentTarget);
                                          }}
                                          className="no-print hidden sm:inline-flex min-h-[36px] items-center rounded-full border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-800 hover:border-neutral-950 hover:bg-neutral-50 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                          title={`Xem chi tiết ${stop.title}`}
                                        >
                                          Chi tiết
                                        </button>
                                      )}
                                      {sIdx > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => handleMoveStop(day.day_number, sIdx, 'up')}
                                          aria-label="Di chuyển lên trên"
                                          className="w-8 h-8 rounded-full border border-neutral-200 hover:border-neutral-950 hover:bg-neutral-50 flex items-center justify-center text-neutral-600 hover:text-neutral-950 cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                          title="Lên trên"
                                        >
                                          <ArrowUp size={13} aria-hidden="true" />
                                        </button>
                                      )}
                                      {sIdx < day.stops.length - 1 && (
                                        <button
                                          type="button"
                                          onClick={() => handleMoveStop(day.day_number, sIdx, 'down')}
                                          aria-label="Di chuyển xuống dưới"
                                          className="w-8 h-8 rounded-full border border-neutral-200 hover:border-neutral-950 hover:bg-neutral-50 flex items-center justify-center text-neutral-600 hover:text-neutral-950 cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                          title="Xuống dưới"
                                        >
                                          <ArrowDown size={13} aria-hidden="true" />
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveMenuStopId(isMenuOpen ? null : stop.stop_id);
                                        }}
                                        aria-label="Tùy chọn khác"
                                        className="min-w-[44px] min-h-[44px] lg:min-w-[40px] lg:min-h-[40px] rounded-full text-neutral-600 hover:bg-black/[0.05] hover:text-[#1D1D1F] flex items-center justify-center cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                        title="Tùy chọn khác"
                                      >
                                        <MoreHorizontal size={15} aria-hidden="true" />
                                      </button>

                                      {isMenuOpen && (
                                        <div
                                          className="absolute right-0 top-11 w-52 bg-white rounded-2xl shadow-xl border border-neutral-200 p-1.5 z-40 text-xs animate-fadeIn"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          {!isRest && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setNearbyPickerTarget({
                                                  dayNumber: day.day_number,
                                                  stopId: stop.stop_id,
                                                });
                                                setActiveMenuStopId(null);
                                              }}
                                              className="w-full min-h-[40px] text-left px-3 py-1.5 rounded-xl hover:bg-emerald-50 font-semibold text-emerald-900 flex items-center gap-2 cursor-pointer"
                                            >
                                              <MapPin size={13} aria-hidden="true" /> Đổi điểm khác gần đây
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingNoteStopId(stop.stop_id);
                                              setNoteInput(stop.comment || '');
                                              setActiveMenuStopId(null);
                                            }}
                                            className="w-full min-h-9 text-left px-3 py-1.5 rounded-xl hover:bg-neutral-100 font-medium text-neutral-800 flex items-center gap-2 cursor-pointer"
                                          >
                                            <FileText size={13} /> {stop.comment ? 'Sửa bình luận' : 'Thêm bình luận'}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingStopId(stop.stop_id);
                                              setEditStartTime(stop.start_time || '08:00');
                                              setEditEndTime(stop.end_time || '09:30');
                                              setActiveMenuStopId(null);
                                            }}
                                            className="w-full min-h-9 text-left px-3 py-1.5 rounded-xl hover:bg-neutral-100 font-medium text-neutral-800 flex items-center gap-2 cursor-pointer"
                                          >
                                            <Clock size={13} /> Chỉnh sửa thời gian
                                          </button>
                                          <div className="border-t border-neutral-100 my-1"></div>
                                          <div className="px-3 py-1 text-xs font-semibold text-neutral-600">
                                            Chuyển sang ngày khác:
                                          </div>
                                          {plan.days
                                            .filter((d) => d.day_number !== day.day_number)
                                            .map((otherDay) => (
                                              <button
                                                key={otherDay.day_number}
                                                type="button"
                                                onClick={() =>
                                                  handleMoveStopBetweenDays(
                                                    stop.stop_id,
                                                    day.day_number,
                                                    otherDay.day_number
                                                  )
                                                }
                                                className="w-full text-left px-3 py-1 rounded-xl hover:bg-emerald-50 text-gray-700 font-medium cursor-pointer"
                                              >
                                                Ngày {otherDay.day_number}
                                              </button>
                                            ))}
                                          <div className="border-t border-gray-100 my-1"></div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              handleRemovePoiFromDay(stop.poi_id || stop.stop_id);
                                              setActiveMenuStopId(null);
                                            }}
                                            className="w-full text-left px-3 py-1.5 rounded-xl hover:bg-amber-50 text-amber-800 font-medium flex items-center gap-2 cursor-pointer"
                                          >
                                            <Lightbulb size={13} /> Chuyển về Ý tưởng
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              handleDeleteStop(day.day_number, stop.stop_id);
                                              setActiveMenuStopId(null);
                                            }}
                                            className="w-full text-left px-3 py-1.5 rounded-xl hover:bg-rose-50 text-rose-600 font-medium flex items-center gap-2 cursor-pointer"
                                          >
                                            <Trash2 size={13} /> Xóa khỏi ngày
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Inline Nearby Replacement Picker */}
                                  {!isRest &&
                                    nearbyPickerTarget?.dayNumber === day.day_number &&
                                    nearbyPickerTarget?.stopId === stop.stop_id && (() => {
                                      const nearbyList = suggestNearbyAlternativesForStop(
                                        stop,
                                        day,
                                        allPois,
                                        usedPoiIds,
                                        3,
                                        { preferLocalAuthentic }
                                      );
                                      return (
                                        <div
                                          role="region"
                                          aria-label={`Chọn điểm gần ${stop.title}`}
                                          className="no-print ml-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-xs font-bold text-neutral-900">
                                              {preferLocalAuthentic
                                                ? `Điểm bản địa ít đông gần ${stop.title}`
                                                : `Điểm gợi ý gần ${stop.title}`}
                                            </span>
                                            <div className="flex items-center gap-2">
                                              <button
                                                type="button"
                                                aria-pressed={preferLocalAuthentic}
                                                onClick={() => setPreferLocalAuthentic((p) => !p)}
                                                className={`min-h-[40px] px-3 rounded-full border text-xs font-semibold cursor-pointer ${
                                                  preferLocalAuthentic
                                                    ? 'border-emerald-800 bg-emerald-800 text-white'
                                                    : 'border-neutral-300 bg-white text-neutral-800'
                                                }`}
                                              >
                                                Bản địa ít đông
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setNearbyPickerTarget(null)}
                                                className="min-h-[40px] px-3 rounded-full border border-neutral-300 bg-white hover:bg-neutral-100 text-xs font-semibold text-neutral-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                              >
                                                Đóng
                                              </button>
                                            </div>
                                          </div>
                                          {nearbyList.length === 0 ? (
                                            <p className="text-xs text-neutral-600">
                                              Chưa có điểm thay thế gần đây chưa nằm trong lịch trình.
                                            </p>
                                          ) : (
                                            <div className="space-y-1.5">
                                              {nearbyList.map((cand) => (
                                                <div
                                                  key={cand.poi.id}
                                                  className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-2.5"
                                                >
                                                  <div className="min-w-0">
                                                    <p className="text-xs font-bold text-neutral-950 truncate">
                                                      {cand.poi.name}
                                                    </p>
                                                    <p className="text-xs text-neutral-600 truncate">
                                                      {cand.reason}
                                                    </p>
                                                  </div>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleSwapStopToNearby(
                                                        day.day_number,
                                                        stop.stop_id,
                                                        cand.poi
                                                      )
                                                    }
                                                    className="min-h-[40px] px-3.5 rounded-full bg-neutral-900 hover:bg-neutral-800 text-xs font-bold text-white shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                                  >
                                                    Đổi
                                                  </button>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()}

                                  {/* Dòng di chuyển giữa 2 thẻ: ưu tiên thời gian di chuyển + chỉ đường Google Maps 1 chạm */}
                                  {showDistances && nextStop && !isRest && nextStop.stop_type !== 'rest' ? (
                                    <TransportSegmentRow
                                      originName={stop.title}
                                      destinationName={nextStop.title}
                                      originLat={matchedPoi?.lat ?? stop.latitude ?? undefined}
                                      originLng={matchedPoi?.lng ?? stop.longitude ?? undefined}
                                      destinationLat={nextMatchedPoi?.lat ?? nextStop.latitude ?? undefined}
                                      destinationLng={nextMatchedPoi?.lng ?? nextStop.longitude ?? undefined}
                                      day={day.day_number}
                                      originId={stop.stop_id || stop.poi_id || ''}
                                      destinationId={nextStop.stop_id || nextStop.poi_id || ''}
                                      distanceKm={transitDistKm}
                                      defaultMode={transportMode}
                                    />
                                  ) : sIdx < day.stops.length - 1 ? (
                                    <div className="ml-[46px] h-2.5 border-l-2 border-neutral-200" aria-hidden="true" />
                                  ) : null}
                                </React.Fragment>
                              );
                            })}

                            {/* Nút hành động ở cuối ngày — đồng bộ nền trắng sạch */}
                            <div className="pt-2.5 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveDayAddModal(day.day_number);
                                  setModalTab(ideaPois.length > 0 ? 'ideas' : 'search');
                                  setModalCategory('for-you');
                                  setModalSearch('');
                                  setShowAddIdeasModal(true);
                                }}
                                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full bg-white hover:bg-neutral-50 border border-black/[0.06] text-xs font-semibold text-[#1D1D1F] transition cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                              >
                                <Plus size={13} className="text-[#047857]" />
                                <span>Thêm điểm</span>
                              </button>

                              {!hasLunchBreak && !dayFatigue.needsRest && (
                                <button
                                  type="button"
                                  onClick={() => handleAddLunchBreak(day.day_number)}
                                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full bg-white hover:bg-neutral-50 border border-black/[0.06] text-xs font-semibold text-[#1D1D1F] transition cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.05)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                >
                                  <Coffee size={13} className="text-[#6E6E73]" aria-hidden="true" />
                                  <span>Nghỉ trưa</span>
                                </button>
                              )}

                              {nonRestCount >= 3 && (
                                <button
                                  type="button"
                                  onClick={() => handleOptimizeSingleDay(day.day_number)}
                                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full bg-white hover:bg-neutral-50 border border-black/[0.06] text-xs font-semibold text-[#047857] transition cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.05)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                  title="Tối ưu thứ tự các điểm trong ngày này để giảm đi vòng"
                                >
                                  <RouteIcon size={13} aria-hidden="true" />
                                  <span>Tối ưu ngày</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Thanh thêm ngày cuối danh sách (bỏ cụm điều hướng Ngày trước/Ngày tiếp theo thừa) */}
              {typeof mapDayFilter !== 'number' && (
                <div className="no-print pt-2 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleAddDay}
                    className="inline-flex items-center gap-2 min-h-10 px-5 rounded-full border border-dashed border-neutral-300 hover:border-neutral-950 bg-neutral-50/70 hover:bg-neutral-100 text-xs font-semibold text-neutral-800 transition cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Thêm Ngày {plan.days.length + 1}</span>
                  </button>
                </div>
              )}
            </div>
          </section>
          )}
        </div>

        {/* ════════════════════════════════════════════════════════
            CỘT PHẢI (~41%): BẢN ĐỒ HÀNH TRÌNH (MẶC ĐỊNH) / DI CHUYỂN / TRỢ LÝ AI
        ════════════════════════════════════════════════════════ */}
        {!isDrawerMode && (activeTab === 'itinerary' || activeTab === 'ideas') && (
          activeTab === 'ideas' ? (
            <div
              className={`${isMapExpanded ? 'flex flex-1 w-full pb-24 lg:pb-0' : 'hidden lg:flex lg:flex-1 min-w-[380px] lg:rounded-l-[20px] lg:border-l lg:border-neutral-200/80'} isolate z-0 h-full min-w-0 flex-col overflow-hidden bg-white`}
              data-purpose="right-panel-container" data-planner-map-surface="true"
            >
              {ideasRightPanelMode === 'trip' && (
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden border-l border-black/[0.06] bg-white">
                  <PlannerTripPanel
                    trip={trip}
                    pois={ideaPois}
                    days={plan.days}
                    section={tripPanelSection}
                    onChangeSection={setTripPanelSection}
                    onRemovePoi={handleRemoveIdeaFromTrip}
                    onOpenPoiDetails={(poiId) => {
                      setIdeasRightPanelMode('map');
                      setSelectedMapPoiId(poiId);
                      recordViewedTripPoi(poiId);
                      setIsMapExpanded(window.matchMedia('(max-width: 1023px)').matches);
                      setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                    }}
                    onCreateSchedule={() => {
                      runSmartSchedule();
                      onNavigateToTab?.('itinerary');
                    }}
                    onOpenItinerary={() => onNavigateToTab?.('itinerary')}
                    onReturnToSuggestions={() => {
                      setIdeasRightPanelMode('map');
                      setIsMapExpanded(false);
                      setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                    }}
                    isBusy={isLoading || isSaving}
                  />
                </div>
              )}
              <div className={ideasRightPanelMode === 'map' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
                <ItineraryMapPanel
                  embeddedInRightColumn
                  isVisible={ideasRightPanelMode === 'map'}
                  tripId={trip.id}
                  mapPurpose="ideas"
                  isDetailOpen={Boolean(selectedDetailPoiId)}
                  detailPanel={detailPanel}
                  isMapExpanded={isMapExpanded}
                  onToggleExpand={() => {
                    setIsMapExpanded((prev) => !prev);
                    setTimeout(() => {
                      window.dispatchEvent(new Event('resize'));
                    }, 200);
                  }}
                  mapDayFilter={mapDayFilter}
                  onChangeMapDayFilter={setMapDayFilter}
                  days={plan.days}
                  pois={activeTab === 'ideas' ? ideasMapPois : mapPois}
                  selectedMapPoiId={selectedMapPoiId}
                  hoveredStopId={hoveredStopId}
                  onSelectPoi={(id) => {
                    setSelectedMapPoiId(id);
                    if (id) recordViewedTripPoi(id);
                  }}
                  onHoverPoi={(id) => setHoveredStopId(id)}
                  savedIds={savedIds}
                  pendingIds={pendingIds}
                  onToggleFavorite={(_id, p) => {
                    if (p) openCollectionPicker(p);
                  }}
                  tripIdeas={tripIdeas}
                  onToggleAddTrip={handleToggleIdeaInTrip}
                  routeCoordinates={[]}
                  numberedOrderMap={new Map()}
                />
              </div>
            </div>
          ) : activeTab === 'itinerary' ? (
            <aside
              className={`${isMapExpanded ? 'flex flex-1 w-full pb-24 lg:pb-0' : 'hidden lg:flex lg:flex-1 min-w-[380px] lg:rounded-l-[20px] lg:border-l lg:border-neutral-200/80'} isolate z-0 h-full min-w-0 flex-col bg-white overflow-hidden`}
              aria-label="Bản đồ hành trình và công cụ hỗ trợ" data-planner-map-surface="true"
            >
              {rightPaneTab !== 'map' && (
                <div className="planner-pane-heading no-print shrink-0 flex items-center justify-between gap-2 px-3 pt-3 pb-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRightPaneTab('map');
                      setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                    }}
                    className="min-h-9 inline-flex items-center gap-1.5 rounded-full bg-white border border-black/[0.06] px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-neutral-50 transition cursor-pointer shadow-2xs whitespace-nowrap"
                  >
                    <ChevronLeft size={13} aria-hidden="true" />
                    <span>Quay lại bản đồ</span>
                  </button>
                  <span className="text-xs font-semibold text-[#6E6E73] whitespace-nowrap">
                    {rightPaneTab === 'transport' ? 'Di chuyển' : 'Trợ lý AI'}
                  </span>
                </div>
              )}

              <div className="min-h-0 flex-1 flex flex-col overflow-hidden">
                {/* Giữ nguyên instance Map khi mở Trợ lý AI / Phương tiện để không mất marker, tuyến và số liệu khi quay lại */}
                <div className={rightPaneTab === 'map' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
                  <ItineraryMapPanel
                    embeddedInRightColumn
                    isVisible={rightPaneTab === 'map'}
                    tripId={trip.id}
                    mapPurpose="itinerary"
                    isDetailOpen={Boolean(selectedDetailPoiId)}
                    detailPanel={detailPanel}
                    isMapExpanded={isMapExpanded}
                    onToggleExpand={() => {
                      setIsMapExpanded((prev) => !prev);
                      setTimeout(() => {
                        window.dispatchEvent(new Event('resize'));
                      }, 200);
                    }}
                    mapDayFilter={mapDayFilter}
                    onChangeMapDayFilter={handleSelectOutlineDay}
                    days={plan.days}
                    pois={mapPois}
                    selectedMapPoiId={selectedMapPoiId}
                    hoveredStopId={hoveredStopId}
                    onSelectPoi={(id) => {
                      setSelectedMapPoiId(id);
                      if (id) {
                        recordViewedTripPoi(id);
                        if (typeof window !== 'undefined') {
                          window.requestAnimationFrame(() => {
                            document.getElementById(`planner-stop-${id}`)?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'center',
                            });
                          });
                        }
                      }
                    }}
                    transportMode={transportMode}
                    resolvedDayMetrics={
                      typeof mapDayFilter === 'number' && tripRouteSummary.perDay[mapDayFilter]
                        ? {
                            dayNumber: mapDayFilter,
                            distanceKm: tripRouteSummary.perDay[mapDayFilter].totalRoadKm,
                            durationSec: tripRouteSummary.perDay[mapDayFilter].totalDurationSec,
                            co2Grams: tripRouteSummary.perDay[mapDayFilter].co2Grams,
                            isEstimated: tripRouteSummary.perDay[mapDayFilter].isEstimated,
                            hasUnavailableLegEmissions: tripRouteSummary.perDay[mapDayFilter].hasUnavailableLegEmissions,
                          }
                        : undefined
                    }
                    onDayRouteMetrics={handleDayRouteMetrics}
                    onHoverPoi={(id) => setHoveredStopId(id)}
                    savedIds={savedIds}
                    pendingIds={pendingIds}
                    onToggleFavorite={(_id, p) => {
                      if (p) openCollectionPicker(p);
                    }}
                    tripIdeas={tripIdeas}
                    onToggleAddTrip={handleToggleIdeaInTrip}
                    routeCoordinates={routeCoordinates}
                    numberedOrderMap={numberedOrderMap}
                    poiColorMap={dayColorByPoiId}
                    routeDurationText={routeDurationText}
                    activePreviewStop={activePreviewStop}
                    onStepPreview={handleStepPreview}
                    onOpenPoiDetail={(poiId, trigger) => openPoiDetail(poiId, trigger)}
                    onDismissPreview={() => setSelectedMapPoiId(null)}
                  />
                </div>

                {rightPaneTab === 'transport' && (
                  <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 auto-hide-scrollbar space-y-3">
                    {hasPlannedStops ? (
                      <>
                        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold tabular-nums">
                            {tripRouteSummary.hasSavedLegOverrides ? 'Tổng lộ trình (đã gồm chặng đã lưu)' : 'Mô hình mặc định'}: ~{tripRouteSummary.totalRoadKm.toFixed(1)} km
                          </span>
                          <span className="font-semibold tabular-nums">
                            {tripRouteSummary.hasUnavailableLegEmissions
                              ? 'Ước tính (chưa gồm chặng thiếu CO₂)'
                              : tripRouteSummary.hasSavedLegOverrides
                                ? 'Phát thải toàn chuyến'
                                : 'Ước tính toàn chuyến'}: {formatCarbonAmount(tripRouteSummary.carbon.co2Grams)}
                          </span>
                        </div>
                        <TransportOptionsPanel
                          trip={trip}
                          itinerary={plan}
                          disabled={isLoading || isSaving}
                          onTripUpdate={onUpdateTrip}
                        />
                      </>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-6 text-center">
                        <p className="text-sm font-semibold text-neutral-900">Chưa có điểm dừng để tính phương tiện</p>
                        <p className="mt-1 text-xs leading-relaxed text-neutral-700">
                          Hãy thêm địa điểm vào lịch trình hoặc bấm “Gợi ý &amp; xếp lịch” ở cột giữa để xem phương tiện và phát thải từng chặng.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {rightPaneTab === 'ai' && renderCopilotPanel && (
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {renderCopilotPanel(latestPlan.current, () => {
                      setRightPaneTab('map');
                      setIsMapExpanded(false);
                    })}
                  </div>
                )}
              </div>
            </aside>
          ) : null
        )}
      </div>

      {/* ─── MODAL TÌM KIẾM & THÊM VÀO CHUYẾN ĐI (CHUẨN 1:1 TRIPOVERVIEWVIEW & MINDTRIP) ─── */}
      {tripMetadataError && (
        <div
          className="fixed bottom-5 left-1/2 z-[130] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-medium text-rose-800 shadow-xl"
          role="alert"
          aria-live="assertive"
        >
          {tripMetadataError}
        </div>
      )}

      {headerModal === 'where' && (
        <TripWhereModal
          whereTarget={whereDraft}
          onChangeWhereTarget={setWhereDraft}
          byCar={byCarDraft}
          onToggleByCar={() => setByCarDraft((current) => !current)}
          onClose={closeTripMetadataModal}
          onSave={handleSaveWhere}
        />
      )}

      {headerModal === 'when' && (
        <TripWhenModal
          whenTab={whenTabDraft}
          onChangeWhenTab={setWhenTabDraft}
          rangeStart={rangeStartDraft}
          rangeEnd={rangeEndDraft}
          onChangeRangeStart={setRangeStartDraft}
          onChangeRangeEnd={setRangeEndDraft}
          flexibleDays={flexibleDaysDraft}
          onChangeFlexibleDays={setFlexibleDaysDraft}
          selectedMonth={selectedMonthDraft}
          onChangeSelectedMonth={setSelectedMonthDraft}
          onClose={closeTripMetadataModal}
          onSave={handleSaveWhen}
        />
      )}

      {headerModal === 'who' && (
        <TripWhoModal
          adults={peopleDraft}
          childrenCount={childrenDraft}
          infants={infantsDraft}
          pets={petsDraft}
          onChangeAdults={setPeopleDraft}
          onChangeChildren={setChildrenDraft}
          onChangeInfants={setInfantsDraft}
          onChangePets={setPetsDraft}
          onClose={closeTripMetadataModal}
          onSave={handleSaveWho}
        />
      )}

      {headerModal === 'budget' && (
        <TripBudgetModal
          categoryBudgets={categoryBudgetDraft}
          onChangeCategoryBudgets={setCategoryBudgetDraft}
          totalBudget={totalBudgetDraft}
          onChangeTotalBudget={setTotalBudgetDraft}
          onClose={closeTripMetadataModal}
          onSave={handleSaveBudget}
        />
      )}

      {headerModal === 'preferences' && (
        <TripPreferencesModal
          selectedInterests={preferencesDraft}
          preferenceText={preferenceTextDraft}
          onToggleInterest={(interestId) => setPreferencesDraft((current) => current.includes(interestId)
            ? current.filter((item) => item !== interestId)
            : [...current, interestId])}
          onChangePreferenceText={setPreferenceTextDraft}
          onClose={closeTripMetadataModal}
          onSave={handleSavePreferences}
        />
      )}

      {showAddIdeasModal && (
        <ItineraryAddPlacesModal
          activeDayAddModal={activeDayAddModal}
          modalTab={modalTab}
          onChangeModalTab={setModalTab}
          ideaPoisCount={ideaPois.length}
          savedCount={savedCount}
          modalCity={modalCity}
          onChangeModalCity={setModalCity}
          modalSearch={modalSearch}
          onChangeModalSearch={setModalSearch}
          modalCategory={modalCategory}
          onChangeModalCategory={setModalCategory}
          filteredPois={modalFilteredPois}
          days={plan.days}
          tripIdeas={tripIdeas}
          customIdeaInput={customIdeaInput}
          onChangeCustomIdeaInput={setCustomIdeaInput}
          onClose={() => {
            setShowAddIdeasModal(false);
            setActiveDayAddModal(null);
          }}
          onSelectPoi={(poiId) => {
            setSelectedMapPoiId(poiId);
            setShowAddIdeasModal(false);
            setActiveDayAddModal(null);
          }}
          onViewPoi={recordViewedTripPoi}
          onSubmitSearch={recordTripSearch}
          onAddToDay={handleAddIdeaToDay}
          onToggleIdeaInTrip={handleToggleIdeaInTrip}
          onSubmitCustomIdea={handleAddCustomIdea}
          onResetFilters={() => {
            setModalCategory('for-you');
            setModalSearch('');
            setModalCity('all');
          }}
        />
      )}

      {dayEditor && (
        <TripDayEditorModal
          dayEditor={dayEditor}
          dayDate={plan.days.find((day) => day.day_number === dayEditor.dayNumber)?.date}
          value={dayEditorValue}
          onChangeValue={setDayEditorValue}
          onClose={() => setDayEditor(null)}
          onSave={saveDayEditor}
        />
      )}

      {explanationPoi && (
        <ExplanationModal
          key={explanationPoi.id}
          poiId={explanationPoi.id}
          poiName={explanationPoi.name}
          scoreBreakdown={explanationPoi.recommendationScoreBreakdown ?? undefined}
          selectedInterests={Array.from(new Set([
            ...(recommendationTrip.recommendationTripData?.preferences ?? recommendationTrip.preferences ?? []),
            ...(recommendationTrip.preferenceText?.trim() ? [recommendationTrip.preferenceText.trim()] : []),
          ]))}
          tripDestination={recommendationTrip.destination}
          estimatedCost={explanationPoi.recommendationEstimatedCost}
          isOpen
          onClose={() => setExplanationPoi(null)}
        />
      )}
      <EcoPackingChecklistModal
        trip={trip}
        isOpen={isChecklistModalOpen}
        onClose={() => setIsChecklistModalOpen(false)}
      />
    </div>
    </TransportContext.Provider>
  );
}
