import React, { lazy, Suspense, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import PlannerSwitch from './PlannerSwitch';
import { dayDisplayLabel, dayDisplayTitle, insertStopInDayFlexible } from './plannerDayUtils';
import { buildSuggestionPacks } from './suggestionPacks';
import { usePlannerIdeaDrag } from './usePlannerIdeaDrag';
import { type OptimizationPreview } from './OptimizationPreviewModal';
import InfoDisclosure from '@/components/ui/InfoDisclosure';
import PlannerModeNavigation from './PlannerModeNavigation';
import { AppModalShell } from '@/components/ui';
const OptimizationPreviewModal = lazy(() => import('./OptimizationPreviewModal'));
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { buildPlannerHref } from '@/components/explore/exploreNavigation';
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Clock,
  Plus,
  Search,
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
  Wand2,
  Share2,
  Download,
  Sparkles,
  Briefcase,
  SlidersHorizontal,
  Maximize2,
} from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import { rankPoisForYou } from '@/components/explore/exploreUtils';
import {
  fetchPoiRecommendations,
  type RecommendationRequest,
  type RecommendedPoiRecord,
} from '@/services/recommendations';
import {
  getTripIdeaIds,
  computeToggledTripPlaces,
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
const EcoPackingChecklistModal = lazy(() => import('@/components/planner/EcoPackingChecklistModal'));
import { downloadTripIcs } from '@/utils/tripExportAndChecklist';
import TripNotificationsButton from '@/components/planner/TripNotificationsButton';
import { evaluateCentralVietnamAdvisories } from '@/utils/centralVietnamAdvisories';
import {
  createItineraryHistory,
  pushItineraryHistory,
  redoItineraryHistory,
  suggestOpeningHoursQuickFix,
  undoItineraryHistory,
  type ItineraryHistoryState,
  type OpeningHoursQuickFix,
} from '@/utils/itineraryCoreUx';
import { extractTripMetadata } from '@/utils/accountTrips';
import {
  createEmptyItinerary,
  buildItineraryFromOutline,
  hydrateItineraryWithPois,
  matchPoiForStop,
  getTripItinerary,
  readCachedTripItinerary,
  saveTripItineraryWithStatus,
  type ItinerarySaveResult,
  cachePendingItinerary,
  clearConflictItineraryDraft,
  getConflictItineraryDraft,
  hasConflictItineraryDraft,
  hasPendingItinerarySync,
  hasItineraryAccountSession,
  sameItineraryContent,
  stopFromPoi,
  alignItineraryToTrip,
  reconcileDaysReduction,
  normalizeLegacyLunchBreaks,
  distanceKm,
  minutesFromTime,
  timeFromMinutes,
  findRestSlot,
  insertRestInOrder,
  getRoutePositionsForStops,
  calculateStopsPathKm,
  getRouteCoordinateCoverage,
  removePoiStopsFromItinerary,
  mergeAssistantStopsIntoIdeas,
  dailyVisitStopTarget,
  // Unified 1-pass route optimizer (replaces optimizeDayRouteOrder)
  optimizeDayRouteSinglePass,
  optimizeItineraryRouteOrder,
  orderSegmentNearestAnd2Opt,
  resolveSequentialVisitTimes,
  estimateCarbonFootprint,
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
  type RouteSegment,
  type RouteTransportMode,
  type TripItinerary,
  type ItineraryDay,
  type ItineraryStop,
} from '@/services/itineraryService';
import { matchesPoiSearch, scorePoiSearchMatch } from '@/services/poi';
import {
  getPoiImage,
  getPoiVisitDurationMinutes,
  displayDateVi,
} from './tripItineraryUtils';
import ItineraryCarbonBudgetPanel from './ItineraryCarbonBudgetPanel';
import TransportOptionsPanel, { TransportWorkspaceProvider } from './TransportOptionsPanel';
import TransportCarbonSummary from './TransportCarbonSummary';
import TransportSegmentRow from './TransportSegmentRow';
import ItineraryMapPanel from './ItineraryMapPanel';
import type { FocusedRouteLeg } from './ItineraryRouteMap';
import ItineraryAddPlacesModal from './ItineraryAddPlacesModal';
import TripDayEditorModal from './TripDayEditorModal';
import TripHeader from './TripHeader';
import { TripWhereModal, TripWhenModal, TripWhoModal } from './TripParameterModals';
import TripBudgetModal from './TripBudgetModal';
import TripPreferencesModal from './TripPreferencesModal';
import {
  buildUpdatedTripBudgetFields,
  normalizeCategoryBudgets,
  type CategoryBudgets,
} from './tripOverviewConstants';
import {
  calendarDaysInclusive,
  canonicalIsoDate,
  currentYearMonthValue,
  dateAt,
  dateKey,
  isValidIsoDate,
  tripWhenLabel,
  vietnamNow,
} from '@/utils/tripDates';
import PoiImage from '@/components/ui/PoiImage';
import PoiDetailSection from '@/components/poi/PoiDetailSection';
import { exportTripPdf } from '@/services/tripService';
import RecommendationPoiCard from './RecommendationPoiCard';
import TripCalendarView from './TripCalendarView';
import {
  addSubmittedTripSearch,
  addViewedTripPoi,
  hasTripRecommendationSignals,
  rankTripRelatedPois,
  readTripRecommendationSignals,
  saveTripRecommendationSignals,
  type TripRecommendationSignals,
} from './tripRelatedRecommendations';
import {
  type PlannerRecommendationPoi,
  hasUserEnteredBudget,
  normalizeRecommendationBudgetTier,
  withUpdatedRecommendationData,
  poiMatchesDestination,
} from './tripRecommendationHelpers';
export type { PlannerRecommendationPoi };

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
  activeTab?: 'ideas' | 'itinerary' | 'calendar';
  selectedDay?: number | 'all';
  onSelectDay?: (day: number | 'all') => void;
  onOpenCopilot?: (plan: TripItinerary) => void;
  renderCopilotPanel?: (currentPlan: TripItinerary, onClose: () => void) => React.ReactNode;
  externalCopilotPlan?: TripItinerary | null;
  onExternalCopilotPlanConsumed?: (plan: TripItinerary) => void;
  onPlanChange?: (plan: TripItinerary) => void;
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
  onPlanChange,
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
  const [plan, setPlan] = useState<TripItinerary>(() => {
    const cached = readCachedTripItinerary(trip.id);
    if (cached) return alignItineraryToTrip(cached, trip).itinerary;
    if (trip.itineraryOutline?.length && allPois.length > 0) {
      return alignItineraryToTrip(buildItineraryFromOutline(trip, allPois), trip).itinerary;
    }
    return createEmptyItinerary(trip);
  });
  const [isLoading, setIsLoading] = useState(() => !readCachedTripItinerary(trip.id) && !(trip.itineraryOutline?.length && allPois.length > 0));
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
  const [tripIdeas, setTripIdeas] = useState<string[]>(() => getTripIdeaIds(trip));
  // Keep the latest selection available to another click before React commits this render.
  const tripIdeasRef = useRef(tripIdeas);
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
  const setAssistantInsight = (message: string) => setSyncFeedback(message || null);
  const [smartScheduleUndoPlan, setSmartScheduleUndoPlan] = useState<TripItinerary | null>(null);
  const [historyState, setHistoryState] = useState<ItineraryHistoryState>(() => createItineraryHistory());
  const historyRef = useRef<ItineraryHistoryState>(historyState);

  const resetHistory = useCallback(() => {
    const empty = createItineraryHistory();
    historyRef.current = empty;
    setHistoryState(empty);
  }, []);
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
  const [isIdeasStripExpanded, setIsIdeasStripExpanded] = useState(true);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);

  // Đóng Drawer Tùy chỉnh bằng phím Escape
  useEffect(() => {
    if (!showAdvancedOptions) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.getElementById('optimization-preview-title')) {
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
  const [transportMode, setTransportMode] = useState<RouteTransportMode>(() => (trip.byCar ? 'driving' : 'motorcycle'));
  useEffect(() => {
    setTransportMode(trip.byCar ? 'driving' : 'motorcycle');
  }, [trip.id, trip.byCar]);
  const [optimizeFeedback, setOptimizeFeedback] = useState<string | null>(null);
  const [showGuestSyncPrompt, setShowGuestSyncPrompt] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  useEffect(() => {
    if (!syncFeedback) return;
    const timer = window.setTimeout(() => setSyncFeedback(null), 4500);
    return () => window.clearTimeout(timer);
  }, [syncFeedback]);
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
  const [hideRightPaneInCalendar, setHideRightPaneInCalendar] = useState(true);
  const [rightPaneTab, setRightPaneTab] = useState<'map' | 'ideas' | 'transport' | 'ai'>('map');
  const [showSuggestionsModal, setShowSuggestionsModal] = useState(() => activeTab === 'ideas');
  const [selectedSuggestionPackId, setSelectedSuggestionPackId] = useState<string | null>(null);
  const isSuggestionsModalOpen = showSuggestionsModal || rightPaneTab === 'ideas';
  const closeSuggestionsModal = useCallback(() => {
    setShowSuggestionsModal(false);
    setSelectedSuggestionPackId(null);
    setRightPaneTab((current) => (current === 'ideas' ? 'map' : current));
  }, []);
  useEffect(() => {
    setSelectedSuggestionPackId(null);
    setSelectedDetailPoiId(null);
  }, [trip.id]);
  const [quickAddTargetDay, setQuickAddTargetDay] = useState<number>(1);
  useEffect(() => {
    if (activeTab === 'ideas') {
      setShowSuggestionsModal(true);
    }
  }, [activeTab]);
  const [showTripMenu, setShowTripMenu] = useState(false);
  const [showDayPickerMenu, setShowDayPickerMenu] = useState(false);
  const [dayRouteMetrics, setDayRouteMetrics] = useState<
    Record<number, { distanceKm: number; durationSec: number; stopsCount: number }>
  >({});
  const [dayRouteSegments, setDayRouteSegments] = useState<Record<number, RouteSegment[]>>({});
  const [focusedMapLeg, setFocusedMapLeg] = useState<FocusedRouteLeg | null>(null);

  useEffect(() => {
    setDayRouteMetrics({});
    setDayRouteSegments({});
    setFocusedMapLeg(null);
  }, [trip.id]);

  const handleDayRouteMetrics = useCallback(
    (dayNumber: number, metrics: { distanceKm: number; durationSec: number; stopsCount: number }) => {
      setDayRouteMetrics((prev) => {
        const current = prev[dayNumber];
        if (
          current &&
          current.distanceKm === metrics.distanceKm &&
          current.durationSec === metrics.durationSec &&
          current.stopsCount === metrics.stopsCount
        ) {
          return prev;
        }
        return { ...prev, [dayNumber]: metrics };
      });
    },
    []
  );

  const handleDayRouteSegments = useCallback((dayNumber: number, segments: RouteSegment[]) => {
    setDayRouteSegments((prev) => JSON.stringify(prev[dayNumber]) === JSON.stringify(segments) ? prev : ({ ...prev, [dayNumber]: segments }));
  }, []);
  const [showCustomSettings, setShowCustomSettings] = useState(false);
  const [headerModal, setHeaderModal] = useState<'where' | 'when' | 'who' | 'budget' | 'preferences' | null>(null);
  const [whereDraft, setWhereDraft] = useState(trip.destination);
  const [byCarDraft, setByCarDraft] = useState(() => Boolean(trip.byCar));
  const [whenTabDraft, setWhenTabDraft] = useState<'dates' | 'flex'>('flex');
  const [rangeStartDraft, setRangeStartDraft] = useState<Date | null>(null);
  const [rangeEndDraft, setRangeEndDraft] = useState<Date | null>(null);
  const [flexibleDaysDraft, setFlexibleDaysDraft] = useState(trip.daysCount || 4);
  const [selectedMonthDraft, setSelectedMonthDraft] = useState(
    trip.flexibleMonth || currentYearMonthValue(),
  );
  const [peopleDraft, setPeopleDraft] = useState(trip.peopleCount || 2);
  const [childrenDraft, setChildrenDraft] = useState(0);
  const [infantsDraft, setInfantsDraft] = useState(0);
  const [petsDraft, setPetsDraft] = useState(0);
  const [categoryBudgetDraft, setCategoryBudgetDraft] = useState<CategoryBudgets>(() =>
    normalizeCategoryBudgets(trip.categoryBudgets, trip.budgetTier),
  );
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
  latestTripRef.current = {
    ...recommendationTrip,
    ideas: tripIdeas,
    ...(pacingOverride ? { pacingLevel: pacingOverride } : {}),
  };
  const recommendationRequest = useMemo<RecommendationRequest>(() => {
    const preferenceText = recommendationTrip.preferenceText?.trim();
    const interests = Array.from(new Set([
      ...(recommendationTrip.preferences ?? []),
      ...(preferLocalAuthentic ? ['local'] : []),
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
    preferLocalAuthentic,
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

  // Bộ lọc xem ngày đồng bộ xuyên suốt 3 chế độ Planner (mặc định xem Tất cả ngày)
  const [mapDayFilter, setMapDayFilterState] = useState<number | 'all'>(() =>
    selectedDay !== undefined ? selectedDay : 'all'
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

  useEffect(() => {
    setQuickAddTargetDay((current) => {
      if (typeof mapDayFilter === 'number' && mapDayFilter >= 1 && mapDayFilter <= Math.max(1, plan.days.length)) {
        return mapDayFilter;
      }
      return Math.min(Math.max(1, current), Math.max(1, plan.days.length));
    });
  }, [mapDayFilter, plan.days.length]);

  // Ref cuộn cột chính: tự reset về top=0 khi đổi tab hoặc đổi ngày để không bị cắt thanh điều hướng
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const ideasScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollIdeasLeft, setCanScrollIdeasLeft] = useState(false);
  const [canScrollIdeasRight, setCanScrollIdeasRight] = useState(false);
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

  const isDaNang = useCallback((c?: string) => /da\s*nang|đà\s*nẵng/i.test(c || ''), []);
  const isHue = useCallback((c?: string) => /hue|huế/i.test(c || ''), []);
  const tripCityScope = useMemo<'all' | 'Đà Nẵng' | 'Huế'>(() => {
    const hasDn = isDaNang(trip.destination);
    const hasHue = isHue(trip.destination);
    if (hasDn && !hasHue) return 'Đà Nẵng';
    if (hasHue && !hasDn) return 'Huế';
    return 'all';
  }, [trip.destination, isDaNang, isHue]);

  // Modal Thêm địa điểm vào Ý tưởng / Ngày (Chuẩn 1:1 TripOverviewView & Mindtrip)
  const [showAddIdeasModal, setShowAddIdeasModal] = useState(false);
  const [modalTab, setModalTab] = useState<'search' | 'ideas' | 'saved' | 'custom'>('search');
  const [modalSearch, setModalSearch] = useState('');
  const [modalCity, setModalCity] = useState<'all' | 'Đà Nẵng' | 'Huế'>(() => tripCityScope);
  const [modalCategory, setModalCategory] = useState<string>('for-you');
  const [customIdeaInput, setCustomIdeaInput] = useState('');

  useEffect(() => {
    setModalCity(tripCityScope);
  }, [trip.id, tripCityScope]);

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
    const dates = tripWhenLabel({ ...trip, daysCount: plan.days.length });
    return `${trip.destination || 'Đà Nẵng & Huế'} • ${dates} (${plan.days.length} ngày)`;
  }, [trip, plan.days.length]);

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
  const tripRecommendationSignals = tripRecommendationSession.tripId === trip.id
    ? tripRecommendationSession.signals
    : { submittedSearches: [], viewedPoiIds: [] };
  const hasForYouSignals = hasTripRecommendationSignals(
    tripRecommendationSignals,
    ideaPois.length,
  );
  const forYouSignalSources = [
    ideaPois.length > 0 ? 'POI bạn đã thêm' : '',
    tripRecommendationSignals.viewedPoiIds.length > 0 ? 'POI bạn đã mở' : '',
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
    );
  }, [allPois, ideaPois, recommendationResults, trip.destination, tripRecommendationSignals]);
  const ideasMapPois = useMemo(() => {
    const byId = new Map<string, Poi>();
    [...ideaPois, ...recommendationResults, ...forYouPois.map((item) => item.poi)].forEach((poi) => {
      if (Number.isFinite(poi.lat) && Number.isFinite(poi.lng)) byId.set(poi.id, poi);
    });
    return Array.from(byId.values());
  }, [ideaPois, recommendationResults, forYouPois]);
  const hasPlannedStops = plan.days.some((day) => day.stops.some((stop) => stop.stop_type !== 'rest'));
  const autoOpenedIdeasTripRef = useRef<string | null>(null);
  useEffect(() => {
    if (isDrawerMode || isLoading) return;
    if (!hasPlannedStops && autoOpenedIdeasTripRef.current !== trip.id) {
      autoOpenedIdeasTripRef.current = trip.id;
      setRightPaneTab('map');
      if (activeTab === 'calendar') {
        onNavigateToTab?.('itinerary');
      }
    }
  }, [activeTab, hasPlannedStops, isDrawerMode, isLoading, onNavigateToTab, trip.id]);
  const recommendationCards = useMemo(() => {
    return uniqueTripRecommendationPois(recommendationResults);
  }, [recommendationResults]);
  const selectedTripPoiIds = useMemo(() => new Set([
    ...tripIdeas,
    ...ideaPois.map((poi) => poi.id),
  ]), [ideaPois, tripIdeas]);
  const isScheduleRecommendationsLoading = recommendationsLoading
    || (recommendations === undefined && (isFetchingRecommendations || (!hasAttemptedRecommendations && allPois.length > 0)));
  const scheduledPoiIds = useMemo(() => {
    const ids = new Set<string>();
    plan.days.forEach((day) => {
      day.stops.forEach((stop) => {
        if (stop.stop_type !== 'rest' && stop.poi_id) ids.add(stop.poi_id);
      });
    });
    return ids;
  }, [plan.days]);
  const suggestionPacks = useMemo(
    () => buildSuggestionPacks(recommendationCards, scheduledPoiIds, trip.preferences, trip.preferenceText),
    [recommendationCards, scheduledPoiIds, trip.preferences, trip.preferenceText]
  );
  const selectedSuggestionPack = useMemo(
    () => suggestionPacks.find((pack) => pack.id === selectedSuggestionPackId) ?? null,
    [suggestionPacks, selectedSuggestionPackId]
  );
  const matchesTripCityScope = useCallback(
    (city?: string) => {
      if (tripCityScope === 'Đà Nẵng') return isDaNang(city);
      if (tripCityScope === 'Huế') return isHue(city);
      return true;
    },
    [tripCityScope, isDaNang, isHue],
  );
  const unscheduledForYouPois = useMemo(
    () => forYouPois.filter(({ poi }) => !scheduledPoiIds.has(poi.id) && matchesTripCityScope(poi.city)),
    [forYouPois, scheduledPoiIds, matchesTripCityScope],
  );
  const unscheduledIdeaPois = useMemo(
    () => ideaPois.filter((poi) => !scheduledPoiIds.has(poi.id) && matchesTripCityScope(poi.city)),
    [ideaPois, scheduledPoiIds, matchesTripCityScope],
  );
  const pacingLevel = pacingOverride || pacingForTrip(trip);

  // ─── 4. Tự động lưu và tải từ Backend / LocalStorage ───
  const latestExitRef = useRef<() => void>(() => (onClose ?? onBack)());
  latestExitRef.current = () => (onClose ?? onBack)();
  const saveSnapshot = useCallback(async (snapshot: TripItinerary, version: number): Promise<ItinerarySaveResult | null> => {
    setIsSaving(true);
    try {
      const payload: TripItinerary = {
        ...snapshot,
        metadata: {
          ...(snapshot.metadata || {}),
          ...extractTripMetadata(latestTripRef.current),
        },
      };
      const result = await saveTripItineraryWithStatus(payload);
      if (result.syncStatus === 'synced') {
        syncedVersion.current = Math.max(syncedVersion.current, version);
        // Only our acknowledged write may advance queued edits off their old/create-only baseline.
        if (pendingSave.current) {
          pendingSave.current.itinerary = { ...pendingSave.current.itinerary, expected_updated_at: undefined };
          cachePendingItinerary(pendingSave.current.itinerary);
        }
        latestPlan.current = { ...latestPlan.current, expected_updated_at: undefined };
        setPlan((prev) => ({ ...prev, updated_at: result.itinerary.updated_at, expected_updated_at: undefined }));
      }
      if (version === saveVersion.current) {
        savedPlan.current = result.itinerary;
        setPlan((prev) => {
          const idsChanged =
            result.itinerary.days.length === prev.days.length &&
            result.itinerary.days.some((d, i) => d.day_id !== prev.days[i]?.day_id);
          const next = {
            ...prev,
            ...(idsChanged ? { days: result.itinerary.days } : {}),
            updated_at: result.itinerary.updated_at,
            expected_updated_at: result.syncStatus === 'synced' ? undefined : prev.expected_updated_at,
          };
          latestPlan.current = next;
          return next;
        });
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
          setErrorMessage('');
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
        const isDeleted = apiError.status === 410 || /đã được xóa/i.test(detailText);
        if (isDeleted) {
          hasUnsyncedDraft.current = false;
          localDraftAvailable.current = false;
          setHasUnsavedChanges(false);
          setErrorMessage('');
          setSaveErrorAction(null);
          latestExitRef.current();
          return null;
        }
        if (apiError.status === 409) {
          try {
            await getTripItinerary(snapshot.trip_id);
            clearConflictItineraryDraft(snapshot.trip_id);
            const payload: TripItinerary = {
              ...snapshot,
              expected_updated_at: undefined,
              metadata: {
                ...(snapshot.metadata || {}),
                ...extractTripMetadata(latestTripRef.current),
              },
            };
            const retried = await saveTripItineraryWithStatus(payload);
            if (retried.syncStatus === 'synced' && version === saveVersion.current) {
              syncedVersion.current = Math.max(syncedVersion.current, version);
              savedPlan.current = retried.itinerary;
              setPlan((prev) => {
                const next = {
                  ...prev,
                  updated_at: retried.itinerary.updated_at,
                  expected_updated_at: undefined,
                };
                latestPlan.current = next;
                return next;
              });
              hasUnsyncedDraft.current = false;
              localDraftAvailable.current = false;
              setSaveSyncStatus('synced');
              setHasUnsavedChanges(false);
              setErrorMessage('');
              setSaveErrorAction(null);
              return retried;
            }
          } catch {
            // Fall back silently to local draft; never show blocking conflict banner.
          }
          localDraftAvailable.current = true;
          hasUnsyncedDraft.current = true;
          setSaveSyncStatus('local');
          setHasUnsavedChanges(true);
          setErrorMessage('');
          setSaveErrorAction('retry');
          return null;
        }
        const isOverlap = apiError.status === 422 && /khung giờ bị trùng/i.test(detailText);
        const isScheduleValidation =
          apiError.status === 422 || /quá khứ|khung giờ bị trùng|ngày bắt đầu/i.test(detailText);
        hasUnsyncedDraft.current = true;
        setSaveSyncStatus('local');
        setHasUnsavedChanges(true);
        setErrorMessage(
          isOverlap
            ? detailText || 'Một số hoạt động đang bị trùng giờ. Hãy chỉnh giờ hoặc dùng chức năng tự sửa.'
            : isScheduleValidation
              ? detailText || 'Thời gian hoạt động không hợp lệ. Vui lòng chọn thời gian từ hiện tại trở đi.'
              : apiError.status === 401
                ? 'Phiên đăng nhập đã hết hạn. Bản nháp còn trên thiết bị; đăng nhập lại để đồng bộ.'
                : apiError.status === 403
                  ? 'Tài khoản hiện tại không có quyền sửa lịch này. Bản nháp còn trên thiết bị.'
                  : ''
        );
        setSaveErrorAction(isOverlap ? 'repair' : apiError.status === 401 ? 'login' : isScheduleValidation ? null : 'retry');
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

  const persistPlan = useCallback((rawNextPlan: TripItinerary, saveDuringSchedulePreview = false, skipHistory = false) => {
    const resolved = resolveSequentialVisitTimes(rawNextPlan, poiById);
    const nextPlan = resolved.plan;
    const previousSnapshot = latestPlan.current;
    if (!skipHistory && !(isSchedulePreviewRef.current && !saveDuringSchedulePreview)) {
      const nextHistory = pushItineraryHistory(historyRef.current, previousSnapshot, nextPlan);
      if (nextHistory !== historyRef.current) {
        historyRef.current = nextHistory;
        setHistoryState(nextHistory);
      }
    }

    latestPlan.current = nextPlan;
    setPlan(nextPlan);
    if (!skipHistory && resolved.adjustedCount > 0) {
      if (resolved.openingConflicts.length > 0) {
        const names = resolved.openingConflicts.slice(0, 2).map((c) => c.title).join(', ');
        setSyncFeedback(`Đã tự dời ${resolved.adjustedCount} điểm tránh trùng giờ. ${names} lệch giờ mở cửa — bấm "Dời sang..." trên thẻ để chỉnh.`);
      } else if (resolved.overflowUnscheduledCount > 0) {
        setSyncFeedback(`Ngày đã kín giờ đến tối; ${resolved.overflowUnscheduledCount} điểm thêm sau được giữ cuối ngày chưa gán giờ để tránh trùng lịch.`);
      } else {
        setSyncFeedback(`Đã tự sắp xếp lại ${resolved.adjustedCount} khung giờ để không bị trùng lịch.`);
      }
    }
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
  }, [flushPendingSave, poiById]);

  const handleUndoItinerary = useCallback(() => {
    if (isLoading || isSchedulePreviewRef.current) return;
    const undone = undoItineraryHistory(historyRef.current, latestPlan.current);
    if (!undone) return;
    historyRef.current = undone.nextState;
    setHistoryState(undone.nextState);
    persistPlan(undone.targetPlan, false, true);
    setAssistantInsight('Đã hoàn tác thao tác gần nhất.');
  }, [isLoading, persistPlan]);

  const handleRedoItinerary = useCallback(() => {
    if (isLoading || isSchedulePreviewRef.current) return;
    const redone = redoItineraryHistory(historyRef.current, latestPlan.current);
    if (!redone) return;
    historyRef.current = redone.nextState;
    setHistoryState(redone.nextState);
    persistPlan(redone.targetPlan, false, true);
    setAssistantInsight('Đã làm lại thao tác vừa hoàn tác.');
  }, [isLoading, persistPlan]);

  useEffect(() => {
    const handleHistoryShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        if (historyRef.current.past.length === 0) return;
        event.preventDefault();
        handleUndoItinerary();
      } else if ((key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey)) {
        if (historyRef.current.future.length === 0) return;
        event.preventDefault();
        handleRedoItinerary();
      }
    };
    window.addEventListener('keydown', handleHistoryShortcut);
    return () => window.removeEventListener('keydown', handleHistoryShortcut);
  }, [handleUndoItinerary, handleRedoItinerary]);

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
    const start = trip.dateMode === 'flex' ? null : canonicalIsoDate(trip.startDate);
    const startDate = start ? new Date(`${start}T12:00:00`) : null;
    const days = trip.daysCount || 4;
    setWhereDraft(trip.destination || 'Đà Nẵng & Huế');
    setByCarDraft(Boolean(trip.byCar ?? transportMode === 'driving'));
    setWhenTabDraft(startDate ? 'dates' : 'flex');
    setRangeStartDraft(startDate);
    setRangeEndDraft(start ? new Date(`${dateAt(start, days - 1)}T12:00:00`) : null);
    setFlexibleDaysDraft(days);
    setSelectedMonthDraft(trip.flexibleMonth || (start ? start.slice(0, 7) : currentYearMonthValue()));
    setPeopleDraft(trip.peopleCount || 2);
    setChildrenDraft(0);
    setInfantsDraft(0);
    setPetsDraft(0);
    setCategoryBudgetDraft(normalizeCategoryBudgets(trip.categoryBudgets, trip.budgetTier));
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
      if (nextTrip.startDate && !canonicalIsoDate(nextTrip.startDate)) {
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

    setIsSavingTripMetadata(false);
    setTripMetadataError('');
    const overrides = { ...(nextTrip.localMetadataOverrides ?? {}) };
    if (nextTrip.daysCount) overrides.daysCount = nextTrip.daysCount;
    if (nextTrip.startDate && !canonicalIsoDate(nextTrip.startDate)) {
      overrides.startDate = nextTrip.startDate;
    } else {
      delete overrides.startDate;
    }
    const syncedTitle =
      nextTrip.daysCount &&
      nextTrip.daysCount !== trip.daysCount &&
      typeof nextTrip.title === 'string' &&
      /\b\d+\s*ngày\b/i.test(nextTrip.title)
        ? nextTrip.title.replace(/\b\d+\s*ngày\b/i, `${nextTrip.daysCount} ngày`)
        : nextTrip.title;
    const updatedTrip = withUpdatedRecommendationData({
      ...nextTrip,
      title: syncedTitle,
      localMetadataOverrides: overrides,
    }, categories);
    let finalUpdatedTrip = updatedTrip;
    if (scheduleInputsChanged) {
      const aligned = alignItineraryToTrip(latestPlan.current, updatedTrip);
      if (aligned.warning && updatedTrip.daysCount && updatedTrip.daysCount < aligned.itinerary.days.length) {
        const reconciled = reconcileDaysReduction(aligned.itinerary, updatedTrip.daysCount, poiById);
        const reAligned = alignItineraryToTrip(reconciled.itinerary, updatedTrip);
        if (reconciled.overflowPoiIds.length > 0) {
          finalUpdatedTrip = {
            ...updatedTrip,
            ...computeToggledTripPlaces(updatedTrip, reconciled.overflowPoiIds, false),
          };
        }
        persistPlan(reAligned.itinerary, false, true);
        setSyncFeedback(
          `Đã rút xuống ${updatedTrip.daysCount} ngày: tự động dồn ${reconciled.movedCount} điểm về các ngày còn lại${
            reconciled.overflowPoiIds.length > 0 ? ` và giữ ${reconciled.overflowPoiIds.length} điểm ở Ý tưởng` : ''
          }.`
        );
      } else if (aligned.changed) {
        persistPlan(aligned.itinerary, false, true);
        if (
          updatedTrip.daysCount &&
          trip.daysCount &&
          updatedTrip.daysCount > trip.daysCount &&
          latestPlan.current.days.some((d) => d.stops.filter((s) => s.stop_type !== 'rest').length >= 4)
        ) {
          setSyncFeedback(`Đã mở rộng thành ${updatedTrip.daysCount} ngày. Bạn có thể kéo thả hoặc bấm "Gợi ý" để san bớt điểm sang ngày mới.`);
        }
      }
    }
    if (onUpdateTrip) {
      onUpdateTrip(finalUpdatedTrip);
    } else if (onPersistTripMetadata) {
      void onPersistTripMetadata(finalUpdatedTrip, { itineraryAlreadySaved: false }).catch((cause) => {
        const error = cause as { status?: number; detail?: string; message?: string };
        if (error.status === 404 || error.status === 410) return;
        console.warn('Đồng bộ thông tin chuyến đi ở nền chưa hoàn tất:', cause);
      });
    }
    setHeaderModal(null);
  };

  const handleSaveWhere = () => {
    const destination = whereDraft.trim() || trip.destination;
    const generatedTitle = !trip.title?.trim() || /^Chuyến đi\b/i.test(trip.title.trim());
    setTransportMode(byCarDraft ? 'driving' : 'motorcycle');
    void commitTripMetadata({
      ...trip,
      destination,
      byCar: byCarDraft,
      title: generatedTitle ? `Chuyến đi ${destination}` : trip.title,
    });
  };

  const handleSaveWhen = () => {
    setTripMetadataError('');
    if (whenTabDraft === 'dates') {
      if (!rangeStartDraft) {
        setTripMetadataError('Vui lòng chọn ngày khởi hành.');
        return;
      }
      const effectiveEnd = rangeEndDraft ?? rangeStartDraft;
      const days = calendarDaysInclusive(rangeStartDraft, effectiveEnd);
      if (days < 1) {
        setTripMetadataError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
        return;
      }
      if (days > 31) {
        setTripMetadataError('Chuyến đi hỗ trợ tối đa 31 ngày.');
        return;
      }
      const startDate = dateKey(rangeStartDraft);
      if (!isValidIsoDate(startDate)) {
        setTripMetadataError('Ngày bắt đầu không hợp lệ.');
        return;
      }
      const updatedTrip = withUpdatedRecommendationData({
        ...trip,
        startDate,
        dateMode: 'dates',
        daysCount: days,
        flexibleDays: days,
        hasExplicitWhen: true,
        localMetadataOverrides: { ...(trip.localMetadataOverrides ?? {}), daysCount: days },
      });
      void commitTripMetadata(updatedTrip);
      return;
    }

    if (!Number.isInteger(flexibleDaysDraft) || flexibleDaysDraft < 1 || flexibleDaysDraft > 31) {
      setTripMetadataError('Số ngày linh hoạt phải từ 1 đến 31.');
      return;
    }
    const updatedTrip = withUpdatedRecommendationData({
      ...trip,
      startDate: undefined,
      dateMode: 'flex',
      daysCount: flexibleDaysDraft,
      flexibleDays: flexibleDaysDraft,
      flexibleMonth: selectedMonthDraft,
      hasExplicitWhen: true,
      localMetadataOverrides: { ...(trip.localMetadataOverrides ?? {}), daysCount: flexibleDaysDraft },
    });
    void commitTripMetadata(updatedTrip);
  };

  const handleSaveWho = () => {
    const peopleCount = Math.max(1, peopleDraft + childrenDraft + infantsDraft + petsDraft);
    void commitTripMetadata(withUpdatedRecommendationData({ ...trip, peopleCount, hasExplicitWho: true }));
  };

  const handleSaveBudget = () => {
    const budgetFields = buildUpdatedTripBudgetFields(trip, categoryBudgetDraft, totalBudgetDraft);
    void commitTripMetadata(withUpdatedRecommendationData({
      ...trip,
      ...budgetFields,
    }, budgetFields.categoryBudgets), budgetFields.categoryBudgets);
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
      setErrorMessage('');
      const cached = readCachedTripItinerary(trip.id);
      let alignedCached: ReturnType<typeof alignItineraryToTrip> | null = null;
      const versionBeforeRevalidate = saveVersion.current;
      if (cached) {
        const normalizedCached = normalizeLegacyLunchBreaks(cached);
        alignedCached = alignItineraryToTrip(normalizedCached.itinerary, currentTrip.current);
        savedPlan.current = alignedCached.itinerary;
        latestPlan.current = alignedCached.itinerary;
        setPlan(alignedCached.itinerary);
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }
      try {
        const saved = await getTripItinerary(trip.id);
        if (isCancelled) return;
        const normalized = normalizeLegacyLunchBreaks(saved);
        const aligned = alignItineraryToTrip(normalized.itinerary, currentTrip.current);
        if (!alignedCached || (saveVersion.current === versionBeforeRevalidate && !sameItineraryContent(alignedCached.itinerary, aligned.itinerary))) {
          savedPlan.current = aligned.itinerary;
          latestPlan.current = aligned.itinerary;
          setPlan(aligned.itinerary);
          resetHistory();
        }
        const hasPendingDraft = hasPendingItinerarySync(trip.id);
        hasUnsyncedDraft.current = hasPendingDraft;
        localDraftAvailable.current = hasPendingDraft;
        setSaveSyncStatus(hasPendingDraft ? 'local' : 'synced');
        setHasUnsavedChanges(hasPendingDraft);
        if (hasPendingDraft) {
          if (hasItineraryAccountSession()) {
            persistPlan(aligned.itinerary, false, true);
            setSaveErrorAction(null);
          } else {
            setSaveErrorAction('login');
          }
        } else if (hasConflictItineraryDraft(trip.id)) {
          clearConflictItineraryDraft(trip.id);
        }
      } catch (err) {
        if (isCancelled) return;
        const apiErr = err as { status?: number; message?: string };
        if (apiErr?.status === 410 || /đã được xóa/i.test(apiErr?.message || '')) {
          hasUnsyncedDraft.current = false;
          localDraftAvailable.current = false;
          setHasUnsavedChanges(false);
          setErrorMessage('');
          setSaveErrorAction(null);
          latestExitRef.current();
          return;
        }
        if (alignedCached) return;
        const fresh = buildItineraryFromOutline(currentTrip.current, latestAllPois.current);
        const aligned = alignItineraryToTrip(fresh, currentTrip.current);
        savedPlan.current = aligned.itinerary;
        latestPlan.current = aligned.itinerary;
        setPlan(aligned.itinerary);
        resetHistory();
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
  }, [trip.id, flushPendingSave, persistPlan, resetHistory]);

  useEffect(() => {
    const incomingIdeas = getTripIdeaIds(trip);
    tripIdeasRef.current = incomingIdeas;
    setTripIdeas((current) => {
      const hasSameIdeas = current.length === incomingIdeas.length
        && current.every((idea, index) => idea === incomingIdeas[index]);
      return hasSameIdeas ? current : incomingIdeas;
    });
  }, [trip.id, trip.ideas, trip.savedPlaces]);

  useEffect(() => {
    if (isLoading || isSchedulePreviewRef.current) return;
    const current = latestPlan.current;
    if (current.trip_id !== trip.id) return;
    const aligned = alignItineraryToTrip(current, trip);
    if (aligned.changed && aligned.itinerary.days.length !== current.days.length) {
      latestPlan.current = aligned.itinerary;
      setPlan(aligned.itinerary);
    }
  }, [isLoading, trip]);

  useEffect(() => {
    if (!externalCopilotPlan || externalCopilotPlan.trip_id !== trip.id) return;
    persistPlan(externalCopilotPlan);
    onExternalCopilotPlanConsumed?.(externalCopilotPlan);
  }, [externalCopilotPlan, onExternalCopilotPlanConsumed, persistPlan, trip.id]);

  useEffect(() => {
    if (!isLoading && plan.trip_id === trip.id) {
      onPlanChange?.(plan);
    }
  }, [isLoading, onPlanChange, plan, trip.id]);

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
          console.warn('TripItineraryView: PB09 recommendation request failed, using local catalogue fallback.', error);
          const fallbackPois = rankPoisForYou(
            allPois.filter((poi) => poiMatchesDestination(poi, recommendationRequest.destination || trip.destination || '')),
            allPois,
            selectedTripPoiIds,
          ).slice(0, 18);
          if (fallbackPois.length > 0) {
            setRecommendationFetchError(false);
            setFetchedRecommendationPage({ contextKey, pois: fallbackPois });
            setRecommendationPageInfo({
              contextKey,
              total: fallbackPois.length,
              hasMore: false,
              nextOffset: null,
              snapshotId: 'local-fallback',
            });
          } else {
            setRecommendationFetchError(true);
            setFetchedRecommendationPage({ contextKey, pois: [] });
          }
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
    setDismissedRecommendationIds((current) => current.filter((id) => id !== poi.id));
    let nextDays: ItineraryDay[];
    try {
      nextDays = plan.days.map(day => day.day_number === dayNumber
        ? insertStopInDayFlexible(day, { ...stopFromPoi(poi, 'manual'), duration_minutes: getPoiVisitDurationMinutes(poi) }, targetIndex ?? day.stops.length, vietnamNow())
        : day);
    } catch (cause) {
      setSyncFeedback(cause instanceof Error ? cause.message : 'Chưa chèn được địa điểm.');
      return;
    }

    // Đảm bảo poi cũng có mặt trong kho Ideas
    if (!tripIdeas.includes(poi.id)) {
      handleToggleIdeaInTrip(poi.id, 'add');
    }

    const nextPlan = { ...plan, days: nextDays };
    persistPlan(nextPlan);
  };

  const { draggedIdeaId, dropTarget, dragPoint, startDrag, stopClickAfterDrag } = usePlannerIdeaDrag({
    disabled: isLoading,
    getScrollContainer: () => mainScrollRef.current,
    onDrop: (poiId, target) => {
      if (poiId.startsWith('stop:')) {
        const id = poiId.slice(5);
        const source = plan.days.find(day => day.stops.some(stop => stop.stop_id === id));
        const stop = source?.stops.find(item => item.stop_id === id);
        if (!source || !stop) return;
        const index = source.stops.findIndex(item => item.stop_id === id);
        const at = target.insertIndex - (source.day_number === target.dayNumber && index < target.insertIndex ? 1 : 0);
        if (source.day_number === target.dayNumber && at === index) return;
        try {
          const days = plan.days.map(day => {
            const trimmed = { ...day, stops: day.stops.filter(item => item.stop_id !== id).map((item, sequence) => ({ ...item, sequence })) };
            return day.day_number === target.dayNumber ? insertStopInDayFlexible(trimmed, { ...stop, source: 'manual' }, at, vietnamNow()) : trimmed;
          });
          persistPlan({ ...plan, days });
        } catch (cause) { setSyncFeedback(cause instanceof Error ? cause.message : 'Chưa di chuyển được điểm.'); }
        return;
      }
      const poi = poiById.get(poiId);
      if (!poi) return;
      setCollapsedDays(current => { const next = new Set(current); next.delete(target.dayNumber); return next; });
      handleAddIdeaToDay(target.dayNumber, poi, target.insertIndex);
    },
    onOpenDayPicker: () => setShowDayPickerMenu(true),
    onSelectDay: day => { handleSelectOutlineDay(day); setShowDayPickerMenu(false); },
  });

  // Di chuyển điểm dừng giữa các ngày
  const handleMoveStopBetweenDays = (
    stopId: string,
    fromDayNumber: number,
    toDayNumber: number,
    explicitSlot?: { startTime?: string; endTime?: string; durationMinutes?: number }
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
    const dur = explicitSlot?.durationMinutes || movingStop.duration_minutes || 90;
    const targetExistingStops = targetDay?.stops || [];
    const prevStop = targetExistingStops.length > 0 ? targetExistingStops[targetExistingStops.length - 1] : null;

    if (explicitSlot?.startTime && explicitSlot?.endTime) {
      movingStop.start_time = explicitSlot.startTime;
      movingStop.end_time = explicitSlot.endTime;
      movingStop.duration_minutes = dur;
    } else {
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
    }

    const nextDays = cleanedDays.map((day) => {
      if (day.day_number !== toDayNumber) return day;
      const stops = [...day.stops, movingStop!];
      return { ...day, stops: stops.map((s, idx) => ({ ...s, sequence: idx })) };
    });

    persistPlan({ ...plan, days: nextDays });
    setActiveMenuStopId(null);
  };

  const handleApplyOpeningHoursQuickFix = (dayNumber: number, stopId: string, fix: OpeningHoursQuickFix) => {
    if (fix.kind === 'change_time') {
      const nextDays = plan.days.map((day) => {
        if (day.day_number !== dayNumber) return day;
        return {
          ...day,
          stops: day.stops.map((s) =>
            s.stop_id === stopId
              ? {
                  ...s,
                  source: s.source === 'assistant' ? 'manual' : s.source,
                  start_time: fix.startTime,
                  end_time: fix.endTime,
                  duration_minutes: fix.durationMinutes,
                }
              : s
          ),
        };
      });
      persistPlan({ ...plan, days: nextDays });
      setAssistantInsight(`Đã đổi khung giờ sang ${fix.startTime}–${fix.endTime} theo giờ mở cửa.`);
      return;
    }

    handleMoveStopBetweenDays(stopId, dayNumber, fix.targetDayNumber, {
      startTime: fix.startTime,
      endTime: fix.endTime,
      durationMinutes: fix.durationMinutes,
    });
    setAssistantInsight(
      fix.startTime
        ? `Đã chuyển điểm dừng sang Ngày ${fix.targetDayNumber} (${fix.startTime}–${fix.endTime}).`
        : `Đã chuyển điểm dừng sang Ngày ${fix.targetDayNumber}.`
    );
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
    if (!/^\d{2}:\d{2}$/.test(editStartTime) || !/^\d{2}:\d{2}$/.test(editEndTime)
      || minutesFromTime(editEndTime) - minutesFromTime(editStartTime) < 15) {
      setAssistantInsight('Chọn giờ kết thúc sau giờ bắt đầu ít nhất 15 phút. Lịch chưa thay đổi.');
      return;
    }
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
        stop_id:
          globalThis.crypto?.randomUUID?.() ||
          `rest-${dayNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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

  // San bớt 1 điểm cuối ngày bị quá tải sang ngày ít điểm nhất để giữ nhịp thoải mái
  const handleRebalanceOverloadedDay = (dayNumber: number) => {
    const sourceDay = plan.days.find((d) => d.day_number === dayNumber);
    if (!sourceDay) return;
    const sourcePlaces = sourceDay.stops.filter((s) => s.stop_type !== 'rest');
    if (sourcePlaces.length < 3) return;
    const targetDay = [...plan.days]
      .filter((d) => d.day_number !== dayNumber)
      .sort((a, b) => a.stops.filter((s) => s.stop_type !== 'rest').length - b.stops.filter((s) => s.stop_type !== 'rest').length)[0];
    if (!targetDay) return;
    const movedStop = sourcePlaces[sourcePlaces.length - 1];
    const nextDays = plan.days.map((d) => {
      if (d.day_number === dayNumber) {
        return {
          ...d,
          stops: d.stops.filter((s) => s.stop_id !== movedStop.stop_id).map((s, idx) => ({ ...s, sequence: idx })),
        };
      }
      if (d.day_number === targetDay.day_number) {
        const nextStops = [...d.stops, { ...movedStop, start_time: null, end_time: null }];
        return { ...d, stops: nextStops.map((s, idx) => ({ ...s, sequence: idx })) };
      }
      return d;
    });
    persistPlan({ ...plan, days: nextDays });
    setSyncFeedback(`Đã chuyển "${movedStop.title}" sang Ngày ${targetDay.day_number} để giảm tải.`);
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

  // Thống kê tổng quãng đường, phát thải CO₂ và cảnh báo giờ mở cửa toàn chuyến
  const tripRouteSummary = useMemo(() => {
    let totalRoadKm = 0;
    let openingConflictCount = 0;
    let intercityConflictCount = 0;

    for (const day of plan.days) {
      const measuredDayKm = dayRouteMetrics[day.day_number]?.distanceKm;
      totalRoadKm += measuredDayKm !== undefined && measuredDayKm > 0
        ? measuredDayKm
        : calculateStopsPathKm(day.stops, poiById, true);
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

    const carbon = estimateCarbonFootprint(totalRoadKm * 1000, transportMode);
    const routeCoverage = getRouteCoordinateCoverage(plan.days, poiById);
    return {
      totalRoadKm: Math.round(totalRoadKm * 10) / 10,
      carbon,
      routeCoverage,
      hasMeasurableDistance: routeCoverage.measurableLegs > 0,
      openingConflictCount,
      intercityConflictCount,
    };
  }, [plan.days, poiById, transportMode, dayRouteMetrics]);

  const [tradeoffMode, setTradeoffMode] = useState<OptimizationTradeoffMode>('fast');
  const [optimizationPreview, setOptimizationPreview] = useState<(OptimizationPreview & {
    basePlan: TripItinerary;
    mode: OptimizationTradeoffMode;
    feedback: string;
    pacing?: 'Relaxed' | 'Balanced' | 'Fast';
    scheduledIdeas?: string[];
    ideasOnlyMode?: boolean;
  }) | null>(null);
  const [lastOptimizeUndo, setLastOptimizeUndo] = useState<{
    days: ItineraryDay[];
    transportMode: RouteTransportMode;
    tradeoffMode: OptimizationTradeoffMode;
  } | null>(null);

  const researchMetrics = useMemo(
    () => computeItineraryResearchMetrics(plan.days, poiById, transportMode),
    [plan.days, poiById, transportMode]
  );

  const tripRouteOptimizationStatus = useMemo(() => {
    const coverage = getRouteCoordinateCoverage(plan.days, poiById);
    if (coverage.optimizableDays === 0) {
      const reason = coverage.coordinateStops < coverage.totalStops
        ? `Cần ít nhất 3 điểm có tọa độ trong cùng một ngày (${coverage.coordinateStops}/${coverage.totalStops} điểm có tọa độ).`
        : 'Cần ít nhất 3 điểm có tọa độ trong cùng một ngày để tối ưu.';
      return {
        canOptimize: false,
        disabledReason: reason,
        optimizedDays: plan.days,
        reorderedDaysCount: 0,
        totalBeforeKm: 0,
        totalAfterKm: 0,
      };
    }
    let reorderedDaysCount = 0;
    let totalBeforeKm = 0;
    let totalAfterKm = 0;
    const optimizedDays = plan.days.map((day) => {
      const res = optimizeDayRouteSinglePass(day, poiById, transportMode);
      totalBeforeKm += res.beforeKm;
      totalAfterKm += res.afterKm;
      if (res.reordered) reorderedDaysCount += 1;
      return res.day;
    });
    return {
      canOptimize: reorderedDaysCount > 0,
      disabledReason: reorderedDaysCount > 0 ? null : 'Tuyến đường hiện tại đã tối ưu.',
      optimizedDays,
      reorderedDaysCount,
      totalBeforeKm,
      totalAfterKm,
    };
  }, [plan.days, poiById, transportMode]);

  // Tối ưu cụm điểm giảm zig-zag cho toàn bộ các ngày trong 1 lần (có lưu snapshot Hoàn tác)
  const handleOptimizeAllDays = () => {
    if (!tripRouteOptimizationStatus.canOptimize) {
      const sequential = resolveSequentialVisitTimes(latestPlan.current, poiById);
      if (sequential.adjustedCount > 0 || sequential.reorderedCount > 0) {
        persistPlan(sequential.plan);
        return;
      }
      const noChangeMsg = tripRouteOptimizationStatus.disabledReason || 'Tuyến đường hiện tại đã tối ưu.';
      setOptimizeFeedback(noChangeMsg);
      setSyncFeedback(noChangeMsg);
      return;
    }
    setOptimizationPreview({
      title: 'Xem trước tuyến gọn hơn',
      description: 'Sắp xếp lại tối ưu nhất trong từng ngày, giữ các địa điểm và khoảng nghỉ.',
      before: plan.days,
      after: tripRouteOptimizationStatus.optimizedDays,
      basePlan: latestPlan.current,
      mode: tradeoffMode,
      feedback: `Đã sắp xếp ${tripRouteOptimizationStatus.reorderedDaysCount} ngày; quãng đường tham khảo ${tripRouteOptimizationStatus.totalBeforeKm.toFixed(1)} → ${tripRouteOptimizationStatus.totalAfterKm.toFixed(1)} km.`,
    });
  };

  // Tối ưu đa mục tiêu theo chế độ đánh đổi (Nhanh nhất / Tiết kiệm / Xanh & Ít đông) + Hoàn tác
  const handleApplyTradeoffOptimize = (mode: OptimizationTradeoffMode) => {
    const res = optimizeItineraryWithTradeoff(
      plan.days,
      allPois,
      mode,
      transportMode,
      trip.peopleCount || 2
    );
    setOptimizationPreview({ title: mode === 'fast' ? 'Phương án gọn tuyến' : mode === 'budget' ? 'Phương án giảm chi phí' : 'Phương án bản địa ít đông',
      description: mode === 'fast' ? 'Ưu tiên giảm đi vòng. Chưa sử dụng giao thông thời gian thực.' : mode === 'budget' ? 'Có thể thay điểm bằng địa điểm cùng loại có giá tham khảo thấp hơn.' : 'Có thể thay điểm đông bằng địa điểm bản địa dựa trên hồ sơ hiện có.',
      before: plan.days, after: res.days, basePlan: latestPlan.current, mode, feedback: res.summaryText });
  };

  const applyOptimizationPreview = (editedDays?: ItineraryDay[]) => {
    if (!optimizationPreview || !sameItineraryContent(latestPlan.current, optimizationPreview.basePlan)) return;
    const days = editedDays ?? optimizationPreview.after;
    const ideas = mergeAssistantStopsIntoIdeas(optimizationPreview.scheduledIdeas ?? tripIdeas, days.flatMap(day => day.stops));
    const feedback = JSON.stringify(days) === JSON.stringify(optimizationPreview.after)
      ? optimizationPreview.feedback : 'Đã áp dụng phương án cùng các điểm và giờ bạn vừa chỉnh trong bản xem trước.';
    persistPlan({ ...latestPlan.current, days });
    if (optimizationPreview.pacing) {
      const previousPlan = optimizationPreview.basePlan;
      setSmartScheduleUndoPlan(previousPlan);
      setTripIdeas(ideas);
      onUpdateTrip?.({ ...trip, pacingLevel: optimizationPreview.pacing, ideas });
      setAssistantInsight(feedback);
      setShowAdvancedOptions(false);
    } else {
      setLastOptimizeUndo({ days: plan.days, transportMode, tradeoffMode });
      setTradeoffMode(optimizationPreview.mode);
      setOptimizeFeedback(feedback);
      if (ideas.length !== tripIdeas.length) { setTripIdeas(ideas); onUpdateTrip?.({ ...trip, ideas }); }
    }
    setOptimizationPreview(null);
  };

  const handleUndoOptimize = () => {
    if (!lastOptimizeUndo) return;
    persistPlan({ ...plan, days: lastOptimizeUndo.days });
    setTransportMode(lastOptimizeUndo.transportMode);
    setTradeoffMode(lastOptimizeUndo.tradeoffMode);
    setLastOptimizeUndo(null);
    setOptimizeFeedback('Đã hoàn tác về phương án lịch trình và phương tiện trước đó.');
  };

  // Dời nhanh điểm trùng giờ cao điểm sang khung sáng sớm vắng khách (07:30) và tự xếp lại thứ tự giờ
  const handleShiftStopOffPeak = (dayNumber: number, stopId: string) => {
    const nextDays = plan.days.map((d) => {
      if (d.day_number !== dayNumber) return d;
      const updatedStops = d.stops.map((s) => {
        if (s.stop_id !== stopId) return s;
        const dur = Math.max(45, s.duration_minutes || 90);
        const endMins = 7 * 60 + 30 + dur;
        const hh = String(Math.floor(endMins / 60)).padStart(2, '0');
        const mm = String(endMins % 60).padStart(2, '0');
        const offPeakTag = 'Đã dời sớm 07:30 để tránh giờ cao điểm';
        const hasTag = s.comment?.includes('tránh giờ cao điểm');
        return {
          ...s,
          source: s.source === 'assistant' ? 'manual' : s.source,
          start_time: '07:30',
          end_time: `${hh}:${mm}`,
          comment: hasTag ? s.comment : (s.comment ? `${s.comment} · ${offPeakTag}` : offPeakTag),
        };
      });
      return { ...d, stops: updatedStops };
    });
    persistPlan({ ...plan, days: nextDays });
    setSyncFeedback('Đã dời điểm sang 07:30 sáng sớm và tự sắp lại thứ tự ngày.');
  };

  const activeDayRouteOptimization = useMemo(() => {
    if (typeof mapDayFilter !== 'number') return null;
    const targetDay = plan.days.find((d) => d.day_number === mapDayFilter);
    if (!targetDay) return null;
    const coverage = getRouteCoordinateCoverage([targetDay], poiById);
    if (coverage.optimizableDays === 0) return null;
    const res = optimizeDayRouteSinglePass(targetDay, poiById, transportMode);
    return res.reordered && res.savedKm >= 0.3
      ? { dayNumber: mapDayFilter, savedKm: res.savedKm }
      : null;
  }, [mapDayFilter, plan.days, poiById, transportMode]);

  // Tối ưu cụm điểm giảm zig-zag cho một ngày cụ thể trong 1 lần duy nhất
  const handleOptimizeSingleDay = (dayNumber: number) => {
    const targetDay = plan.days.find((d) => d.day_number === dayNumber);
    if (!targetDay) return;
    const coverage = getRouteCoordinateCoverage([targetDay], poiById);
    if (coverage.optimizableDays === 0) {
      const msg = coverage.coordinateStops < coverage.totalStops
        ? `Chưa thể tối ưu Ngày ${dayNumber}: cần ít nhất 3 điểm có tọa độ (${coverage.coordinateStops}/${coverage.totalStops} điểm có tọa độ).`
        : `Chưa thể tối ưu Ngày ${dayNumber}: cần ít nhất 3 điểm có tọa độ trong ngày.`;
      setOptimizeFeedback(msg);
      setSyncFeedback(msg);
      return;
    }
    const chosen = optimizeDayRouteSinglePass(targetDay, poiById, transportMode);
    if (chosen.reordered) {
      const nextDays = plan.days.map((d) => (d.day_number === dayNumber ? chosen.day : d));
      setOptimizationPreview({
        title: `Xem trước Ngày ${dayNumber}`,
        description: 'Chỉ sắp xếp lại ngày này theo tuyến ngắn nhất; giữ các địa điểm và khoảng nghỉ.',
        before: plan.days,
        after: nextDays,
        basePlan: latestPlan.current,
        mode: tradeoffMode,
        feedback: `Đã sắp xếp Ngày ${dayNumber}: quãng đường tham khảo ${chosen.beforeKm.toFixed(1)} → ${chosen.afterKm.toFixed(1)} km.`,
      });
    } else {
      const msg = `Ngày ${dayNumber} đã ở tuyến đường tối ưu nhất.`;
      setOptimizeFeedback(msg);
      setSyncFeedback(msg);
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
    const swaps = suggestIndoorAlternativesForDay(
      targetDay,
      allPois,
      usedPoiIds,
      trip.destination
    );
    if (swaps.length === 0) {
      setOptimizeFeedback(
        `Ngày ${dayNumber} chưa tìm thấy điểm trong nhà khác chưa có trong lịch trình.`
      );
      return;
    }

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
      message: `Đã đổi ${swaps.length} điểm ngoài trời sang không gian trong nhà cho Ngày ${dayNumber}.`,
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
    setDayEditorValue(field === 'title' ? day ? dayDisplayTitle(day) : '' : day?.note || '');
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
      const canonicalStart = trip.dateMode === 'flex' ? undefined : (canonicalIsoDate(startDate) || canonicalIsoDate(trip.startDate) || undefined);
      onUpdateTrip({
        ...trip,
        daysCount: normalizedDays.length,
        ...(canonicalStart ? { startDate: canonicalStart, dateMode: 'dates' as const } : { startDate: undefined, flexibleDays: normalizedDays.length }),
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
      const canonicalStart = trip.dateMode === 'flex' ? undefined : (canonicalIsoDate(trip.startDate) || undefined);
      onUpdateTrip({
        ...trip,
        daysCount: nextDays.length,
        ...(canonicalStart ? { startDate: canonicalStart, dateMode: 'dates' as const } : { startDate: undefined, flexibleDays: nextDays.length }),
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
      const canonicalStart = trip.dateMode === 'flex' ? undefined : (canonicalIsoDate(startDate) || canonicalIsoDate(trip.startDate) || undefined);
      onUpdateTrip({
        ...trip,
        daysCount: nextDays.length,
        ...(canonicalStart ? { startDate: canonicalStart, dateMode: 'dates' as const } : { startDate: undefined, flexibleDays: nextDays.length }),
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

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
    const previousStopIds = new Set(plan.days.flatMap((day) => day.stops.map((stop) => stop.stop_id)));
    const result = optimizeDays(
      baseDays,
      selection.selected,
      capacity,
      trip.itineraryOutline || [],
      dailyVisitStopTarget(requestedPacing),
      trip.destination,
    );

    const placedCount = result.days.reduce((total, day) => total + day.stops.filter((stop) => stop.stop_type !== 'rest').length, 0);
    const restCount = result.days.reduce((total, day) => total + day.stops.filter((stop) => stop.stop_type === 'rest').length, 0);
    const addedRecommendationIds = new Set(selection.added.map((poi) => poi.id));
    const newVisitStops = result.days
      .flatMap((day) => day.stops)
      .filter((stop) => stop.stop_type !== 'rest' && !previousStopIds.has(stop.stop_id));
    const nextIdeas = mergeAssistantStopsIntoIdeas(
      tripIdeas,
      result.days.flatMap((day) => day.stops),
    );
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
    const pacingText = requestedPacing === 'Relaxed' ? 'Thong thả' : requestedPacing === 'Fast' ? 'Dày đặc' : 'Cân bằng';
    const limitingReasons = [
      selection.limits.target > 0 ? `Đã đạt mục tiêu khoảng ${selection.targetStops} địa điểm cho ${plan.days.length} ngày ở nhịp ${pacingText}.` : '',
      selection.limits.budget > 0 ? `${selection.limits.budget} gợi ý vượt ngân sách hoạt động còn lại.` : '',
      selection.limits.time > 0 ? `${selection.limits.time} gợi ý vượt thời lượng tham quan còn lại theo nhịp ${pacingText}.` : '',
      selection.limits.destination > 0 ? `${selection.limits.destination} gợi ý nằm ngoài điểm đến của chuyến đi.` : '',
      selection.limits.category > 0 ? `${selection.limits.category} gợi ý bị lược bớt để giữ lịch đa dạng.` : '',
    ].filter(Boolean).join(' ');
    const newSelectionSummary = [
      placedIdeaCount ? `${placedIdeaCount} ý tưởng của bạn` : '',
      placedRecommendationCount ? `${placedRecommendationCount} gợi ý mới` : '',
    ].filter(Boolean).join(' và ');
    const pickedMessage = newSelectionSummary
      ? ` Lần này đã thêm ${newSelectionSummary} vào lịch.${costMessage}`
      : selection.selected.length
        ? ` Không có điểm mới phù hợp để thêm; ${selection.selected.length} địa điểm trong Ý tưởng đã được giữ nguyên.${costMessage}`
      : ' Không có địa điểm mới để thêm; GreenTrip giữ các hoạt động hiện tại.';
    const paceMessage = `Nhịp ${pacingText} đặt mục tiêu khoảng ${requestedPacing === 'Relaxed' ? 2 : requestedPacing === 'Fast' ? 5 : 3} điểm/ngày và tối đa ${(capacity / 60).toLocaleString('vi-VN')} giờ tham quan; lịch vẫn giới hạn 1 quán cà phê/ngày.`;
    setOptimizationPreview({
      title: `Xem trước lịch ${pacingText.toLocaleLowerCase('vi-VN')}`,
      description: 'Ưu tiên xếp Ý tưởng chưa có trong lịch, rồi bổ sung gợi ý phù hợp nếu còn chỗ. Giữ điểm đã có và giờ tự chỉnh; có thể chuyển điểm sang ngày cùng thành phố.',
      reviewNotes: `${newVisitStops.length ? `Dự kiến thêm ${newVisitStops.length} điểm: ${newSelectionSummary || 'từ các lựa chọn phù hợp'}.` : 'Không có điểm mới để thêm trong phương án này; chỉ điều chỉnh cách phân bổ lịch hiện có.'}${result.unassignedCount ? ` Còn ${result.unassignedCount} điểm chưa xếp do giới hạn số điểm, thời lượng hoặc số quán cà phê mỗi ngày.` : ''}${limitingReasons ? ` ${limitingReasons}` : ''}`,
      before: plan.days, after: result.days, basePlan: plan, mode: tradeoffMode,
      pacing: requestedPacing, scheduledIdeas: nextIdeas,
      feedback: `Đã xếp ${placedCount} địa điểm${restCount ? ` và giữ ${restCount} khoảng nghỉ` : ''}.${pickedMessage} GreenTrip ưu tiên khung giờ phù hợp, gom các điểm gần nhau và giữ giờ bạn đã tự đặt. ${paceMessage}${result.unassignedCount ? ` Còn ${result.unassignedCount} địa điểm chưa xếp do giới hạn số điểm/ngày, giờ tham quan hoặc số quán cà phê.` : ''}${limitingReasons ? ` ${limitingReasons}` : ''} Khoảng cách gần nhau là đường chim bay; thời gian di chuyển thực tế có thể lâu hơn.`,
    });
  };

  const openIdeasScheduler = (requestedPacing: 'Relaxed' | 'Balanced' | 'Fast' = pacingLevel) => {
    if (isLoading) return;
    setPacingOverride(requestedPacing);
    const targetPerDay = requestedPacing === 'Relaxed' ? 2 : requestedPacing === 'Fast' ? 5 : 3;
    const alignedPlan = alignItineraryToTrip(latestPlan.current, trip).itinerary;
    const baseDays = alignedPlan.days.map((day) => ({
      ...day,
      stops: day.stops.map((stop) => ({ ...stop })),
    }));
    const dismissed = new Set(dismissedRecommendationIds);
    const availableIdeas = excludeDismissedPois(ideaPois, dismissed);
    const existingPoiIds = new Set(
      baseDays.flatMap((day) => day.stops.map((stop) => stop.poi_id).filter((id): id is string => Boolean(id)))
    );
    const unscheduledPool = availableIdeas.filter((poi) => !existingPoiIds.has(poi.id));

    const scheduleStopsWithTimes = (day: ItineraryDay, addedPois: Poi[]): ItineraryDay => {
      if (addedPois.length === 0) return day;
      const existingStops = day.stops.map((stop) => ({ ...stop }));
      const rests = existingStops.filter((stop) => stop.stop_type === 'rest');
      const restWindows = rests
        .filter((r) => r.start_time && r.end_time)
        .map((r) => ({ start: minutesFromTime(r.start_time!), end: minutesFromTime(r.end_time!) }))
        .sort((a, b) => a.start - b.start);

      const newStopsRaw = addedPois.map((poi) => stopFromPoi(poi, 'assistant'));
      const orderedNewStops = newStopsRaw.length >= 3
        ? orderSegmentNearestAnd2Opt(newStopsRaw, poiById, false)
        : newStopsRaw;

      const existingNonRest = existingStops.filter((stop) => stop.stop_type !== 'rest');
      const existingEnds = existingNonRest
        .map((stop) => (stop.end_time ? minutesFromTime(stop.end_time) : null))
        .filter((v): v is number => v !== null && Number.isFinite(v));
      let cursor = existingEnds.length > 0 ? Math.max(...existingEnds) + 15 : 8 * 60 + 30;

      const timedNewStops = orderedNewStops.map((stop, idx) => {
        if (idx > 0) cursor += 15;
        const dur = Math.max(30, Math.min(180, stop.duration_minutes || 90));
        for (const rw of restWindows) {
          if (cursor < rw.end && cursor + dur > rw.start) {
            cursor = rw.end + 10;
          }
        }
        const start = Math.min(cursor, 23 * 60 + 45 - dur);
        const end = Math.min(23 * 60 + 59, start + dur);
        cursor = end;
        return {
          ...stop,
          duration_minutes: dur,
          start_time: timeFromMinutes(Math.max(0, start)),
          end_time: timeFromMinutes(Math.max(15, end)),
        };
      });

      const merged = [...existingNonRest, ...timedNewStops];
      rests.forEach((rest) => insertRestInOrder(merged, rest));
      const sequenced = merged.map((stop, idx) => ({ ...stop, sequence: idx }));
      return { ...day, stops: sequenced };
    };

    let nextDays: ItineraryDay[];
    let overflowIdeas: Poi[];

    if (!hasPlannedStops) {
      const totalCapacity = targetPerDay * baseDays.length;
      const toPlace = unscheduledPool.slice(0, totalCapacity);
      overflowIdeas = unscheduledPool.slice(totalCapacity);

      // Group by city so Đà Nẵng and Huế stay on separate consecutive days when possible.
      const sortedByCity = [...toPlace].sort((a, b) => (a.city || '').localeCompare(b.city || '', 'vi'));
      const buckets: Poi[][] = baseDays.map(() => []);
      const baseCount = Math.floor(sortedByCity.length / Math.max(1, baseDays.length));
      const extraCount = sortedByCity.length % Math.max(1, baseDays.length);
      let offset = 0;
      for (let i = 0; i < baseDays.length; i += 1) {
        const take = Math.min(targetPerDay, baseCount + (i < extraCount ? 1 : 0));
        buckets[i] = sortedByCity.slice(offset, offset + take);
        offset += take;
      }
      nextDays = baseDays.map((day, idx) => scheduleStopsWithTimes(day, buckets[idx]));
    } else {
      const remaining = [...unscheduledPool];
      const dayBuckets: Poi[][] = baseDays.map(() => []);
      const dayCounts = baseDays.map((day) => day.stops.filter((stop) => stop.stop_type !== 'rest').length);
      const dayCities = baseDays.map(
        (day) => new Set(day.stops.map((stop) => (stop.city || '').toLowerCase()).filter(Boolean))
      );

      // Water-fill: always add the next idea to the least-loaded day below targetPerDay,
      // preferring same-city days when tied.
      while (remaining.length > 0) {
        let bestDayIdx = -1;
        let bestScore = Infinity;
        let bestPoiIdx = 0;

        for (let dIdx = 0; dIdx < baseDays.length; dIdx += 1) {
          if (dayCounts[dIdx] >= targetPerDay) continue;
          const cities = dayCities[dIdx];
          const sameCityPoiIdx = cities.size > 0
            ? remaining.findIndex((poi) => cities.has((poi.city || '').toLowerCase()))
            : -1;
          // Prefer least-loaded day first; small -0.4 bonus if a remaining idea matches the day's city.
          const score = dayCounts[dIdx] - (sameCityPoiIdx >= 0 ? 0.4 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestDayIdx = dIdx;
            bestPoiIdx = sameCityPoiIdx >= 0 ? sameCityPoiIdx : 0;
          }
        }

        if (bestDayIdx < 0) break;
        const [picked] = remaining.splice(bestPoiIdx, 1);
        dayBuckets[bestDayIdx].push(picked);
        dayCounts[bestDayIdx] += 1;
        if (picked.city) dayCities[bestDayIdx].add(picked.city.toLowerCase());
      }

      nextDays = baseDays.map((day, idx) => scheduleStopsWithTimes(day, dayBuckets[idx]));
      overflowIdeas = remaining;
    }

    const previousStopIds = new Set(plan.days.flatMap((day) => day.stops.map((stop) => stop.stop_id)));
    const newVisitStops = nextDays
      .flatMap((day) => day.stops)
      .filter((stop) => stop.stop_type !== 'rest' && !previousStopIds.has(stop.stop_id));
    const nextIdeas = mergeAssistantStopsIntoIdeas(
      tripIdeas,
      nextDays.flatMap((day) => day.stops),
    );
    const pacingText = requestedPacing === 'Relaxed' ? 'Thong thả' : requestedPacing === 'Fast' ? 'Dày đặc' : 'Cân bằng';
    setOptimizationPreview({
      title: hasPlannedStops ? 'Xếp thêm địa điểm từ Ý tưởng' : 'Xếp lịch từ Ý tưởng',
      description: hasPlannedStops
        ? `Giữ nguyên lịch hiện tại và tự động xếp thêm điểm từ Ý tưởng theo chế độ ${pacingText}.`
        : `Tự động xếp các địa điểm từ Ý tưởng theo chế độ ${pacingText}. Bạn có thể kéo thả để chỉnh sửa trước khi lưu.`,
      reviewNotes: newVisitStops.length > 0
        ? `Dự kiến xếp thêm ${newVisitStops.length} địa điểm từ Ý tưởng.${overflowIdeas.length ? ` Còn ${overflowIdeas.length} điểm chưa xếp do giới hạn ${targetPerDay} điểm/ngày.` : ''}`
        : overflowIdeas.length > 0
          ? `Lịch hiện tại đã đáp ứng đủ chế độ ${pacingText} (${targetPerDay} điểm/ngày). Kéo thẻ từ mục Chưa xếp thả vào ngày nếu muốn thêm.`
          : 'Tất cả địa điểm trong Ý tưởng đã nằm trong lịch trình.',
      before: alignedPlan.days,
      after: nextDays,
      basePlan: latestPlan.current,
      mode: tradeoffMode,
      pacing: requestedPacing,
      scheduledIdeas: nextIdeas,
      singleColumnProposal: !hasPlannedStops,
      overflowIdeas,
      ideasOnlyMode: true,
      feedback: `Đã xếp ${newVisitStops.length} địa điểm từ Ý tưởng theo chế độ ${pacingText}.`,
    });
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
        setErrorMessage('Đã tải lịch mới nhất. Bản sửa khác vẫn được giữ trên thiết bị để bạn xem lại; lịch hiện tại không bị thay thế.');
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
    const sequential = resolveSequentialVisitTimes(latestPlan.current, poiById);
    if (sequential.adjustedCount > 0) {
      persistPlan(sequential.plan);
      return;
    }
    const repaired = clearOverlappingVisitTimes(latestPlan.current);
    if (!repaired.repairedCount) {
      setErrorMessage('Không còn khung giờ trùng để tự sửa. Bạn có thể chỉnh giờ từng địa điểm bên dưới.');
      setSaveErrorAction(null);
      return;
    }
    setAssistantInsight(`Đã gỡ ${repaired.repairedCount} khung giờ bị trùng. Địa điểm và ghi chú vẫn được giữ; bạn có thể đặt lại giờ cho điểm vừa gỡ.`);
    persistPlan(repaired.plan);
  };

  const finishAfterSaving = async (leave: () => void) => {
    if (isSchedulePreviewRef.current) {
      if (isSaving || isSavingTripMetadata) return;
      cancelSchedulePreview();
    }
    await flushPendingSave();
    if (hasUnsyncedDraft.current) {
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

  // Lọc danh sách POI cho Modal "Thêm vào chuyến đi" chuẩn 1:1 TripOverviewView
  const modalFilteredPois = useMemo(() => {
    let list: Poi[] = [];

    if (modalTab === 'ideas') {
      list = activeDayAddModal !== null
        ? ideaPois.filter((p) => !scheduledPoiIds.has(p.id))
        : ideaPois;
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

    // 1. Lọc theo Thành phố (chuyến đi 1 điểm đến chỉ hiện riêng điểm đến đó)
    const activeCityFilter = tripCityScope !== 'all' ? tripCityScope : modalCity;
    if (activeCityFilter === 'Đà Nẵng') {
      list = list.filter((p) => isDaNang(p.city));
    } else if (activeCityFilter === 'Huế') {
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

    // 3. Lọc theo từ khóa tìm kiếm (đồng bộ thuật toán với Explore & Trang chủ)
    if (modalSearch.trim()) {
      list = list
        .filter((p) => matchesPoiSearch(p, modalSearch))
        .sort((a, b) => {
          const diff = scorePoiSearchMatch(b, modalSearch) - scorePoiSearchMatch(a, modalSearch);
          if (diff !== 0) return diff;
          return Number(b.rating || 0) - Number(a.rating || 0);
        });
    }

    return list;
  }, [allPois, ideaPois, places, savedIds, tripCityScope, modalCity, modalCategory, modalSearch, modalTab, isDaNang, isHue, activeDayAddModal, scheduledPoiIds]);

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
            setRightPaneTab('map');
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

  const handleToggleMapExpand = useCallback(() => {
    setIsMapExpanded((prev) => !prev);
    window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 200);
  }, []);

  const handleMapSelectPoi = useCallback((id: string | null) => {
    setSelectedMapPoiId(id);
    if (id) {
      recordViewedTripPoi(id);
      if (typeof window !== 'undefined' && activeTab !== 'calendar') {
        window.requestAnimationFrame(() => {
          document.getElementById(`planner-stop-${id}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        });
      }
    }
  }, [activeTab, recordViewedTripPoi]);

  const handleMapOpenDetail = useCallback((poiId: string) => {
    recordViewedTripPoi(poiId);
    openPoiDetail(poiId);
  }, [openPoiDetail, recordViewedTripPoi]);

  const handleClearFocusedMapLeg = useCallback(() => {
    setFocusedMapLeg(null);
  }, []);

  const optimizeSingleDayRef = useRef<(dayNumber: number) => void>(() => {});
  optimizeSingleDayRef.current = handleOptimizeSingleDay;
  const openCollectionPickerRef = useRef(openCollectionPicker);
  openCollectionPickerRef.current = openCollectionPicker;

  const handleOpenActiveRouteOptimize = useCallback(() => {
    if (activeDayRouteOptimization) {
      optimizeSingleDayRef.current(activeDayRouteOptimization.dayNumber);
    }
  }, [activeDayRouteOptimization]);

  const handleMapToggleFavorite = useCallback((_id: string, p?: Poi) => {
    if (p) openCollectionPickerRef.current(p);
  }, []);

  return (
    <TransportWorkspaceProvider trip={trip} itinerary={plan} disabled={isLoading || isSaving} onTripUpdate={onUpdateTrip}>
    <div
      onClick={() => {
        setActiveMenuStopId(null);
        setShowTripMenu(false);
        setShowDayPickerMenu(false);
      }}
      className={
        isDrawerMode
          ? "no-print fixed inset-y-0 right-0 w-full sm:w-[620px] lg:w-[calc(50vw)] xl:w-[calc(50vw)] z-50 bg-white rounded-l-[24px] border-l border-gray-200/90 shadow-[-16px_0_40px_rgba(0,0,0,0.08),-4px_0_12px_rgba(0,0,0,0.04)] flex flex-col overflow-hidden animate-slideInRight select-none"
          : "planner-workspace relative flex flex-col flex-1 min-w-0 min-h-0 h-full w-full bg-white text-gray-900 select-none overflow-hidden animate-fadeIn print-scroll-unlock"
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
            });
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
            (!hasUnsavedChanges || saveErrorAction === 'login' || saveErrorAction === 'conflict-draft' || /quá khứ/i.test(errorMessage) ? null : errorMessage) ||
            null
          }
          onRetrySave={saveErrorAction === 'retry' ? retrySave : undefined}
          daysCount={plan.days.length}
          centerContent={
            hasPlannedStops ? (
              <PlannerModeNavigation
                activeMode={activeTab}
                onNavigate={(mode) => {
                  setShowAdvancedOptions(false);
                  if (mode === 'calendar') {
                    if (onNavigateToCalendar) onNavigateToCalendar();
                    else onNavigateToTab?.('calendar');
                  } else {
                    onNavigateToTab?.(mode);
                  }
                  setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                }}
              />
            ) : null
          }
          rightActions={
            <div className="flex items-center gap-1.5 shrink-0">
              <button type="button" onClick={() => setShowAdvancedOptions(true)} aria-expanded={showAdvancedOptions} aria-label="Tùy chỉnh hành trình" className="h-9 inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-neutral-700 hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"><SlidersHorizontal size={14} aria-hidden="true" /><span>Tùy chỉnh</span></button>
              {hasPlannedStops && (
                <label className="planner-context-picker lg:hidden relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/[0.04] text-emerald-800" title="Lịch, bản đồ, gợi ý và di chuyển">
                  <MapPin size={15} aria-hidden="true" />
                  <select aria-label="Không gian làm việc" value={!isMapExpanded ? 'list' : rightPaneTab === 'ideas' ? 'ideas' : rightPaneTab === 'transport' ? 'transport' : 'map'}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    onChange={(event) => {
                      const pane = event.target.value;
                      setIsMapExpanded(pane !== 'list');
                      if (pane !== 'list') {
                        if (activeTab === 'calendar') setHideRightPaneInCalendar(false);
                        setRightPaneTab(pane === 'transport' ? 'transport' : pane === 'ideas' ? 'ideas' : 'map');
                      }
                      setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                    }}>
                    <option value="list">{activeTab === 'calendar' ? 'Lịch giờ' : 'Danh sách'}</option>
                    <option value="map">Bản đồ</option>
                    <option value="ideas">Gợi ý địa điểm</option>
                    <option value="transport">Di chuyển</option>
                  </select>
                </label>
              )}

              {hasPlannedStops && (renderCopilotPanel || onOpenCopilot) && (
                <button
                  type="button"
                  onClick={() => {
                    if (renderCopilotPanel) {
                      if (activeTab === 'calendar') setHideRightPaneInCalendar(false);
                      setRightPaneTab((prev) => (prev === 'ai' ? 'map' : 'ai'));
                      if (window.matchMedia('(max-width: 1023px)').matches) setIsMapExpanded(true);
                    } else {
                      onOpenCopilot?.(latestPlan.current);
                    }
                  }}
                  aria-pressed={rightPaneTab === 'ai'}
                  className={`h-9 min-w-9 lg:min-w-0 inline-flex items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                    rightPaneTab === 'ai'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-transparent text-neutral-700 hover:bg-black/[0.05] hover:text-neutral-950'
                  }`}
                  aria-label="Trợ lý AI"
                  title="Mở Trợ lý AI"
                >
                  <MessageCircle size={14} aria-hidden="true" />
                  <span className="hidden min-[1400px]:inline">Trợ lý AI</span>
                </button>
              )}

              {hasPlannedStops && (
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
              )}

              {/* Single clean Trip Menu (Budget, Preferences, Packing, Export PDF, Share) */}
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setShowTripMenu((prev) => !prev)}
                  aria-expanded={showTripMenu}
                  aria-label="Chi tiết và thao tác chuyến đi"
                  title="Chi tiết chuyến đi, Xuất PDF & Chia sẻ"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                    showTripMenu
                      ? 'bg-neutral-950 text-white'
                      : 'bg-transparent text-neutral-700 hover:bg-black/[0.05] hover:text-neutral-950'
                  }`}
                >
                  <MoreHorizontal size={16} aria-hidden="true" />
                </button>

                {showTripMenu && (
                  <div
                    role="menu"
                    className="absolute right-0 top-11 z-50 w-56 rounded-2xl bg-white border border-black/[0.08] shadow-[0_14px_38px_rgba(0,0,0,0.16)] p-1.5 text-xs animate-fadeIn"
                  >
                    <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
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
                    <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                      Công cụ chuyến đi
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isLoading || isSaving || (isScheduleRecommendationsLoading && (ideaPois.length > 0 || hasPlannedStops))}
                      onClick={() => {
                        setShowTripMenu(false);
                        handleSmartScheduleClick();
                      }}
                      className="w-full min-h-9 px-3 rounded-xl text-left font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Sparkles size={13} className="text-[#047857]" aria-hidden="true" />
                      <span>{hasPlannedStops ? 'Xếp thêm địa điểm' : ideaPois.length ? 'Sắp xếp thông minh' : 'Gợi ý & xếp lịch'}</span>
                    </button>
                    {smartScheduleUndoPlan && <button type="button" role="menuitem" disabled={isLoading} onClick={() => { setShowTripMenu(false); handleUndoSmartSchedule(); }} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-neutral-800 hover:bg-neutral-100"><RotateCcw size={14} aria-hidden="true" />Hoàn tác xếp lịch</button>}
                    {!hasPlannedStops && (renderCopilotPanel || onOpenCopilot) && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowTripMenu(false);
                          if (renderCopilotPanel) {
                            if (activeTab === 'calendar') setHideRightPaneInCalendar(false);
                            setRightPaneTab((prev) => (prev === 'ai' ? 'ideas' : 'ai'));
                            if (window.matchMedia('(max-width: 1023px)').matches) setIsMapExpanded(true);
                          } else {
                            onOpenCopilot?.(latestPlan.current);
                          }
                        }}
                        className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] flex items-center gap-2 cursor-pointer"
                      >
                        <MessageCircle size={13} className="text-[#047857]" aria-hidden="true" />
                        <span>Hỏi Trợ lý AI</span>
                      </button>
                    )}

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
                        aria-disabled={!tripRouteOptimizationStatus.canOptimize}
                        title={
                          tripRouteOptimizationStatus.disabledReason ||
                          `Sắp xếp tuyến gọn hơn (giảm ~${(tripRouteOptimizationStatus.totalBeforeKm - tripRouteOptimizationStatus.totalAfterKm).toFixed(1)} km)`
                        }
                        onClick={() => {
                          if (!tripRouteOptimizationStatus.canOptimize) {
                            setSyncFeedback(tripRouteOptimizationStatus.disabledReason || 'Tuyến đường hiện tại đã tối ưu.');
                            return;
                          }
                          setShowTripMenu(false);
                          handleOptimizeAllDays();
                        }}
                        className={`w-full min-h-9 px-3 rounded-xl text-left font-medium flex items-center gap-2 ${
                          tripRouteOptimizationStatus.canOptimize
                            ? 'text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer'
                            : 'text-[#86868B] opacity-60 cursor-not-allowed'
                        }`}
                      >
                        <RouteIcon size={13} className="text-[#047857]" aria-hidden="true" />
                        <span>Tối ưu đường đi</span>
                      </button>
                    )}
                    <div className="my-1 border-t border-black/[0.06]" />
                    <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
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
              onClick={() => navigate('/login', { state: { returnTo: buildPlannerHref(trip.id, activeTab) } })}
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
          className="no-print fixed bottom-5 right-5 z-[8000] max-w-sm rounded-[18px] bg-white px-4 py-3 shadow-lg ring-1 ring-black/10 flex items-center justify-between gap-2 text-xs font-medium text-neutral-800"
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

      {errorMessage && saveErrorAction !== 'retry' && !/quá khứ/i.test(errorMessage) && (
        <div role="alert" className="mx-4 sm:mx-5 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/90 bg-amber-50/85 px-3.5 py-2 text-xs text-amber-950">
          <span className="min-w-0 flex-1 leading-snug">{errorMessage}</span>
          {saveErrorAction === 'repair' ? (
            <button type="button" onClick={repairConflictingTimes} className="min-h-10 rounded-full bg-amber-100 px-3 font-semibold text-amber-950 hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800">Sửa giờ trùng</button>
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

      {/* ─── NỘI DUNG CHÍNH: 2 CỘT FLOATING APPLE WORKSPACE (KHÔNG ĐƯỜNG KẺ CỨNG) ─── */}
      <div className={isDrawerMode ? "flex-1 w-full min-h-0 overflow-hidden flex flex-col" : "flex-1 min-h-0 flex flex-col lg:flex-row items-stretch overflow-hidden bg-[#F5F5F7] print-scroll-unlock"}>
        {/* ════════════════════════════════════════════════════════
            CỘT CHÍNH: DANH SÁCH THẺ NỔI HOẶC TỜ LỊCH TUẦN CÁCH VIỀN
        ════════════════════════════════════════════════════════ */}
        <div
          ref={mainScrollRef}
          className={`planner-list-pane ${
            isDrawerMode
              ? 'w-full'
              : isMapExpanded
                ? 'hidden'
                : activeTab === 'calendar'
                  ? (hideRightPaneInCalendar && !isMapExpanded ? 'w-full flex-1 min-w-0' : 'planner-list-pane--split w-full lg:w-[50.5%] lg:max-w-[668px] shrink-0')
                  : 'planner-list-pane--split w-full lg:w-[50.5%] lg:max-w-[668px] shrink-0'
          } flex flex-col h-full ${
            activeTab === 'calendar'
              ? `bg-[#F5F5F7] overflow-hidden ${hideRightPaneInCalendar && !isMapExpanded ? 'p-3 lg:px-6 lg:py-4' : 'p-3 lg:py-4 lg:pl-6 lg:pr-2'}`
              : isDrawerMode
                ? 'bg-white overflow-y-auto px-6 py-4 auto-hide-scrollbar'
                : 'bg-[#F5F5F7] p-0 overflow-y-auto auto-hide-scrollbar'
          } select-none transition-[width] duration-300 ease-in-out print-scroll-unlock print-full-width`}
        >
          {/* Header chỉ hiển thị khi In / Lưu PDF */}
          <div className="hidden print:block mb-5 pb-3 border-b-2 border-neutral-900">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              GreenTrip AI • Lịch trình du lịch xanh
            </p>
            <h1 className="text-xl font-extrabold text-neutral-950 mt-1">{displayTitle}</h1>
            <p className="text-xs text-neutral-700 mt-1">{displaySubtitle}</p>
          </div>

          {!isDrawerMode && activeTab === 'calendar' ? (
            <TripCalendarView
              embedded
              isFullWidth={hideRightPaneInCalendar && !isMapExpanded}
              trip={trip}
              allPois={allPois}
              externalPlan={plan}
              selectedDay={mapDayFilter}
              onSelectDay={(day) => handleSelectOutlineDay(day)}
              onDeleteStopExternal={handleDeleteStop}
              selectedPoiIdExternal={selectedMapPoiId}
              onSelectPoiExternal={(id) => {
                setSelectedMapPoiId(id);
                if (id) recordViewedTripPoi(id);
              }}
              onHoverPoiExternal={setHoveredStopId}
              onOpenSuggestions={() => {
                setShowSuggestionsModal(true);
              }}
              headerRightActions={
                <div className="flex items-center gap-1.5">
                  {hideRightPaneInCalendar ? (
                    <button
                      type="button"
                      onClick={() => {
                        setHideRightPaneInCalendar(false);
                        setRightPaneTab('map');
                        setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/[0.045] hover:bg-black/[0.08] px-3 text-xs font-semibold text-neutral-800 transition cursor-pointer"
                    >
                      <MapPin size={12} className="text-neutral-600" aria-hidden="true" />
                      <span>Bản đồ</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setHideRightPaneInCalendar(true);
                        setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/[0.045] hover:bg-black/[0.08] px-3 text-xs font-semibold text-neutral-700 hover:text-neutral-950 transition cursor-pointer"
                      title="Thu bảng bên để xem đủ 7 ngày"
                    >
                      <Maximize2 size={12} aria-hidden="true" />
                      <span>Mở rộng</span>
                    </button>
                  )}
                </div>
              }
              onBack={onBack}
              onUpdateTrip={onUpdateTrip}
            />
          ) : (
          /* ────────────────────────────────────────────────────────
              LỊCH TRÌNH THEO NGÀY (ITINERARY TIMELINE — LUÔN HIỂN THỊ)
          ──────────────────────────────────────────────────────── */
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

            {/* Bộ chọn ngày 1 nút dropdown tối giản — thay dải ngang nhiều ô */}
            {!isDrawerMode && hasPlannedStops && (
              <div className="planner-day-toolbar no-print sticky top-0 z-20 shrink-0 px-4 sm:px-6 pt-3.5 pb-2 bg-[#F5F5F7] flex items-center justify-between gap-2" aria-label="Chọn nhanh ngày">
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  {(() => {
                    const activeDayObj = typeof mapDayFilter === 'number'
                      ? plan.days.find((d) => d.day_number === mapDayFilter)
                      : null;
                    const activeLabel = mapDayFilter === 'all' ? 'Tất cả ngày' : `Ngày ${mapDayFilter}`;
                    const activeMeta = activeDayObj ? dayDisplayTitle(activeDayObj) : null;
                    return (
                      <button
                        type="button"
                        onClick={() => setShowDayPickerMenu((prev) => !prev)}
                        data-planner-day-picker
                        aria-expanded={showDayPickerMenu}
                        aria-haspopup="menu"
                        className="h-8 inline-flex items-center gap-2 rounded-full bg-white px-3.5 text-xs font-semibold text-[#1D1D1F] shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.06] hover:ring-black/[0.14] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                        title="Chuyển nhanh tất cả ngày hoặc từng ngày"
                      >
                        <span>{activeLabel}</span>
                        {activeMeta && (
                          <span className="text-[11px] font-medium text-[#86868B] max-w-[180px] truncate">
                            {activeMeta}
                          </span>
                        )}
                        <ChevronDown
                          size={13}
                          className={`text-[#6E6E73] transition-transform duration-150 ${showDayPickerMenu ? 'rotate-180' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })()}
                  {showDayPickerMenu && (
                    <div
                      role="menu"
                      aria-label="Lọc ngày hiển thị"
                      className="absolute left-0 top-10 z-50 w-64 max-h-72 overflow-y-auto auto-hide-scrollbar rounded-2xl bg-white border border-black/[0.08] shadow-[0_14px_38px_rgba(0,0,0,0.14)] p-1.5 text-xs animate-fadeIn"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          handleSelectOutlineDay('all');
                          setShowDayPickerMenu(false);
                        }}
                        className={`w-full min-h-9 px-3 rounded-xl text-left font-semibold flex items-center justify-between cursor-pointer ${
                          mapDayFilter === 'all' ? 'bg-[#1D1D1F] text-white' : 'text-[#1D1D1F] hover:bg-[#F5F5F7]'
                        }`}
                      >
                        <span>Tất cả ngày</span>

                      </button>
                      <div className="my-1 border-t border-black/[0.06]" />
                      {plan.days.map((d) => {
                        const active = mapDayFilter === d.day_number;
                        return (
                          <button
                            key={`pick-${d.day_number}`}
                            data-planner-day-option={d.day_number}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              handleSelectOutlineDay(d.day_number);
                              setShowDayPickerMenu(false);
                            }}
                            className={`w-full min-h-9 px-3 rounded-xl text-left font-medium flex items-center justify-between gap-2 cursor-pointer ${
                              active ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'text-[#1D1D1F] hover:bg-[#F5F5F7]'
                            }`}
                          >
                            <span className="truncate">
                              {dayDisplayLabel(d)}
                            </span>

                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {activeDayRouteOptimization && (
                  <button
                    type="button"
                    onClick={handleOpenActiveRouteOptimize}
                    className="h-8 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 px-3.5 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200/90 transition cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <RouteIcon size={13} className="text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>Tối ưu đường đi · Giảm ~{activeDayRouteOptimization.savedKm.toFixed(1)} km</span>
                  </button>
                )}
              </div>
            )}

            <div className={isDrawerMode ? '' : 'px-4 sm:px-6 pt-1 pb-28 lg:pb-8'}>
            {!isDrawerMode && !hasPlannedStops && !isLoading && !showEmptySchedulePrompt && (
              <section
                aria-label="Bắt đầu xây dựng lịch trình"
                className="no-print max-w-[440px] mx-auto my-8 sm:my-12 rounded-[24px] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.03),0_12px_32px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.045] space-y-5"
              >
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                    <span>Sẵn sàng lên lịch</span>
                  </div>
                  <h2 className="text-[22px] font-bold tracking-tight text-[#1D1D1F] leading-snug">
                    Bắt đầu hành trình {trip.destination || 'của bạn'}
                  </h2>
                  <p className="text-[13px] leading-relaxed text-[#6E6E73]">
                    {plan.days.length} ngày · {trip.peopleCount || 2} khách
                    {trip.preferences?.length ? ` · ${trip.preferences.slice(0, 2).join(', ')}` : ''}
                  </p>
                </div>

                <div className="space-y-2.5">
                  {ideaPois.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => openIdeasScheduler(pacingLevel)}
                      disabled={isSaving}
                      className="w-full h-11 rounded-full bg-[#1D1D1F] hover:bg-neutral-800 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_2px_10px_rgba(0,0,0,0.12)] transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <span>Tự động xếp {ideaPois.length} điểm đã chọn</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDayAddModal(plan.days[0]?.day_number || 1);
                        setModalTab('search');
                        setShowAddIdeasModal(true);
                      }}
                      disabled={isSaving}
                      className="w-full h-11 rounded-full bg-[#1D1D1F] hover:bg-neutral-800 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_2px_10px_rgba(0,0,0,0.12)] transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Xếp lịch thủ công</span>
                    </button>
                  )}
                </div>
              </section>
            )}
            {isDrawerMode && !hasPlannedStops && !showEmptySchedulePrompt && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-50 border border-neutral-200/80 px-3.5 py-2.5 text-xs text-neutral-700" role="status">
                <span>Lịch trình đang trống. Thêm địa điểm hoặc để AI gợi ý lịch trình mẫu.</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveDayAddModal(plan.days[0]?.day_number || 1);
                    setShowAddIdeasModal(true);
                  }}
                  className="shrink-0 min-h-8 rounded-full bg-white border border-neutral-300 hover:border-neutral-950 px-3 text-xs font-semibold text-neutral-900 transition cursor-pointer"
                >
                  + Thêm địa điểm
                </button>
              </div>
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
                    <p className="text-[11px] text-[#86868B] mt-0.5">Nhịp độ, phương tiện và ưu tiên xếp lịch</p>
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
                  <div className="space-y-3 rounded-[18px] bg-white p-4 ring-1 ring-black/[0.045]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D1D1F]">Nhịp độ<InfoDisclosure label="Giải thích nhịp độ" align="left">Áp dụng cho lần xếp tiếp theo, không tự xóa điểm khi giảm nhịp. Ưu tiên Ý tưởng chưa xếp rồi mới thêm gợi ý; tối đa {(dailyVisitCapacity(pacingLevel) / 60).toLocaleString('vi-VN')} giờ tham quan/ngày, không gồm đi lại.</InfoDisclosure></span>
                      <span className="text-[11px] text-[#86868B]" id="pacing-help">
                        {pacingLevel === 'Relaxed' ? 'Mục tiêu 2 điểm/ngày' : pacingLevel === 'Fast' ? 'Mục tiêu 5 điểm/ngày' : 'Mục tiêu 3 điểm/ngày'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 rounded-full bg-black/[0.06] p-1" role="group" aria-label="Chọn nhịp chuyến đi">
                      {([
                        ['Relaxed', 'Thong thả', 'Tối đa 2 điểm và 3,5 giờ tham quan/ngày'],
                        ['Balanced', 'Cân bằng', 'Tối đa 3 điểm và 4,5 giờ tham quan/ngày'],
                        ['Fast', 'Dày đặc', 'Tối đa 5 điểm và 5,5 giờ tham quan/ngày'],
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

                    <button type="button" onClick={handleSmartScheduleClick} disabled={isLoading || isSaving || (isScheduleRecommendationsLoading && !ideaPois.length)}
                      className="min-h-9 rounded-full px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-50">Xem trước xếp thêm địa điểm</button>
                    {isScheduleRecommendationsLoading && <p role="status" className="text-xs text-neutral-600">Đang tải gợi ý mới. Bạn vẫn có thể xếp các Ý tưởng đã có.</p>}

                    <div className="planner-setting-toggles">
                      <label className="planner-setting-row"><span>Hiện chặng di chuyển</span><PlannerSwitch label="Hiện chặng di chuyển" checked={showDistances} onToggle={() => setShowDistances((current) => !current)} /></label>
                      <div className="planner-setting-row"><span className="inline-flex items-center gap-1.5">Ưu tiên bản địa, ít đông<InfoDisclosure label="Giải thích ưu tiên bản địa">Ưu tiên trải nghiệm bản địa trong gợi ý mới và điểm thay thế; không tự đổi lịch. Ít đông dựa trên hồ sơ độ phổ biến, không phải lượng khách trực tiếp. Kết quả có thể giữ nguyên khi chưa có lựa chọn phù hợp.</InfoDisclosure></span><PlannerSwitch label="Ưu tiên bản địa, ít đông" checked={preferLocalAuthentic} onToggle={() => setPreferLocalAuthentic((current) => !current)} /></div>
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

            {/* Danh sách các ngày theo chiều dọc (TransportOptionsPanel được đưa sang tab Phương tiện ở cột phải trong Holy Grail mode) */}
            {isDrawerMode && hasPlannedStops && (
              <TransportOptionsPanel
                trip={trip}
                itinerary={plan}
                disabled={isLoading || isSaving}
                onTripUpdate={onUpdateTrip}
              />
            )}

            {!isDrawerMode && hasPlannedStops && !isLoading && (
              <section aria-label="Ý tưởng địa điểm" className="no-print mb-4 pt-1">
                <button
                  type="button"
                  onClick={() => setIsIdeasStripExpanded((prev) => !prev)}
                  aria-expanded={isIdeasStripExpanded}
                  className="inline-flex items-center gap-1.5 py-1 text-left group/ideashead cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-md"
                >
                  {isIdeasStripExpanded ? (
                    <ChevronDown size={14} className="text-[#86868B] group-hover/ideashead:text-[#1D1D1F] transition-colors" aria-hidden="true" />
                  ) : (
                    <ChevronRight size={14} className="text-[#86868B] group-hover/ideashead:text-[#1D1D1F] transition-colors" aria-hidden="true" />
                  )}
                  <span className="text-[13.5px] font-bold tracking-tight text-[#1D1D1F]">Ý tưởng</span>
                  <span className="text-xs font-medium text-[#86868B] tabular-nums">
                    {unscheduledIdeaPois.length > 0 ? `${unscheduledIdeaPois.length} chưa xếp` : `${ideaPois.length} địa điểm`}
                  </span>
                </button>

                <div className="inline-flex items-center gap-2 ml-3">                    <button
                      type="button"
                      onClick={() => {
                        setActiveDayAddModal(null);
                        setModalTab('search');
                        setModalCategory('for-you');
                        setModalSearch('');
                        setShowAddIdeasModal(true);
                      }}
                      className="h-8 px-3 shrink-0 rounded-full bg-black/[0.045] hover:bg-black/[0.08] text-[#1D1D1F] flex flex-row items-center justify-center gap-1 transition active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      title="Tìm và thêm địa điểm mới"
                    >
                      <Plus size={20} strokeWidth={1.6} aria-hidden="true" />
                      <span className="text-[11.5px] font-medium text-[#3A3A3C]">Thêm</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={isSuggestionsModalOpen}
                      onClick={() => {
                        setShowSuggestionsModal(true);
                      }}
                      className={`h-8 px-3 shrink-0 rounded-full flex flex-row items-center justify-center gap-1 transition active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                        isSuggestionsModalOpen
                          ? 'bg-emerald-50 ring-1 ring-emerald-700/35 text-emerald-950'
                          : 'bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-900'
                      }`}
                      title="Mở bảng gợi ý địa điểm"
                    >
                      <Sparkles size={17} strokeWidth={1.7} aria-hidden="true" />
                      <span className="text-[11.5px] font-medium">Gợi ý</span>
                    </button>
                    {hasPlannedStops && unscheduledIdeaPois.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openIdeasScheduler(pacingLevel)}
                        className="h-8 px-3 shrink-0 rounded-full bg-[#1D1D1F] hover:bg-neutral-800 text-white flex flex-row items-center justify-center gap-1.5 transition active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                        title="Xếp thêm địa điểm từ Ý tưởng vào lịch theo 3 chế độ"
                      >
                        <Wand2 size={14} strokeWidth={1.8} aria-hidden="true" />
                        <span className="text-[11.5px] font-medium">Xếp thêm địa điểm</span>
                      </button>
                    )}</div>
                {isIdeasStripExpanded && (
                  <div className="group/ideas relative">
                  {canScrollIdeasLeft && (
                    <button
                      type="button"
                      aria-label="Xem ý tưởng trước"
                      onClick={() => ideasScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' })}
                      className="absolute left-1 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/95 hover:bg-white p-2 shadow-md ring-1 ring-black/[0.06] opacity-0 pointer-events-none transition-opacity duration-200 group-hover/ideas:opacity-100 group-hover/ideas:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto cursor-pointer"
                    >
                      <ChevronLeft size={16} aria-hidden="true" />
                    </button>
                  )}
                  <div
                    ref={ideasScrollRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      setCanScrollIdeasLeft(el.scrollLeft > 4);
                      setCanScrollIdeasRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
                    }}
                    className="flex items-stretch gap-2.5 overflow-x-auto pt-1.5 pb-2 auto-hide-scrollbar"
                  >
                    {unscheduledIdeaPois.map((poi) => {
                      const targetDay = typeof mapDayFilter === 'number' ? mapDayFilter : quickAddTargetDay;
                      return (
                        <div
                          key={`idea-tile-${poi.id}`}
                          draggable={false}
                          onDragStart={event => event.preventDefault()}
                          onPointerDown={event => startDrag(event, poi.id)}
                          onClickCapture={stopClickAfterDrag}
                          aria-label={`Kéo ${poi.name} vào một ngày`}
                          className="group/ideatile relative h-[156px] w-[164px] sm:h-[168px] sm:w-[176px] shrink-0 cursor-grab active:cursor-grabbing rounded-2xl overflow-hidden bg-neutral-100 ring-1 ring-black/[0.05] select-none"
                        >
                          <button
                            type="button"
                            onClick={(event) => {
                              setSelectedMapPoiId(poi.id);
                              recordViewedTripPoi(poi.id);
                              openPoiDetail(poi.id, event.currentTarget);
                            }}
                            className="absolute inset-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                            aria-label={`Xem chi tiết ${poi.name}`}
                          >
                            <PoiImage
                              src={getPoiImage(poi)}
                              alt=""
                              poiId={poi.id}
                              poiName={poi.name}
                              category={poi.category}
                              city={poi.city}
                              className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/ideatile:scale-[1.04]"
                            />
                            <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
                            <span className="absolute inset-x-0 bottom-0 p-2 text-[11px] font-semibold leading-tight text-white truncate pointer-events-none">
                              {poi.name}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleToggleIdeaInTrip(poi.id, 'remove');
                            }}
                            data-idea-quick-add
                            aria-label={`Xóa ${poi.name} khỏi Ý tưởng`}
                            title="Xóa khỏi Ý tưởng"
                            className="absolute left-1.5 top-1.5 w-6 h-6 rounded-full bg-white/95 hover:bg-rose-50 text-neutral-700 hover:text-rose-600 shadow-xs flex items-center justify-center transition-opacity duration-150 cursor-pointer lg:opacity-0 lg:group-hover/ideatile:opacity-100 focus-visible:opacity-100"
                          >
                            <Trash2 size={11} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleAddIdeaToDay(targetDay, poi);
                            }}
                            data-idea-quick-add
                            aria-label={`Thêm ${poi.name} vào Ngày ${targetDay}`}
                            title={`Thêm vào Ngày ${targetDay}`}
                            className="absolute right-1.5 top-1.5 w-6 h-6 rounded-full bg-white/95 hover:bg-white text-[#1D1D1F] shadow-xs flex items-center justify-center transition-opacity duration-150 cursor-pointer lg:opacity-0 lg:group-hover/ideatile:opacity-100 focus-visible:opacity-100"
                          >
                            <Plus size={12} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {(canScrollIdeasRight || (!canScrollIdeasLeft && unscheduledIdeaPois.length > 3)) && (
                    <button
                      type="button"
                      aria-label="Xem thêm ý tưởng bên phải"
                      onClick={() => ideasScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' })}
                      className="absolute right-1 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/95 hover:bg-white p-2 shadow-md ring-1 ring-black/[0.06] opacity-0 pointer-events-none transition-opacity duration-200 group-hover/ideas:opacity-100 group-hover/ideas:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto cursor-pointer"
                    >
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  )}
                  </div>
                )}
              </section>
            )}

            {(isDrawerMode || hasPlannedStops || isLoading) && (
            <div className="space-y-5 pb-10">
              {(typeof mapDayFilter === 'number'
                ? plan.days.filter((d) => d.day_number === mapDayFilter)
                : plan.days
              ).map((day) => {
                const dayTitle = dayDisplayTitle(day);
                const activeDrop = draggedIdeaId && dropTarget?.dayNumber === day.day_number ? dropTarget.insertIndex : null;
                const dropPreview = <div className="planner-drop-preview" aria-hidden="true">Thêm {poiById.get(draggedIdeaId || '')?.name || 'địa điểm'} vào vị trí này</div>;
                const hasStops = day.stops.length > 0;
                const isCollapsed = collapsedDays.has(day.day_number);
                const hasLunchBreak = day.stops.some((s) => s.stop_type === 'rest');
                const nonRestCount = day.stops.filter((s) => s.stop_type !== 'rest').length;
                const measuredRoute = dayRouteMetrics[day.day_number];
                const dayRoadKm =
                  measuredRoute && measuredRoute.distanceKm > 0
                    ? measuredRoute.distanceKm
                    : calculateStopsPathKm(day.stops, poiById, true);
                const dayCarbon = estimateCarbonFootprint(dayRoadKm * 1000, transportMode);
                const dayFatigue = computeDayFatigue(day, poiById);
                const hasOutdoorStop = day.stops.some(
                  (s) => s.stop_type !== 'rest' && isPoiOutdoor(s.poi_id ? poiById.get(s.poi_id) : undefined, s)
                );

                return (
                  <div
                    key={day.day_id || `day-${day.day_number}`}
                    id={`planner-day-${day.day_number}`}
                    className="scroll-mt-14 pb-2"
                    data-planner-drop-day={day.day_number}
                  >
                    {/* Header Ngày chuẩn Apple tối giản — 1 dòng gọn gàng, chỉ hiện thao tác phụ khi hover/focus */}
                    <div
                      onClick={() => toggleDayCollapse(day.day_number)}
                      className={`flex items-center justify-between gap-2 py-2 cursor-pointer group/dayhead select-none flex-nowrap ${
                        activeDayMenuNumber === day.day_number ? 'relative z-30' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={(event) => { event.stopPropagation(); toggleDayCollapse(day.day_number); }}
                          aria-label={isCollapsed ? `Mở rộng Ngày ${day.day_number}` : `Thu gọn Ngày ${day.day_number}`}
                          className="h-7 w-7 shrink-0 rounded-full text-[#86868B] hover:bg-black/[0.05] group-hover/dayhead:text-[#1D1D1F] inline-flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                          title={isCollapsed ? 'Mở rộng ngày' : 'Thu gọn ngày'}
                          aria-expanded={!isCollapsed}
                        >
                          {isCollapsed ? <ChevronRight size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                        </button>
                        <h3 className="planner-day-title text-[15px] font-bold tracking-tight text-[#1D1D1F] flex items-baseline gap-1.5 min-w-0">
                          <span className="shrink-0">Ngày {day.day_number}</span>
                          {dayTitle && <button type="button" onClick={(event) => { event.stopPropagation(); openDayEditor(day.day_number, 'title'); }} className="planner-custom-day-title truncate rounded-md text-left focus-visible:ring-2 focus-visible:ring-emerald-700" aria-label={`Sửa tiêu đề Ngày ${day.day_number}`}>{dayTitle}</button>}
                          {!dayTitle && (
                            <button type="button" onClick={(event) => { event.stopPropagation(); openDayEditor(day.day_number, 'title'); }} aria-label={`Thêm tiêu đề Ngày ${day.day_number}`} className="shrink-0 min-h-8 rounded-md font-medium text-xs text-neutral-600 hover:text-neutral-950 lg:opacity-0 lg:group-hover/dayhead:opacity-100 lg:group-focus-within/dayhead:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-emerald-700 transition-opacity duration-150">
                              Thêm tiêu đề
                            </button>
                          )}
                          {day.date && (
                            <span className="font-medium text-xs text-[#86868B] shrink-0 whitespace-nowrap">
                              {displayDateVi(day.date)}
                            </span>
                          )}
                        </h3>
                      </div>

                      <div
                        className={`flex items-center gap-1 shrink-0 transition-opacity duration-150 ${
                          activeDayMenuNumber === day.day_number
                            ? 'opacity-100'
                            : 'lg:opacity-0 lg:group-hover/dayhead:opacity-100 lg:group-focus-within/dayhead:opacity-100'
                        }`}
                      >
                        {day.stops.length > 0 && (
                          <details className="planner-day-metrics" onClick={(event) => event.stopPropagation()}>
                            <summary>{nonRestCount} điểm<ChevronDown size={13} aria-hidden="true" /></summary>
                            <div className="planner-day-metrics-content">
                            <span className="font-medium text-[#6E6E73]">{day.stops.length} điểm</span>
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
                                  className="font-medium text-[#047857] hover:underline cursor-pointer"
                                >
                                  {dayRoadKm.toFixed(1)} km · <TransportCarbonSummary day={day.day_number} fallbackGrams={dayCarbon.co2Grams} />
                                </button>
                              </>
                            )}
                            {(() => {
                              const dayBudget = budgetBreakdown.perDayCosts.find((item) => item.dayNumber === day.day_number)?.cost || 0;
                              if (dayBudget <= 0) return null;
                              return (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>~{formatVnd(dayBudget)}</span>
                                </>
                              );
                            })()}
                          </div>
                          </details>
                        )}
                        {!isDrawerMode && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setMapDayFilter(day.day_number);
                              setRightPaneTab('map');
                              if (window.matchMedia('(max-width: 1023px)').matches) setIsMapExpanded(true);
                              setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                            }}
                            aria-label={`Xem Ngày ${day.day_number} trên bản đồ`}
                            title={`Xem Ngày ${day.day_number} trên bản đồ`}
                            className="w-8 h-8 rounded-full text-neutral-500 hover:bg-black/[0.05] hover:text-neutral-950 flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                          >
                            <MapPin size={14} aria-hidden="true" />
                          </button>
                        )}
                        <div className="relative" onClick={(event) => event.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setActiveDayMenuNumber(activeDayMenuNumber === day.day_number ? null : day.day_number)}
                            className={`w-8 h-8 rounded-full text-neutral-500 hover:bg-black/[0.05] hover:text-neutral-950 flex items-center justify-center transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                              activeDayMenuNumber === day.day_number ? 'bg-black/[0.06] text-neutral-950' : ''
                            }`}
                            title={`Tùy chọn Ngày ${day.day_number}`}
                            aria-label={`Tùy chọn Ngày ${day.day_number}`}
                            aria-expanded={activeDayMenuNumber === day.day_number}
                          >
                            <MoreHorizontal size={16} />
                          </button>
                          {activeDayMenuNumber === day.day_number && (
                            <div className="absolute right-0 top-10 z-50 w-56 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl text-sm" role="menu">
                              <button type="button" role="menuitem" onClick={() => openDayEditor(day.day_number, 'title')} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100">
                                <Pencil size={16} /> Thêm/sửa tiêu đề
                              </button>
                              <button type="button" role="menuitem" onClick={() => openDayEditor(day.day_number, 'note')} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100">
                                <MessageCircle size={16} /> Thêm/sửa ghi chú
                              </button>
                              {!hasLunchBreak && !dayFatigue.needsRest && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    handleAddLunchBreak(day.day_number);
                                    setActiveDayMenuNumber(null);
                                  }}
                                  className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-gray-800 hover:bg-gray-100"
                                >
                                  <Coffee size={16} className="text-neutral-600" /> Thêm nghỉ trưa
                                </button>
                              )}
                              {(() => {
                                const dayOpt = optimizeDayRouteSinglePass(day, poiById, transportMode);
                                const dayCanOpt = nonRestCount >= 3 && dayOpt.reordered;
                                const dayReason = nonRestCount < 3
                                  ? 'Cần ít nhất 3 điểm có tọa độ trong ngày này.'
                                  : !dayOpt.reordered
                                    ? 'Thứ tự ngày này đã tối ưu.'
                                    : `Giảm ~${dayOpt.savedKm.toFixed(1)} km`;
                                return (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    aria-disabled={!dayCanOpt}
                                    title={dayReason}
                                    onClick={() => {
                                      if (!dayCanOpt) {
                                        setSyncFeedback(dayReason);
                                        return;
                                      }
                                      handleOptimizeSingleDay(day.day_number);
                                      setActiveDayMenuNumber(null);
                                    }}
                                    className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left ${
                                      dayCanOpt
                                        ? 'text-emerald-800 hover:bg-emerald-50 cursor-pointer'
                                        : 'text-[#86868B] opacity-60 cursor-not-allowed'
                                    }`}
                                  >
                                    <RouteIcon size={16} className="text-[#047857]" /> Tối ưu thứ tự ngày
                                  </button>
                                );
                              })()}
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
                      <div className="planner-day-timeline relative mt-1 space-y-1.5 pl-2" style={{ paddingBottom: activeDrop !== null && activeDrop < day.stops.length ? 76 : undefined }}>
                        {!hasStops && activeDrop === 0 && <div className="h-[76px]">{dropPreview}</div>}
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
                              const matchedPoi = isRest
                                ? undefined
                                : (stop.poi_id ? poiById.get(stop.poi_id) : undefined) ??
                                  matchPoiForStop(stop.poi_id, stop.title, allPois);
                              const openingCheck = checkStopOpeningHours(stop, matchedPoi, day.date);
                              const isEditingTime = editingStopId === stop.stop_id;
                              const isEditingNote = editingNoteStopId === stop.stop_id;
                              const isMenuOpen = activeMenuStopId === stop.stop_id;

                              const nextStop = day.stops.slice(sIdx + 1).find((candidate) => candidate.stop_type !== 'rest');
                              const nextMatchedPoi = nextStop && nextStop.stop_type !== 'rest' ? (nextStop.poi_id ? poiById.get(nextStop.poi_id) : undefined) ?? matchPoiForStop(nextStop.poi_id, nextStop.title, allPois) : undefined;
                              const originLat = stop.latitude ?? matchedPoi?.lat ?? null;
                              const originLng = stop.longitude ?? matchedPoi?.lng ?? null;
                              const destLat = nextStop ? (nextStop.latitude ?? nextMatchedPoi?.lat ?? null) : null;
                              const destLng = nextStop ? (nextStop.longitude ?? nextMatchedPoi?.lng ?? null) : null;
                              let transitDistKm: number | null = null;
                              if (nextStop && !isRest && nextStop.stop_type !== 'rest') {
                                const daySegs = dayRouteSegments[day.day_number];
                                const normName = (v: string | null | undefined) => (v || '').trim().toLowerCase();
                                const beSeg = daySegs?.find((seg) =>
                                  (seg.from_stop?.poi_id === (stop.poi_id || stop.stop_id) &&
                                    seg.to_stop?.poi_id === (nextStop.poi_id || nextStop.stop_id)) ||
                                  (normName(seg.from_stop?.name) === normName(stop.title) &&
                                    normName(seg.to_stop?.name) === normName(nextStop.title))
                                );
                                if (beSeg && beSeg.distance_meters != null && Number.isFinite(beSeg.distance_meters) && beSeg.distance_meters > 0) {
                                  transitDistKm = Math.round((beSeg.distance_meters / 1000) * 10) / 10;
                                } else {
                                  const straightKm = distanceKm(
                                    { latitude: originLat, longitude: originLng },
                                    { latitude: destLat, longitude: destLng }
                                  );
                                  transitDistKm = straightKm != null ? Math.round(straightKm * 1.18 * 10) / 10 : null;
                                }
                              }

                              const stopKey = stop.poi_id || stop.stop_id;
                              const isSelectedStop = Boolean(selectedMapPoiId && (selectedMapPoiId === stop.poi_id || selectedMapPoiId === stop.stop_id));
                              return (
                                <div key={stop.stop_id || `stop-${sIdx}`} data-drop-index={sIdx} className="planner-drop-row relative" style={activeDrop !== null && sIdx >= activeDrop ? { transform: 'translateY(76px)' } : undefined}>
                                  {activeDrop === sIdx && <div className="absolute inset-x-0 -top-[76px]">{dropPreview}</div>}
                                  {/* Thẻ lịch trình trong ngày (Apple tối giản: Ảnh + Tên + Giờ + Khu vực · Click đồng bộ marker bản đồ) */}
                                  <div
                                    id={`planner-stop-${stopKey}`}
                                    onPointerDown={event => { if (!(event.target as Element).closest('button,input,textarea,a')) startDrag(event, `stop:${stop.stop_id}`); }}
                                    onClickCapture={stopClickAfterDrag}
                                    onDragStart={event => event.preventDefault()}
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
                                    className={`planner-stop-card print-avoid-break scroll-mt-24 min-h-[88px] rounded-[18px] p-3 ring-1 ring-black/[0.045] flex items-center gap-3 relative group/stop ${
                                      isMenuOpen ? 'z-40' : ''
                                    } ${
                                      isRest
                                        ? 'bg-amber-50/80 border border-amber-200/60'
                                        : 'cursor-pointer'
                                    }`}
                                  >
                                    {/* Ảnh nhỏ trong thẻ: 64 x 64px */}
                                    {isRest ? (
                                      <div className="w-16 h-16 rounded-xl bg-amber-100 flex items-center justify-center text-amber-800 shrink-0">
                                        <Coffee size={20} />
                                      </div>
                                    ) : (
                                      <div className="planner-stop-photo relative w-16 h-16 shrink-0">
                                        <div className="w-full h-full rounded-[14px] overflow-hidden bg-neutral-100 ring-1 ring-black/[0.05]">
                                          <PoiImage
                                            src={getPoiImage(matchedPoi)}
                                            alt={stop.title}
                                            poiId={stop.poi_id || stop.stop_id}
                                            poiName={stop.title}
                                            category={matchedPoi?.category}
                                            city={matchedPoi?.city}
                                            className="w-full h-full object-cover pointer-events-none transition-transform duration-[600ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/stop:scale-[1.04]"
                                          />
                                        </div>

                                      </div>
                                    )}

                                    {/* Nội dung điểm dừng */}
                                    <div className="flex-1 min-w-0 flex flex-col justify-center self-stretch">
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <h4 className="planner-stop-title min-w-0 flex-1 font-semibold text-[14px] text-neutral-950 truncate leading-snug">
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
                                              className="shrink-0 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] cursor-pointer group/time tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 transition"
                                              title="Bấm để sửa khung giờ"
                                            >
                                              <Clock size={11} className="text-[#86868B] group-hover/time:text-[#1D1D1F]" aria-hidden="true" />
                                              <span>
                                                {stop.start_time || '08:00'} – {stop.end_time || '09:30'}
                                              </span>
                                            </button>
                                          )}
                                        </div>

                                        {/* Giờ tham quan khi đang sửa */}
                                        {isEditingTime && (
                                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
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
                                          className="text-xs text-[#6E6E73] mt-0.5 truncate sm:pr-28"
                                          title={stop.address || stop.city || trip.destination}
                                        >
                                          {formatShortStopLocation(stop.address, stop.city)}
                                        </p>

                                        {(openingCheck.status === 'closed' || openingCheck.status === 'outside_hours') &&
                                          openingCheck.warningMessage && (() => {
                                            const quickFix = suggestOpeningHoursQuickFix(stop, matchedPoi, plan.days, day.day_number);
                                            return (
                                              <div
                                                role="status"
                                                title={openingCheck.warningMessage}
                                                className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-950"
                                              >
                                                <span className="inline-flex min-w-0 items-start gap-1.5">
                                                  <AlertTriangle size={13} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                                                  <span className="leading-snug">{openingCheck.warningMessage}</span>
                                                </span>
                                                {quickFix && (
                                                  <button
                                                    type="button"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      handleApplyOpeningHoursQuickFix(day.day_number, stop.stop_id, quickFix);
                                                    }}
                                                    className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-amber-900 px-3 text-xs font-semibold text-white hover:bg-amber-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900 transition"
                                                  >
                                                    {quickFix.label}
                                                  </button>
                                                )}
                                              </div>
                                            );
                                          })()}

                                        {!isRest && matchedPoi && (() => {
                                          const crowd = evaluateCrowdProfile(matchedPoi);
                                          const inPeak = isTimeInCrowdPeakWindow(stop.start_time, crowd);
                                          const isCrowded = crowd.level === 'high' || evaluateLocalAuthentic(matchedPoi).isCrowded;
                                          // Chỉ cảnh báo Đông khi khung giờ thực tế rơi vào giờ cao điểm (hoặc chưa gán giờ)
                                          const showCrowdBadge = inPeak || (!stop.start_time && isCrowded);
                                          if (!showCrowdBadge) return null;
                                          return (
                                            <div className="no-print mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                              {isCrowded && (
                                                <span
                                                  className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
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
                                      {stop.comment && !/^Giờ tham khảo;\s*cần kiểm tra trước khi đi\.?$/i.test(stop.comment.trim()) && !isEditingNote && (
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
                                              className="text-[11px] px-2.5 py-1 rounded-lg text-gray-600 hover:bg-gray-100 cursor-pointer"
                                            >
                                              Hủy
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleSaveNote(day.day_number, stop.stop_id)}
                                              className="text-[11px] px-3 py-1 rounded-lg bg-black text-white font-bold cursor-pointer"
                                            >
                                              Lưu ghi chú
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>

                                    {/* Menu thao tác góc dưới phải (nổi khi hover/focus/mở menu, không đẩy lệch giờ) */}
                                    <div className="planner-stop-actions relative sm:absolute sm:right-3 sm:bottom-2 z-20 shrink-0 flex items-center gap-0.5">
                                      {sIdx > 0 && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleMoveStop(day.day_number, sIdx, 'up');
                                          }}
                                          aria-label="Di chuyển lên trên"
                                          className="w-7 h-7 rounded-full hover:bg-black/[0.055] flex items-center justify-center text-[#86868B] hover:text-[#1D1D1F] cursor-pointer sm:opacity-0 sm:group-hover/stop:opacity-100 sm:group-focus-within/stop:opacity-100 transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                          title="Lên trên"
                                        >
                                          <ArrowUp size={13} aria-hidden="true" />
                                        </button>
                                      )}
                                      {sIdx < day.stops.length - 1 && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleMoveStop(day.day_number, sIdx, 'down');
                                          }}
                                          aria-label="Di chuyển xuống dưới"
                                          className="w-7 h-7 rounded-full hover:bg-black/[0.055] flex items-center justify-center text-[#86868B] hover:text-[#1D1D1F] cursor-pointer sm:opacity-0 sm:group-hover/stop:opacity-100 sm:group-focus-within/stop:opacity-100 transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                          title="Xuống dưới"
                                        >
                                          <ArrowDown size={13} aria-hidden="true" />
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveMenuStopId(null);
                                          setEditingNoteStopId(isEditingNote ? null : stop.stop_id);
                                          setNoteInput(stop.comment || '');
                                        }}
                                        aria-label={stop.comment ? 'Sửa ghi chú' : 'Thêm ghi chú'}
                                        title={stop.comment ? 'Sửa ghi chú' : 'Thêm ghi chú'}
                                        className={`w-7 h-7 rounded-full text-[#86868B] hover:bg-black/[0.055] hover:text-[#1D1D1F] flex items-center justify-center cursor-pointer transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                                          isEditingNote ? 'opacity-100 bg-black/[0.06] text-[#1D1D1F]' : 'lg:opacity-0 lg:group-hover/stop:opacity-100 lg:group-focus-within/stop:opacity-100 focus-visible:opacity-100'
                                        }`}
                                      >
                                        <MessageCircle size={14} aria-hidden="true" />
                                      </button>

                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveMenuStopId(isMenuOpen ? null : stop.stop_id);
                                        }}
                                        aria-label="Tùy chọn khác"
                                        className={`min-w-[44px] min-h-[44px] lg:min-w-[28px] lg:min-h-[28px] rounded-full text-[#86868B] hover:bg-black/[0.055] hover:text-[#1D1D1F] flex items-center justify-center cursor-pointer transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                                          isMenuOpen ? 'opacity-100 bg-black/[0.06] text-[#1D1D1F]' : 'lg:opacity-0 lg:group-hover/stop:opacity-100 lg:group-focus-within/stop:opacity-100 focus-visible:opacity-100'
                                        }`}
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
                                          data-stop-replacement={stop.stop_id}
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
                                                className={`min-h-[36px] px-2.5 rounded-full border text-xs font-semibold cursor-pointer ${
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

                                  {/* Dòng di chuyển giữa 2 thẻ: chỉ [Icon] km ngắn gọn + nút Xem tuyến liên kết bản đồ */}
                                  {showDistances && nextStop && !isRest && nextStop.stop_type !== 'rest' && (
                                    <TransportSegmentRow
                                      originName={stop.title}
                                      destinationName={nextStop.title}
                                      day={day.day_number}
                                      originId={stop.stop_id || stop.poi_id || ''}
                                      destinationId={nextStop.stop_id || nextStop.poi_id || ''}
                                      distanceKm={transitDistKm}
                                      defaultMode={transportMode}
                                      onLogin={() => setShowGuestSyncPrompt(true)}
                                      isFocusedOnMap={
                                        focusedMapLeg?.day === day.day_number &&
                                        focusedMapLeg.originId === (stop.poi_id || stop.stop_id || '') &&
                                        focusedMapLeg.destinationId === (nextStop.poi_id || nextStop.stop_id || '')
                                      }
                                      onViewOnMap={() => {
                                        const originIdForMap = stop.poi_id || stop.stop_id || '';
                                        const destIdForMap = nextStop.poi_id || nextStop.stop_id || '';
                                        setRightPaneTab('map');
                                        if (mapDayFilter !== day.day_number) {
                                          handleSelectOutlineDay(day.day_number);
                                        }
                                        setFocusedMapLeg({
                                          day: day.day_number,
                                          originId: originIdForMap,
                                          destinationId: destIdForMap,
                                          originStopId: stop.stop_id || stop.poi_id || '',
                                          destinationStopId: nextStop.stop_id || nextStop.poi_id || '',
                                          originName: stop.title,
                                          destinationName: nextStop.title,
                                          originCoords: originLat != null && originLng != null ? [originLat, originLng] : null,
                                          destinationCoords: destLat != null && destLng != null ? [destLat, destLng] : null,
                                        });
                                        if (window.matchMedia('(max-width: 1023px)').matches) setIsMapExpanded(true);
                                        setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
                                      }}
                                    />
                                  )}
                                </div>
                              );
                            })}

                            {activeDrop === day.stops.length && <div className="h-[76px]">{dropPreview}</div>}
                            {dayFatigue.needsRest && !hasLunchBreak && (
                              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
                                <span className="leading-snug">
                                  Ngày {day.day_number} khá dày ({nonRestCount} điểm · ~{dayFatigue.durationHours.toFixed(1)}h). Hệ thống đã chừa khoảng nghỉ giữa các chặng.
                                </span>
                                {plan.days.some((other) => other.day_number !== day.day_number && other.stops.filter((s) => s.stop_type !== 'rest').length < nonRestCount - 1) && (
                                  <button
                                    type="button"
                                    onClick={() => handleRebalanceOverloadedDay(day.day_number)}
                                    className="inline-flex h-7 shrink-0 items-center rounded-full bg-emerald-700 px-3 text-[11px] font-semibold text-white hover:bg-emerald-800 transition cursor-pointer"
                                  >
                                    San bớt sang ngày khác
                                  </button>
                                )}
                              </div>
                            )}
                            {/* 1 nút hành động tối giản cuối ngày (Nghỉ trưa & Tối ưu nằm gọn trong menu ⋯ của ngày) */}
                            <div className="pt-1.5 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveDayAddModal(day.day_number);
                                  setModalTab(ideaPois.length > 0 ? 'ideas' : 'search');
                                  setModalCategory('for-you');
                                  setModalSearch('');
                                  setShowAddIdeasModal(true);
                                }}
                                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.045] transition cursor-pointer"
                              >
                                <Plus size={13} className="text-emerald-700" />
                                <span>Thêm điểm</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Thanh điều hướng cuối danh sách: chế độ xem 1 ngày vs tất cả ngày */}
              {typeof mapDayFilter === 'number' ? (
                <div className="no-print pt-1 flex flex-wrap items-center justify-between gap-2">
                  {mapDayFilter > 1 ? (
                    <button
                      type="button"
                      onClick={() => handleSelectOutlineDay(Math.max(1, mapDayFilter - 1))}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-white ring-1 ring-black/[0.06] text-xs font-medium text-neutral-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:ring-black/[0.14] transition cursor-pointer"
                    >
                      <ChevronLeft size={13} aria-hidden="true" />
                      <span>Ngày trước</span>
                    </button>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                  {mapDayFilter >= plan.days.length ? (
                    <button
                      type="button"
                      disabled={plan.days.length >= 31}
                      onClick={() => {
                        if (plan.days.length >= 31) return;
                        const nextDayNumber = plan.days.length + 1;
                        handleAddDay();
                        handleSelectOutlineDay(nextDayNumber);
                      }}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-white ring-1 ring-black/[0.06] text-xs font-medium text-neutral-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:ring-black/[0.14] disabled:opacity-40 transition cursor-pointer disabled:cursor-default"
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Thêm ngày</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectOutlineDay(Math.min(plan.days.length, mapDayFilter + 1))}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-white ring-1 ring-black/[0.06] text-xs font-medium text-neutral-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:ring-black/[0.14] transition cursor-pointer"
                    >
                      <span>Ngày tiếp theo</span>
                      <ChevronRight size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="no-print pt-2 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={handleAddDay}
                    className="inline-flex items-center gap-2 h-9 px-4 rounded-full bg-white ring-1 ring-black/[0.07] hover:ring-black/[0.16] shadow-[0_1px_2px_rgba(0,0,0,0.04)] text-xs font-semibold text-neutral-800 transition cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Thêm Ngày {plan.days.length + 1}</span>
                  </button>
                </div>
              )}
            </div>
            )}
            </div>
          </section>
          )}
        </div>

        {/* ════════════════════════════════════════════════════════
            CỘT PHẢI (~45%): TẤM THẺ NỔI CÁCH VIỀN (BẢN ĐỒ / GỢI Ý / DI CHUYỂN / AI)
        ════════════════════════════════════════════════════════ */}
        {!isDrawerMode && (
          <aside
            className={`${
              activeTab === 'calendar' && hideRightPaneInCalendar && !isMapExpanded
                ? 'hidden'
                : isMapExpanded
                  ? 'flex flex-1 w-full pb-24 lg:pb-4 p-3 lg:py-4 lg:px-6'
                  : 'planner-aside--split hidden lg:flex lg:flex-1 min-w-[360px] p-3 lg:py-4 lg:pr-6 lg:pl-2'
            } gt-floating-map-shell isolate z-0 h-full flex-col overflow-hidden`}
            aria-label="Bản đồ, gợi ý địa điểm và công cụ hỗ trợ"
            data-purpose="right-panel-container"
            data-planner-map-surface="true"
          >
            <div className="gt-floating-map-surface flex-1 min-h-0 flex flex-col overflow-hidden">
            {(rightPaneTab === 'transport' || rightPaneTab === 'ai') && (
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
                {rightPaneTab === 'transport' && (
                  <span className="text-xs font-semibold text-[#6E6E73] whitespace-nowrap">
                    Di chuyển
                  </span>
                )}
              </div>
            )}

            <div className="min-h-0 flex-1 flex flex-col overflow-hidden">
              {/* Giữ nguyên instance Map đầy khung bên phải khi chuyển Danh sách/Lịch giờ hoặc mở Modal Gợi ý */}
              <div className={rightPaneTab === 'map' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
                <ItineraryMapPanel
                  embeddedInRightColumn
                  isVisible={rightPaneTab === 'map'}
                  tripId={trip.id}
                  mapPurpose="itinerary"
                  isDetailOpen={false}
                  detailPanel={undefined}
                  isMapExpanded={isMapExpanded}
                  onToggleExpand={handleToggleMapExpand}
                  mapDayFilter={mapDayFilter}
                  onChangeMapDayFilter={handleSelectOutlineDay}
                  days={plan.days}
                  pois={mapPois.length > 0 ? mapPois : ideasMapPois}
                  selectedMapPoiId={selectedMapPoiId}
                  hoveredStopId={hoveredStopId}
                  onSelectPoi={handleMapSelectPoi}
                  onOpenDetail={handleMapOpenDetail}
                  transportMode={transportMode}
                  priorityProfile={tradeoffMode === 'green_local' ? 'eco_priority' : tradeoffMode === 'budget' ? 'budget_constrained' : 'fastest'}
                  onDayRouteMetrics={handleDayRouteMetrics}
                  onDayRouteSegments={handleDayRouteSegments}
                  focusedLeg={focusedMapLeg}
                  onClearFocusedLeg={handleClearFocusedMapLeg}
                  routeOptimizeSuggestion={activeDayRouteOptimization}
                  onOpenRouteOptimize={handleOpenActiveRouteOptimize}
                  onHoverPoi={setHoveredStopId}
                  savedIds={savedIds}
                  pendingIds={pendingIds}
                  onToggleFavorite={handleMapToggleFavorite}
                  tripIdeas={tripIdeas}
                  onToggleAddTrip={handleToggleIdeaInTrip}
                  routeCoordinates={routeCoordinates}
                  numberedOrderMap={numberedOrderMap}
                  routeDurationText={routeDurationText}
                />
              </div>

              {rightPaneTab === 'transport' && (
                <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 auto-hide-scrollbar space-y-3">
                  {hasPlannedStops ? (
                    <>
                      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          Mô hình mặc định: ~{tripRouteSummary.totalRoadKm.toFixed(1)} km
                        </span>
                        <span className="font-semibold">
                          <TransportCarbonSummary fallbackGrams={tripRouteSummary.carbon.co2Grams} />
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
                        Hãy thêm địa điểm vào lịch trình hoặc bấm “Gợi ý &amp; xếp lịch” để xem phương tiện và phát thải từng chặng.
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
            </div>
          </aside>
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
          errorMessage={tripMetadataError}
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
          errorMessage={tripMetadataError}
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

      {!isDrawerMode && isSuggestionsModalOpen && !selectedDetailPoiId && (
        <AppModalShell
          title="Gợi ý địa điểm"
          titleId="planner-suggestions-modal-title"
          closeLabel="Đóng"
          onClose={closeSuggestionsModal}
          maxWidthClass="max-w-[820px] h-[min(680px,calc(100dvh-2rem))]"
          zIndexClass="z-[1000]"
          bodyClassName="pb-6 auto-hide-scrollbar"
          headerExtra={
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <p className="text-xs text-[#6E6E73]">
                {selectedSuggestionPack
                  ? `${selectedSuggestionPack.title} · bấm + để lưu vào Ý tưởng`
                  : `Gợi ý theo sở thích chuyến đi ${trip.destination || 'của bạn'} · chọn gói để xem địa điểm`}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    closeSuggestionsModal();
                    setActiveDayAddModal(null);
                    setModalTab('search');
                    setShowAddIdeasModal(true);
                  }}
                  aria-label="Tìm thêm địa điểm"
                  title="Tìm thêm địa điểm"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/[0.045] hover:bg-black/[0.085] text-neutral-800 transition cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  <Search size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          }
        >
          <section
            ref={recommendationsSectionRef}
            className="planner-ideas-pane planner-ideas-modal-body no-print space-y-5 bg-white"
            aria-label="Gợi ý địa điểm"
          >
              <section aria-label="Địa điểm phù hợp với chuyến đi của bạn" aria-live="polite">
                {isScheduleRecommendationsLoading ? (
                  <p className="flex min-h-24 items-center justify-center gap-2 rounded-xl bg-white px-3 text-sm text-neutral-700" role="status">
                    <RefreshCw size={15} className="animate-spin" aria-hidden="true" />
                    Đang tải gợi ý địa điểm…
                  </p>
                ) : recommendationFetchError ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-3">
                    <p className="text-sm text-amber-950">Chưa tải được gợi ý địa điểm phù hợp. Bạn có thể thử lại hoặc tự khám phá thêm.</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setRecommendationRetryKey((value) => value + 1)}
                        className="min-h-10 rounded-full border border-amber-800 px-3 text-sm font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-800"
                      >
                        Thử tải lại gợi ý
                      </button>
                      <button
                        type="button"
                        onClick={() => { closeSuggestionsModal(); setModalTab('search'); setShowAddIdeasModal(true); }}
                        className="min-h-10 rounded-full bg-neutral-900 px-3 text-sm font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                      >
                        Khám phá địa điểm
                      </button>
                    </div>
                  </div>
                ) : recommendationResults.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-3 py-3">
                    <p className="text-sm text-neutral-700">Chưa có địa điểm phù hợp với thông tin chuyến đi này. Bạn vẫn có thể tìm và chọn địa điểm khác.</p>
                    <button
                      type="button"
                      onClick={() => { closeSuggestionsModal(); setModalTab('search'); setShowAddIdeasModal(true); }}
                      className="min-h-10 rounded-full bg-neutral-900 px-3 text-sm font-semibold text-white hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      Khám phá địa điểm
                    </button>
                  </div>
                ) : (
                  <>
                    {!selectedSuggestionPack ? (
                      suggestionPacks.length === 0 ? (
                        <p className="py-4 text-sm text-neutral-600" role="status">
                          Các gợi ý đã tải đều có trong lịch. Bạn có thể xem thêm địa điểm nếu còn kết quả.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                          {suggestionPacks.map((pack) => (
                            <button
                              key={pack.id}
                              type="button"
                              onClick={() => setSelectedSuggestionPackId(pack.id)}
                              className="group flex flex-col overflow-hidden rounded-[20px] bg-[#F5F5F7]/75 p-2.5 text-left ring-1 ring-black/[0.05] transition-all duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-md hover:ring-black/[0.1] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                            >
                              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[14px] bg-neutral-200">
                                <PoiImage
                                  src={pack.previewImages[0] || null}
                                  alt={pack.title}
                                  poiId={pack.pois[0]?.id}
                                  poiName={pack.pois[0]?.name}
                                  category={pack.pois[0]?.category}
                                  city={pack.pois[0]?.city}
                                  fallbackMode="neutral"
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                />
                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
                                <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                                  <span className="inline-flex items-center rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-900 shadow-xs">
                                    {pack.pois.length} địa điểm
                                  </span>
                                  {pack.matchesPreference && (
                                    <span className="inline-flex items-center rounded-full bg-emerald-700/95 px-2 py-0.5 text-[10.5px] font-semibold text-white shadow-xs">
                                      Hợp sở thích
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-start justify-between gap-2 px-1 pt-2.5 pb-1">
                                <div className="min-w-0">
                                  <h4 className="text-[15px] font-semibold tracking-tight text-neutral-950 group-hover:text-emerald-800 transition-colors">
                                    {pack.title}
                                  </h4>
                                  <p className="mt-0.5 line-clamp-1 text-xs text-neutral-600">
                                    {pack.subtitle}
                                  </p>
                                </div>
                                <ChevronRight size={16} className="mt-0.5 shrink-0 text-neutral-400 group-hover:text-emerald-700 transition-colors" aria-hidden="true" />
                              </div>
                            </button>
                          ))}
                        </div>
                      )
                    ) : (
                      <>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedSuggestionPackId(null)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#F5F5F7] hover:bg-black/[0.08] px-3 text-xs font-semibold text-neutral-800 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                          >
                            <ChevronLeft size={14} aria-hidden="true" />
                            <span>Tất cả gói gợi ý</span>
                          </button>
                          <span className="text-xs font-medium text-[#6E6E73]">
                            {selectedSuggestionPack.title} · {selectedSuggestionPack.pois.length} địa điểm
                          </span>
                        </div>
                        <div className="planner-recommendation-grid">
                          {recommendationCards.every((poi) => scheduledPoiIds.has(poi.id)) && (
                            <p className="col-span-full py-4 text-sm text-neutral-600" role="status">Các gợi ý đã tải đều có trong lịch. Bạn có thể xem thêm địa điểm nếu còn kết quả.</p>
                          )}
                          {recommendationCards.map((poi) => (!scheduledPoiIds.has(poi.id) && (
                            selectedSuggestionPack.poiIds.has(poi.id) ? (
                              <RecommendationPoiCard
                                key={poi.id}
                                poi={poi}
                                estimatedCost={poi.recommendationEstimatedCost}
                                isAdded={selectedTripPoiIds.has(poi.id)}
                                isInSchedule={scheduledPoiIds.has(poi.id)}
                                onOpenDetail={(poiId, trigger) => openPoiDetail(poiId, trigger)}
                                onHover={setHoveredStopId}
                                onExplain={() => {
                                  recordViewedTripPoi(poi.id);
                                  setExplanationPoi(poi);
                                }}
                                onAdd={() => handleToggleIdeaInTrip(poi.id, 'add')}
                              />
                            ) : null
                          )))}
                        </div>
                      </>
                    )}
                    {recommendationRefreshNotice && (
                      <p className="mt-3 text-center text-sm text-neutral-700" role="status" aria-live="polite">
                        {recommendationRefreshNotice}
                      </p>
                    )}
                    {recommendationHasMore ? (
                      <div className="mt-3 flex flex-col items-center gap-2">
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
                          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-800 bg-white px-5 text-sm font-semibold text-emerald-950 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                        >
                          {isFetchingMoreRecommendations && <RefreshCw size={15} className="animate-spin" aria-hidden="true" />}
                          {isFetchingMoreRecommendations
                            ? 'Đang tải thêm địa điểm…'
                            : recommendationMoreError ? 'Thử tải thêm' : 'Xem thêm địa điểm'}
                        </button>
                      </div>
                    ) : currentRecommendationPage && currentRecommendationPage.total > 0 ? (
                      <p className="mt-3 text-center text-sm text-neutral-700" role="status">
                        Đã hiển thị hết các địa điểm đủ điều kiện.
                      </p>
                    ) : null}
                  </>
                )}
              </section>

              <section className="border-t border-black/[0.06] pt-4" aria-label="Có thể bạn sẽ thích">
                <div className="mb-2.5 flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6E73]">Có thể bạn sẽ thích</h3>
                  {hasForYouSignals && unscheduledForYouPois.length > 0 && (
                    <span className="text-[11px] text-[#86868B] truncate">{forYouDescription}</span>
                  )}
                </div>
                {allPois.length === 0 ? (
                  <p className="text-xs text-[#86868B]" role="status">
                    Chưa có dữ liệu địa điểm để hiển thị gợi ý.
                  </p>
                ) : !hasForYouSignals ? (
                  <p className="text-xs text-[#86868B]" role="status">
                    Chọn thêm vài địa điểm ở trên để GreenTrip gợi ý các điểm liên quan gần đó.
                  </p>
                ) : unscheduledForYouPois.length === 0 ? (
                  <p className="text-xs text-[#86868B]" role="status">
                    Chưa tìm thấy địa điểm liên quan thêm cho chuyến đi này.
                  </p>
                ) : (
                  <div className="planner-recommendation-grid">
                    {unscheduledForYouPois.map(({ poi, reason }) => (
                      <RecommendationPoiCard
                        key={poi.id}
                        poi={poi}
                        estimatedCost={poi.estimatedCost}
                        reason={reason}
                        isAdded={selectedTripPoiIds.has(poi.id)}
                        isInSchedule={scheduledPoiIds.has(poi.id)}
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
        </AppModalShell>
      )}

      {showAddIdeasModal && (
        <ItineraryAddPlacesModal
          activeDayAddModal={activeDayAddModal}
          modalTab={modalTab}
          onChangeModalTab={setModalTab}
          ideaPoisCount={
            activeDayAddModal !== null
              ? unscheduledIdeaPois.length
              : ideaPois.filter((p) => matchesTripCityScope(p.city)).length
          }
          savedCount={savedCount}
          modalCity={modalCity}
          allowedCityScope={tripCityScope}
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
            openPoiDetail(poiId);
          }}
          onViewPoi={recordViewedTripPoi}
          onSubmitSearch={recordTripSearch}
          onAddToDay={handleAddIdeaToDay}
          onToggleIdeaInTrip={handleToggleIdeaInTrip}
          onSubmitCustomIdea={handleAddCustomIdea}
          onResetFilters={() => {
            setModalCategory('for-you');
            setModalSearch('');
            setModalCity(tripCityScope);
          }}
        />
      )}

      {selectedDetailPoiId && detailPanel && (
        <div
          className="no-print absolute inset-0 z-[1350] flex flex-col overflow-hidden bg-white animate-fadeIn"
          data-purpose="planner-workspace-detail-overlay"
        >
          {detailPanel}
        </div>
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
      {draggedIdeaId && dragPoint && createPortal(<div className="pointer-events-none fixed z-[9000] max-w-60 truncate rounded-xl bg-white px-3 py-2 text-xs font-semibold text-emerald-900 shadow-lg ring-1 ring-emerald-700/25" style={{ left: dragPoint.x + 16, top: dragPoint.y + 16 }}>{poiById.get(draggedIdeaId)?.name || plan.days.flatMap(day => day.stops).find(stop => `stop:${stop.stop_id}` === draggedIdeaId)?.title}</div>, document.body)}
      {optimizationPreview && (
        <Suspense fallback={null}>
          <OptimizationPreviewModal
            preview={optimizationPreview}
            pois={poiById}
            peopleCount={trip.peopleCount || 2}
            stale={!sameItineraryContent(plan, optimizationPreview.basePlan)}
            onClose={() => setOptimizationPreview(null)}
            onApply={applyOptimizationPreview}
            onChangePacing={
              optimizationPreview.pacing
                ? (level) => (optimizationPreview.ideasOnlyMode ? openIdeasScheduler(level) : runSmartSchedule(level))
                : undefined
            }
            preferLocalAuthentic={preferLocalAuthentic}
            transportMode={transportMode}
          />
        </Suspense>
      )}
      {isChecklistModalOpen && (
        <Suspense fallback={null}>
          <EcoPackingChecklistModal
            trip={trip}
            isOpen={isChecklistModalOpen}
            onClose={() => setIsChecklistModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
    </TransportWorkspaceProvider>
  );
}
