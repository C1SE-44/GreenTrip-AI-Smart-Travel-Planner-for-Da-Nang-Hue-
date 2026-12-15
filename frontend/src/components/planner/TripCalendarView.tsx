import { PlannerMapControlProvider } from './PlannerMapControls';
import { formatCategoryLabel } from './tripItineraryUtils';
import PlannerModeNavigation from './PlannerModeNavigation';
import { AppSectionHeader } from '@/components/ui';
import { CALENDAR_HOUR_HEIGHT, calendarEventGeometry, calendarEventLanes } from './calendarPresentation';
import { useState, useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import {
  X,
  MapPin,
  CalendarDays,
  MessageCircle,
  MoreHorizontal,
  Check,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  Utensils,
  BedDouble,
  Compass,
  Coffee,
} from 'lucide-react';
import type { UserTrip } from '@/pages/ExplorePage';
import { type Poi, type PoiCategory, type PoiCity } from '@/data/pois';
import {
  type TripItinerary,
  type ItineraryStop,
  getTripItinerary,
  saveTripItineraryWithStatus,
  buildItineraryFromOutline,
  hydrateItineraryWithPois,
  normalizeLegacyLunchBreaks,
  alignItineraryToTrip,
  parseStartDateFromTrip,
} from '@/services/itineraryService';
import TripNotificationsButton from './TripNotificationsButton';
import TripHeader from './TripHeader';
import { tripStartDate, vietnamNow } from '@/utils/tripDates';
import { evaluateCentralVietnamAdvisories } from '@/utils/centralVietnamAdvisories';
import PoiMap from '@/components/poi/PoiMap';
import EcoPackingChecklistModal from '@/components/planner/EcoPackingChecklistModal';
import { downloadTripIcs } from '@/utils/tripExportAndChecklist';
import { useSavedPlaces } from '@/context/SavedPlacesContext';

export interface TripCalendarViewProps {
  trip: UserTrip;
  allPois: Poi[];
  selectedDay?: number | 'all';
  onSelectDay?: (day: number | 'all') => void;
  onOpenCopilot?: (plan: TripItinerary) => void;
  onBack: () => void;
  onUpdateTrip?: (trip: UserTrip) => void;
  onNavigateToItinerary?: () => void;
  onNavigateToTab?: (tab: 'ideas' | 'itinerary' | 'calendar') => void;
  embedded?: boolean;
  externalPlan?: TripItinerary;
  onDeleteStopExternal?: (dayNumber: number, stopId: string) => void;
  selectedPoiIdExternal?: string | null;
  onSelectPoiExternal?: (id: string | null) => void;
  onHoverPoiExternal?: (id: string | null) => void;
  onOpenSuggestions?: () => void;
  isFullWidth?: boolean;
  headerRightActions?: React.ReactNode;
}

const DEFAULT_CALENDAR_MIN_HOUR = 7;
const DEFAULT_CALENDAR_MAX_HOUR = 22;

function formatCalendarHour(h: number) {
  return `${String(h).padStart(2, '0')}:00`;
}

function formatStopTime(hour: number, minute: number) {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function getStopSlot(stop: ItineraryStop, idx: number) {
  if (stop.start_time) {
    const parts = stop.start_time.split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1] || '0', 10);
    const end = stop.end_time?.match(/^(\d{2}):(\d{2})$/);
    const explicitDuration = end ? Number(end[1]) * 60 + Number(end[2]) - (h * 60 + m) : 0;
    return { hour: isNaN(h) ? 8 + idx * 2 : h, minute: isNaN(m) ? 0 : m, duration: explicitDuration > 0 ? explicitDuration : stop.duration_minutes || 90 };
  }
  const defaultSlots = [
    { hour: 8, minute: 30, duration: 90 },
    { hour: 11, minute: 30, duration: 75 },
    { hour: 14, minute: 30, duration: 90 },
    { hour: 18, minute: 30, duration: 90 },
    { hour: 20, minute: 30, duration: 60 },
  ];
  return defaultSlots[idx % defaultSlots.length];
}

function getStopCategoryTheme(category: string | null, stopType?: string | null) {
  if (stopType === 'rest') return 'calendar-stay';
  const cat = (category || '').toLowerCase();
  if (cat.includes('luu-tru') || cat.includes('lưu trú') || cat.includes('nghỉ dưỡng') || cat.includes('homestay') || cat.includes('resort') || cat.includes('hotel')) {
    return 'calendar-stay';
  }
  if (cat.includes('quan-an') || cat.includes('ẩm thực') || cat.includes('ăn') || cat.includes('cafe')) {
    return 'calendar-food';
  }
  if (cat.includes('chua') || cat.includes('chùa')) {
    return 'calendar-other';
  }
  if (cat.includes('di-tich') || cat.includes('canh-quan') || cat.includes('xanh') || cat.includes('văn hóa')) {
    return 'calendar-visit';
  }
  return 'calendar-other';
}

function CalendarStopIcon({ category, stopType }: { category: string | null; stopType?: string | null }) {
  const cls = 'shrink-0 mt-[2px] opacity-80';
  if (stopType === 'rest') return <Coffee size={11} className={cls} aria-hidden="true" />;
  const theme = getStopCategoryTheme(category, stopType);
  if (theme === 'calendar-stay') return <BedDouble size={11} className={cls} aria-hidden="true" />;
  if (theme === 'calendar-food') return <Utensils size={11} className={cls} aria-hidden="true" />;
  if (theme === 'calendar-visit') return <Compass size={11} className={cls} aria-hidden="true" />;
  return <MapPin size={11} className={cls} aria-hidden="true" />;
}

export default function TripCalendarView({
  trip,
  allPois,
  selectedDay,
  onSelectDay,
  onOpenCopilot,
  onBack,
  onUpdateTrip,
  onNavigateToItinerary,
  onNavigateToTab,
  embedded = false,
  externalPlan,
  onDeleteStopExternal,
  selectedPoiIdExternal,
  onSelectPoiExternal,
  onHoverPoiExternal,
  onOpenSuggestions,
  isFullWidth = false,
  headerRightActions,
}: TripCalendarViewProps) {
  const { savedIds, pendingIds, openCollectionPicker } = useSavedPlaces();

  // 1. Quản lý trạng thái Lịch trình (cùng nguồn sự thật với TripItineraryView)
  const latestTripRef = useRef(trip);
  latestTripRef.current = trip;
  const latestAllPoisRef = useRef(allPois);
  latestAllPoisRef.current = allPois;

  const [plan, setPlan] = useState<TripItinerary>(() =>
    alignItineraryToTrip(buildItineraryFromOutline(trip, allPois), trip).itinerary
  );
  const [isSaving, setIsSaving] = useState(false);
  const [loadedTripId, setLoadedTripId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const currentTripId = useRef(trip.id);
  currentTripId.current = trip.id;
  const [showCustomSettings, setShowCustomSettings] = useState(false);
  const [showTripMenu, setShowTripMenu] = useState(false);
  const [isChecklistModalOpen, setIsChecklistModalOpen] = useState(false);
  const [selectedCalendarDay, setSelectedCalendarDayState] = useState<number>(() =>
    typeof selectedDay === 'number' && selectedDay >= 1 ? selectedDay : 1
  );
  const selectedCalendarDayRef = useRef(selectedCalendarDay);
  selectedCalendarDayRef.current = selectedCalendarDay;
  const setSelectedCalendarDay = (next: number | ((prev: number) => number)) => {
    const resolved = typeof next === 'function' ? next(selectedCalendarDayRef.current) : next;
    if (resolved !== selectedCalendarDayRef.current) setSelectedMapPoiId(null);
    setSelectedCalendarDayState(resolved);
    onSelectDay?.(resolved);
  };
  useEffect(() => {
    if (typeof selectedDay === 'number' && selectedDay >= 1) {
      if (selectedDay !== selectedCalendarDayRef.current) setSelectedMapPoiId(null);
      setSelectedCalendarDayState(selectedDay);
    }
  }, [selectedDay]);
  const [selectedMapPoiId, setSelectedMapPoiId] = useState<string | null>(null);
  const selectedColumnRef = useRef<HTMLButtonElement>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  useEffect(() => {
    setWeekOffset(0);
  }, [trip.id]);

  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const calendarScrollRef = useRef<HTMLDivElement>(null);
  const calendarScrollPosition = useRef({ top: 0, left: 0 });
  const mapCloseRef = useRef<HTMLButtonElement>(null);
  const mapToggleRef = useRef<HTMLButtonElement>(null);
  const wasMapOpen = useRef(false);
  useLayoutEffect(() => {
    const owner = calendarScrollRef.current;
    if (!owner || isMapExpanded) return;
    owner.scrollTop = calendarScrollPosition.current.top;
    const column = selectedColumnRef.current;
    if (!column) return;
    const viewport = owner.getBoundingClientRect();
    const selected = column.getBoundingClientRect();
    // Reveal only the selected horizontal column; never scroll the schedule back to its header.
    if (selected.left < viewport.left + 56) owner.scrollLeft += selected.left - viewport.left - 56;
    else if (selected.right > viewport.right) owner.scrollLeft += selected.right - viewport.right;
  }, [selectedCalendarDay, isMapOpen, isMapExpanded]);
  useEffect(() => {
    if (isMapOpen) mapCloseRef.current?.focus();
    else if (wasMapOpen.current) mapToggleRef.current?.focus();
    wasMapOpen.current = isMapOpen;
  }, [isMapOpen]);
  const closeMap = () => { setIsMapOpen(false); setIsMapExpanded(false); };

  // Danh sách ý tưởng (Ideas) của chuyến đi
  const [tripIdeas, setTripIdeas] = useState<string[]>(() => {
    if (Array.isArray(trip.ideas)) return trip.ideas;
    return [];
  });

  useEffect(() => {
    if (Array.isArray(trip.ideas)) {
      setTripIdeas(trip.ideas);
    }
  }, [trip.ideas]);

  // Tải plan từ cùng nguồn với Kế hoạch chi tiết (getTripItinerary -> fallback buildItineraryFromOutline)
  useEffect(() => {
    if (embedded) return;
    let active = true;
    setLoadedTripId(null);
    setSelectedMapPoiId(null);
    setSaveError('');
    getTripItinerary(trip.id)
      .then((p) => {
        if (active && p) {
          const normalized = normalizeLegacyLunchBreaks(p);
          const aligned = alignItineraryToTrip(normalized.itinerary, latestTripRef.current);
          const hydrated = hydrateItineraryWithPois(aligned.itinerary, latestAllPoisRef.current);
          setPlan(hydrated.itinerary);
          setLoadedTripId(trip.id);
        }
      })
      .catch((error) => {
        if (active) {
          const fresh = buildItineraryFromOutline(latestTripRef.current, latestAllPoisRef.current);
          const aligned = alignItineraryToTrip(fresh, latestTripRef.current);
          const hydrated = hydrateItineraryWithPois(aligned.itinerary, latestAllPoisRef.current);
          setPlan(hydrated.itinerary);
          if (error?.status === 404 || hydrated.itinerary.days.some((d) => d.stops.length > 0)) {
            setLoadedTripId(trip.id);
          } else {
            setSaveError('Chưa tải được lịch trình. Vui lòng mở lại chuyến đi để thử lại.');
          }
        }
      });
    return () => {
      active = false;
    };
  }, [trip.id, embedded]);

  // Hydrate tọa độ điểm dừng khi allPois tải xong bất đồng bộ
  useEffect(() => {
    if (embedded || allPois.length === 0) return;
    setPlan((prev) => {
      const hydrated = hydrateItineraryWithPois(prev, allPois);
      return hydrated.changed ? hydrated.itinerary : prev;
    });
  }, [allPois, embedded]);

  // Đồng bộ số ngày khi trip.daysCount thay đổi
  useEffect(() => {
    if (embedded || loadedTripId !== trip.id || plan.trip_id !== trip.id) return;
    if (trip.daysCount) {
      const aligned = alignItineraryToTrip(plan, trip);
      if (aligned.changed) {
        setPlan(aligned.itinerary);
        persistPlan(aligned.itinerary);
      }
    }
  }, [trip.daysCount, trip, plan, loadedTripId, embedded]);

  const persistPlan = (nextPlan: TripItinerary) => {
    if (loadedTripId !== trip.id || nextPlan.trip_id !== trip.id) return;
    setPlan(nextPlan);
    setIsSaving(true);
    const savingTripId = trip.id;
    saveTripItineraryWithStatus(nextPlan)
      .then((result) => {
        if (currentTripId.current !== savingTripId) return;
        setIsSaving(false);
        setSaveError(result.syncStatus === 'synced' || result.syncStatus === 'guest' ? '' : result.syncMessage || 'Lịch đang ở bản nháp, chưa đồng bộ lên tài khoản.');
      })
      .catch((err) => {
        if (currentTripId.current !== savingTripId) return;
        console.warn('Could not save itinerary:', err);
        setIsSaving(false);
        setSaveError(err instanceof Error ? err.message : 'Chưa lưu được lịch trình.');
      });
  };

  // Xóa stop khỏi ngày
  const handleDeleteStop = (dayNumber: number, stopId: string) => {
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      return {
        ...day,
        stops: day.stops.filter((s) => s.stop_id !== stopId).map((s, idx) => ({ ...s, sequence: idx })),
      };
    });
    persistPlan({ ...plan, days: nextDays });
  };

  const activePlan = embedded && externalPlan ? externalPlan : plan;
  const effectiveLoaded = embedded ? true : loadedTripId === trip.id;
  const resolvedSelectedPoiId = embedded ? (selectedPoiIdExternal ?? null) : selectedMapPoiId;

  const startMeta = useMemo(() => {
    if (!tripStartDate(trip.startDate)) return parseStartDateFromTrip(vietnamNow().date);
    return parseStartDateFromTrip(trip.startDate);
  }, [trip.startDate]);

  // Thông tin ngày cho header Calendar
  const calendarDaysMeta = useMemo(() => {
    return activePlan.days.map((day, idx) => {
      let dateObj: Date | null = null;
      if (day.date) {
        dateObj = new Date(`${day.date}T12:00:00`);
      } else {
        dateObj = new Date(startMeta.year, startMeta.month - 1, startMeta.day + idx);
      }

      const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
      const dayOfWeek = dayNames[dateObj.getDay()];
      const dayOfMonth = dateObj.getDate();
      const monthNum = dateObj.getMonth() + 1;

      return {
        day_number: day.day_number,
        dayOfWeek,
        dayOfMonth,
        monthNum,
        yearNum: dateObj.getFullYear(),
        dateKey: `${dateObj.getFullYear()}-${dateObj.getMonth()}-${dateObj.getDate()}`,
        stops: day.stops,
        lanes: calendarEventLanes(day.stops.map((stop, index) => {
          const slot = getStopSlot(stop, index);
          return { id: stop.stop_id, start: slot.hour * 60 + slot.minute, duration: slot.duration };
        })),
      };
    });
  }, [activePlan.days, startMeta]);

  const baseWeekMonday = useMemo(() => {
    const firstDay = activePlan.days[0];
    const anchor = firstDay?.date
      ? new Date(`${firstDay.date}T12:00:00`)
      : new Date(startMeta.year, startMeta.month - 1, startMeta.day);
    const mondayOffset = (anchor.getDay() + 6) % 7;
    return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - mondayOffset);
  }, [activePlan.days, startMeta]);

  useEffect(() => {
    const selectedMeta = calendarDaysMeta.find((d) => d.day_number === selectedCalendarDay);
    if (!selectedMeta) return;
    const selectedDate = new Date(selectedMeta.yearNum, selectedMeta.monthNum - 1, selectedMeta.dayOfMonth);
    const diffDays = Math.round((selectedDate.getTime() - baseWeekMonday.getTime()) / 86400000);
    const targetWeek = Math.floor(diffDays / 7);
    if (Number.isFinite(targetWeek) && targetWeek >= 0) {
      setWeekOffset(targetWeek);
    }
  }, [selectedCalendarDay, calendarDaysMeta, baseWeekMonday]);

  const visibleWeekDays = useMemo(() => {
    const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const tripDayByKey = new Map(calendarDaysMeta.map((d) => [d.dateKey, d]));
    return Array.from({ length: 7 }, (_, idx) => {
      const dateObj = new Date(
        baseWeekMonday.getFullYear(),
        baseWeekMonday.getMonth(),
        baseWeekMonday.getDate() + weekOffset * 7 + idx
      );
      const dateKey = `${dateObj.getFullYear()}-${dateObj.getMonth()}-${dateObj.getDate()}`;
      return {
        dateKey,
        dayOfWeek: dayNames[dateObj.getDay()],
        dayOfMonth: dateObj.getDate(),
        monthNum: dateObj.getMonth() + 1,
        yearNum: dateObj.getFullYear(),
        tripDay: tripDayByKey.get(dateKey) ?? null,
      };
    });
  }, [calendarDaysMeta, baseWeekMonday, weekOffset]);

  const calendarRangeText = useMemo(() => {
    if (visibleWeekDays.length === 0) return '';
    const first = visibleWeekDays[0];
    const last = visibleWeekDays[visibleWeekDays.length - 1];
    if (first.monthNum === last.monthNum && first.yearNum === last.yearNum) {
      return `${first.dayOfMonth} – ${last.dayOfMonth} thg ${first.monthNum}, ${first.yearNum}`;
    }
    return `${first.dayOfMonth}/${first.monthNum} – ${last.dayOfMonth}/${last.monthNum}, ${last.yearNum}`;
  }, [visibleWeekDays]);

  const effectiveFullWidth = embedded ? isFullWidth : !isMapOpen;

  const totalScheduledStops = useMemo(
    () => activePlan.days.reduce((sum, day) => sum + day.stops.length, 0),
    [activePlan.days]
  );


  // Chỉ hiển thị trên bản đồ các điểm đã xếp lịch (không phải nghỉ trưa) có tọa độ hợp lệ của ngày đang chọn.
  // Tuyệt đối không fallback nhầm sang danh sách Ý tưởng (ideaPois) chưa xếp lịch.
  const selectedDayNonRestCount = useMemo(() => {
    const day = activePlan.days.find((d) => d.day_number === selectedCalendarDay);
    if (!day) return 0;
    return day.stops.filter((s) => s.stop_type !== 'rest').length;
  }, [activePlan.days, selectedCalendarDay]);

  const currentDayStops = useMemo(() => {
    const day = activePlan.days.find((d) => d.day_number === selectedCalendarDay);
    if (!day) return [];
    const resolved: Poi[] = [];
    for (const stop of day.stops) {
      if (stop.stop_type === 'rest') continue;
      const matched = allPois.find(
        (p) => (stop.poi_id && p.id === stop.poi_id) || p.name.toLowerCase() === stop.title.toLowerCase()
      );
      if (matched && Number.isFinite(matched.lat) && Number.isFinite(matched.lng)) {
        resolved.push(matched);
      } else if (
        stop.latitude != null &&
        stop.longitude != null &&
        Number.isFinite(stop.latitude) &&
        Number.isFinite(stop.longitude)
      ) {
        resolved.push({
          id: stop.poi_id || stop.stop_id,
          name: stop.title,
          city: (stop.city as PoiCity) || 'Đà Nẵng',
          category: (stop.category as PoiCategory) || 'quan-an',
          image: '',
          address: stop.address || '',
          description: '',
          lat: stop.latitude,
          lng: stop.longitude,
          rating: 4.5,
          visitDuration: '1.5 giờ',
          ecoScore: 80,
          isGreen: true,
        });
      }
    }
    return resolved;
  }, [activePlan.days, selectedCalendarDay, allPois]);

  const mapPois = currentDayStops;
  const selectedMapPoi = mapPois.find((poi) => String(poi.id) === String(resolvedSelectedPoiId));
  const selectedMapStop = activePlan.days.find((day) => day.day_number === selectedCalendarDay)?.stops.find((stop) => (stop.poi_id || stop.stop_id) === resolvedSelectedPoiId);
  const unavailableSelectedPoi = Boolean(resolvedSelectedPoiId && !selectedMapPoi);

  // Chuẩn hóa tên chuyến đi (loại bỏ 'ư', 'a', text chat)
  const cleanTitle = trip.title?.trim();
  const isGibberish =
    !cleanTitle ||
    cleanTitle.length <= 2 ||
    cleanTitle.toLowerCase() === 'ư' ||
    cleanTitle.toLowerCase() === 'a' ||
    cleanTitle.toLowerCase().startsWith('bắt đầu');
  const displayTitle = isGibberish ? `Chuyến đi ${trip.destination || 'Đà Nẵng & Huế'}` : cleanTitle;

  const openItineraryTab = () => {
    if (onNavigateToItinerary) {
      onNavigateToItinerary();
    } else {
      onNavigateToTab?.('itinerary');
    }
  };

  const scheduleContent = (
    <>
      {/* Header chỉ hiện khi In / Lưu PDF */}
      <div className="hidden print:block mb-4 pb-3 border-b-2 border-neutral-900">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
          GreenTrip AI • Thời gian biểu chuyến đi
        </p>
        <h1 className="text-xl font-extrabold text-neutral-950 mt-1">{displayTitle}</h1>
        <p className="text-xs text-neutral-700 mt-1">
          {trip.destination} • {calendarRangeText} ({activePlan.days.length} ngày)
        </p>
      </div>

      {!embedded && saveError && <p role="alert" className="px-5 py-2 text-sm text-red-700">{saveError}</p>}
      <AppSectionHeader
        className="planner-calendar-heading no-print px-5 shrink-0 h-[52px] flex items-center"
        title={calendarRangeText}
        meta={
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-medium text-neutral-500">
              {effectiveLoaded ? `${activePlan.days.length} ngày · ${totalScheduledStops} điểm` : 'Đang tải…'}
            </span>
            <div className="inline-flex items-center gap-0.5 rounded-full bg-black/[0.045] p-0.5">
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w - 1)}
                aria-label="Tuần trước"
                title="Tuần trước"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-neutral-700 hover:bg-white hover:shadow-2xs cursor-pointer transition"
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
              {weekOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className="px-2 text-[11px] font-semibold text-emerald-700 hover:bg-white rounded-full h-7 cursor-pointer transition"
                >
                  Tuần chuyến đi
                </button>
              )}
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w + 1)}
                aria-label="Tuần sau"
                title="Tuần sau"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-neutral-700 hover:bg-white hover:shadow-2xs cursor-pointer transition"
              >
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        }
        actions={headerRightActions}
      />

      {/* Gợi ý nhẹ khi lịch chưa có điểm nào */}
      {effectiveLoaded && totalScheduledStops === 0 && (
        <div className="no-print mx-4 sm:mx-6 mt-3 rounded-2xl border border-neutral-200 bg-neutral-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <CalendarDays size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-neutral-900">
                Chưa có khung giờ nào được xếp trên lịch tuần
              </p>
              <p className="text-xs text-neutral-600">
                {onOpenSuggestions ? 'Mở gợi ý địa điểm ngay bên cạnh để thêm điểm vào lịch.' : 'Mở Kế hoạch chi tiết để thêm điểm dừng hoặc nhận gợi ý xếp lịch.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSuggestions ?? openItineraryTab}
            className="min-h-10 px-4 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-semibold transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            {onOpenSuggestions ? 'Mở Gợi ý địa điểm' : 'Mở Kế hoạch chi tiết'}
          </button>
        </div>
      )}

      {/* Lưới thời gian 7 ngày (T2 → CN) */}
      <div ref={calendarScrollRef} className="planner-calendar-scroll flex-1 min-h-0 overflow-y-auto overflow-x-auto relative auto-hide-scrollbar print-scroll-unlock" role="region" aria-label="Thời gian biểu chuyến đi" tabIndex={0}
        onScroll={(event) => { if (event.currentTarget.clientHeight > 0) { calendarScrollPosition.current = { top: event.currentTarget.scrollTop, left: event.currentTarget.scrollLeft }; event.currentTarget.style.setProperty('--calendar-scroll-top', `${event.currentTarget.scrollTop}px`); } }}>
        <div className="planner-calendar-grid" style={{ minWidth: effectiveFullWidth ? '780px' : '980px' }}>
          {/* Header cột 7 ngày trong tuần */}
          <div className="planner-calendar-days sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-black/[0.05] flex items-stretch">
            <div className="w-14 shrink-0 flex items-center justify-center py-2 text-[11px] font-medium text-neutral-400 border-r border-black/[0.04] select-none">
              GMT+7
            </div>
            <div className="flex-1 grid grid-flow-col auto-cols-fr divide-x divide-black/[0.04]">
              {visibleWeekDays.map((col) => {
                const day = col.tripDay;
                if (!day) {
                  return (
                    <div
                      key={col.dateKey}
                      className="py-2 px-2 text-center bg-neutral-50/55 select-none flex flex-col items-center justify-center"
                    >
                      <div className="planner-calendar-day-meta">
                        <span className="planner-calendar-day-name text-neutral-400">{col.dayOfWeek}</span>
                      </div>
                      <span className="inline-flex items-center justify-center w-7 h-7 mt-[3px] text-[12.5px] font-medium text-neutral-400">{col.dayOfMonth}</span>
                    </div>
                  );
                }
                const isSelected = selectedCalendarDay === day.day_number;
                return (
                  <button
                    key={col.dateKey}
                    type="button"
                    aria-pressed={isSelected}
                    ref={isSelected ? selectedColumnRef : undefined}
                    onClick={() => setSelectedCalendarDay(day.day_number)}
                    className="py-2 px-2 text-center cursor-pointer transition-colors hover:bg-neutral-50/70 flex flex-col items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700"
                  >
                    <div className="planner-calendar-day-meta">
                      <span className="planner-calendar-day-name">Ngày {day.day_number} · {day.dayOfWeek}</span>
                    </div>
                    <span className="planner-calendar-date">{day.dayOfMonth}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Các hàng giờ (tự mở rộng nếu có điểm sáng sớm trước 07:00 hoặc khuya sau 22:00) */}
          <div className="planner-calendar-timeline relative isolate z-0">
            {(() => {
              let minHour = DEFAULT_CALENDAR_MIN_HOUR;
              let maxHour = DEFAULT_CALENDAR_MAX_HOUR;
              for (const col of visibleWeekDays) {
                if (!col.tripDay) continue;
                col.tripDay.stops.forEach((stop, idx) => {
                  const slot = getStopSlot(stop, idx);
                  if (slot.hour < minHour) minHour = Math.max(0, slot.hour);
                  if (slot.hour > maxHour) maxHour = Math.min(23, slot.hour);
                });
              }
              return Array.from({ length: maxHour - minHour + 1 }, (_, i) => minHour + i);
            })().map((hour) => (
              <div key={hour} className="planner-calendar-hour flex items-stretch border-b border-black/[0.04] relative group/row" style={{ height: CALENDAR_HOUR_HEIGHT }}>
                <div className="w-14 shrink-0 text-right pr-2.5 pt-1 text-[11px] text-neutral-500 font-medium tabular-nums select-none border-r border-black/[0.04]">
                  {formatCalendarHour(hour)}
                </div>

                <div className="flex-1 grid grid-flow-col auto-cols-fr divide-x divide-black/[0.04] relative">
                  {visibleWeekDays.map((col) => {
                    const day = col.tripDay;
                    if (!day) {
                      return (
                        <div
                          key={col.dateKey}
                          className="relative h-full p-0.5 bg-neutral-50/40"
                        />
                      );
                    }
                    const isSelected = selectedCalendarDay === day.day_number;
                    const matchingStops = day.stops.filter((stop, idx) => {
                      const slot = getStopSlot(stop, idx);
                      return slot.hour === hour;
                    });

                    return (
                      <div
                        key={col.dateKey}
                        onClick={() => setSelectedCalendarDay(day.day_number)}
                        className={`relative h-full p-0.5 transition-colors group/cell ${
                          isSelected ? 'bg-neutral-50/55 hover:bg-neutral-100/55' : 'hover:bg-neutral-50/60'
                        }`}
                      >
                        {matchingStops.map((stop) => {
                          const slot = getStopSlot(stop, day.stops.indexOf(stop));
                          const themeClass = getStopCategoryTheme(stop.category, stop.stop_type);
                          const stopKey = stop.poi_id || stop.stop_id;
                          const isActiveStop = resolvedSelectedPoiId === stopKey;
                          const endMinutes = slot.hour * 60 + slot.minute + slot.duration;
                          const lane = day.lanes[stop.stop_id] || { lane: 0, lanes: 1 };
                          const isTiny = slot.duration < 45;
                          return (
                            <div
                              key={stop.stop_id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedCalendarDay(day.day_number);
                                if (embedded) onSelectPoiExternal?.(stopKey);
                                else setSelectedMapPoiId(stopKey);
                              }}
                              onMouseEnter={() => {
                                if (embedded) onHoverPoiExternal?.(stopKey);
                                else setHoveredStopId(stopKey);
                              }}
                              onMouseLeave={() => {
                                if (embedded) onHoverPoiExternal?.(null);
                                else setHoveredStopId(null);
                              }}
                              role="group" aria-label={`${stop.title}, ${formatStopTime(slot.hour, slot.minute)}, ${slot.duration} phút, ngày ${day.day_number}`} data-selected={isActiveStop} data-compact={slot.duration < 60} data-short={slot.duration < 90} data-tiny={slot.duration < 30}
                              className={`planner-calendar-event absolute inset-x-1 rounded-[8px] px-2 py-1.5 z-10 cursor-pointer transition-[background-color,box-shadow,border-color] leading-snug ${themeClass} ${
                                isActiveStop ? 'ring-2 ring-neutral-950/70 z-20' : ''
                              }`}
                              style={{
                                top: calendarEventGeometry(slot.minute, slot.duration).top,
                                height: calendarEventGeometry(slot.minute, slot.duration).height,
                                left: `calc(${lane.lane / lane.lanes * 100}% + 4px)`,
                                right: 'auto',
                                width: `calc(${100 / lane.lanes}% - 8px)`,
                              }}
                              title={`${stop.title} (${formatStopTime(slot.hour, slot.minute)} · ${slot.duration} phút)`}
                            >
                              <button type="button" aria-pressed={isActiveStop} aria-label={`${stop.title}, ${formatStopTime(slot.hour, slot.minute)}–${formatStopTime(Math.floor(endMinutes / 60) % 24, endMinutes % 60)}`} className="planner-event-title text-left font-semibold text-xs">
                                <CalendarStopIcon category={stop.category} stopType={stop.stop_type} />
                                <span className="min-w-0 line-clamp-2">{stop.title}</span>
                              </button>
                              {!isTiny && <div className="planner-event-time">{formatStopTime(slot.hour, slot.minute)} – {formatStopTime(Math.floor(endMinutes / 60) % 24, endMinutes % 60)}</div>}
                              {slot.duration >= 120 && <div className="planner-event-context"><span>{formatCategoryLabel(stop.category || '') || 'Điểm dừng'}</span>{stop.city && <span> · {stop.city}</span>}</div>}
                                <button
                                  type="button"
                                  aria-label={`Xóa ${stop.title} khỏi lịch`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (embedded && onDeleteStopExternal) onDeleteStopExternal(day.day_number, stop.stop_id);
                                    else handleDeleteStop(day.day_number, stop.stop_id);
                                  }}
                                  className="planner-event-delete h-7 w-7 rounded-full text-neutral-600 hover:text-rose-700 hover:bg-white/80 opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 transition-opacity inline-flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                                  title="Xóa khỏi lịch"
                                >
                                  <X size={12} aria-hidden="true" />
                                </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {!embedded && selectedMapStop && !isMapOpen && (
        <aside className="planner-calendar-event-detail" aria-label="Chi tiết hoạt động đã chọn" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setSelectedMapPoiId(null); } }}>
          <button type="button" className="planner-calendar-detail-close" aria-label="Đóng chi tiết hoạt động" onClick={() => setSelectedMapPoiId(null)}><X size={16} /></button>
          <span>Ngày {selectedCalendarDay} · {selectedMapStop.start_time || 'Chưa đặt giờ'}{selectedMapStop.end_time ? ` – ${selectedMapStop.end_time}` : ''}</span>
          <strong>{selectedMapStop.title}</strong>
          {selectedMapStop.city && <p>{selectedMapStop.city}{selectedMapStop.category ? ` · ${formatCategoryLabel(selectedMapStop.category)}` : ''}</p>}
          <button type="button" className="planner-calendar-detail-map" onClick={() => setIsMapOpen(true)}><MapPin size={14} />Xem trên bản đồ</button>
          <button type="button" className="planner-calendar-detail-map ml-3" onClick={() => { handleDeleteStop(selectedCalendarDay, selectedMapStop.stop_id); setSelectedMapPoiId(null); }}>Xóa khỏi lịch</button>
        </aside>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="planner-calendar w-full h-full flex-1 min-w-0 flex flex-col select-none print-scroll-unlock print-full-width">
        <div className="planner-calendar-schedule w-full flex-1 min-h-0 flex flex-col rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03),0_10px_30px_rgba(0,0,0,0.045)] ring-1 ring-black/[0.045] overflow-hidden print-scroll-unlock print-full-width">
          {scheduleContent}
        </div>
      </div>
    );
  }

  return (
    <PlannerMapControlProvider>
    <div
      onClick={() => setShowTripMenu(false)}
      className="planner-workspace planner-calendar flex flex-col h-full w-full bg-[#F5F5F7] text-neutral-900 select-none overflow-hidden animate-fadeIn print-scroll-unlock"
    >
      {/* ─── HEADER THỐNG NHẤT VỚI KẾ HOẠCH CHI TIẾT & GỢI Ý ─── */}
      <TripHeader
        trip={trip}
        activeTab="calendar"
        onNavigateToTab={(tab) => {
          if (tab === 'itinerary' && onNavigateToItinerary) {
            onNavigateToItinerary();
          } else {
            onNavigateToTab?.(tab);
          }
        }}
        onBack={onBack}
        showCustomSettings={showCustomSettings}
        setShowCustomSettings={setShowCustomSettings}
        isSaving={isSaving}
        daysCount={activePlan.days.length}
        rightActions={
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenCopilot && (
              <button
                type="button"
                onClick={() => onOpenCopilot(activePlan)}
                className="min-h-10 lg:min-h-9 min-w-10 lg:min-w-0 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#F5F5F7] text-[#1D1D1F] border border-black/[0.06] hover:bg-neutral-200/70 px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                aria-label="Trợ lý AI"
                title="Mở Trợ lý AI"
              >
                <MessageCircle size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Trợ lý AI</span>
              </button>
            )}

            <TripNotificationsButton
              trip={trip}
              plan={activePlan}
              onUpdateTrip={onUpdateTrip}
              onPlanUpdated={(next) => setPlan(next)}
              advisories={evaluateCentralVietnamAdvisories(trip, activePlan, allPois)}
              onOpenChecklist={() => setIsChecklistModalOpen(true)}
            />

            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowTripMenu((prev) => !prev)}
                aria-expanded={showTripMenu}
                aria-label="Chi tiết và thao tác chuyến đi"
                title="Công cụ chuyến đi & Xuất lịch trình"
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
                  <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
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
                  <div className="my-1 border-t border-black/[0.06]" />
                  <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                    Xuất lịch trình
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowTripMenu(false);
                      downloadTripIcs(activePlan, trip);
                    }}
                    className="w-full min-h-9 px-3 rounded-xl text-left font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] flex items-center gap-2 cursor-pointer"
                  >
                    <Download size={13} className="text-[#6E6E73]" aria-hidden="true" />
                    <span>Xuất lịch (.ics)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowTripMenu(false);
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

      {onNavigateToTab && (
        <div className="planner-mode-row no-print px-4 sm:px-6 shrink-0 flex flex-wrap items-center justify-between gap-2.5">
          <PlannerModeNavigation activeMode="calendar" onNavigate={(mode) => {
            if (mode === 'itinerary') openItineraryTab();
            else onNavigateToTab(mode);
          }} />
          <div className="planner-mode-actions flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (isMapOpen) closeMap(); else setIsMapOpen(true);
              }}
              ref={mapToggleRef}
              aria-pressed={isMapOpen}
              aria-controls="calendar-context-map"
              aria-label={isMapOpen ? 'Đóng bản đồ' : 'Hiện bản đồ'}
              className={`planner-map-toggle min-h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full border text-xs font-semibold transition cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                isMapOpen
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100/80'
                  : 'bg-white border-neutral-200 hover:border-neutral-950 hover:bg-neutral-50 text-neutral-900'
              }`}
              title={isMapOpen ? 'Đóng bản đồ và giữ vị trí lịch' : 'Mở bản đồ bên cạnh lịch'}
            >
              <MapPin size={13} className="text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{isMapOpen ? 'Đóng bản đồ' : 'Hiện bản đồ'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ─── NỘI DUNG CHÍNH: LỊCH TOÀN CHIỀU RỘNG / BẢN ĐỒ THEO NGỮ CẢNH ─── */}
      <div className="planner-calendar-workspace relative flex-1 min-h-0 flex items-stretch overflow-hidden bg-white print-scroll-unlock" data-map-open={isMapOpen} data-map-expanded={isMapExpanded}>
        {/* ════════════════════════════════════════════════════════
            BẢNG LỊCH THỜI GIAN BIỂU
        ════════════════════════════════════════════════════════ */}
        <div
          className={`${
            isMapExpanded ? 'hidden' : 'planner-calendar-schedule w-full flex-1 min-w-0'
          } h-full flex flex-col bg-white border-r border-black/[0.06] select-none overflow-hidden transition-[width] duration-300 ease-in-out print-scroll-unlock print-full-width`}
          onKeyDown={(event) => { if (event.key === 'Escape' && selectedMapStop && !isMapOpen) { event.stopPropagation(); setSelectedMapPoiId(null); } }}
        >
          {scheduleContent}
        </div>

        {/* ════════════════════════════════════════════════════════
            BẢN ĐỒ TÙY CHỌN: GIỮ KÍCH THƯỚC KHI ẨN ĐỂ CĂN ĐÚNG NGÀY
        ════════════════════════════════════════════════════════ */}
        <section id="calendar-context-map"
          className="planner-calendar-map isolate z-0 relative bg-white overflow-hidden"
          data-open={isMapOpen} data-expanded={isMapExpanded}
          aria-hidden={!isMapOpen} aria-label="Bản đồ theo lịch" data-planner-map-surface="true"
          onKeyDown={(event) => { if (event.key === 'Escape' && !(event.target as HTMLElement).closest('.planner-map-options')) { event.stopPropagation(); closeMap(); } }}>
          <div className="w-full h-full p-2 lg:p-0 bg-[#F5F5F7] lg:bg-white">
            <div className="planner-calendar-map-frame w-full h-full overflow-hidden bg-white relative flex flex-col">
              <header className="planner-calendar-map-heading">
                <div><strong>Ngày {selectedCalendarDay}</strong><span>{selectedMapPoi ? selectedMapPoi.name : `${mapPois.length}/${selectedDayNonRestCount} điểm có tọa độ`}</span></div>
                <button type="button" aria-label={isMapExpanded ? 'Thu gọn bản đồ theo lịch' : 'Mở rộng bản đồ theo lịch'} title={isMapExpanded ? 'Thu gọn bản đồ' : 'Mở rộng bản đồ'} onClick={() => setIsMapExpanded((previous) => !previous)}>{isMapExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
                <button ref={mapCloseRef} type="button" aria-label="Đóng bản đồ theo lịch" title="Đóng bản đồ" onClick={closeMap}><X size={16} /></button>
              </header>
              <div className="planner-calendar-map-canvas relative flex-1 min-h-0">
              {unavailableSelectedPoi && <p className="planner-calendar-map-unavailable" role="status">Chưa có tọa độ cho {selectedMapStop?.title || 'địa điểm đã chọn'}. Bản đồ đang hiện các điểm có tọa độ trong ngày.</p>}
              {mapPois.length === 0 ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#F5F5F7]/60">
                  <div className="w-11 h-11 rounded-2xl bg-white border border-black/[0.06] shadow-xs flex items-center justify-center text-[#047857] mb-3">
                    <MapPin size={20} aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-[#1D1D1F]">
                    Ngày {selectedCalendarDay} chưa có hoạt động để hiển thị bản đồ
                  </p>
                  <p className="text-xs text-[#6E6E73] mt-1 max-w-[260px]">
                    Chọn một ngày có lịch trình hoặc bấm vào một sự kiện trên bảng lịch để xem vị trí tương ứng.
                  </p>
                </div>
              ) : (
                <PoiMap
                  pois={mapPois}
                  selectedPoiId={selectedMapPoi?.id || null}
                  hoveredPoiId={hoveredStopId}
                  onSelectPoi={(id) => setSelectedMapPoiId(id)}
                  onHoverPoi={setHoveredStopId}
                  showMapLoader={false}
                  plannerControls
                  plannerScopeKey={`${trip.id}:calendar:${selectedCalendarDay}`}
                  isVisible={isMapOpen}
                  fitAllPois
                  hideTopControls
                  isExpanded={isMapExpanded}
                  onToggleExpand={() => {
                    setIsMapExpanded((prev) => !prev);
                    setTimeout(() => {
                      window.dispatchEvent(new Event('resize'));
                    }, 200);
                  }}
                  favorites={savedIds}
                  pendingFavorites={pendingIds}
                  onToggleFavorite={(_id, p) => {
                    if (p) openCollectionPicker(p);
                  }}
                  addedTrips={new Set(tripIdeas)}
                  onToggleAddTrip={() => {}}
                />
              )}
              </div>
            </div>
          </div>
        </section>
      </div>

      <EcoPackingChecklistModal
        trip={trip}
        isOpen={isChecklistModalOpen}
        onClose={() => setIsChecklistModalOpen(false)}
      />
    </div>
    </PlannerMapControlProvider>
  );
}
