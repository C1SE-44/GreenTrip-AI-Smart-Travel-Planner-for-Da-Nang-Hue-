import '@phosphor-icons/web/fill';
import '@phosphor-icons/web/bold';
import '@/styles/workspace-surfaces.css';
import { CalendarPlus, Compass, Heart, Home, Leaf, Plus, ShieldCheck } from 'lucide-react';
import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
const TripOverviewView = lazy(() => import('@/components/planner/TripOverviewView'));
const TripItineraryView = lazy(() => import('@/components/planner/TripItineraryView'));
import TripCoverCard from '@/components/planner/TripCoverCard';
const CreateTripCopilotModal = lazy(() => import('@/components/planner/CreateTripCopilotModal'));
const IdeationChatView = lazy(() => import('@/components/planner/IdeationChatView'));
import type { CopilotDayOutline, CopilotTripMessage } from '@/components/planner/copilotTripData';
import type { PoiCategory, PoiCity, Poi } from '@/data/pois';
import { normalizePois, isCuratedHighlight, evaluateLocalAuthentic } from '@/data/pois';
import {
  EXPERIENCE_GROUPS,
  isExperienceGroupId,
  matchesExperienceGroup,
  type ExperienceGroupId,
} from '@/data/experienceGroups';
import ExplorePoiCard from '@/components/explore/ExplorePoiCard';
import {
  CITY_CENTERS,
  formatTripBudgetLabel,
  getDistanceFromLatLonInKm,
  matchesTimeOfDay,
  rankPoisForYou,
  resolveTripCoverImage,
  type ExploreTabId,
  type UserTrip,
} from '@/components/explore/exploreUtils';
export { SEEDED_SAMPLE_TRIPS } from '@/components/explore/exploreUtils';
export type { ExploreTabId, UserTrip };
const PoiMap = lazy(() => import('@/components/poi/PoiMap'));
import { isPoiInsideBounds, type MapViewportBounds } from '@/components/poi/mapBounds';
const PoiDetailSection = lazy(() => import('@/components/poi/PoiDetailSection'));
import PoiImage from '@/components/ui/PoiImage';
const SavedPlacesView = lazy(() => import('@/components/saved/SavedPlacesView'));
import BuildTripFromCollectionModal from '@/components/saved/BuildTripFromCollectionModal';
import { rebaseSavedCollectionPlan } from '@/utils/savedCollectionScheduler';
import AddToTripModal from '@/components/planner/AddToTripModal';
import FeasibilityWarningDialog from '@/components/planner/FeasibilityWarningDialog';
import {
  evaluateTripFeasibility,
  hasSignificantRiskIncrease,
  requiresFeasibilityConfirmation,
  type FeasibilityResult,
} from '@/utils/tripFeasibility';
import { computeToggledTripPlaces, getTripIdeaIds } from '@/components/planner/tripIdeaSelection';
import {
  alignItineraryToTrip,
  buildItineraryFromOutline,
  cachePendingItinerary,
  clearLocalTripCaches,
  getTripItinerary,
  recordSyncedTripUpdatedAt,
  sameItineraryContent,
  saveTripItineraryWithStatus,
  stopFromPoi,
  claimGuestTrip,
  type TripItinerary,
} from '@/services/itineraryService';
import { suggestNextStopTimeSlot } from '@/utils/itineraryCoreUx';
import HomeDashboardView from '@/components/home/HomeDashboardView';
import { buildExploreHref, readExploreSearch, buildPlannerHref, readPlannerLocation } from '@/components/explore/exploreNavigation';
import type { TripPackageLaunch } from '@/components/home/tripPackages';
import AccountMenu from '@/components/account/AccountMenu';
const ProfileSettingsPage = lazy(() => import('@/components/account/ProfileSettingsPage'));
import { useSavedPlaces } from '@/context/SavedPlacesContext';
import { PoiCardSkeleton } from '@/components/ui/Skeleton';
import WorkspaceLoadingState from '@/components/ui/WorkspaceLoadingState';
import GreenGuideAssistant from '@/components/ui/GreenGuideAssistant';
import LoginModal from '@/components/auth/LoginModal';
import OnboardingModal from '@/components/auth/OnboardingModal';
import ConfirmDeleteModal from '@/components/ui/ConfirmDeleteModal';
import MobileNotchedTabBar from '@/components/layout/MobileNotchedTabBar';
import { AppPillButton, AppSectionHeader } from '@/components/ui';
import { clearAuthSession, getMe, getAccessToken, type UserProfile } from '@/services/auth';
import { deleteMyTrip, getMyTrips, updateMyTrip, type UpdateMyTripPayload } from '@/services/tripService';
import { canonicalIsoDate } from '@/utils/tripDates';
import {
  deriveOnboardingDefaults,
  markOnboardingCompleted,
  ONBOARDING_UPDATED_EVENT,
  readOnboardingProfile,
  shouldLaunchOnboardingOnNewAccount,
} from '@/utils/onboardingProfile';
import { readGuestSaveIntent } from '@/services/guestSaveIntent';
import {
  extractTripMetadata,
  loadAccountTrips,
  loadCachedAccountTrips,
  loadGuestTrips,
  saveGuestTrips,
  tripStorageKey,
  writeGuestTrips,
} from '@/utils/accountTrips';
import { getAllPois, clearAllPoisCache, matchesPoiSearch, scorePoiSearchMatch } from '@/services/poi';
import ExploreFilterModal, {
  type ExploreFilterValues,
  type PoiCategoryFilter,
  DEFAULT_FILTER_VALUES,
  matchesPoiSubCategory,
  matchesPoiFeature,
} from '@/components/poi/ExploreFilterModal';
import {
  computePoiWeightedScore,
  ECO_PRIORITY_WEIGHT_MAP,
  isPoiEcoCertified,
  isPoiGreenTransit,
} from '@/services/poi';


type CityFilter = 'all' | PoiCity;
type CategoryFilter = 'all' | PoiCategory;

interface AddToTripSelection {
  poiIds: string[];
  label?: string;
}

const TAB_DISPLAY_LABELS: Record<string, string> = {
  'for-you': 'Cho bạn',
  'quan-an': 'Ẩm thực',
  'di-tich': 'Di tích',
  'canh-quan': 'Thiên nhiên',
  'chua': 'Tâm linh',
  'luu-tru': 'Lưu trú',
};

export const TABS: { id: ExploreTabId; label: string }[] = [
  { id: 'for-you', label: 'Dành cho bạn' },
  { id: 'quan-an', label: 'Ẩm thực & Cafe' },
  { id: 'di-tich', label: 'Di tích & Lịch sử' },
  { id: 'canh-quan', label: 'Cảnh quan & Thiên nhiên' },
  { id: 'chua', label: 'Chùa & Tâm linh' },
  { id: 'luu-tru', label: 'Lưu trú xanh' },
];

export default function ExplorePage({ initialView = 'explore' }: { initialView?: 'home' | 'explore' | 'trips' | 'saved' | 'chat' | 'profile' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { savedIds, collections: savedCollections, pendingIds, openCollectionPicker } = useSavedPlaces();
  const [viewMode, setViewMode] = useState<'home' | 'explore' | 'trips' | 'saved' | 'chat' | 'profile'>(initialView);
  const [activeOverviewTrip, setActiveOverviewTrip] = useState<UserTrip | null>(null);
  const [isTripCopilotOpen, setIsTripCopilotOpen] = useState(false);
  const [tripCopilotPlan, setTripCopilotPlan] = useState<TripItinerary | null>(null);
  const [tripCopilotPlanUpdate, setTripCopilotPlanUpdate] = useState<{ version: number; tripId: string; plan: TripItinerary } | null>(null);
  const [isCreateTripModalOpen, setIsCreateTripModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [onboardingDefaults, setOnboardingDefaults] = useState(() =>
    deriveOnboardingDefaults(readOnboardingProfile()),
  );
  const [ideationDraft, setIdeationDraft] = useState<{
    initialPrompt: string;
    chatHistory: CopilotTripMessage[];
    itineraryOutline?: CopilotDayOutline[];
  } | null>(null);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [addToTripSelection, setAddToTripSelection] = useState<AddToTripSelection | null>(null);
  const [pendingAddToTripPoiIds, setPendingAddToTripPoiIds] = useState<string[] | null>(null);
  const [pendingPackageLaunch, setPendingPackageLaunch] = useState<TripPackageLaunch | null>(null);

  const [selectedTripForDetails, setSelectedTripForDetails] = useState<UserTrip | null>(null);
  const [activeTripSubTab, setActiveTripSubTab] = useState<'ideas' | 'itinerary' | 'calendar'>('itinerary');
  const [plannerSelectedDay, setPlannerSelectedDay] = useState<number | 'all'>('all');

  useEffect(() => {
    setPlannerSelectedDay('all');
  }, [selectedTripForDetails?.id, activeOverviewTrip?.id]);

  useEffect(() => {
    setViewMode(initialView);
  }, [initialView]);

  useEffect(() => {
    const refreshOnboarding = () =>
      setOnboardingDefaults(deriveOnboardingDefaults(readOnboardingProfile()));
    window.addEventListener(ONBOARDING_UPDATED_EVENT, refreshOnboarding);
    return () => window.removeEventListener(ONBOARDING_UPDATED_EVENT, refreshOnboarding);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const onboardingPrompt = params.get('onboardingPrompt');
    if (onboardingPrompt && onboardingPrompt.trim()) {
      setIdeationDraft({ initialPrompt: onboardingPrompt.trim(), chatHistory: [] });
      setIsCreateTripModalOpen(true);
      params.delete('onboardingPrompt');
      const nextSearch = params.toString();
      navigate(`${location.pathname}${nextSearch ? `?${nextSearch}` : ''}`, { replace: true });
    }
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    if (initialView !== 'chat') return;
    const q = new URLSearchParams(location.search).get('q');
    if (q && q.trim()) {
      setPendingChatPrompt(q.trim());
    }
  }, [initialView, location.search]);

  useEffect(() => {
    if (initialView !== 'saved') return;
    const checkSavedPageAccess = () => {
      if (!(localStorage.getItem('access_token') || sessionStorage.getItem('access_token'))) {
        setGuestLoginMode('register');
        setGuestLoginMessage('Đăng ký hoặc đăng nhập để dùng Yêu thích và Bộ sưu tập.');
      }
    };
    checkSavedPageAccess();
    window.addEventListener('auth-change', checkSavedPageAccess);
    return () => window.removeEventListener('auth-change', checkSavedPageAccess);
  }, [initialView]);

  const [userTrips, setUserTrips] = useState<UserTrip[]>([]);
  const [pendingDeleteTrip, setPendingDeleteTrip] = useState<UserTrip | null>(null);
  const [tripsDestinationFilter, setTripsDestinationFilter] = useState<'all' | 'Đà Nẵng' | 'Huế'>('all');
  const [tripsOwner, setTripsOwner] = useState<string | null>(null);
  const [tripLoadError, setTripLoadError] = useState<string | null>(null);
  const quickLaunchTripRef = useRef<UserTrip | null>(null);
  const handledPlannerLocationRef = useRef<string | null>(null);

  const [search, setSearch] = useState('');
  const [mapAreaBounds, setMapAreaBounds] = useState<MapViewportBounds | null>(null);
  const [cityFilter, setCityFilter] = useState<CityFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [activeTab, setActiveTab] = useState<ExploreTabId>('for-you');
  const [selectedExperienceGroup, setSelectedExperienceGroup] = useState<ExperienceGroupId | null>(null);
  const expandedSectionCount: Record<string, number> = {};
  // 1. POI hiển thị ô cơ bản trên bản đồ khi người dùng bấm vào
  const [selectedMapPoiId, setSelectedMapPoiId] = useState<string | null>(null);
  // 2. POI hiển thị bảng chi tiết sâu toàn màn hình (PoiDetailSection)
  const [fullDetailPoiId, setFullDetailPoiId] = useState<string | null>(null);
  const [hoveredPoiId, setHoveredPoiId] = useState<string | null>(null);

  useEffect(() => {
    setFullDetailPoiId(null);
  }, [viewMode, location.pathname]);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleDebouncedHover = useCallback((id: string | null) => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (!id) {
      hoverTimerRef.current = setTimeout(() => {
        setHoveredPoiId(null);
      }, 120);
      return;
    }
    setHoveredPoiId(id);
  }, []);
  const addedTrips = useMemo(
    () => new Set(userTrips.flatMap((trip) => getTripIdeaIds(trip))),
    [userTrips],
  );

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [mobileExplorePane, setMobileExplorePane] = useState<'list' | 'map'>('list');
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const syncViewport = () => setIsDesktopViewport(media.matches);
    syncViewport();
    media.addEventListener('change', syncViewport);
    return () => media.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    if (viewMode !== 'explore') {
      setMobileExplorePane('list');
    }
  }, [viewMode]);

  const handleOpenTripsView = () => {
    setIsTripCopilotOpen(false);
    setViewMode('trips');
    setSelectedTripForDetails(null);
    setActiveOverviewTrip(null);
    setActiveTripSubTab('ideas');
    navigate('/trips');
  };

  const openTripWorkspace = (trip: UserTrip, mode: 'itinerary' | 'ideas' | 'calendar' = 'itinerary') => {
    setActiveOverviewTrip(trip);
    setSelectedTripForDetails(mode === 'itinerary' ? trip : null);
    setActiveTripSubTab(mode);
    navigate(buildPlannerHref(trip.id, mode));
  };

  useEffect(() => {
    if (initialView !== 'saved' && initialView !== 'profile') return;
    const media = window.matchMedia('(max-width: 767px)');
    const updateSidebar = () => setIsSidebarCollapsed(media.matches);
    updateSidebar();
    media.addEventListener('change', updateSidebar);
    return () => media.removeEventListener('change', updateSidebar);
  }, [initialView]);

  const isPlannerDetailActive =
    viewMode === 'trips' &&
    (activeTripSubTab === 'itinerary' || activeTripSubTab === 'ideas' || activeTripSubTab === 'calendar') &&
    Boolean(selectedTripForDetails || activeOverviewTrip);
  const wasPlannerDetailActiveRef = useRef(false);

  useEffect(() => {
    if (isPlannerDetailActive && !wasPlannerDetailActiveRef.current) {
      setIsSidebarCollapsed(true);
    } else if (!isPlannerDetailActive && wasPlannerDetailActiveRef.current) {
      const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
      if (isDesktop) setIsSidebarCollapsed(false);
    }
    wasPlannerDetailActiveRef.current = isPlannerDetailActive;
  }, [isPlannerDetailActive]);

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => !prev);
    setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 320);
  };

  const toggleAddTrip = (id: string) => setAddToTripSelection({
    poiIds: [id],
    label: allPois.find((poi) => poi.id === id)?.name,
  });

  const addAlbumToTrip = (poiIds: string[], albumName: string) => {
    const uniquePoiIds = Array.from(new Set(poiIds));
    if (uniquePoiIds.length === 0) return;
    setAddToTripSelection({
      poiIds: uniquePoiIds,
      label: `Toàn bộ album “${albumName}” · ${uniquePoiIds.length} địa điểm`,
    });
  };

  const [schedulingTripKey, setSchedulingTripKey] = useState<string | null>(null);
  const [pendingFeasibilityAction, setPendingFeasibilityAction] = useState<
    | { kind: 'add-to-trip'; tripId: string; poiIds: string[]; dayNumber?: number; result: FeasibilityResult }
    | { kind: 'create-trip'; trip: UserTrip; openInItinerary?: boolean; result: FeasibilityResult }
    | null
  >(null);

  const checkFeasibilityRiskOnAdd = (tripId: string, poiIds: string[], dayNumber?: number): FeasibilityResult | null => {
    const targetTrip = userTrips.find((item) => item.id === tripId);
    if (!targetTrip) return null;
    try {
      const beforeIds = Array.from(new Set(getTripIdeaIds(targetTrip)));
      const afterIds = Array.from(new Set([...beforeIds, ...poiIds]));
      const before = evaluateTripFeasibility(targetTrip, beforeIds, allPois, []);
      const after = evaluateTripFeasibility(targetTrip, afterIds, allPois, []);
      if (hasSignificantRiskIncrease(before, after)) {
        setPendingFeasibilityAction({ kind: 'add-to-trip', tripId, poiIds, dayNumber, result: after });
        return after;
      }
    } catch {
      return null;
    }
    return null;
  };

  const commitTripPlacesAsync = async (tripId: string, poiIds: string[], allPlacesAlreadySaved: boolean): Promise<boolean> => {
    if (poiIds.length === 0) return true;
    const previousTrip = selectedTripForDetails?.id === tripId
      ? selectedTripForDetails
      : activeOverviewTrip?.id === tripId
        ? activeOverviewTrip
        : userTrips.find((item) => item.id === tripId);
    if (!previousTrip) return false;

    const resolvePoiId = (value: string) => allPois.find((poi) =>
      poi.id === value || poi.name.toLocaleLowerCase('vi-VN') === value.toLocaleLowerCase('vi-VN')
    )?.id || value;
    const { ideas, savedPlaces } = computeToggledTripPlaces(previousTrip, poiIds, allPlacesAlreadySaved, resolvePoiId);
    const nextTrip: UserTrip = { ...previousTrip, ideas, savedPlaces };

    const applyTripSnapshot = (snapshot: UserTrip) => {
      setUserTrips((prev) => prev.map((trip) => (trip.id === tripId ? snapshot : trip)));
      setActiveOverviewTrip((current) => (current?.id === tripId ? snapshot : current));
      setSelectedTripForDetails((current) => (current?.id === tripId ? snapshot : current));
    };

    applyTripSnapshot(nextTrip);
    try {
      await persistPlannerTripMetadata(nextTrip, { previousTripOverride: previousTrip });
      return true;
    } catch (err) {
      const apiErr = err as { status?: number; detail?: string; message?: string };
      // New local draft trips may not exist on /my-trips until the itinerary first saves.
      if (apiErr.status === 404 || apiErr.status === 410) {
        return true;
      }
      applyTripSnapshot(previousTrip);
      setTripLoadError(apiErr.detail || apiErr.message || 'Chưa lưu được địa điểm vào chuyến đi. Vui lòng thử lại.');
      return false;
    }
  };

  const commitTripPlaces = (tripId: string, poiIds: string[], allPlacesAlreadySaved: boolean) => {
    void commitTripPlacesAsync(tripId, poiIds, allPlacesAlreadySaved);
  };

  const commitTripPlacesToDay = async (tripId: string, dayNumber: number, poiIds: string[]): Promise<boolean | string> => {
    if (poiIds.length === 0) return true;
    const targetTrip = selectedTripForDetails?.id === tripId
      ? selectedTripForDetails
      : activeOverviewTrip?.id === tripId
        ? activeOverviewTrip
        : userTrips.find((item) => item.id === tripId);
    if (!targetTrip) return 'Không tìm thấy chuyến đi đã chọn.';

    setSchedulingTripKey(`${tripId}:${dayNumber}`);
    try {
      const ideasSaved = await commitTripPlacesAsync(tripId, poiIds, false);
      if (!ideasSaved) return 'Chưa lưu được địa điểm vào Ý tưởng của chuyến đi. Vui lòng thử lại.';

      let baseItinerary: TripItinerary;
      try {
        baseItinerary = await getTripItinerary(tripId);
      } catch (err) {
        const status = typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : null;
        if (status === 404 || (err instanceof Error && err.message.includes('Itinerary not found'))) {
          baseItinerary = buildItineraryFromOutline(targetTrip, allPois);
        } else if (status === 401) {
          return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xếp lịch vào tài khoản.';
        } else if (status === 403 || status === 410) {
          return 'Bạn không có quyền chỉnh sửa chuyến đi này hoặc chuyến đi đã bị xóa.';
        } else {
          const apiErr = err as { detail?: string; message?: string };
          return apiErr.detail || apiErr.message || 'Không tải được lịch trình hiện tại để xếp thêm địa điểm.';
        }
      }

      const aligned = alignItineraryToTrip(baseItinerary, targetTrip).itinerary;
      const resolvedPois = poiIds
        .map((id) => allPois.find((poi) => poi.id === id))
        .filter((poi): poi is Poi => Boolean(poi));
      if (resolvedPois.length === 0) return 'Không tìm thấy thông tin địa điểm để xếp vào ngày.';

      let dayChanged = false;
      const nextDays = aligned.days.map((day) => {
        if (day.day_number !== dayNumber) return day;
        const nextStops = [...day.stops];
        for (const poi of resolvedPois) {
          if (nextStops.some((stop) => stop.poi_id === poi.id)) continue;
          const slot = suggestNextStopTimeSlot(nextStops, poi, day.date);
          const newStop = stopFromPoi(poi, 'manual');
          nextStops.push({
            ...newStop,
            start_time: slot.startTime,
            end_time: slot.endTime,
            duration_minutes: slot.durationMinutes,
            sequence: nextStops.length,
          });
          dayChanged = true;
        }
        if (!dayChanged) return day;
        return { ...day, stops: nextStops.map((s, idx) => ({ ...s, sequence: idx })) };
      });

      if (!dayChanged) return true;
      const nextItinerary: TripItinerary = { ...aligned, days: nextDays };
      try {
        const saveResult = await saveTripItineraryWithStatus(nextItinerary);
        if (saveResult.syncStatus === 'local') {
          return saveResult.syncMessage || 'Đã lưu nháp trên thiết bị nhưng chưa đồng bộ lên tài khoản.';
        }
        setTripCopilotPlan((current) => (current?.trip_id === tripId ? saveResult.itinerary : current));
        return true;
      } catch (err) {
        const apiErr = err as { status?: number; detail?: string; message?: string };
        if (apiErr.status === 409) {
          return 'Lịch trình vừa được cập nhật ở phiên khác. Vui lòng mở chuyến đi và tải lại bản mới nhất.';
        }
        if (apiErr.status === 401) {
          return 'Máy chủ không chấp nhận phiên đăng nhập. Vui lòng đăng nhập lại rồi thử lưu.';
        }
        return apiErr.detail || apiErr.message || 'Chưa đồng bộ được điểm dừng vào lịch ngày. Vui lòng thử lại.';
      }
    } finally {
      setSchedulingTripKey(null);
    }
  };

  const toggleTripSavedPlaces = (tripId: string, poiIds: string[], allPlacesAlreadySaved: boolean): boolean => {
    if (poiIds.length === 0) return true;
    if (allPlacesAlreadySaved) {
      commitTripPlaces(tripId, poiIds, true);
      return true;
    }
    if (checkFeasibilityRiskOnAdd(tripId, poiIds)) {
      return false;
    }
    commitTripPlaces(tripId, poiIds, false);
    return true;
  };

  const addPoisToTripDay = async (tripId: string, dayNumber: number, poiIds: string[]): Promise<boolean | string> => {
    if (poiIds.length === 0) return true;
    if (checkFeasibilityRiskOnAdd(tripId, poiIds, dayNumber)) {
      return false;
    }
    return commitTripPlacesToDay(tripId, dayNumber, poiIds);
  };

  const commitCreatedTrip = (trip: UserTrip, openInItinerary?: boolean) => {
    if (!currentUser && loadGuestTrips(localStorage).some((draft) => draft.id !== trip.id)) {
      requestCreateTrip();
      return false;
    }
    if (!currentUser && !saveGuestTrips(localStorage, [trip])) {
      setTripLoadError('Không lưu được bản nháp trên thiết bị. Kiểm tra quyền lưu trữ hoặc đăng nhập rồi thử lại.');
      return false;
    }
    setUserTrips((prev) => currentUser ? [trip, ...prev] : [trip]);
    const initialItinerary = buildItineraryFromOutline(trip, allPois);
    cachePendingItinerary(initialItinerary);
    void persistTripItinerary(initialItinerary);
    setActiveOverviewTrip(trip);
    setSelectedTripForDetails(trip);
    setActiveTripSubTab(openInItinerary ? 'itinerary' : 'ideas');
    setIsTripCopilotOpen(false);
    setViewMode('trips');
    setPendingAddToTripPoiIds(null);
    setPendingPackageLaunch(null);
    setIdeationDraft(null);
    setIsCreateTripModalOpen(false);
    navigate(buildPlannerHref(trip.id, openInItinerary ? 'itinerary' : 'ideas'));
    return true;
  };

  const confirmFeasibilityAdd = () => {
    if (!pendingFeasibilityAction) return;
    if (pendingFeasibilityAction.kind === 'add-to-trip') {
      if (pendingFeasibilityAction.dayNumber !== undefined) {
        void commitTripPlacesToDay(
          pendingFeasibilityAction.tripId,
          pendingFeasibilityAction.dayNumber,
          pendingFeasibilityAction.poiIds,
        ).then((outcome) => {
          if (typeof outcome === 'string' && outcome.trim()) {
            setTripLoadError(outcome);
          }
        });
      } else {
        commitTripPlaces(pendingFeasibilityAction.tripId, pendingFeasibilityAction.poiIds, false);
      }
    } else {
      commitCreatedTrip(pendingFeasibilityAction.trip, pendingFeasibilityAction.openInItinerary);
    }
    setPendingFeasibilityAction(null);
  };

  const createTripForPois = (poiIds: string[]) => {
    setAddToTripSelection(null);
    setPendingAddToTripPoiIds(poiIds);
    requestCreateTrip();
  };
  const [guestLoginMessage, setGuestLoginMessage] = useState<string | null>(null);
  const [guestLoginMode, setGuestLoginMode] = useState<'login' | 'register'>('login');
  const handleOpenSavedView = () => {
    const hasToken = Boolean(localStorage.getItem('access_token') || sessionStorage.getItem('access_token'));
    if (!currentUser && !hasToken) {
      setGuestLoginMode('register');
      setGuestLoginMessage('Đăng ký hoặc đăng nhập để dùng Yêu thích và Bộ sưu tập.');
      return;
    }
    setViewMode('saved');
    navigate('/saved');
  };
  const requestCreateTrip = () => {
    if (!currentUser && loadGuestTrips(localStorage).length) {
      setGuestLoginMode('login');
      setGuestLoginMessage('Tài khoản Khách chỉ tạo tối đa 1 lịch trình dùng thử. Đăng nhập để tạo thêm nhiều chuyến đi.');
      return;
    }
    setIsCreateTripModalOpen(true);
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [allPois, setAllPois] = useState<Poi[]>([]);
  const [localAuthenticPoiIds, setLocalAuthenticPoiIds] = useState<Set<string> | null>(null);
  const [catalogueNotice, setCatalogueNotice] = useState<string | null>(null);
  const [poiReloadKey, setPoiReloadKey] = useState(0);
  const reloadPois = () => { clearAllPoisCache(); setPoiReloadKey((value) => value + 1); };
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const hasSavedForPlanner = Boolean(currentUser) && (savedIds.size > 0 || savedCollections.length > 0);
  const [profileLoading, setProfileLoading] = useState(true);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [isFilterPopoverOpen, setIsFilterPopoverOpen] = useState(false);
  const [filterValues, setFilterValues] = useState<ExploreFilterValues>(DEFAULT_FILTER_VALUES);
  const [collectionPlannerConfig, setCollectionPlannerConfig] = useState<{
    collectionId?: string | null;
    collectionName?: string | null;
    places?: Poi[] | null;
  } | null>(null);
  const [tripSaveNotice, setTripSaveNotice] = useState<{
    itinerary: TripItinerary;
    message: string;
    status: 'saving' | 'error';
    action?: 'retry' | 'login';
  } | null>(null);
  const [isRetryingTripSave, setIsRetryingTripSave] = useState(false);
  const previousPlannerOwner = useRef<string | null>(null);

  useEffect(() => {
    const owner = currentUser?.user_id ?? null;
    const previous = previousPlannerOwner.current;
    previousPlannerOwner.current = owner;
    if (!previous || previous === owner) return;
    setCollectionPlannerConfig(null);
    setActiveOverviewTrip(null);
    setSelectedTripForDetails(null);
    setTripCopilotPlan(null);
    setTripCopilotPlanUpdate(null);
  }, [currentUser?.user_id]);

  const persistTripItinerary = useCallback(async (itinerary: TripItinerary): Promise<boolean> => {
    setTripSaveNotice({ itinerary, status: 'saving', message: 'Đang lưu chuyến đi lên tài khoản…' });
    try {
      const result = await saveTripItineraryWithStatus(itinerary);
      if (result.syncStatus === 'synced') {
        setTripSaveNotice(null);
        return true;
      }
      if (result.syncStatus === 'guest' || result.syncStatus === 'local') {
        setTripSaveNotice(null);
        return false;
      }

      setTripSaveNotice(null);
      return false;
    } catch (error) {
      const apiError = error as { status?: number; detail?: string; message?: string };
      const detail = apiError.detail || apiError.message || '';
      if (apiError.status === 410 || /đã được xóa/i.test(detail)) {
        setTripSaveNotice(null);
        setUserTrips((prev) => prev.filter((t) => t.id !== itinerary.trip_id));
        setActiveOverviewTrip((current) => (current?.id === itinerary.trip_id ? null : current));
        setSelectedTripForDetails((current) => (current?.id === itinerary.trip_id ? null : current));
        return false;
      }
      const isUnauthorized = apiError.status === 401;
      const isConflict = apiError.status === 409;
      if (!isUnauthorized && !isConflict && apiError.status !== 403) {
        setTripSaveNotice(null);
        return false;
      }
      const message = isUnauthorized
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : isConflict
          ? detail || 'Chuyến đi vừa được cập nhật ở phiên khác. Vui lòng tải lại.'
          : 'Tài khoản hiện tại không có quyền lưu chuyến đi này.';
      setTripSaveNotice({
        itinerary,
        status: 'error',
        action: isUnauthorized ? 'login' : undefined,
        message,
      });
      return false;
    }
  }, []);

  const retryTripItinerarySave = async () => {
    if (!tripSaveNotice || isRetryingTripSave) return;
    if (tripSaveNotice.action === 'login') {
      navigate('/login', { state: { returnTo: buildPlannerHref(tripSaveNotice.itinerary.trip_id) } });
      return;
    }
    if (tripSaveNotice.action !== 'retry') return;
    setIsRetryingTripSave(true);
    try {
      await persistTripItinerary(tripSaveNotice.itinerary);
    } finally {
      setIsRetryingTripSave(false);
    }
  };

  const retryAccountTripsLoad = async () => {
    if (!currentUser) return;
    const ownerId = currentUser.user_id;
    let token: string | null;
    try { token = localStorage.getItem('access_token') || sessionStorage.getItem('access_token'); }
    catch { setTripLoadError('Không đọc được bản nháp trên trình duyệt. Hãy bật lưu trữ rồi thử lại.'); return; }
    const isCurrent = () => {
      try { return token === (localStorage.getItem('access_token') || sessionStorage.getItem('access_token')); }
      catch { return false; }
    };
    setTripLoadError(null);
    try {
      const owned = await loadAccountTrips(localStorage, ownerId, getMyTrips, (trip) => claimGuestTrip(trip, ownerId), isCurrent);
      if (!isCurrent()) return;
      setUserTrips(owned);
      setTripsOwner(currentUser.user_id);
    } catch {
      if (!isCurrent()) return;
      setTripLoadError('Không tải được chuyến đi từ máy chủ. Kiểm tra kết nối rồi thử lại.');
    }
  };

  // The landing sample is already saved with its complete day plan before navigation.
  // Rebuilding from UserTrip here would replace that plan with empty days because it has no outline.
  useEffect(() => {
    const state = location.state as { quickLaunchTrip?: UserTrip } | null;
    const quickTrip = state?.quickLaunchTrip;
    if (!quickTrip || quickLaunchTripRef.current?.id === quickTrip.id) return;

    if (!currentUser && loadGuestTrips(localStorage).some((draft) => draft.id !== quickTrip.id)) return;
    quickLaunchTripRef.current = quickTrip;
    setUserTrips((prev) => [quickTrip, ...prev.filter((trip) => trip.id !== quickTrip.id)]);
    setActiveOverviewTrip(quickTrip);
    setSelectedTripForDetails(quickTrip);
    setActiveTripSubTab('itinerary');
    setViewMode('trips');
    navigate(buildPlannerHref(quickTrip.id), { replace: true, state: null });
  }, [location.state, navigate, currentUser]);

  useEffect(() => {
    if (location.pathname !== '/planner') return;
    const linked = readPlannerLocation(location.search);
    const key = location.key + location.search;
    if (!linked || handledPlannerLocationRef.current === key) return;
    const trip = userTrips.find((item) => item.id === linked.tripId);
    if (!trip) return;
    handledPlannerLocationRef.current = key;
    setActiveOverviewTrip(trip);
    setSelectedTripForDetails(linked.tab === 'ideas' ? null : trip);
    setActiveTripSubTab(linked.tab);
    setViewMode('trips');
  }, [location.pathname, location.search, location.key, userTrips]);

  const [isHovered, setIsHovered] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [thumbTop, setThumbTop] = useState(0);
  const [thumbHeight, setThumbHeight] = useState(0);

  const mainScrollRef = useRef<HTMLDivElement>(null);
  const dragStartYRef = useRef(0);
  const dragStartScrollTopRef = useRef(0);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateThumb = useCallback(() => {
    const el = mainScrollRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollHeight <= clientHeight + 4) {
      setThumbHeight(0);
      return;
    }
    const trackPadding = 12;
    const availableTrack = clientHeight - trackPadding * 2;
    const calculatedHeight = Math.max(36, (clientHeight / scrollHeight) * availableTrack);
    const maxScroll = scrollHeight - clientHeight;
    const maxThumbTop = availableTrack - calculatedHeight;
    const calculatedTop = trackPadding + (scrollTop / maxScroll) * maxThumbTop;

    setThumbHeight(calculatedHeight);
    setThumbTop(calculatedTop);
  }, []);

  const handleScroll = useCallback(() => {
    updateThumb();
    setIsScrolling(true);
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      setIsScrolling(false);
    }, 700);
  }, [updateThumb]);

  const handleThumbMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
    dragStartYRef.current = e.clientY;
    dragStartScrollTopRef.current = mainScrollRef.current?.scrollTop || 0;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const el = mainScrollRef.current;
      if (!el) return;
      const { scrollHeight, clientHeight } = el;
      const trackPadding = 12;
      const availableTrack = clientHeight - trackPadding * 2;
      const calculatedHeight = Math.max(36, (clientHeight / scrollHeight) * availableTrack);
      const maxScroll = scrollHeight - clientHeight;
      const maxThumbTop = availableTrack - calculatedHeight;

      const deltaY = moveEvent.clientY - dragStartYRef.current;
      const scrollRatio = maxScroll / maxThumbTop;
      el.scrollTop = dragStartScrollTopRef.current + deltaY * scrollRatio;
    };

    const onMouseUp = () => {
      setIsDragging(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  useEffect(() => {
    updateThumb();
    const el = mainScrollRef.current;
    if (!el) return;

    const observer = new ResizeObserver(() => {
      updateThumb();
    });
    observer.observe(el);

    window.addEventListener('resize', updateThumb);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateThumb);
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    };
  }, [updateThumb, allPois]);

  useEffect(() => {
    const privateTrips = userTrips.filter((t) => !t.id.startsWith('sample-'));
    if (!currentUser) {
      if (!profileLoading) {
        writeGuestTrips(localStorage, privateTrips);
      }
      return;
    }
    if (!tripsOwner || tripsOwner !== currentUser.user_id) return;
    const storageKey = tripStorageKey(tripsOwner);
    try {
      if (!privateTrips.length && localStorage.getItem(storageKey) === null) return;
      localStorage.setItem(storageKey, JSON.stringify(privateTrips));
    } catch (e) {
      console.error(e);
    }
  }, [userTrips, tripsOwner, currentUser, profileLoading]);

  useEffect(() => {
    if (profileLoading || currentUser) return;
    saveGuestTrips(localStorage, userTrips);
  }, [userTrips, profileLoading, currentUser]);

  useEffect(() => {
    let active = true;
    let profileRequestId = 0;
    let observedToken = getAccessToken();

    async function loadUserProfile() {
      const requestId = ++profileRequestId;
      setProfileLoading(true);
      try {
        const profile = await getMe();
        if (!active || requestId !== profileRequestId) return;
        setCurrentUser(profile);
        try {
          const owned = await loadAccountTrips(
            localStorage, profile.user_id, getMyTrips,
            (trip) => claimGuestTrip(trip, profile.user_id),
            () => active && requestId === profileRequestId,
            loadGuestTrips(localStorage).length > 0 && window.confirm("Lưu lịch trình Khách trên thiết bị này vào tài khoản vừa đăng nhập?"),
          );
          if (!active || requestId !== profileRequestId) return;
          const normalizedOwned = owned.map((t) => {
            const rawTitle = (t.title || '').trim();
            const isBadTitle = !rawTitle || rawTitle.length <= 3 || ['ư', 'a', 'ơi', 'alo'].includes(rawTitle.toLowerCase()) || rawTitle.toLowerCase().startsWith('bắt đầu');
            return {
              ...t,
              title: isBadTitle ? `Chuyến đi ${t.destination || 'Đà Nẵng & Huế'}` : t.title,
image: resolveTripCoverImage(t.image || t.coverImage, t.destination),
            };
          });
          const quickTrip = quickLaunchTripRef.current;
          const mergedPrivate = quickTrip && !normalizedOwned.some((t) => t.id === quickTrip.id)
            ? [quickTrip, ...normalizedOwned]
            : normalizedOwned;
          setUserTrips(mergedPrivate);
          setTripsOwner(profile.user_id);
          setTripLoadError(null);
        } catch {
          if (!active || requestId !== profileRequestId) return;
          const quickTrip = quickLaunchTripRef.current;
          const cachedTrips = loadCachedAccountTrips(localStorage, profile.user_id);
          const restoredTrips = quickTrip && !cachedTrips.some((trip) => trip.id === quickTrip.id)
            ? [quickTrip, ...cachedTrips]
            : cachedTrips;
          setUserTrips(restoredTrips);
          setTripsOwner(profile.user_id);
          setTripLoadError('Không tải được chuyến đi từ máy chủ. Kiểm tra kết nối rồi thử lại.');
        }
      } catch {
        if (active && requestId === profileRequestId) {
          setCurrentUser(null);
          setTripsOwner(null);
          setTripLoadError(null);
          const quickTrip = quickLaunchTripRef.current;
const guestTrips = loadGuestTrips(localStorage);
          const restoredTrips = quickTrip && !guestTrips.some((trip) => trip.id === quickTrip.id)
            ? [quickTrip, ...guestTrips]
            : guestTrips;
          setUserTrips(restoredTrips.slice(0, 1));
        }
      } finally {
        if (active && requestId === profileRequestId) setProfileLoading(false);
      }
    }

    loadUserProfile();

    const onAuthChange = () => {
      observedToken = getAccessToken();
      quickLaunchTripRef.current = null;
      setCurrentUser(null);
      setTripsOwner(null);
      setActiveOverviewTrip(null);
      setSelectedTripForDetails(null);
      setUserTrips([]);
      setTripLoadError(null);
      setAddToTripSelection(null);
      setIsCreateTripModalOpen(false);
      setPendingFeasibilityAction(null);
      setTripSaveNotice(null);
      setGuestLoginMessage(null);
      setCollectionPlannerConfig(null);
      setPendingDeleteTrip(null);
      setPendingPackageLaunch(null);
      setIdeationDraft(null);
      setTripCopilotPlan(null);
      setTripCopilotPlanUpdate(null);
      setProfileLoading(true);
      loadUserProfile();
    };

    const onStorage = () => { if (getAccessToken() !== observedToken) onAuthChange(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('auth-change', onAuthChange);
    return () => {
      active = false;
      window.removeEventListener('auth-change', onAuthChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const handleLogout = () => {
    clearAuthSession();
    quickLaunchTripRef.current = null;
    setCurrentUser(null);
    setTripsOwner(null);
    setActiveOverviewTrip(null);
    setSelectedTripForDetails(null);
    setUserTrips(loadGuestTrips(localStorage));
    navigate('/login', { replace: true });
  };

  useEffect(() => {
    if (viewMode === 'saved' && !profileLoading && !currentUser) {
      setGuestLoginMode('register');
      setGuestLoginMessage('Đăng ký hoặc đăng nhập để dùng Yêu thích và Bộ sưu tập.');
    }
  }, [viewMode, profileLoading, currentUser]);

  const needsPois = initialView !== 'profile';

  useEffect(() => {
    if (!isFilterPopoverOpen) return;
    let active = true;
    void getAllPois({ local_authentic_only: true }).then((response) => {
      if (active) setLocalAuthenticPoiIds(new Set(response.items.map((item) => String(item.id))));
    }).catch(() => { /* Applied local filtering uses the normal error/retry path below. */ });
    return () => { active = false; };
  }, [isFilterPopoverOpen, poiReloadKey]);

  useEffect(() => {
    if (!needsPois) {
      setLoading(false);
      return;
    }

    let active = true;
    let hasVisiblePois = false;

    async function loadPois() {
      try {
        setLoading(true);
        setError(null);
        setCatalogueNotice("Đang cập nhật danh mục địa điểm…");
        // Only the KG-backed local rule needs a server-qualified ID set; other filters use the shared catalogue.
        const [response, local] = await Promise.all([
          getAllPois({}, (items) => {
            if (!active || filterValues.localAuthenticOnly) return;
            hasVisiblePois = items.length > 0;
            setAllPois(normalizePois(items));
            setLoading(false);
          }),
          filterValues.localAuthenticOnly ? getAllPois({ local_authentic_only: true }) : Promise.resolve(null),
        ]);

        const normalized = normalizePois(response.items);
        if (!active) return;
        setAllPois(normalized);
        setCatalogueNotice(null);
        setLocalAuthenticPoiIds(local ? new Set(local.items.map((item) => String(item.id))) : null);
      } catch (loadError) {
        if (!active) return;
        if (hasVisiblePois) {
          setCatalogueNotice('Đang hiện danh mục một phần trên thiết bị. Chưa cập nhật đủ kết quả; bấm để thử lại.');
          setError(null);
        } else {
          setCatalogueNotice(null);
          setError(loadError instanceof Error ? loadError.message : 'Chưa tải được địa điểm. Vui lòng thử lại.');
        }
        if (!hasVisiblePois) setAllPois([]);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadPois();

    return () => {
      active = false;
    };
  }, [needsPois, filterValues.localAuthenticOnly, poiReloadKey]);

  const handleTabChange = (tabId: ExploreTabId) => {
    setActiveTab(tabId);
    setSelectedExperienceGroup(null);
    if (tabId === 'for-you') {
      setCategoryFilter('all');
      setFilterValues((prev) => ({ ...prev, vibes: [], subCategories: [], features: [], minRating: null }));
      return;
    }
    setCategoryFilter(tabId as PoiCategory);
  };

  useEffect(() => {
    const validTabs = new Set<ExploreTabId>(['for-you', 'quan-an', 'di-tich', 'canh-quan', 'chua', 'luu-tru']);
    const params = new URLSearchParams(location.search);
    const searchTab = params.get('tab') as ExploreTabId | null;
    const searchExp = params.get('exp');
    const stateTab = (location.state as { initialTab?: ExploreTabId } | null)?.initialTab ?? null;
    const requestedTab = searchTab || stateTab;
    if (location.pathname === '/explore') {
      const input = readExploreSearch(location.search);
      if (input.city !== undefined) setCityFilter(input.city);
      if (input.query !== undefined) setSearch(input.query);
      if (input.city !== undefined || input.query !== undefined) setMapAreaBounds(null);
    }
    if (requestedTab && validTabs.has(requestedTab)) {
      handleTabChange(requestedTab);
    }
    if (isExperienceGroupId(searchExp)) {
      setActiveTab('for-you');
      setCategoryFilter('all');
      setSelectedExperienceGroup(searchExp);
    }
  }, [location.pathname, location.search, location.state]);

  const selectExplorePois = useCallback((draftFilters: ExploreFilterValues) => {
    const matched = allPois.filter((poi) => {
      if (mapAreaBounds && !isPoiInsideBounds(poi, mapAreaBounds)) {
        return false;
      }
      const matchCity = cityFilter === 'all' || poi.city === cityFilter;
      let matchCat = true;
      if (categoryFilter === 'di-tich') {
        matchCat = poi.category === 'di-tich';
      } else if (categoryFilter === 'chua') {
        matchCat = poi.category === 'chua';
      } else if (categoryFilter === 'quan-an') {
        matchCat = poi.category === 'quan-an';
      } else if (categoryFilter === 'canh-quan') {
        matchCat = poi.category === 'canh-quan';
      } else if (categoryFilter === 'luu-tru') {
        matchCat = poi.category === 'luu-tru';
      }
      const matchSearch = matchesPoiSearch(poi, search);

      // Eco Priority
      let matchEco = true;
      if (draftFilters.ecoPriority === 'basic') matchEco = poi.ecoScore !== null && poi.ecoScore >= 30;
      else if (draftFilters.ecoPriority === 'balanced') matchEco = poi.ecoScore !== null && poi.ecoScore >= 55;
      else if (draftFilters.ecoPriority === 'eco') matchEco = poi.ecoScore !== null && poi.ecoScore >= 75;
      else if (draftFilters.ecoPriority === 'pure') matchEco = poi.ecoScore !== null && poi.ecoScore >= 90;

      // /pois budget_tier is an exact category; PB08 max_budget is a separate hard limit.
      let matchBudget = draftFilters.budget === 'all' || poi.budget_tier === draftFilters.budget;
      if (draftFilters.freeTicketOnly) {
        matchBudget = matchBudget && (poi.budget_tier === 'free' || poi.estimatedCost === 0);
      }

      // Rating applies to every category, including the all/for-you tab.
      if (draftFilters.minRating !== null && (poi.rating === null || poi.rating < draftFilters.minRating)) {
        return false;
      }

      // Eco Certified Only
      if (draftFilters.ecoCertifiedOnly && !isPoiEcoCertified(poi)) {
        return false;
      }
      if (draftFilters.greenTransitOnly && !isPoiGreenTransit(poi)) {
        return false;
      }
      // Preserve the complete backend/KG rule rather than approximating it with isLocalBusiness.
      if (draftFilters.localAuthenticOnly && !localAuthenticPoiIds?.has(poi.id)) {
        return false;
      }
      if (draftFilters.rainyDayFriendly && poi.ai_metadata?.rainy_day_friendly !== true) {
        return false;
      }
      if (draftFilters.openNowOnly && poi.opening_hours?.open_now === false) {
        return false;
      }

      // Cuisines filter
      if (draftFilters.cuisines.length > 0) {
        const matchCuisine = draftFilters.cuisines.some((c) => {
          const cLower = c.toLowerCase();
          const pCuisine = (poi.cuisine || '').toLowerCase();
          const pSub = (poi.sub_category || '').toLowerCase();
          const pName = poi.name.toLowerCase();
          return pCuisine === cLower || pSub === cLower || pName.includes(cLower);
        });
        if (!matchCuisine) return false;
      }

      // Sub-categories filter (Loại hình chuyên sâu theo nhóm)
      if (categoryFilter !== 'all' && draftFilters.subCategories && draftFilters.subCategories.length > 0) {
        const matchSub = draftFilters.subCategories.some((scId) =>
          matchesPoiSubCategory(poi, scId, categoryFilter)
        );
        if (!matchSub) return false;
      }

      // Features filter (Đặc trưng trải nghiệm chuẩn Mindtrip)
      if (categoryFilter !== 'all' && draftFilters.features && draftFilters.features.length > 0) {
        const matchFeatures = draftFilters.features.every((fId) =>
          matchesPoiFeature(poi, fId, categoryFilter)
        );
        if (!matchFeatures) return false;
      }

      // Category multi-select filter
      const matchCatFilter =
        draftFilters.categories.length === 0 ||
        draftFilters.categories.includes(poi.category as PoiCategoryFilter);

      // Radius filter (khoảng cách tính bằng km từ trung tâm thành phố)
      if (draftFilters.radiusKm !== null) {
        const center = poi.city === 'Huế' ? CITY_CENTERS['Huế'] : CITY_CENTERS['Đà Nẵng'];
        const distance = getDistanceFromLatLonInKm(center.lat, center.lng, poi.lat, poi.lng);
        if (distance > draftFilters.radiusKm) {
          return false;
        }
      }

      // Experience group filter (nhóm trải nghiệm)
      if (selectedExperienceGroup && !matchesExperienceGroup(poi, selectedExperienceGroup)) {
        return false;
      }

      // Time of day filter (buổi sáng, chiều, tối)
      if (draftFilters.timeOfDay && draftFilters.timeOfDay.length > 0) {
        if (!matchesTimeOfDay(poi, draftFilters.timeOfDay)) {
          return false;
        }
      }

      return matchCity && matchCat && matchSearch && matchEco && matchBudget && matchCatFilter;
    });

    const isCustomWeights =
      draftFilters.greenWeight !== 50 ||
      draftFilters.budgetWeight !== 50 ||
      draftFilters.ecoPriority !== 'all';

    if (search.trim()) {
      return [...matched].sort((a, b) => {
        const diff = scorePoiSearchMatch(b, search) - scorePoiSearchMatch(a, search);
        if (diff !== 0) return diff;
        return Number(b.rating || 0) - Number(a.rating || 0);
      });
    }

    if (activeTab === 'for-you') {
      return rankPoisForYou(matched, allPois, savedIds);
    }

    if (!isCustomWeights) {
      if (draftFilters.localAuthenticOnly) {
        return [...matched].sort((a, b) => {
          const authA = evaluateLocalAuthentic(a);
          const authB = evaluateLocalAuthentic(b);
          if (authA.isCraftVillage !== authB.isCraftVillage) {
            return authA.isCraftVillage ? -1 : 1;
          }
          if (authA.isWestOfHanRiver !== authB.isWestOfHanRiver) {
            return authA.isWestOfHanRiver ? -1 : 1;
          }
          const popDiff = (a.popularityScore ?? 3.0) - (b.popularityScore ?? 3.0);
          if (Math.abs(popDiff) > 1e-4) return popDiff;
          return (b.ecoScore || 0) - (a.ecoScore || 0);
        });
      }
      return matched;
    }

    const effectiveGreenWeight =
      draftFilters.greenWeight !== 50 || draftFilters.budgetWeight !== 50
        ? draftFilters.greenWeight
        : ECO_PRIORITY_WEIGHT_MAP[draftFilters.ecoPriority];
    const effectiveBudgetWeight = draftFilters.budgetWeight;

    return [...matched].sort((a, b) => {
      const scoreDiff =
        computePoiWeightedScore(b, effectiveGreenWeight, effectiveBudgetWeight) -
        computePoiWeightedScore(a, effectiveGreenWeight, effectiveBudgetWeight);
      if (Math.abs(scoreDiff) > 1e-6) {
        return scoreDiff;
      }
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [allPois, search, cityFilter, categoryFilter, activeTab, savedIds, mapAreaBounds, selectedExperienceGroup, localAuthenticPoiIds, onboardingDefaults.interests]);

  const filteredPois = useMemo(() => selectExplorePois(filterValues), [selectExplorePois, filterValues]);

  // Đếm số lượng filter đang active chuẩn Mindtrip (không tính vùng bản đồ tự động)
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (selectedExperienceGroup) count++;
    if (filterValues.budget !== 'all') count++;
    if (filterValues.ecoPriority !== 'all') count++;
    if (filterValues.ecoCertifiedOnly) count++;
    if (filterValues.greenTransitOnly) count++;
    if (filterValues.localAuthenticOnly) count++;
    if (filterValues.categories.length > 0) count++;
    if (filterValues.timeOfDay.length > 0) count++;
    if (filterValues.radiusKm !== null) count++;
    if (filterValues.cuisines.length > 0) count += filterValues.cuisines.length;
    if (filterValues.minRating !== null) count++;
    if (filterValues.openNowOnly) count++;
    if (categoryFilter !== 'all' && filterValues.vibes.length > 0) count += filterValues.vibes.length;
    if (categoryFilter !== 'all' && filterValues.subCategories.length > 0) count += filterValues.subCategories.length;
    if (categoryFilter !== 'all' && filterValues.features && filterValues.features.length > 0) count += filterValues.features.length;
    if (filterValues.rainyDayFriendly) count++;
    if (filterValues.freeTicketOnly) count++;
    if (filterValues.greenWeight !== 50 || filterValues.budgetWeight !== 50) count++;
    return count;
  }, [filterValues, selectedExperienceGroup, categoryFilter]);

  const EXPLORE_PAGE_SIZE = 16;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, cityFilter, categoryFilter, search, selectedExperienceGroup, activeFilterCount, mapAreaBounds]);

  const totalPages = Math.max(1, Math.ceil(filteredPois.length / EXPLORE_PAGE_SIZE));
  const paginatedPois = useMemo(() => {
    const start = (currentPage - 1) * EXPLORE_PAGE_SIZE;
    return filteredPois.slice(start, start + EXPLORE_PAGE_SIZE);
  }, [filteredPois, currentPage]);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, nextPage));
      setCurrentPage(clamped);
      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [totalPages],
  );

  // Xác định chế độ xem tuyển chọn theo từng chuyên mục (Curated Sections Overview - Chuẩn Mindtrip):
  // Kích hoạt khi ở tab "Dành cho bạn", không tìm kiếm từ khóa, không ở mục 'đã lưu' và không chọn bộ lọc chuyên sâu
  const isCuratedOverview = useMemo(() => {
    return (
      activeTab === 'for-you' &&
      !search.trim() &&
      viewMode !== 'saved' &&
      activeFilterCount === 0 &&
      !mapAreaBounds
    );
  }, [activeTab, search, viewMode, activeFilterCount, mapAreaBounds]);

  // Nhóm các danh mục tuyển chọn Must-Try cho chế độ xem "Dành cho bạn":
  const curatedSections = useMemo(() => {
    if (!isCuratedOverview) return null;

    const sortMustTry = (list: Poi[]) => {
      return [...list].sort((a, b) => {
        const aH = isCuratedHighlight(a) ? 1 : 0;
        const bH = isCuratedHighlight(b) ? 1 : 0;
        if (aH !== bH) return bH - aH;
        const aG = a.isGreen ? 1 : 0;
        const bG = b.isGreen ? 1 : 0;
        if (aG !== bG) return bG - aG;
        return (b.rating || 4.5) - (a.rating || 4.5);
      });
    };

    // 0. Phản hồi hành vi thả tim của người dùng (nếu đã thả tim ít nhất 1 địa điểm)
    const likedPois = allPois.filter((p) => savedIds.has(p.id));
    let personalizedSection: {
      title: string;
      subtitle: string;
      total: number;
      items: Poi[];
      categoryKey: PoiCategoryFilter;
    } | null = null;

    if (likedPois.length > 0) {
      const likedCats = new Set(likedPois.map((p) => p.category));
      const likedCities = new Set(likedPois.map((p) => p.city));
      const likedSubs = new Set(likedPois.map((p) => p.sub_category?.toLowerCase()).filter(Boolean));

      const candidates = filteredPois.filter((p) => !savedIds.has(p.id));
      const scoredCandidates = [...candidates].sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;
        if (likedCats.has(a.category)) scoreA += 30;
        if (likedCats.has(b.category)) scoreB += 30;
        if (a.sub_category && likedSubs.has(a.sub_category.toLowerCase())) scoreA += 25;
        if (b.sub_category && likedSubs.has(b.sub_category.toLowerCase())) scoreB += 25;
        if (likedCities.has(a.city)) scoreA += 20;
        if (likedCities.has(b.city)) scoreB += 20;
        if (a.isGreen) scoreA += 35;
        if (b.isGreen) scoreB += 35;
        if (isCuratedHighlight(a)) scoreA += 25;
        if (isCuratedHighlight(b)) scoreB += 25;
        scoreA += (a.rating || 4.0) * 10;
        scoreB += (b.rating || 4.0) * 10;
        return scoreB - scoreA;
      });

      const limitFav = expandedSectionCount['favorites'] || 6;
      if (scoredCandidates.length > 0) {
        personalizedSection = {
          title: 'Dành cho bạn',
          subtitle: 'Dựa trên những địa điểm bạn đã yêu thích và ưu tiên hành trình du lịch xanh',
          total: scoredCandidates.length,
          items: scoredCandidates.slice(0, limitFav),
          categoryKey: 'quan-an' as PoiCategoryFilter,
        };
      }
    }

    // 1. Ẩm thực & Quán ăn trứ danh (Must-Try Dining)
    const allFood = filteredPois.filter((p) => p.category === 'quan-an');
    const limitFood = expandedSectionCount['food'] || 6;
    const topFood = sortMustTry(allFood).slice(0, limitFood);

    // 2. Di tích & Biểu tượng lịch sử (Must-Try Heritage)
    const allHeritage = filteredPois.filter((p) => p.category === 'di-tich');
    const limitHeritage = expandedSectionCount['heritage'] || 6;
    const topHeritage = sortMustTry(allHeritage).slice(0, limitHeritage);

    // 3. Cảnh quan & Thiên nhiên xanh (Must-Try Nature)
    const allNature = filteredPois.filter((p) => p.category === 'canh-quan');
    const limitNature = expandedSectionCount['nature'] || 6;
    const topNature = sortMustTry(allNature).slice(0, limitNature);

    // 4. Chùa chiền & Điểm đến tâm linh (Must-Try Temples)
    const allTemples = filteredPois.filter((p) => p.category === 'chua');
    const limitTemples = expandedSectionCount['temples'] || 6;
    const topTemples = sortMustTry(allTemples).slice(0, limitTemples);

    // 5. Lưu trú xanh & Homestay bản địa (Must-Try Stays)
    const allStays = filteredPois.filter((p) => p.category === 'luu-tru');
    const limitStays = expandedSectionCount['stays'] || 6;
    const topStays = sortMustTry(allStays).slice(0, limitStays);

    const sections: Record<string, {
      title: string;
      subtitle: string;
      total: number;
      items: Poi[];
      categoryKey: PoiCategoryFilter;
    }> = {};

    if (personalizedSection && personalizedSection.items.length > 0) {
      sections['favorites'] = personalizedSection;
    }

    sections['food'] = {
      title: 'Ẩm thực nên thử',
      subtitle: 'Hương vị bản địa xứ Quảng - Đà Thành và Cố đô Huế đạt chuẩn Michelin & Xanh',
      total: allFood.length,
      items: topFood,
      categoryKey: 'quan-an' as PoiCategoryFilter,
    };

    sections['heritage'] = {
      title: 'Di tích & di sản',
      subtitle: 'Khám phá các di sản cố đô, danh thắng và công trình biểu tượng vượt thời gian',
      total: allHeritage.length,
      items: topHeritage,
      categoryKey: 'di-tich' as PoiCategoryFilter,
    };

    sections['nature'] = {
      title: 'Thiên nhiên',
      subtitle: 'Những bãi biển cát trắng, bán đảo Sơn Trà và sinh thái nguyên sơ',
      total: allNature.length,
      items: topNature,
      categoryKey: 'canh-quan' as PoiCategoryFilter,
    };

    sections['temples'] = {
      title: 'Tâm linh',
      subtitle: 'Chiêm bái các cổ tự linh thiêng và danh lam chốn tổ thanh tịnh',
      total: allTemples.length,
      items: topTemples,
      categoryKey: 'chua' as PoiCategoryFilter,
    };

    if (allStays.length > 0) {
      sections['stays'] = {
        title: 'Lưu trú xanh',
        subtitle: 'Eco lodge, homestay bản địa và resort chuẩn xanh tại Đà Nẵng – Huế',
        total: allStays.length,
        items: topStays,
        categoryKey: 'luu-tru' as PoiCategoryFilter,
      };
    }

    return sections;
  }, [isCuratedOverview, filteredPois, allPois, savedIds]);

  // Bộ địa điểm ghim trên bản đồ (Giới hạn thông minh chống quá tải ghim bản đồ)
  const displayedMapPois = useMemo(() => {
    if (isCuratedOverview && curatedSections) {
      const map = new Map<string, Poi>();
      Object.values(curatedSections).forEach((sec) => {
        sec.items.forEach((p) => {
          if (p.lat && p.lng) map.set(p.id, p);
        });
      });
      // Luôn hiển thị các địa điểm người dùng đã thả tim
      savedIds.forEach((id) => {
        const found = allPois.find((p) => p.id === id);
        if (found && found.lat && found.lng) {
          if (cityFilter === 'all' || found.city === cityFilter) {
            map.set(found.id, found);
          }
        }
      });
      return Array.from(map.values());
    }
    return filteredPois;
  }, [isCuratedOverview, curatedSections, filteredPois, savedIds, allPois, cityFilter]);


  const handleSelectPoi = (id: string | null) => {
    setSelectedMapPoiId((prev) => (prev === id ? null : id));
  };

  const handleOpenFullDetail = (id: string) => {
    setFullDetailPoiId(id);
  };

  const fullDetailPoi = useMemo(() => {
    if (!fullDetailPoiId) return null;
    return allPois.find((poi) => poi.id === fullDetailPoiId) || null;
  }, [allPois, fullDetailPoiId]);

const currentCityLabel = cityFilter === 'all' ? 'Đà Nẵng & Huế' : cityFilter;
  const plannerTrip = selectedTripForDetails || activeOverviewTrip;
  const plannerMetadataTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const plannerMetadataVersionRef = useRef(0);
  const plannerMetadataBaseTripRef = useRef<UserTrip | null>(null);
  const persistPlannerTripMetadata = useCallback(async (
    updatedTrip: UserTrip,
    options?: { itineraryAlreadySaved?: boolean; previousTripOverride?: UserTrip; version?: number; budgetOnly?: boolean },
  ) => {
    if (options?.version !== undefined && options.version !== plannerMetadataVersionRef.current) return;
    const pendingBase = options?.version === undefined && plannerMetadataBaseTripRef.current?.id === updatedTrip.id
      ? plannerMetadataBaseTripRef.current : null;
    if (pendingBase && plannerMetadataTimerRef.current) {
      clearTimeout(plannerMetadataTimerRef.current);
      plannerMetadataTimerRef.current = null;
      plannerMetadataBaseTripRef.current = null;
    }
    const version = options?.version ?? ++plannerMetadataVersionRef.current;
    const previousTrip = pendingBase ?? options?.previousTripOverride ?? (
      selectedTripForDetails?.id === updatedTrip.id
        ? selectedTripForDetails
        : activeOverviewTrip?.id === updatedTrip.id
          ? activeOverviewTrip
          : userTrips.find((item) => item.id === updatedTrip.id)
    );

    if (currentUser && !updatedTrip.id.startsWith('sample-') && !options?.itineraryAlreadySaved) {
      const payload: UpdateMyTripPayload = {};
      if (previousTrip?.title !== updatedTrip.title) payload.title = updatedTrip.title;
      if (previousTrip?.destination !== updatedTrip.destination) payload.destination = updatedTrip.destination;
      const prevIsoStart = canonicalIsoDate(previousTrip?.startDate);
      const nextIsoStart = canonicalIsoDate(updatedTrip.startDate);
      if (updatedTrip.dateMode === 'flex' && (prevIsoStart || previousTrip?.dateMode === 'dates')) {
        payload.start_date = null;
      } else if (prevIsoStart !== nextIsoStart && nextIsoStart) {
        payload.start_date = nextIsoStart;
      }
      if (
        typeof updatedTrip.daysCount === 'number' &&
        Number.isInteger(updatedTrip.daysCount) &&
        updatedTrip.daysCount >= 1 &&
        updatedTrip.daysCount <= 31 &&
        previousTrip?.daysCount !== updatedTrip.daysCount
      ) {
        payload.days_count = updatedTrip.daysCount;
      }
      const nextMetadata = extractTripMetadata(updatedTrip);
      const prevMetadata = previousTrip ? extractTripMetadata(previousTrip) : {};
      const { transportPlan: _nextTransport, ...nextPgMetadata } = nextMetadata;
      const { transportPlan: _prevTransport, ...prevPgMetadata } = prevMetadata;
      void _nextTransport;
      void _prevTransport;
      if (JSON.stringify(nextPgMetadata) !== JSON.stringify(prevPgMetadata) || Object.keys(payload).length > 0) {
        payload.metadata = nextPgMetadata;
      }
      if (options?.budgetOnly && !pendingBase) {
        const keys = ['categoryBudgets', 'budgetTier', 'totalBudget', 'budgetInputAmount', 'budgetScope'];
        const budgetMetadata = Object.fromEntries(keys.filter((key) => key in nextPgMetadata).map((key) => [key, nextPgMetadata[key]]));
        try {
          const updated = await updateMyTrip(updatedTrip.id, { metadata: budgetMetadata });
          recordSyncedTripUpdatedAt(updatedTrip.id, updated?.updated_at);
        } catch (cause) {
          if ((cause as { status?: number }).status !== 409) throw cause;
          const remote = await getTripItinerary(updatedTrip.id);
          const remoteMetadata = remote.metadata ?? {};
          const unchanged = keys.every((key) => JSON.stringify(remoteMetadata[key]) === JSON.stringify(prevPgMetadata[key]) || JSON.stringify(remoteMetadata[key]) === JSON.stringify(budgetMetadata[key]));
          if (!remote.updated_at || !unchanged) throw cause;
          const updated = await updateMyTrip(updatedTrip.id, { metadata: budgetMetadata, expected_updated_at: remote.updated_at });
          recordSyncedTripUpdatedAt(updatedTrip.id, updated?.updated_at);
        }
      } else if (Object.keys(payload).length > 0) {
        const updated = await updateMyTrip(updatedTrip.id, payload);
        recordSyncedTripUpdatedAt(updatedTrip.id, updated?.updated_at);
      }
    }

    if (version !== plannerMetadataVersionRef.current) return;
    setSelectedTripForDetails((current) => current?.id === updatedTrip.id ? updatedTrip : current);
    setActiveOverviewTrip((current) => current?.id === updatedTrip.id ? updatedTrip : current);
    setUserTrips((previous) => previous.map((item) => item.id === updatedTrip.id ? updatedTrip : item));
  }, [activeOverviewTrip, currentUser, selectedTripForDetails, userTrips]);
  const handlePlannerTripUpdate = useCallback((updatedTrip: UserTrip) => {
    const previousTrip = selectedTripForDetails?.id === updatedTrip.id
      ? selectedTripForDetails
      : activeOverviewTrip?.id === updatedTrip.id
        ? activeOverviewTrip
        : userTrips.find((item) => item.id === updatedTrip.id);
    if (!plannerMetadataBaseTripRef.current || plannerMetadataBaseTripRef.current.id !== updatedTrip.id) {
      plannerMetadataBaseTripRef.current = previousTrip ?? null;
    }
    setSelectedTripForDetails((current) => current?.id === updatedTrip.id ? updatedTrip : current);
    setActiveOverviewTrip((current) => current?.id === updatedTrip.id ? updatedTrip : current);
    setUserTrips((previous) => previous.map((item) => item.id === updatedTrip.id ? updatedTrip : item));

    const version = ++plannerMetadataVersionRef.current;
    if (plannerMetadataTimerRef.current) clearTimeout(plannerMetadataTimerRef.current);
    plannerMetadataTimerRef.current = setTimeout(() => {
      const baseTrip = plannerMetadataBaseTripRef.current ?? previousTrip;
      plannerMetadataTimerRef.current = null;
      plannerMetadataBaseTripRef.current = null;
      void persistPlannerTripMetadata(updatedTrip, { previousTripOverride: baseTrip ?? undefined, version }).catch((err) => {
        if (version !== plannerMetadataVersionRef.current) return;
        const apiErr = err as { status?: number; detail?: string; message?: string };
        // New local draft trips may not exist on /my-trips until the itinerary first saves.
        if (apiErr.status === 404 || apiErr.status === 410) return;
        if (baseTrip) {
          setSelectedTripForDetails((current) => current?.id === updatedTrip.id ? baseTrip : current);
          setActiveOverviewTrip((current) => current?.id === updatedTrip.id ? baseTrip : current);
          setUserTrips((previous) => previous.map((item) => item.id === updatedTrip.id ? baseTrip : item));
        }
        setTripLoadError(apiErr.detail || apiErr.message || 'Chưa lưu được thay đổi chuyến đi lên tài khoản. Vui lòng thử lại.');
      });
    }, 350);
  }, [activeOverviewTrip, persistPlannerTripMetadata, selectedTripForDetails, userTrips]);
  const handlePlannerPlanChange = useCallback((nextPlan: TripItinerary) => {
    setTripCopilotPlan((current) => {
      if (!current || current.trip_id !== nextPlan.trip_id) return current;
      if (current === nextPlan || (sameItineraryContent(current, nextPlan) && current.updated_at === nextPlan.updated_at)) {
        return current;
      }
      return nextPlan;
    });
  }, []);
  const handleExternalCopilotPlanConsumed = useCallback((plan: TripItinerary) => {
    setTripCopilotPlanUpdate((current) => current?.plan === plan ? null : current);
  }, []);

  return (
    <div className="flex h-screen h-[100dvh] w-full max-w-full overflow-hidden font-sans bg-white select-none print-scroll-unlock">
      {/* 1. LEFT SIDEBAR: Cân đối (200px mở rộng / 68px thu gọn), giữ không gian rộng cho nội dung & bản đồ */}
      <aside
        className={`${
          isSidebarCollapsed ? "w-[68px]" : "w-[200px]"
        } px-2.5 shrink-0 h-full border-r border-gray-100/90 hidden md:flex flex-col justify-between pt-3 pb-5 bg-white z-40 select-none transition-[width] duration-300 ease-in-out group/sidebar relative`}
        data-purpose="sidebar"
      >
        <div className="flex flex-col">
          {isSidebarCollapsed ? (
            <div className="relative mb-6 flex h-10 w-full items-center justify-center group/brand">
              <Link
                to="/"
                aria-label="GreenTrip — về trang giới thiệu"
                title="Về trang giới thiệu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200 ease-out group-hover/brand:opacity-0 group-hover/brand:scale-75 group-focus-within/brand:opacity-0 group-focus-within/brand:scale-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <Leaf size={22} strokeWidth={2.5} className="text-black" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={(event) => { event.currentTarget.blur(); toggleSidebar(); }}
                aria-label="Mở rộng menu"
                title="Mở rộng menu"
                className="absolute inset-0 m-auto flex h-9 w-9 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-100 hover:text-black opacity-0 scale-90 pointer-events-none transition-all duration-200 ease-out group-hover/brand:opacity-100 group-hover/brand:scale-100 group-hover/brand:pointer-events-auto focus-visible:opacity-100 focus-visible:scale-100 focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <i className="ph ph-caret-right text-[16px]" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="mb-6 flex h-10 items-center justify-between">
              <Link
                to="/"
                aria-label="GreenTrip — về trang giới thiệu"
                title="Về trang giới thiệu"
                className="inline-flex min-h-10 min-w-9 items-center gap-1.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <Leaf size={22} strokeWidth={2.5} className="text-black" aria-hidden="true" />
                <span className="font-body text-[22px] font-bold tracking-tighter text-black">greentrip</span>
              </Link>
              <button
                type="button"
                onClick={(event) => { event.currentTarget.blur(); toggleSidebar(); }}
                aria-label="Thu gọn menu"
                title="Thu gọn menu"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-black opacity-0 scale-90 pointer-events-none transition-all duration-200 ease-out group-hover/sidebar:opacity-100 group-hover/sidebar:scale-100 group-hover/sidebar:pointer-events-auto focus-visible:opacity-100 focus-visible:scale-100 focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <i className="ph ph-caret-left text-[15px]" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Navigation Links */}
          <nav className="flex flex-col space-y-2 text-sm">
            {[
              {
                key: 'home',
                onClick: () => { setViewMode('home'); navigate('/home'); },
                Icon: Home,
                label: 'Trang chủ',
                active: viewMode === 'home'
              },
              {
                key: 'explore',
                onClick: () => { setViewMode('explore'); navigate('/explore'); },
                Icon: Compass,
                label: 'Khám phá',
                active: viewMode === 'explore'
              },
              {
                key: 'saved',
                onClick: handleOpenSavedView,
                Icon: Heart,
                label: 'Đã lưu',
                active: viewMode === 'saved',
              },
              {
                key: 'trips',
                onClick: handleOpenTripsView,
                Icon: CalendarPlus,
                label: 'Lịch trình',
                active: viewMode === 'trips',
              },
              ...(currentUser?.role === 'ADMIN'
                ? [{
                    key: 'admin',
                    onClick: () => navigate('/admin'),
                    Icon: ShieldCheck,
                    label: 'Quản trị',
                    active: false,
                  }]
                : []),
            ].map((item) => {
              const NavIcon = item.Icon;
              const itemContent = (
                <div className={`flex items-center text-[#1D1D1F] transition-colors group/item relative ${
                    isSidebarCollapsed
                      ? 'w-11 h-11 mx-auto justify-center px-0'
                      : 'w-full h-[43px] px-3'
                  } ${
                    item.active
                      ? 'bg-[#F2F2F2] rounded-full font-bold'
                      : 'hover:bg-gray-50 rounded-full font-medium'
                  }`}>
                  {/* Khung icon cố định 32x32px ở tọa độ không đổi */}
                  <div className="w-8 h-8 flex items-center justify-center shrink-0 relative">
                    <NavIcon
                      size={20}
                      strokeWidth={item.active ? 2.2 : 1.8}
                      fill={item.active && item.key === 'saved' ? 'currentColor' : 'none'}
                      className={`text-[#1D1D1F] ${item.active ? '' : 'group-hover/item:opacity-75'} transition-opacity`}
                      aria-hidden="true"
                    />
                  </div>

                  <span
                    className={`text-[14px] tracking-tight text-black transition-[max-width,opacity,margin] duration-300 overflow-hidden whitespace-nowrap ${
                      item.active ? 'font-bold' : 'font-medium'
                    } ${
                      isSidebarCollapsed ? 'max-w-0 opacity-0 ml-0' : 'max-w-[120px] opacity-100 ml-2.5'
                    }`}
                  >
                    {item.label}
                  </span>

                  {/* Tooltip khi thu gọn menu (Icon-only mode) */}
                  {isSidebarCollapsed && (
                    <div
                      aria-hidden="true"
                      className="absolute left-[calc(100%+8px)] top-1/2 -translate-y-1/2 bg-black text-white text-[12px] font-medium px-2.5 py-1 rounded-md shadow-lg whitespace-nowrap pointer-events-none opacity-0 group-hover/item:opacity-100 transition-[transform,opacity] duration-200 -translate-x-1 group-hover/item:translate-x-0 z-50"
                    >
                      {item.label}
                    </div>
                  )}
                </div>
              );

              return (
                <div key={item.label} className="w-full">
                  <button
                    type="button"
                    aria-label={item.label}
                    onClick={item.onClick}
                    className="w-full text-left bg-transparent border-0 cursor-pointer p-0 select-none"
                  >
                    {itemContent}
                  </button>
                </div>
              );
            })}
          </nav>

          {/* Button Trò chuyện mới & Tạo chuyến đi cạnh nhau ở cuối sidebar */}
          <div className="pt-5">
            {isSidebarCollapsed ? (
              <div className="flex flex-col gap-2.5 items-center shrink-0">
                <div className="w-9 h-9 flex items-center justify-center shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('chat');
                      navigate('/chat');
                    }}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-[background-color,transform] cursor-pointer shadow-xs active:scale-95 group/ideation relative border ${
                      viewMode === 'chat'
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'gt-soft-pill text-neutral-900'
                    }`}
                    title="Trợ lý AI"
                    aria-label="Trợ lý AI"
                  >
                    <i className="ph ph-chat-circle-dots text-[17px]" aria-hidden="true"></i>
                    <div className="absolute left-[calc(100%+8px)] top-1/2 -translate-y-1/2 bg-black text-white text-xs font-medium px-2.5 py-1 rounded-md shadow-md whitespace-nowrap pointer-events-none opacity-0 group-hover/ideation:opacity-100 transition-opacity z-50">
                      Trợ lý AI
                    </div>
                  </button>
                </div>
                <div className="w-9 h-9 flex items-center justify-center shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIdeationDraft(null);
                      requestCreateTrip();
                    }}
                    className="w-9 h-9 bg-black hover:bg-neutral-800 text-white rounded-full flex items-center justify-center transition-[background-color,transform] cursor-pointer shadow-xs active:scale-95 group/newchat relative"
                    title="Tạo chuyến đi"
                    data-guide="create-trip"
                    aria-label="Tạo chuyến đi"
                  >
                    <i className="ph ph-plus text-[17px] text-white font-bold" aria-hidden="true"></i>
                    <div className="absolute left-[calc(100%+8px)] top-1/2 -translate-y-1/2 bg-black text-white text-xs font-medium px-2.5 py-1 rounded-md shadow-md whitespace-nowrap pointer-events-none opacity-0 group-hover/newchat:opacity-100 transition-opacity z-50">
                      Tạo chuyến đi
                    </div>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('chat');
                    navigate('/chat');
                  }}
                  className={`w-full h-[42px] px-3 font-semibold text-[13.5px] rounded-full transition-[background-color,transform] text-center border shadow-xs cursor-pointer flex items-center justify-center gap-2 active:scale-98 ${
                    viewMode === 'chat'
                      ? 'bg-emerald-800 hover:bg-emerald-900 text-white border-emerald-800'
                      : 'gt-soft-pill text-neutral-900'
                  }`}
                  title="Hỏi AI vu vơ trước chuyến đi (thời tiết, đặc sản, số ngày)"
                >
                  <i className="ph ph-chat-circle-dots text-[16px]" aria-hidden="true"></i>
                  <span className="truncate">Trợ lý AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIdeationDraft(null);
                    requestCreateTrip();
                  }}
                  className="w-full h-[44px] px-3 bg-black hover:bg-neutral-800 text-white font-semibold text-[13.5px] rounded-full transition-[background-color,transform] text-center border border-black shadow-xs cursor-pointer flex items-center justify-center gap-2 active:scale-98 group/create-btn"
                  title="Tạo chuyến đi mới đến Đà Nẵng hoặc Huế"
                  data-guide="create-trip"
                >
                  <i className="ph ph-plus text-white text-[15px] font-bold" aria-hidden="true"></i>
                  <span className="truncate">Tạo chuyến đi</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Sidebar Bottom / User & Footer - Cố định tọa độ */}
        <div className={`flex flex-col gap-3.5 relative ${isSidebarCollapsed ? 'items-center' : ''}`}>
          <AccountMenu
            user={currentUser}
            collapsed={isSidebarCollapsed}
            onOpenProfile={() => {
              setViewMode('profile');
              navigate('/profile');
            }}
            onLogout={handleLogout}
          />

          {/* Legal footer */}
          <div className="overflow-hidden transition-opacity duration-300">
            {!isSidebarCollapsed ? (
              <div className="px-1 text-[11px] text-neutral-400 leading-snug font-normal mt-0.5 animate-fadeIn">
                <p>© 2026 GreenTrip • Du lịch thông minh & Bền vững</p>
              </div>
            ) : (
              <div className="w-9 h-9 mx-auto flex items-center justify-center shrink-0">
                <div className="flex justify-center text-neutral-600 hover:text-black transition cursor-pointer text-xs" title="© 2026 GreenTrip • Du lịch thông minh & Bền vững">
                  <i className="ph ph-info text-[16px]"></i>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {tripSaveNotice && (
        <div
          role={tripSaveNotice.status === 'saving' ? 'status' : 'alert'}
          aria-live="polite"
          className={`fixed bottom-4 right-4 z-[100] flex w-[min(92vw,620px)] flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-lg ${
            tripSaveNotice.status === 'saving'
              ? 'border-sky-300 bg-sky-50 text-sky-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <p className="min-w-[220px] flex-1 text-[14px] leading-6">{tripSaveNotice.message}</p>
          <div className="flex items-center gap-2">
            {tripSaveNotice.action && tripSaveNotice.status === 'error' && (
              <button
                type="button"
                onClick={retryTripItinerarySave}
                disabled={isRetryingTripSave}
                className="min-h-[44px] rounded-full px-4 font-semibold underline underline-offset-2 hover:bg-amber-100 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
              >
                {isRetryingTripSave
                  ? 'Đang thử…'
                  : tripSaveNotice.action === 'login'
                    ? 'Đăng nhập lại'
                    : 'Thử lưu lại'}
              </button>
            )}
            {tripSaveNotice.status === 'error' && (
              <button
                type="button"
                onClick={() => setTripSaveNotice(null)}
                aria-label="Đóng thông báo lưu chuyến đi"
                className="min-h-[44px] min-w-[44px] rounded-full px-3 font-semibold hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
              >
                Đóng
              </button>
            )}
          </div>
        </div>
      )}

      {viewMode === 'home' ? (
        <HomeDashboardView
          onNavigateToExplore={(initialTab, experienceGroup, input) => {
            const targetTab = experienceGroup ? 'for-you' : (initialTab ?? 'for-you');
            handleTabChange(targetTab);
            setSelectedExperienceGroup(experienceGroup ?? null);
            setViewMode('explore');
            if (input?.city !== undefined) setCityFilter(input.city);
            if (input?.query !== undefined) setSearch(input.query.trim());
            setMapAreaBounds(null);
            navigate(buildExploreHref(targetTab, experienceGroup, input));
          }}
          onNavigateToTrips={() => {
            setViewMode('trips');
            setActiveOverviewTrip(null);
            setSelectedTripForDetails(null);
            navigate('/planner');
          }}
          onNavigateToSaved={handleOpenSavedView}
          onCreateTrip={(defaultDest, defaultTitle, packageLaunch) => {
            setPendingPackageLaunch(packageLaunch ?? null);
            setPendingAddToTripPoiIds(packageLaunch?.poiIds ?? null);
            setIdeationDraft(packageLaunch ? {
              initialPrompt: 'Tạo chuyến đi ' + String(defaultDest || '') + ' ' + packageLaunch.daysCount + ' ngày theo gói ' + String(defaultTitle || '') + '. Giữ lịch trình các điểm theo đúng từng ngày của gói.',
              chatHistory: [],
            } : (defaultDest || defaultTitle) ? {
              initialPrompt: [defaultTitle, defaultDest].filter(Boolean).join(' tại '),
              chatHistory: [],
            } : null);
            requestCreateTrip();
          }}
          onNavigateToChat={(promptText) => {
            if (promptText) setPendingChatPrompt(promptText);
            setViewMode('chat');
            navigate('/chat');
          }}
          currentUser={currentUser}
          pois={allPois}
          poisLoading={loading}
          poisError={error}
          poisCatalogStatus={
            loading || Boolean(error) || allPois.length === 0
              ? 'unavailable'
              : (
                cityFilter !== 'all'
                || categoryFilter !== 'all'
                || Boolean(filterValues.ecoPriority)
                || Boolean(filterValues.budget)
                || filterValues.ecoCertifiedOnly
                || filterValues.greenTransitOnly
                || filterValues.localAuthenticOnly
              )
                ? 'incomplete'
                : 'complete'
          }
          onRetryPois={reloadPois}
          savedIds={savedIds}
          pendingSaveIds={pendingIds}
          onToggleSavePlace={(poi) => openCollectionPicker(poi)}
          onSelectPoi={(poi) => handleOpenFullDetail(poi.id)}
        />
      ) : viewMode === 'trips' ? (
        (activeOverviewTrip || selectedTripForDetails) ? (
          plannerTrip ? (
            <>
              <Suspense fallback={<WorkspaceLoadingState label="Đang mở lịch trình…" />}>
              <TripItineraryView
                key={`${currentUser?.user_id || 'guest'}:${plannerTrip.id}`}
                trip={plannerTrip}
                allPois={allPois}
                selectedDay={plannerSelectedDay}
                onSelectDay={setPlannerSelectedDay}
                initialFocus={activeTripSubTab === 'ideas' ? 'ideas' : 'itinerary'}
                activeTab={activeTripSubTab}
                externalCopilotPlan={tripCopilotPlanUpdate?.tripId === plannerTrip.id ? tripCopilotPlanUpdate.plan : null}
                onExternalCopilotPlanConsumed={handleExternalCopilotPlanConsumed}
                onPlanChange={handlePlannerPlanChange}
                onOpenCopilot={(currentPlan) => {
                  setTripCopilotPlan(currentPlan);
                  setIsTripCopilotOpen(true);
                }}
                renderCopilotPanel={(currentPlan, closeInlineCopilot) => (
                  <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><TripOverviewView
                    key={`inline-${plannerTrip.id}`}
                    trip={plannerTrip}
                    allPois={allPois}
                    currentUser={currentUser}
                    isCopilotDrawer
                    initialItineraryPlan={tripCopilotPlan?.trip_id === plannerTrip.id ? tripCopilotPlan : currentPlan}
                    onCloseCopilot={closeInlineCopilot}
                    onApplyItineraryPlan={(updatedPlan) => {
                      setTripCopilotPlan(updatedPlan);
                      setTripCopilotPlanUpdate({ version: Date.now(), tripId: plannerTrip.id, plan: updatedPlan });
                    }}
                    onBack={closeInlineCopilot}
                    onUpdateTrip={(updatedTrip) => handlePlannerTripUpdate(updatedTrip)}
                    onSaveBudget={(updatedTrip) => persistPlannerTripMetadata(updatedTrip, { budgetOnly: true })}
                  /></Suspense>
                )}
                onBack={handleOpenTripsView}
                onNavigateToCalendar={() => {
                  const target = activeOverviewTrip || selectedTripForDetails;
                  if (target) {
                    setIsTripCopilotOpen(false);
                    setActiveTripSubTab('calendar');
                    setSelectedTripForDetails(target);
                    setActiveOverviewTrip(target);
                    navigate(buildPlannerHref(target.id, 'calendar'), { replace: true });
                  }
                }}
                onNavigateToTab={(tab) => {
                  const target = activeOverviewTrip || selectedTripForDetails;
                  if (target) {
                    setIsTripCopilotOpen(false);
                    setActiveTripSubTab(tab);
                    setActiveOverviewTrip(target);
                    setSelectedTripForDetails(target);
                    navigate(buildPlannerHref(target.id, tab), { replace: true });
                  }
                }}
                onUpdateTrip={(updatedTrip) => handlePlannerTripUpdate(updatedTrip)}
                onPersistTripMetadata={persistPlannerTripMetadata}
              />
              </Suspense>
              {plannerTrip && tripCopilotPlan?.trip_id === plannerTrip.id && (
                <div
                  className={`fixed inset-0 z-[70] bg-black/35 ${isTripCopilotOpen ? 'block' : 'hidden'}`}
                  role="presentation"
                  onClick={() => setIsTripCopilotOpen(false)}
                >
                  <div
                    className="ml-auto flex h-full w-full max-w-[480px] flex-col bg-white shadow-2xl"
                    role="dialog"
                    aria-label="Hỏi GreenTrip AI"
                    aria-modal="true"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-100 px-4 py-2">
                      <h2 className="text-sm font-semibold text-neutral-950">Trợ lý chuyến đi</h2>
                      <button type="button" onClick={() => setIsTripCopilotOpen(false)} aria-label="Đóng Trợ lý AI" className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700">
                        <span aria-hidden="true">×</span> Đóng
                      </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden">
                    <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><TripOverviewView
                      key={plannerTrip.id}
                      trip={plannerTrip}
                      allPois={allPois}
                      currentUser={currentUser}
                      isCopilotDrawer
                      initialItineraryPlan={tripCopilotPlan}
                      onCloseCopilot={() => setIsTripCopilotOpen(false)}
                      onApplyItineraryPlan={(plan) => {
                        setTripCopilotPlan(plan);
                        setTripCopilotPlanUpdate({ version: Date.now(), tripId: plannerTrip.id, plan });
                      }}
                      onBack={() => setIsTripCopilotOpen(false)}
                      onUpdateTrip={(updatedTrip) => handlePlannerTripUpdate(updatedTrip)}
                      onSaveBudget={(updatedTrip) => persistPlannerTripMetadata(updatedTrip, { budgetOnly: true })}
                    /></Suspense>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : activeOverviewTrip ? (
            <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><TripOverviewView
              trip={activeOverviewTrip}
              allPois={allPois}
              currentUser={currentUser}
              onBack={() => {
                setActiveOverviewTrip(null);
                setSelectedTripForDetails(null);
              }}
              onOpenItineraryDetails={() => {
                setActiveTripSubTab('itinerary');
                setSelectedTripForDetails(activeOverviewTrip);
              }}
              onNavigateToTab={(tab) => {
                setActiveTripSubTab(tab);
                setSelectedTripForDetails(activeOverviewTrip);
              }}
              onUpdateTrip={(updatedTrip) => handlePlannerTripUpdate(updatedTrip)}
              onSaveBudget={(updatedTrip) => persistPlannerTripMetadata(updatedTrip, { budgetOnly: true })}
            /></Suspense>
          ) : null
        ) : (
        /* ─── AIRBNB-INSPIRED TRIPS WORKSPACE (/planner) ─── */
        <main className="gt-trips-workspace flex-1 h-full overflow-y-auto auto-hide-scrollbar select-none animate-fadeIn">
          <div className="mx-auto w-full max-w-[1680px] px-4 sm:px-6 xl:px-10 pt-6 md:pt-10 pb-28 md:pb-20">
            {tripLoadError && (
              <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-[14px] text-amber-950">
                <span>{tripLoadError}</span>
                <button
                  type="button"
                  onClick={retryAccountTripsLoad}
                  className="min-h-[44px] rounded-full px-4 font-semibold underline underline-offset-2 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
                >
                  Thử tải lại
                </button>
              </div>
            )}
            {/* Top Header: Title & Primary Actions */}
            <AppSectionHeader
              as="h1"
              title="Lịch trình của bạn"
              className="mb-6 items-end"
              actions={
                /* Chỉ hiển thị cặp nút hành động ở header khi đã có chuyến đi (tránh lặp 2 lần với Empty State giữa trang) */
                userTrips.length > 0 ? (
                  <AppPillButton
                    variant="brand"
                    size="md"
                    className="min-h-[40px] px-5 text-xs sm:text-sm shadow-xs"
                    onClick={() => requestCreateTrip()}
                    icon={<Plus size={15} strokeWidth={2.4} aria-hidden="true" />}
                  >
                    <span>Tạo chuyến đi</span>
                  </AppPillButton>
                ) : undefined
              }
            />

            {!currentUser && userTrips.some((t) => !t.id.startsWith('sample-')) && (
              <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-emerald-950 leading-relaxed">
                  <strong>Chế độ Khách:</strong> Đang lưu tạm 1 lịch trình trên trình duyệt này (xóa cache sẽ mất). Đăng nhập để lưu vĩnh viễn và tạo nhiều chuyến đi.
                </p>
                <AppPillButton
                  variant="brand"
                  size="md"
                  className="min-h-[40px] px-4"
                  onClick={() => navigate('/login', { state: { returnTo: '/planner' } })}
                >
                  Đăng nhập &amp; đồng bộ
                </AppPillButton>
              </div>
            )}

            {/* Destination filter for the trip list */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-7">


              {userTrips.length > 0 && (
                <div
                  className="inline-flex items-center gap-1.5"
                  role="group"
                  aria-label="Lọc chuyến đi theo điểm đến"
                >
                  {(['all', 'Đà Nẵng', 'Huế'] as const).map((dest) => {
                    const activeDest = tripsDestinationFilter === dest;
                    return (
                      <AppPillButton
                        key={dest}
                        variant="secondary"
                        size="sm"
                        active={activeDest}
                        aria-pressed={activeDest}
                        onClick={() => setTripsDestinationFilter(dest)}
                      >
                        {dest === 'all' ? 'Tất cả' : dest}
                      </AppPillButton>
                    );
                  })}
                </div>
              )}
            </div>

            {profileLoading ? (
              <div role="status" className="py-24 text-center text-[15px] text-neutral-700">
                Đang tải chuyến đi từ tài khoản của bạn…
              </div>
            ) : (
              userTrips.length === 0 ? (
                /* Airbnb Web Trips 2-Column Empty State */
                <div className="space-y-8 py-6">
                  <div className="gt-workspace-empty p-6 sm:p-10 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                    {/* Left: 3-card Timeline Preview */}
                    <div className="space-y-3 max-w-sm mx-auto w-full" aria-hidden="true">
                      {[
                        {
                          day: 'Ngày 1',
                          title: 'Bán đảo Sơn Trà & Biển Mỹ Khê',
                          meta: 'Xe điện xanh · Tiết kiệm 2.4 kg CO₂',
                          img: 'https://ghozgxkbifaxybsrbyzw.supabase.co/storage/v1/object/public/poi-images/fcef1de3-bd58-4eb0-ae95-7d6d8f77f93b.webp',
                        },
                        {
                          day: 'Ngày 2',
                          title: 'Ẩm thực bản địa Tây sông Hàn',
                          meta: 'Quán gia truyền ít đông · Đi bộ cụm gần',
                          img: 'https://ghozgxkbifaxybsrbyzw.supabase.co/storage/v1/object/public/poi-images/5ca0cfd4-6576-47ed-892d-571fe2a5e9cc.webp',
                        },
                        {
                          day: 'Ngày 3',
                          title: 'Đại Nội Huế & Chùa Thiên Mụ',
                          meta: 'Tàu hỏa qua đèo Hải Vân · Di sản xanh',
                          img: 'https://ghozgxkbifaxybsrbyzw.supabase.co/storage/v1/object/public/poi-images/ce249bef-0477-4a46-a19c-735b3db10498.webp',
                        },
                      ].map((row, idx) => (
                        <div
                          key={row.day}
                          className="flex items-center gap-3.5 rounded-2xl border border-neutral-200/90 bg-white p-3 shadow-[0_4px_16px_rgba(0,0,0,0.05)]"
                        >
                          <div className="flex flex-col items-center shrink-0">
                            <span className={`w-2.5 h-2.5 rounded-full ${idx === 0 ? 'bg-emerald-700' : 'bg-neutral-300'}`} />
                          </div>
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-neutral-100 shrink-0">
                            <PoiImage src={row.img} alt="" fallbackSeed={`empty-trip-${idx}`} className="w-full h-full object-cover" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-emerald-800">{row.day}</div>
                            <div className="text-sm font-semibold text-neutral-950 truncate">{row.title}</div>
                            <div className="text-xs text-neutral-600 truncate">{row.meta}</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Right: Headline + Primary CTA */}
                    <div className="text-center md:text-left space-y-4">
                      <h2 className="text-2xl sm:text-[28px] font-bold text-neutral-950 tracking-tight leading-snug">
                        Chuyến đi đầu tiên
                      </h2>
                      <p className="text-sm sm:text-base text-neutral-600 leading-relaxed max-w-md mx-auto md:mx-0">
                        Khám phá homestay sinh thái, ẩm thực bản địa và di sản Đà Nẵng – Huế. Trợ lý AI sẽ tự động gom cụm cung đường và tối ưu phát thải CO₂ cho từng ngày.
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-center md:justify-start gap-3">
                        <AppPillButton
                          variant="brand"
                          size="md"
                          className="min-h-[46px] px-7 text-sm shadow-xs"
                          onClick={() => requestCreateTrip()}
                        >
                          Tạo chuyến đi đầu tiên
                        </AppPillButton>
                      </div>
                    </div>
                  </div>

                  {/* Bottom quick bar (Airbnb "Find past trips" style) */}
                  <div className="gt-workspace-card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-semibold text-neutral-900">
                      {hasSavedForPlanner
                        ? 'Bạn đã có địa điểm yêu thích trong Kho đã lưu'
                        : 'Chưa có ý tưởng cho điểm dừng?'}
                    </div>
                    {hasSavedForPlanner ? (
                      <AppPillButton
                        variant="secondary"
                        size="md"
                        onClick={() => setCollectionPlannerConfig({ collectionId: null })}
                        icon={<i className="ph ph-sparkle text-emerald-800" aria-hidden="true"></i>}
                      >
                        <span>Xếp lịch từ Kho đã lưu</span>
                        <i className="ph ph-caret-right text-xs" aria-hidden="true"></i>
                      </AppPillButton>
                    ) : (
                      <AppPillButton
                        variant="secondary"
                        size="md"
                        onClick={() => {
                          setViewMode('explore');
                          navigate('/explore');
                        }}
                      >
                        <span>Khám phá &amp; lưu điểm yêu thích</span>
                        <i className="ph ph-caret-right text-xs" aria-hidden="true"></i>
                      </AppPillButton>
                    )}
                  </div>
                </div>
              ) : (() => {
                const visibleTrips = userTrips.filter((t) => {
                  if (tripsDestinationFilter === 'all') return true;
                  return (t.destination || '').toLowerCase().includes(tripsDestinationFilter.toLowerCase());
                });
                const featuredTrip = visibleTrips[0] || null;
                const otherTrips = visibleTrips.slice(1);



                if (visibleTrips.length === 0) {
                  return (
                    <div className="gt-workspace-empty px-6 py-12 text-center space-y-3">
                      <p className="text-base font-bold text-neutral-950">
                        Chưa có chuyến đi nào tại {tripsDestinationFilter}
                      </p>
                      <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                        <AppPillButton
                          variant="secondary"
                          size="md"
                          onClick={() => setTripsDestinationFilter('all')}
                        >
                          Xem tất cả chuyến đi
                        </AppPillButton>
                        <AppPillButton
                          variant="brand"
                          size="md"
                          onClick={() => requestCreateTrip()}
                        >
                          + Tạo chuyến đi mới
                        </AppPillButton>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-10">
                    {/* 1. Featured Upcoming Trip Card */}
                    {featuredTrip && (
                      <section aria-label="Chuyến đi nổi bật" className="space-y-3">
                        <AppSectionHeader title="Chuyến đi sắp tới" />
                        <TripCoverCard
                          trip={featuredTrip}
                          variant="featured"
                          priority
                          onOpenItinerary={() => openTripWorkspace(featuredTrip)}
                          onDelete={() => setPendingDeleteTrip(featuredTrip)}
                        />
                      </section>
                    )}

                    {/* 2. Other Trips Grid */}
                    {otherTrips.length > 0 && (
                      <section aria-label="Các chuyến đi khác" className="space-y-4">
                        <AppSectionHeader title={`Các chuyến đi khác (${otherTrips.length})`} />
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6">
                          {otherTrips.map((trip) => (
                            <TripCoverCard
                              key={trip.id}
                              trip={trip}
                              variant="compact"
                              onOpenItinerary={() => openTripWorkspace(trip)}
                              onDelete={() => setPendingDeleteTrip(trip)}
                            />
                          ))}
                        </div>
                      </section>
                    )}

                    {/* 3. Real Green POIs Suggestions using canonical ExplorePoiCard */}

                  </div>
                );
              })()
            )}
          </div>
        </main>
        )
      ) : viewMode === 'profile' ? (
        <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><ProfileSettingsPage
          user={currentUser}
          loading={profileLoading}
          onBack={() => {
            setViewMode('explore');
            navigate('/explore');
          }}
          onLogin={() => navigate('/login')}
          onLogout={handleLogout}
          onProfileUpdated={setCurrentUser}
          onOpenOnboarding={() => setIsOnboardingOpen(true)}
        /></Suspense>
      ) : viewMode === 'saved' ? (
        <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><SavedPlacesView
          allPois={allPois}
          addedTrips={addedTrips}
          onToggleAddTrip={toggleAddTrip}
          onAddAlbumToTrip={addAlbumToTrip}
          onBuildTripFromCollection={(collectionId, collectionName, places) =>
            setCollectionPlannerConfig({ collectionId, collectionName, places })
          }
        /></Suspense>
      ) : viewMode === 'chat' ? (
        <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><IdeationChatView
          allPois={allPois}
          currentUserName={currentUser?.full_name}
          initialPrompt={pendingChatPrompt}
          onConsumedInitialPrompt={() => setPendingChatPrompt(null)}
          onCreateTripFromIdea={({ initialPrompt, selectedPoiIds, chatHistory, itineraryOutline }) => {
            setIdeationDraft({ initialPrompt, chatHistory, itineraryOutline });
            setPendingAddToTripPoiIds(selectedPoiIds.length > 0 ? selectedPoiIds : null);
            requestCreateTrip();
          }}
          onSaveIdeasToTrip={(poiIds, label) => {
            if (poiIds.length > 0) {
              setAddToTripSelection({ poiIds, label });
            }
          }}
        /></Suspense>
      ) : (
        <>
      {/* 2. MIDDLE LIST (EXPLORE): Tối ưu bề rộng gọn vừa đủ (548px laptop / 616px 2xl) để nhường thêm không gian cho Bản đồ */}
      <main
        className={`${
          isMapExpanded || fullDetailPoi
            ? 'hidden'
            : `${mobileExplorePane === 'map' ? 'hidden lg:flex' : 'flex'} w-full lg:shrink-0 ${
                isSidebarCollapsed ? 'lg:w-[656px] 2xl:w-[732px]' : 'lg:w-[596px] 2xl:w-[652px]'
              }`
        } h-full relative bg-white flex-col select-none transition-[width] duration-300 ease-in-out`}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        data-purpose="content-list-stream"
      >
        {/* Scrollable Container (no native scrollbar) */}
        <div
          ref={mainScrollRef}
          onScroll={handleScroll}
          className="w-full h-full overflow-y-auto no-scrollbar scroll-smooth"
        >
        {/* Top Bar chuẩn repo: Tiêu đề khu vực -> Search Box & Bộ lọc -> Hàng tab dạng pill */}
        <header className="w-full bg-white px-4 pt-4 lg:px-7 lg:pt-6 2xl:pl-[36px] 2xl:pr-[44px] 2xl:pt-7 pb-0">
          {/* Row 1: Location Title Dropdown + Làm mới */}
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="relative">
              <button
                type="button"
                aria-expanded={showCityDropdown}
                onClick={() => setShowCityDropdown(!showCityDropdown)}
                className="inline-flex items-center gap-1.5 cursor-pointer select-none group bg-transparent border-0 p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-lg"
              >
                <h1 className="text-[22px] 2xl:text-[24px] font-bold tracking-tight text-gray-950 group-hover:text-black">
                  {currentCityLabel}
                </h1>
                <i className="ph ph-caret-down font-bold text-gray-950 text-sm" aria-hidden="true"></i>
              </button>

              {showCityDropdown && (
                <div className="absolute top-10 left-0 bg-white shadow-[0_12px_36px_rgba(0,0,0,0.14)] border border-neutral-200 rounded-2xl p-2 w-72 z-50 space-y-1">
                  <div className="px-3 py-1 text-xs font-semibold text-neutral-600">Chọn khu vực khám phá</div>
                  {[
                    {
                      value: 'all' as const,
                      title: 'Đà Nẵng & Huế',
                      subtitle: 'Toàn tuyến di sản & biển miền Trung',
                      icon: 'ph-compass',
                    },
                    {
                      value: 'Đà Nẵng' as const,
                      title: 'Đà Nẵng',
                      subtitle: 'Bãi biển, bán đảo Sơn Trà & ẩm thực',
                      icon: 'ph-sun-horizon',
                    },
                    {
                      value: 'Huế' as const,
                      title: 'Huế',
                      subtitle: 'Đại Nội, lăng tẩm & nhịp sống cố đô',
                      icon: 'ph-bank',
                    },
                  ].map((opt) => {
                    const activeCity = cityFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setCityFilter(opt.value);
                          setShowCityDropdown(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center gap-3 transition cursor-pointer ${
                          activeCity ? 'bg-emerald-50 text-emerald-950' : 'hover:bg-neutral-50 text-neutral-900'
                        }`}
                      >
                        <span className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-200/80 flex items-center justify-center text-emerald-800 shrink-0">
                          <i className={`ph ${opt.icon} text-lg`} aria-hidden="true"></i>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold truncate">{opt.title}</span>
                          <span className="block text-xs text-neutral-600 truncate">{opt.subtitle}</span>
                        </span>
                        {activeCity && <i className="ph ph-check font-bold text-emerald-800" aria-hidden="true"></i>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Full-width Search Input & Filter Trigger */}
          <div className="flex items-center gap-2.5 mb-3.5">
            <div className="flex-1 min-w-0 relative flex items-center">
              <i className="ph ph-magnifying-glass text-neutral-400 absolute left-4 text-[18px] pointer-events-none" aria-hidden="true"></i>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-11 pr-9 h-[46px] bg-[#F3F4F6] text-[14.5px] placeholder:text-neutral-400 text-neutral-950 rounded-full border border-transparent focus:border-neutral-300 focus:bg-white focus:outline-none transition"
                placeholder="Tìm kiếm địa điểm, di tích..."
                type="text"
                aria-label="Tìm kiếm địa điểm"
                data-guide="search-places"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 w-7 h-7 rounded-full flex items-center justify-center text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 cursor-pointer"
                >
                  <i className="ph ph-x-circle text-lg" aria-hidden="true"></i>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsFilterPopoverOpen(true)}
              data-guide="filter-places"
              className={`shrink-0 flex items-center gap-2 px-4 h-[46px] rounded-full border transition text-[14px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                activeFilterCount > 0 || isFilterPopoverOpen
                  ? 'bg-black text-white border-black shadow-sm'
                  : 'gt-soft-pill text-neutral-800'
              }`}
            >
              <i className="ph ph-faders text-[17px]" aria-hidden="true"></i>
              <span>Bộ lọc</span>
              {activeFilterCount > 0 && (
                <span className="flex min-w-[20px] h-5 px-1 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Row 3: 6 Category Pill Tabs chuẩn repo (hiển thị đầy đủ, không cắt chữ) */}
          <div className="flex items-center gap-1 2xl:gap-1.5 overflow-x-auto h-[38px] no-scrollbar" role="tablist" aria-label="Danh mục địa điểm">
            {TABS.map((tab) => {
              const isActive = !selectedExperienceGroup && activeTab === tab.id;
              const shortLabel = TAB_DISPLAY_LABELS[tab.id] || tab.label;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    handleTabChange(tab.id);
                    navigate(tab.id === 'for-you' ? '/explore' : `/explore?tab=${tab.id}`, { replace: true });
                  }}
                  className={`whitespace-nowrap transition-colors duration-150 cursor-pointer h-[34px] px-2.5 2xl:px-3.5 rounded-full flex items-center font-medium text-[12.5px] 2xl:text-[13px] ${
                    isActive
                      ? 'bg-black text-white shadow-2xs'
                      : 'text-neutral-600 hover:text-black bg-transparent hover:bg-neutral-100/80'
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>
        </header>

        {/* Cards Scrollable Area */}
        <div className="px-4 pt-4 lg:px-7 lg:pt-5 2xl:pl-[36px] 2xl:pr-[44px] 2xl:pt-6">
          {/* Active Filter Chips Bar (nếu có lọc kích hoạt) */}
          {(selectedExperienceGroup || filterValues.minRating !== null || filterValues.radiusKm !== null || filterValues.ecoCertifiedOnly || filterValues.greenTransitOnly || filterValues.localAuthenticOnly || filterValues.budget !== 'all' || filterValues.subCategories.length > 0 || (filterValues.features && filterValues.features.length > 0) || filterValues.timeOfDay.length > 0) && (
            <div className="flex items-center gap-2 flex-wrap mb-4 animate-fadeIn">
              {selectedExperienceGroup && (
                <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-neutral-100 border border-neutral-200 text-neutral-900 text-xs font-medium shadow-2xs">
                  <span>{EXPERIENCE_GROUPS.find((g) => g.id === selectedExperienceGroup)?.shortLabel || selectedExperienceGroup}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExperienceGroup(null);
                      navigate('/explore', { replace: true });
                    }}
                    className="w-5 h-5 rounded-full flex items-center justify-center text-neutral-500 hover:text-black hover:bg-neutral-200/70 transition-colors cursor-pointer"
                    title="Gỡ lọc nhóm trải nghiệm"
                    aria-label="Gỡ lọc nhóm trải nghiệm"
                  >
                    <i className="ph ph-x text-xs font-bold" aria-hidden="true"></i>
                  </button>
                </span>
              )}
              {filterValues.minRating !== null && (
                <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-white border border-neutral-200 text-neutral-800 text-xs font-medium shadow-2xs">
                  <span className="text-neutral-900">★</span>
                  <span>{filterValues.minRating}+ sao</span>
                  <button
                    type="button"
                    onClick={() => setFilterValues(p => ({ ...p, minRating: null }))}
                    className="w-5 h-5 rounded-full flex items-center justify-center text-neutral-500 hover:text-black hover:bg-neutral-100 transition-colors cursor-pointer"
                    title="Gỡ lọc đánh giá"
                    aria-label="Gỡ lọc đánh giá"
                  >
                    <i className="ph ph-x text-xs font-bold" aria-hidden="true"></i>
                  </button>
                </span>
              )}
              {filterValues.budget !== 'all' && (
                <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-white border border-neutral-200 text-neutral-800 text-xs font-medium shadow-2xs">
                  <span>Giá: {filterValues.budget === 'free' ? 'Miễn phí' : filterValues.budget}</span>
                  <button
                    type="button"
                    onClick={() => setFilterValues(p => ({ ...p, budget: 'all' }))}
                    className="w-5 h-5 rounded-full flex items-center justify-center text-neutral-500 hover:text-black hover:bg-neutral-100 transition-colors cursor-pointer"
                    title="Gỡ lọc ngân sách"
                    aria-label="Gỡ lọc ngân sách"
                  >
                    <i className="ph ph-x text-xs font-bold" aria-hidden="true"></i>
                  </button>
                </span>
              )}
              {filterValues.ecoCertifiedOnly && (
                <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold shadow-2xs">
                  <span>Địa điểm xanh</span>
                  <button
                    type="button"
                    onClick={() => setFilterValues(p => ({ ...p, ecoCertifiedOnly: false }))}
                    className="w-5 h-5 rounded-full flex items-center justify-center text-emerald-700 hover:text-emerald-950 hover:bg-emerald-100 transition-colors cursor-pointer"
                    title="Gỡ lọc địa điểm xanh"
                    aria-label="Gỡ lọc địa điểm xanh"
                  >
                    <i className="ph ph-x text-xs font-bold" aria-hidden="true"></i>
                  </button>
                </span>
              )}
              {filterValues.greenTransitOnly && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 pl-3 text-[12px] font-medium text-emerald-900">
                  <span>Giao thông xanh</span>
                  <button type="button" aria-label="Gỡ lọc giao thông xanh" onClick={() => setFilterValues(p => ({ ...p, greenTransitOnly: false }))} className="min-h-10 min-w-10 rounded-full cursor-pointer">
                    <i className="ph ph-x" aria-hidden="true"></i>
                  </button>
                </span>
              )}
              {filterValues.localAuthenticOnly && (
                <span className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs font-semibold shadow-2xs">
                  <span>Bản địa ít đông</span>
                  <button
                    type="button"
                    onClick={() => setFilterValues(p => ({ ...p, localAuthenticOnly: false }))}
                    className="w-5 h-5 rounded-full flex items-center justify-center text-emerald-700 hover:text-emerald-950 hover:bg-emerald-100 transition-colors cursor-pointer"
                    title="Gỡ lọc bản địa ít đông"
                    aria-label="Gỡ lọc bản địa ít đông"
                  >
                    <i className="ph ph-x text-xs font-bold" aria-hidden="true"></i>
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={() => setFilterValues(DEFAULT_FILTER_VALUES)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600 hover:text-neutral-950 underline underline-offset-2 transition-colors cursor-pointer ml-1 select-none"
              >
                <span>Xóa tất cả</span>
              </button>
            </div>
          )}

          {/* 4-State Grid: Loading / Error / Empty / Curated / Paginated */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 lg:gap-[24px] 2xl:gap-[28px] pb-28 md:pb-16">
              {Array.from({ length: 6 }).map((_, i) => <PoiCardSkeleton key={i} />)}
            </div>
          ) : error && filteredPois.length === 0 ? (
            <div className="my-6 rounded-2xl border border-rose-200 bg-rose-50/70 p-8 text-center space-y-3 pb-10">
              <p className="text-sm font-semibold text-rose-950">{error}</p>
              <button
                type="button"
                onClick={reloadPois}
                className="inline-flex items-center justify-center min-h-[42px] px-5 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-semibold transition cursor-pointer"
              >
                Thử tải lại dữ liệu
              </button>
            </div>
          ) : isCuratedOverview && curatedSections && filteredPois.length > 0 ? (
            <div className="space-y-10 pb-28 md:pb-14">
              {Object.entries(curatedSections).map(([secKey, sec]) => {
                const items = sec.items.slice(0, 4);
                if (items.length === 0) return null;
                return (
                  <section key={secKey}>
                    <h3 className="text-[19px] 2xl:text-[21px] font-bold text-gray-950 tracking-tight mb-3.5">
                      {sec.title}
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 lg:gap-[24px] 2xl:gap-[28px]">
                      {items.map((poi, idx) => (
                        <div key={poi.id} data-poi-id={poi.id}>
                          <ExplorePoiCard
                            poi={poi}
                            index={idx}
                            active={poi.id === selectedMapPoiId}
                            favorite={savedIds.has(poi.id)}
                            favoritePending={pendingIds.has(poi.id)}
                            isAdded={addedTrips.has(poi.id)}
                            showLocalAuthenticBadge={filterValues.localAuthenticOnly}
                            onClick={() => {
                              handleOpenFullDetail(poi.id);
                            }}
                            onHover={handleDebouncedHover}
                            onToggleFavorite={(_id, p) => { if (p) openCollectionPicker(p); }}
                            onToggleAddTrip={toggleAddTrip}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-center pt-5 pb-1">
                      <button
                        type="button"
                        onClick={() => {
                          const targetTab = sec.categoryKey as ExploreTabId;
                          handleTabChange(targetTab);
                          navigate(targetTab === 'for-you' ? '/explore' : `/explore?tab=${targetTab}`, { replace: true });
                          mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="h-[38px] px-7 gt-soft-pill rounded-full border border-transparent text-[13.5px] font-medium text-neutral-900 transition-all shadow-2xs flex items-center justify-center cursor-pointer active:scale-95"
                      >
                        Xem thêm
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          ) : filteredPois.length === 0 ? (
            <div className="my-6 rounded-2xl border border-neutral-200 bg-neutral-50/70 px-6 py-14 text-center space-y-3 pb-16">
              <i className="ph ph-magnifying-glass text-3xl text-neutral-500" aria-hidden="true"></i>
              <p className="text-base font-bold text-neutral-950">Không tìm thấy địa điểm phù hợp</p>
              <p className="text-xs text-neutral-600 max-w-sm mx-auto leading-relaxed">
                Hãy thử nới lỏng bộ lọc, đổi khu vực hoặc xóa từ khóa tìm kiếm để xem thêm các điểm đến xanh tại Đà Nẵng &amp; Huế.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCityFilter('all');
                  setMapAreaBounds(null);
                  setSelectedExperienceGroup(null);
                  setFilterValues(DEFAULT_FILTER_VALUES);
                }}
                className="inline-flex items-center justify-center min-h-[42px] px-5 rounded-full bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold transition cursor-pointer"
              >
                Xóa bộ lọc &amp; tìm kiếm
              </button>
            </div>
          ) : (
            <div className="pb-28 md:pb-14 space-y-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 lg:gap-[24px] 2xl:gap-[28px]">
                {paginatedPois.map((poi, idx) => (
                  <div key={poi.id} data-poi-id={poi.id}>
                    <ExplorePoiCard
                      poi={poi}
                      index={idx}
                      active={poi.id === selectedMapPoiId}
                      favorite={savedIds.has(poi.id)}
                      favoritePending={pendingIds.has(poi.id)}
                      isAdded={addedTrips.has(poi.id)}
                      showLocalAuthenticBadge={filterValues.localAuthenticOnly}
                      onClick={() => {
                        handleOpenFullDetail(poi.id);
                      }}
                      onHover={handleDebouncedHover}
                      onToggleFavorite={(_id, p) => { if (p) openCollectionPicker(p); }}
                      onToggleAddTrip={toggleAddTrip}
                    />
                  </div>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-4 pt-4 pb-2 select-none">
                  <button
                    type="button"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage <= 1}
                    aria-label="Trang trước"
                    className="w-9 h-9 rounded-full border border-neutral-200 bg-white flex items-center justify-center text-neutral-700 hover:text-black hover:border-neutral-900 hover:bg-neutral-50 transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer shadow-2xs"
                  >
                    <i className="ph ph-caret-left text-[17px]" aria-hidden="true"></i>
                  </button>

                  <span className="text-[13px] font-semibold text-neutral-800 tracking-tight">
                    Trang {currentPage} / {totalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage >= totalPages}
                    aria-label="Trang kế tiếp"
                    className="w-9 h-9 rounded-full border border-neutral-200 bg-white flex items-center justify-center text-neutral-700 hover:text-black hover:border-neutral-900 hover:bg-neutral-50 transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer shadow-2xs"
                  >
                    <i className="ph ph-caret-right text-[17px]" aria-hidden="true"></i>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Floating Auto-Hiding Scrollbar (Mindtrip Style) */}
        {thumbHeight > 0 && (
          <div
            className={`gt-explore-scrollbar-track absolute top-0 right-1 bottom-0 pointer-events-none z-30 transition-opacity duration-250 ease-out ${
              isHovered || isScrolling || isDragging ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div
              onMouseDown={handleThumbMouseDown}
              className="gt-explore-scrollbar-thumb w-full rounded-full cursor-grab active:cursor-grabbing pointer-events-auto"
              style={{
                height: `${thumbHeight}px`,
                transform: `translateY(${thumbTop}px)`,
                transition: isDragging ? 'none' : 'transform 0.05s linear',
              }}
            />
          </div>
        )}
      </main>

      {/* Floating mobile/tablet Map <-> List toggle */}
      {!fullDetailPoi && (
        <button
          type="button"
          onClick={() => {
            setMobileExplorePane((prev) => (prev === 'list' ? 'map' : 'list'));
            window.setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
          }}
          className="lg:hidden fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-30 min-h-[44px] px-5 py-2.5 rounded-full bg-neutral-900 hover:bg-neutral-800 text-white text-sm font-semibold shadow-lg flex items-center gap-2 cursor-pointer active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 no-print"
        >
          <i className={`ph ${mobileExplorePane === 'list' ? 'ph-map-trifold' : 'ph-list-bullets'} text-base`} aria-hidden="true"></i>
          <span>{mobileExplorePane === 'list' ? 'Xem bản đồ' : 'Xem danh sách'}</span>
        </button>
      )}

      {/* 3. RIGHT SECTION: Map giữ khoảng cách p-6 bo góc 22px. Khi xem chi tiết: Card trượt từ bên phải qua, bo cong 24px mép trái chuẩn Mindtrip, đổ bóng mờ khuếch tán sang trái */}
      <section
        className={
          fullDetailPoi
            ? 'fixed inset-0 z-50 md:relative md:inset-auto md:flex-1 md:z-30 h-full bg-white overflow-hidden'
            : `${mobileExplorePane === 'map' ? 'flex-1 block pb-16 md:pb-0' : 'hidden lg:block lg:flex-1'} h-full relative gt-explore-map-canvas overflow-hidden`
        }
        data-purpose="right-panel-container"
      >
        {/* Interactive Map: Luôn hiển thị trừ khi người dùng chủ động mở bảng chi tiết sâu */}
        <div className={`gt-floating-map-shell w-full h-full ${fullDetailPoi ? "invisible pointer-events-none" : "visible"}`}>
          <div className="gt-floating-map-surface w-full h-full overflow-hidden relative isolate">
            {isMapExpanded && !fullDetailPoi && (
              <button
                type="button"
                onClick={() => {
                  setIsMapExpanded(false);
                  window.setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
                }}
                className="hidden lg:inline-flex items-center gap-2 absolute top-4 left-4 z-[450] min-h-[42px] px-4 rounded-full bg-white hover:bg-neutral-50 text-neutral-950 border border-neutral-200 shadow-lg text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <i className="ph ph-list-bullets text-base" aria-hidden="true"></i>
                <span>Hiện danh sách địa điểm ({filteredPois.length})</span>
              </button>
            )}
            {(isDesktopViewport || mobileExplorePane === 'map') && (
              <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><PoiMap
                clipByParent
                pois={displayedMapPois}
                selectedPoiId={selectedMapPoiId}
                hoveredPoiId={hoveredPoiId}
                onSelectPoi={handleSelectPoi}
                onHoverPoi={setHoveredPoiId}
                onOpenDetails={handleOpenFullDetail}
                isExpanded={isMapExpanded}
                onToggleExpand={() => {
                  setIsMapExpanded((prev) => !prev);
                  setTimeout(() => {
                    window.dispatchEvent(new Event("resize"));
                  }, 200);
                }}
                favorites={savedIds}
                pendingFavorites={pendingIds}
                onToggleFavorite={(_id, poi) => { if (poi) openCollectionPicker(poi); }}
                addedTrips={addedTrips}
                onToggleAddTrip={toggleAddTrip}
                onSearchInArea={(bounds) => setMapAreaBounds(bounds)}
                activeAreaFilter={Boolean(mapAreaBounds)}
              /></Suspense>
            )}
          </div>
        </div>

        {/* Right Detail Section: Card trượt từ bên phải qua khi bấm "Chi tiết ->" */}
        {fullDetailPoi && (
          <div
            className="absolute inset-0 w-full z-40 bg-white flex flex-col overflow-hidden animate-fadeIn"
          >
            <Suspense fallback={<WorkspaceLoadingState label="Đang mở chi tiết địa điểm…" />}><PoiDetailSection
              poi={fullDetailPoi}
              isFavorite={savedIds.has(fullDetailPoi.id)}
              isFavoritePending={pendingIds.has(fullDetailPoi.id)}
              onClose={() => {
                setFullDetailPoiId(null);
                setSelectedMapPoiId(null);
              }}
              onToggleFavorite={(_id, poi) => { if (poi) openCollectionPicker(poi); }}
              onViewOnMap={() => {
                setFullDetailPoiId(null);
                if (!isDesktopViewport) setMobileExplorePane('map');
              }}
            /></Suspense>
          </div>
        )}
      </section>
        </>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <MobileNotchedTabBar
        items={[
          {
            key: 'explore',
            label: 'Khám phá',
            icon: viewMode === 'explore' ? 'ph-fill ph-compass' : 'ph ph-compass',
            active: viewMode === 'explore',
            onClick: () => {
              setViewMode('explore');
              navigate('/explore');
            },
          },
          {
            key: 'trips',
            label: 'Lịch trình',
            icon: viewMode === 'trips' ? 'ph-fill ph-calendar-plus' : 'ph ph-calendar-plus',
            active: viewMode === 'trips',
            onClick: handleOpenTripsView,
          },
          {
            key: 'chat',
            label: 'AI Chat',
            icon: viewMode === 'chat' ? 'ph-fill ph-chat-circle-dots' : 'ph ph-chat-circle-dots',
            active: viewMode === 'chat',
            onClick: () => {
              setViewMode('chat');
              navigate('/chat');
            },
          },
          {
            key: 'saved',
            label: 'Đã lưu',
            icon: viewMode === 'saved' ? 'ph-fill ph-heart text-[#1D1D1F]' : 'ph ph-heart',
            active: viewMode === 'saved',
            onClick: handleOpenSavedView,
          },
          {
            key: 'profile',
            label: 'Tài khoản',
            icon: viewMode === 'profile' ? 'ph-fill ph-user-circle' : 'ph ph-user-circle',
            active: viewMode === 'profile',
            onClick: () => {
              setViewMode('profile');
              navigate('/profile');
            },
          },
        ]}
      />

      {/* 4. Explore Filter Modal (Đa Tab chuẩn Quiet Luxury & Mindtrip) */}
      <ExploreFilterModal
        isOpen={isFilterPopoverOpen}
        allPois={allPois}
        onClose={() => setIsFilterPopoverOpen(false)}
        activeTab={activeTab === 'for-you' ? 'all' : activeTab}
        values={filterValues}
        onApply={(newValues) => {
          setFilterValues(newValues);
          setIsFilterPopoverOpen(false);
        }}
        onClearAll={() => setFilterValues(DEFAULT_FILTER_VALUES)}
        getMatchingCount={(draftFilters) => draftFilters.localAuthenticOnly && !localAuthenticPoiIds ? null : selectExplorePois(draftFilters).length}
      />

      {guestLoginMessage && <div role="status" className="fixed bottom-6 left-1/2 z-[150] max-w-md -translate-x-1/2 rounded-2xl bg-white p-4 text-sm shadow-xl">{guestLoginMessage}</div>}
      <LoginModal
        isOpen={Boolean(guestLoginMessage)}
        initialMode={guestLoginMode}
        onClose={() => setGuestLoginMessage(null)}
        onLoginSuccess={() => setGuestLoginMessage(null)}
        onRegisterSuccess={() => {
          setGuestLoginMessage(null);
          const shouldOnboard = shouldLaunchOnboardingOnNewAccount({
            pathname: location.pathname,
            hasGuestTrips: loadGuestTrips(localStorage).length > 0,
            hasGuestSaveIntent: Boolean(readGuestSaveIntent()),
            hasPendingAiPrompt: Boolean(pendingChatPrompt || viewMode === 'chat'),
          });
          if (shouldOnboard) {
            setIsOnboardingOpen(true);
          } else {
            markOnboardingCompleted();
          }
        }}
      />
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => {
          setIsOnboardingOpen(false);
          markOnboardingCompleted();
        }}
        initialFullName={currentUser?.full_name}
        onProfileSynced={setCurrentUser}
        onStartTripFromOnboarding={(prompt) => {
          setIsOnboardingOpen(false);
          markOnboardingCompleted();
          setIdeationDraft({ initialPrompt: prompt, chatHistory: [] });
          setIsCreateTripModalOpen(true);
        }}
      />
      {catalogueNotice && <button onClick={reloadPois} className="fixed bottom-24 right-4 z-40 max-w-xs rounded-xl bg-white px-3 py-2 text-xs text-neutral-600 shadow" aria-live="polite">{catalogueNotice}</button>}
      {/* 5. Create Trip Modal */}
      {isCreateTripModalOpen && (
        <Suspense fallback={<WorkspaceLoadingState label="Đang tải chuyến đi…" compact />}><CreateTripCopilotModal
          isOpen={isCreateTripModalOpen}
          initialPrompt={ideationDraft?.initialPrompt}
          initialChatHistory={ideationDraft?.chatHistory}
          initialItineraryOutline={ideationDraft?.itineraryOutline}
          onClose={() => {
            setIsCreateTripModalOpen(false);
            setPendingAddToTripPoiIds(null);
            setPendingPackageLaunch(null);
            setIdeationDraft(null);
          }}
          defaultOpenItinerary={Boolean(
            pendingPackageLaunch
            || ideationDraft?.itineraryOutline?.some((day) => Array.isArray(day.stops) && day.stops.length > 0)
          )}
          onCreateTrip={(newTrip, options) => {
            const rawTitle = (newTrip.title || '').trim();
            const isBadTitle = !rawTitle || rawTitle.length <= 3 || ['ư', 'a', 'ơi', 'alo'].includes(rawTitle.toLowerCase()) || rawTitle.toLowerCase().startsWith('bắt đầu');
            const safeTitle = pendingPackageLaunch?.title
              || (isBadTitle ? `Chuyến đi ${newTrip.destination || 'Đà Nẵng & Huế'}` : rawTitle);

            const savedPlaces = pendingAddToTripPoiIds
              ? Array.from(new Set([...(newTrip.savedPlaces ?? []), ...pendingAddToTripPoiIds]))
              : newTrip.savedPlaces;
            const ideas = pendingAddToTripPoiIds
              ? Array.from(new Set([...(newTrip.ideas ?? []), ...pendingAddToTripPoiIds]))
              : newTrip.ideas;
            const destination = pendingPackageLaunch?.destination ?? newTrip.destination;
            const coverImage = resolveTripCoverImage(
              pendingPackageLaunch?.coverImage || newTrip.image || newTrip.coverImage,
              destination,
            );

            const trip: UserTrip = {
              ...newTrip,
              title: safeTitle,
              destination: pendingPackageLaunch?.destination ?? newTrip.destination,
              daysCount: pendingPackageLaunch?.daysCount ?? newTrip.daysCount,
              itineraryOutline: newTrip.itineraryOutline?.map((day) => ({ ...day, stops: [] })),
              ...(pendingPackageLaunch?.itineraryOutline
                ? { itineraryOutline: pendingPackageLaunch.itineraryOutline }
                : ideationDraft?.itineraryOutline?.length
                  ? { itineraryOutline: ideationDraft.itineraryOutline }
                  : {}),
              id: newTrip.id || `trip-${Date.now()}`,
              savedPlaces,
              ideas,
              image: coverImage,
              coverImage,
              tags: newTrip.tags || [
                pendingPackageLaunch?.destination ?? newTrip.destination,
                ...(newTrip.hasExplicitWhen !== false
                  ? [`${pendingPackageLaunch?.daysCount ?? newTrip.daysCount ?? 4} ngày`]
                  : []),
                ...(newTrip.hasExplicitWho !== false ? [`${newTrip.peopleCount} du khách`] : []),
                formatTripBudgetLabel(newTrip.budgetTier, newTrip.totalBudget) || 'Ngân sách',
              ],
            };
            const selectedIds = Array.from(new Set(ideas ?? savedPlaces ?? []));
            if (selectedIds.length > 0 && !pendingPackageLaunch) {
              try {
                const after = evaluateTripFeasibility(trip, selectedIds, allPois, []);
                if (requiresFeasibilityConfirmation(after)) {
                  setPendingFeasibilityAction({ kind: 'create-trip', trip, result: after, openInItinerary: options?.openInItinerary });
                  return false;
                }
              } catch {
                // Non-blocking fallback: chuyến đi vẫn được tạo với các POI bạn đã chọn
                commitCreatedTrip(trip, options?.openInItinerary);
                return true;
              }
            }
            return commitCreatedTrip(trip, options?.openInItinerary);
          }}
        /></Suspense>
      )}

      {/* 6. Add To Trip Modal */}
      <AddToTripModal
        isOpen={addToTripSelection !== null}
        poiIds={addToTripSelection?.poiIds ?? []}
        selectionLabel={addToTripSelection?.label}
        trips={userTrips}
        onToggleTrip={toggleTripSavedPlaces}
        onAddToTripDay={addPoisToTripDay}
        schedulingTripKey={schedulingTripKey}
        onCreateTrip={createTripForPois}
        onClose={() => setAddToTripSelection(null)}
      />

      {pendingFeasibilityAction && (
        <FeasibilityWarningDialog
          result={pendingFeasibilityAction.result}
          confirmLabel={pendingFeasibilityAction.kind === 'create-trip' ? 'Vẫn tạo chuyến đi' : 'Vẫn thêm vào chuyến đi'}
          onConfirm={confirmFeasibilityAdd}
          onCancel={() => setPendingFeasibilityAction(null)}
        />
      )}

      {/* 7. Build Trip Strictly From Saved Collection Modal */}
      {collectionPlannerConfig !== null && (
        <BuildTripFromCollectionModal
          isOpen={collectionPlannerConfig !== null}
          allPois={allPois}
          initialCollectionId={collectionPlannerConfig.collectionId ?? null}
          initialCollectionName={collectionPlannerConfig.collectionName ?? null}
          initialCollectionPois={collectionPlannerConfig.places ?? null}
          onClose={() => setCollectionPlannerConfig(null)}
          onNavigateToExplore={() => {
            setCollectionPlannerConfig(null);
            setViewMode('explore');
            navigate('/explore');
          }}
          onConfirmBuild={async (payload) => {
            const accountToken = localStorage.getItem('access_token') || sessionStorage.getItem('access_token');
            const tripId = payload.itinerary.trip_id;
            const syncedItinerary = {
              ...rebaseSavedCollectionPlan(payload.itinerary, tripId),
              title: payload.title,
            };
            const firstPhoto = allPois.find((p) => payload.savedPoiIds.includes(p.id))?.image;
            const resolvedStartDate = syncedItinerary.start_date || payload.startDate;
            const hasExplicitWhen = payload.hasExplicitWhen ?? Boolean(resolvedStartDate);
            const hasExplicitWho = payload.hasExplicitWho ?? false;
            const newTrip: UserTrip = {
              id: tripId,
              title: payload.title,
              destination: payload.destination,
              startDate: resolvedStartDate,
              daysCount: payload.daysCount,
              peopleCount: payload.peopleCount,
              hasExplicitWhen,
              hasExplicitWho,
              pacingLevel: payload.pacing,
              createdAt: new Date().toISOString(),
              savedPlaces: payload.savedPoiIds,
              ideas: payload.savedPoiIds,
              image: resolveTripCoverImage(firstPhoto, payload.destination),
              tags: [
                payload.destination,
                `${payload.daysCount} ngày`,
                ...(hasExplicitWho ? [`${payload.peopleCount} du khách`] : []),
                'Từ Kho đã lưu',
              ],
            };
            const stored = await persistTripItinerary({ ...syncedItinerary, metadata: extractTripMetadata(newTrip) });
            if (!stored) throw new Error('Chuyến đi chưa được lưu lên tài khoản. Bản nháp vẫn được giữ; hãy thử lại.');
            if (accountToken !== (localStorage.getItem('access_token') || sessionStorage.getItem('access_token'))) {
              throw new Error('Tài khoản đã thay đổi. Vui lòng mở lại danh sách chuyến đi.');
            }
            setUserTrips((prev) => [newTrip, ...prev.filter((trip) => trip.id !== tripId)]);
            setActiveOverviewTrip(newTrip);
            setSelectedTripForDetails(newTrip);
            setActiveTripSubTab('itinerary');
            setViewMode('trips');
            setCollectionPlannerConfig(null);
            navigate(buildPlannerHref(newTrip.id));
          }}
        />
      )}

      {/* 8. Full POI Detail Panel when triggered from /home or /planner (keeps left sidebar visible on md+) */}
      {(viewMode === 'home' || viewMode === 'trips') && fullDetailPoi && (
        <div
          className={`fixed inset-y-0 right-0 left-0 z-50 ${
            isSidebarCollapsed ? 'md:left-[68px]' : 'md:left-[218px]'
          } bg-white md:border-l md:border-neutral-200/80 flex flex-col overflow-hidden animate-fadeIn`}
        >
          <Suspense fallback={<WorkspaceLoadingState label="Đang mở chi tiết địa điểm…" />}><PoiDetailSection
            poi={fullDetailPoi}
            isFavorite={savedIds.has(fullDetailPoi.id)}
            isFavoritePending={pendingIds.has(fullDetailPoi.id)}
            onClose={() => setFullDetailPoiId(null)}
            onToggleFavorite={(_id, poi) => {
              if (poi) openCollectionPicker(poi);
            }}
            onViewOnMap={() => {
              const targetId = fullDetailPoi.id;
              setFullDetailPoiId(null);
              setViewMode('explore');
              setSelectedMapPoiId(targetId);
              navigate('/explore');
            }}
          /></Suspense>
        </div>
      )}
      {pendingDeleteTrip && (
        <ConfirmDeleteModal
          role="alertdialog"
          title={`Xóa chuyến đi “${pendingDeleteTrip.title}”?`}
          description="Lịch trình và ghi chú của chuyến đi này sẽ bị gỡ khỏi danh sách của bạn. Hành động này không thể hoàn tác."
          confirmLabel="Xóa chuyến đi"
          cancelLabel="Hủy"
          onCancel={() => setPendingDeleteTrip(null)}
          onConfirm={() => {
            const target = pendingDeleteTrip;
            clearLocalTripCaches(target.id, currentUser?.user_id);
            setUserTrips((prev) => prev.filter((t) => t.id !== target.id));
            setActiveOverviewTrip((current) => (current?.id === target.id ? null : current));
            setSelectedTripForDetails((current) => (current?.id === target.id ? null : current));
            if (location.pathname === '/planner' && readPlannerLocation(location.search)?.tripId === target.id) {
              navigate('/planner', { replace: true });
            }
            setPendingDeleteTrip(null);
            if (currentUser && !target.id.startsWith('sample-')) {
              void deleteMyTrip(target.id).catch((error) => {
                console.warn('Xóa chuyến đi ở nền chưa hoàn tất:', error);
              });
            }
          }}
        />
      )}
      <GreenGuideAssistant
        currentView={viewMode}
        scope={viewMode === 'trips' && plannerTrip ? (activeTripSubTab === 'calendar' ? 'calendar' : 'itinerary') : viewMode}
      />
    </div>
  );
}
