import { PlannerMapControlProvider } from './PlannerMapControls';
import { formatCategoryLabel, getPoiVisitDurationMinutes } from './tripItineraryUtils';
import PlannerModeNavigation from './PlannerModeNavigation';
import { AppSectionHeader } from '@/components/ui';
import PoiImage from '@/components/ui/PoiImage';
import { CALENDAR_HOUR_HEIGHT, calendarEventGeometry, calendarEventLanes } from './calendarPresentation';
import { useCallback, useState, useMemo, useEffect, useLayoutEffect, useRef } from 'react';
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
  Plus,
  Lightbulb,
  Clock,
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
  matchPoiForStop,
  normalizeLegacyLunchBreaks,
  alignItineraryToTrip,
  parseStartDateFromTrip,
  stopFromPoi,
} from '@/services/itineraryService';
import TripNotificationsButton from './TripNotificationsButton';
import TripHeader from './TripHeader';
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
}

const CALENDAR_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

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
    return { hour: isNaN(h) ? 8 + idx * 2 : h, minute: isNaN(m) ? 0 : m, duration: stop.duration_minutes || 90 };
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

function getStopCategoryTheme(category: string | null) {
  const cat = (category || '').toLowerCase();
  if (cat.includes('luu-tru') || cat.includes('lưu trú') || cat.includes('nghỉ dưỡng') || cat.includes('homestay') || cat.includes('resort') || cat.includes('hotel')) {
    return 'calendar-stay';
  }
  if (cat.includes('quan-an') || cat.includes('ẩm thực') || cat.includes('ăn') || cat.includes('cafe')) {
    return 'calendar-food';
  }
  if (cat.includes('di-tich') || cat.includes('canh-quan') || cat.includes('chua') || cat.includes('xanh') || cat.includes('văn hóa')) {
    return 'calendar-visit';
  }
  return 'calendar-other';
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

  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [showIdeasRail, setShowIdeasRail] = useState(true);
  const [quickAddSlot, setQuickAddSlot] = useState<{ dayNumber: number; hour: number } | null>(null);
  const [customActivityTitle, setCustomActivityTitle] = useState('');
  const [editingDetailStopId, setEditingDetailStopId] = useState<string | null>(null);
  const [detailStartTime, setDetailStartTime] = useState('09:00');
  const [detailEndTime, setDetailEndTime] = useState('10:30');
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
  }, [trip.id]);

  // Hydrate tọa độ điểm dừng khi allPois tải xong bất đồng bộ
  useEffect(() => {
    if (allPois.length === 0) return;
    setPlan((prev) => {
      const hydrated = hydrateItineraryWithPois(prev, allPois);
      return hydrated.changed ? hydrated.itinerary : prev;
    });
  }, [allPois]);

  const persistPlan = useCallback((nextPlan: TripItinerary) => {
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
  }, [loadedTripId, trip.id]);

  // Đồng bộ số ngày khi trip.daysCount thay đổi
  useEffect(() => {
    if (loadedTripId !== trip.id || plan.trip_id !== trip.id) return;
    if (trip.daysCount) {
      const aligned = alignItineraryToTrip(plan, trip);
      if (aligned.changed) {
        setPlan(aligned.itinerary);
        persistPlan(aligned.itinerary);
      }
    }
  }, [trip.daysCount, trip, plan, loadedTripId, persistPlan]);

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

  const toMinutes = (timeStr?: string | null): number => {
    if (!timeStr) return 9999;
    const [h, m] = timeStr.split(':').map(Number);
    return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : 9999;
  };

  const formatHm = (totalMinutes: number): string => {
    const clamped = Math.max(7 * 60, Math.min(23 * 60, totalMinutes));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  // Xếp một stop vào ngày theo giờ cụ thể (hoặc giờ trống kế tiếp)
  const scheduleStopAtSlot = (dayNumber: number, baseStop: ItineraryStop, durationMins: number, explicitHour?: number) => {
    const targetDay = plan.days.find((d) => d.day_number === dayNumber);
    if (!targetDay) return;
    let startMinutes = typeof explicitHour === 'number' ? explicitHour * 60 : 8 * 60 + 30;
    if (typeof explicitHour !== 'number' && targetDay.stops.length > 0) {
      const sorted = [...targetDay.stops].sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));
      const last = sorted[sorted.length - 1];
      if (last?.end_time) {
        startMinutes = Math.min(21 * 60, toMinutes(last.end_time) + 15);
      }
    }
    const endMinutes = Math.min(23 * 60, startMinutes + Math.max(30, durationMins));
    const timedStop: ItineraryStop = {
      ...baseStop,
      duration_minutes: Math.max(30, endMinutes - startMinutes),
      start_time: formatHm(startMinutes),
      end_time: formatHm(endMinutes),
    };
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      const merged = [...day.stops, timedStop]
        .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))
        .map((s, idx) => ({ ...s, sequence: idx }));
      return { ...day, stops: merged };
    });
    persistPlan({ ...plan, days: nextDays });
    setSelectedCalendarDay(dayNumber);
    setSelectedMapPoiId(timedStop.poi_id || timedStop.stop_id);
  };

  const handleSchedulePoiAtSlot = (dayNumber: number, poi: Poi, explicitHour?: number) => {
    if (poi.category === 'luu-tru') return;
    const baseStop = stopFromPoi(poi, 'manual');
    const duration = getPoiVisitDurationMinutes(poi);
    scheduleStopAtSlot(dayNumber, baseStop, duration, explicitHour);
    setQuickAddSlot(null);
  };

  const handleAddRestOrCustomAtSlot = (dayNumber: number, title: string, isRest: boolean, explicitHour?: number) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const durationMinutes = isRest ? 60 : 90;
    const stop: ItineraryStop = {
      stop_id: `${isRest ? 'rest' : 'custom'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      poi_id: null,
      title: cleanTitle,
      city: null,
      address: null,
      category: null,
      stop_type: isRest ? 'rest' : 'poi',
      duration_minutes: durationMinutes,
      start_time: null,
      end_time: null,
      comment: null,
      latitude: null,
      longitude: null,
      sequence: 0,
      source: 'manual',
    };
    scheduleStopAtSlot(dayNumber, stop, durationMinutes, explicitHour);
    setCustomActivityTitle('');
    setQuickAddSlot(null);
  };

  const handleUpdateStopTime = (dayNumber: number, stopId: string, nextStart: string, nextEnd: string) => {
    const startM = toMinutes(nextStart);
    const endM = Math.max(startM + 15, toMinutes(nextEnd));
    const nextDays = plan.days.map((day) => {
      if (day.day_number !== dayNumber) return day;
      const updated = day.stops
        .map((s) =>
          s.stop_id === stopId
            ? { ...s, start_time: formatHm(startM), end_time: formatHm(endM), duration_minutes: endM - startM }
            : s,
        )
        .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))
        .map((s, idx) => ({ ...s, sequence: idx }));
      return { ...day, stops: updated };
    });
    persistPlan({ ...plan, days: nextDays });
    setEditingDetailStopId(null);
  };

  const handleMoveStopToDay = (fromDay: number, stopId: string, toDay: number) => {
    if (fromDay === toDay) return;
    const sourceDay = plan.days.find((d) => d.day_number === fromDay);
    const targetStop = sourceDay?.stops.find((s) => s.stop_id === stopId);
    if (!targetStop) return;
    const nextDays = plan.days.map((day) => {
      if (day.day_number === fromDay) {
        return {
          ...day,
          stops: day.stops.filter((s) => s.stop_id !== stopId).map((s, idx) => ({ ...s, sequence: idx })),
        };
      }
      if (day.day_number === toDay) {
        return {
          ...day,
          stops: [...day.stops, targetStop]
            .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))
            .map((s, idx) => ({ ...s, sequence: idx })),
        };
      }
      return day;
    });
    persistPlan({ ...plan, days: nextDays });
    setSelectedCalendarDay(toDay);
  };

  const startMeta = useMemo(() => {
    return parseStartDateFromTrip(trip.startDate);
  }, [trip.startDate]);

  // Thông tin ngày cho header Calendar
  const calendarDaysMeta = useMemo(() => {
    return plan.days.map((day, idx) => {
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
        stops: day.stops,
        lanes: calendarEventLanes(day.stops.map((stop, index) => {
          const slot = getStopSlot(stop, index);
          return { id: stop.stop_id, start: slot.hour * 60 + slot.minute, duration: slot.duration };
        })),
      };
    });
  }, [plan.days, startMeta]);

  const calendarRangeText = useMemo(() => {
    if (calendarDaysMeta.length === 0) return '';
    const first = calendarDaysMeta[0];
    const last = calendarDaysMeta[calendarDaysMeta.length - 1];
    if (first.monthNum === last.monthNum) {
      return `${first.dayOfMonth} – ${last.dayOfMonth} thg ${first.monthNum}, ${startMeta.year}`;
    }
    return `${first.dayOfMonth}/${first.monthNum} – ${last.dayOfMonth}/${last.monthNum}, ${startMeta.year}`;
  }, [calendarDaysMeta, startMeta]);

  const totalScheduledStops = useMemo(
    () => plan.days.reduce((sum, day) => sum + day.stops.length, 0),
    [plan.days]
  );


  // Chỉ hiển thị trên bản đồ các điểm đã xếp lịch (không phải nghỉ trưa) có tọa độ hợp lệ của ngày đang chọn.
  // Tuyệt đối không fallback nhầm sang danh sách Ý tưởng (ideaPois) chưa xếp lịch.
  const selectedDayNonRestCount = useMemo(() => {
    const day = plan.days.find((d) => d.day_number === selectedCalendarDay);
    if (!day) return 0;
    return day.stops.filter((s) => s.stop_type !== 'rest').length;
  }, [plan.days, selectedCalendarDay]);

  const currentDayStops = useMemo(() => {
    const day = plan.days.find((d) => d.day_number === selectedCalendarDay);
    if (!day) return [];
    const resolved: Poi[] = [];
    for (const stop of day.stops) {
      if (stop.stop_type === 'rest') continue;
      const matched = matchPoiForStop(stop.poi_id, stop.title, allPois);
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
  }, [plan.days, selectedCalendarDay, allPois]);

  const mapPois = currentDayStops;
  const selectedMapPoi = mapPois.find((poi) => String(poi.id) === String(selectedMapPoiId));
  const selectedMapStop = plan.days.find((day) => day.day_number === selectedCalendarDay)?.stops.find((stop) => (stop.poi_id || stop.stop_id) === selectedMapPoiId);
  const unavailableSelectedPoi = Boolean(selectedMapPoiId && !selectedMapPoi);

  // Ý tưởng đã chọn trong chuyến nhưng chưa được xếp vào ngày nào trên lịch
  const scheduledPoiIds = useMemo(
    () =>
      new Set(
        plan.days.flatMap((day) =>
          day.stops.map((stop) => stop.poi_id).filter((id): id is string => Boolean(id)),
        ),
      ),
    [plan.days],
  );

  const unscheduledIdeas = useMemo(() => {
    const poiById = new Map(allPois.map((poi) => [poi.id, poi]));
    const resolved = tripIdeas
      .map(
        (id) =>
          poiById.get(id) ??
          allPois.find((poi) => poi.name.toLocaleLowerCase('vi-VN') === id.toLocaleLowerCase('vi-VN')),
      )
      .filter((poi): poi is Poi => Boolean(poi && poi.category !== 'luu-tru' && !scheduledPoiIds.has(poi.id)));
    return Array.from(new Map(resolved.map((poi) => [poi.id, poi])).values());
  }, [tripIdeas, allPois, scheduledPoiIds]);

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
        daysCount={plan.days.length}
        rightActions={
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenCopilot && (
              <button
                type="button"
                onClick={() => onOpenCopilot(plan)}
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
              plan={plan}
              onUpdateTrip={onUpdateTrip}
              onPlanUpdated={(next) => setPlan(next)}
              advisories={evaluateCentralVietnamAdvisories(trip, plan, allPois)}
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
                  <div className="my-1 border-t border-black/[0.06]" />
                  <div className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-neutral-600">
                    Xuất lịch trình
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowTripMenu(false);
                      downloadTripIcs(plan, trip);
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
                if (isMapOpen) closeMap();
                setShowIdeasRail((prev) => !prev);
              }}
              aria-pressed={showIdeasRail && !isMapOpen}
              className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 rounded-full border text-xs font-semibold transition cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
                showIdeasRail && !isMapOpen
                  ? 'bg-neutral-950 text-white border-neutral-950'
                  : 'bg-white border-neutral-200 hover:border-neutral-950 hover:bg-neutral-50 text-neutral-900'
              }`}
              title="Hiện/ẩn cột Ý tưởng chưa xếp giờ"
            >
              <Lightbulb size={13} aria-hidden="true" />
              <span>Ý tưởng chưa xếp</span>
              <span
                className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums ${
                  showIdeasRail && !isMapOpen ? 'bg-white/20 text-white' : 'bg-emerald-700 text-white'
                }`}
              >
                {unscheduledIdeas.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (isMapOpen) closeMap(); else setIsMapOpen(true);
              }}
              ref={mapToggleRef}
              aria-pressed={isMapOpen}
              aria-controls="calendar-context-map"
              aria-label={isMapOpen ? 'Đóng bản đồ' : 'Hiện bản đồ'}
              className={`planner-map-toggle min-h-10 inline-flex items-center gap-1.5 px-3.5 rounded-full border text-xs font-semibold transition cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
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

      {/* ─── NỘI DUNG CHÍNH: CỘT Ý TƯỞNG CHƯA XẾP + LỊCH / BẢN ĐỒ THEO NGỮ CẢNH ─── */}
      <div className="planner-calendar-workspace relative flex-1 min-h-0 flex items-stretch overflow-hidden bg-white print-scroll-unlock" data-map-open={isMapOpen} data-map-expanded={isMapExpanded}>
        {/* Cột trái desktop: Ý tưởng chưa xếp giờ (chuẩn Notion Calendar / Wanderlog) */}
        {showIdeasRail && !isMapOpen && !isMapExpanded && (
          <aside
            aria-label="Ý tưởng chưa xếp giờ"
            className="no-print hidden lg:flex w-[268px] shrink-0 flex-col border-r border-neutral-200 bg-white overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-neutral-200/80 px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <Lightbulb size={15} className="shrink-0 text-emerald-700" aria-hidden="true" />
                <h2 className="truncate text-xs font-bold text-neutral-950">
                  Ý tưởng chưa xếp ({unscheduledIdeas.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowIdeasRail(false)}
                aria-label="Thu gọn cột ý tưởng"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 cursor-pointer"
                title="Thu gọn"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="px-4 py-2 bg-neutral-50/70 border-b border-neutral-100 text-xs text-neutral-600">
              Bấm <strong>+ Ngày {selectedCalendarDay}</strong> hoặc bấm vào ô giờ trống để xếp lịch.
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 auto-hide-scrollbar">
              {unscheduledIdeas.length === 0 ? (
                <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-4 text-center space-y-2.5">
                  <p className="text-xs font-medium text-neutral-700 leading-relaxed">
                    Tất cả ý tưởng đã có mặt trong lịch hoặc chưa chọn điểm nào.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigateToTab?.('ideas')}
                    className="inline-flex min-h-[36px] items-center justify-center rounded-full bg-neutral-950 px-3.5 text-xs font-semibold text-white hover:bg-neutral-800 cursor-pointer"
                  >
                    Mở Gợi ý địa điểm
                  </button>
                </div>
              ) : (
                unscheduledIdeas.map((poi) => (
                  <div
                    key={poi.id}
                    className="rounded-xl border border-neutral-200/90 bg-white p-2.5 space-y-2 hover:border-neutral-300 transition"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="h-11 w-11 shrink-0 rounded-lg overflow-hidden bg-neutral-100 border border-neutral-200/60">
                        <PoiImage
                          src={poi.image}
                          alt={poi.name}
                          poiId={poi.id}
                          poiName={poi.name}
                          category={poi.category}
                          city={poi.city}
                          fallbackMode="neutral"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-neutral-950 line-clamp-2 leading-snug" title={poi.name}>
                          {poi.name}
                        </p>
                        <p className="text-xs text-neutral-600 truncate mt-0.5">
                          {formatCategoryLabel(poi.category)} · {poi.city}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSchedulePoiAtSlot(selectedCalendarDay, poi)}
                      className="w-full min-h-[34px] inline-flex items-center justify-center gap-1 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Xếp vào Ngày {selectedCalendarDay}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        {/* ════════════════════════════════════════════════════════
            BẢNG LỊCH THỜI GIAN BIỂU
        ════════════════════════════════════════════════════════ */}
        <div
          className={`${
            isMapExpanded ? 'hidden' : 'planner-calendar-schedule w-full flex-1 min-w-0'
          } h-full flex flex-col bg-white border-r border-black/[0.06] select-none overflow-hidden transition-[width] duration-300 ease-in-out print-scroll-unlock print-full-width`}
          onKeyDown={(event) => { if (event.key === 'Escape' && selectedMapStop && !isMapOpen) { event.stopPropagation(); setSelectedMapPoiId(null); } }}
        >
          {/* Header chỉ hiện khi In / Lưu PDF */}
          <div className="hidden print:block mb-4 pb-3 border-b-2 border-neutral-900">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              GreenTrip AI • Thời gian biểu chuyến đi
            </p>
            <h1 className="text-xl font-extrabold text-neutral-950 mt-1">{displayTitle}</h1>
            <p className="text-xs text-neutral-700 mt-1">
              {trip.destination} • {calendarRangeText} ({plan.days.length} ngày)
            </p>
          </div>

          {saveError && <p role="alert" className="px-5 py-2 text-sm text-red-700">{saveError}</p>}
          <AppSectionHeader
            className="planner-calendar-heading no-print px-4 sm:px-6 shrink-0"
            title={calendarRangeText}
            meta={
              <span className="text-xs font-medium text-neutral-600">
                {loadedTripId === trip.id ? `${plan.days.length} ngày · ${totalScheduledStops} điểm dừng` : 'Đang tải lịch trình…'}
              </span>
            }
          />

          {/* Dải Ý tưởng chưa xếp gọn trên mobile (< 1024px) */}
          {showIdeasRail && unscheduledIdeas.length > 0 && (
            <div className="no-print lg:hidden mx-4 mt-2.5 flex items-center gap-2 overflow-x-auto pb-1 auto-hide-scrollbar shrink-0">
              <span className="shrink-0 text-xs font-bold text-neutral-700">Chưa xếp:</span>
              {unscheduledIdeas.slice(0, 6).map((poi) => (
                <button
                  key={`mobile-idea-${poi.id}`}
                  type="button"
                  onClick={() => handleSchedulePoiAtSlot(selectedCalendarDay, poi)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-900 hover:border-emerald-700"
                >
                  <Plus size={12} className="text-emerald-700" aria-hidden="true" />
                  <span className="max-w-[160px] truncate">{poi.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Gợi ý nhẹ khi lịch chưa có điểm nào */}
          {loadedTripId === trip.id && totalScheduledStops === 0 && (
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
                    Bấm thẳng vào ô giờ bên dưới để thêm hoạt động, hoặc chọn từ cột Ý tưởng chưa xếp bên trái.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={openItineraryTab}
                className="min-h-10 px-4 rounded-full bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-semibold transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                Mở Kế hoạch chi tiết
              </button>
            </div>
          )}

          {/* Lưới thời gian cuộn */}
          <div ref={calendarScrollRef} className="planner-calendar-scroll flex-1 min-h-0 overflow-y-auto overflow-x-auto relative auto-hide-scrollbar print-scroll-unlock" role="region" aria-label="Thời gian biểu chuyến đi" tabIndex={0}
            onScroll={(event) => { if (event.currentTarget.clientHeight > 0) { calendarScrollPosition.current = { top: event.currentTarget.scrollTop, left: event.currentTarget.scrollLeft }; event.currentTarget.style.setProperty('--calendar-scroll-top', `${event.currentTarget.scrollTop}px`); } }}>
            <div className="planner-calendar-grid" style={{ minWidth: `${56 + calendarDaysMeta.length * (calendarDaysMeta.length > 5 ? 196 : 168)}px` }}>
              {/* Header cột các ngày */}
              <div className="planner-calendar-days sticky top-0 z-20 bg-white backdrop-blur-xs border-b border-neutral-200 flex items-stretch">
                <div className="w-14 shrink-0 flex items-center justify-center py-2 text-xs font-medium text-neutral-600 border-r border-neutral-100 select-none">
                  GMT+7
                </div>
                <div className="flex-1 grid grid-flow-col auto-cols-fr divide-x divide-neutral-100">
                  {calendarDaysMeta.map((day) => {
                    const isSelected = selectedCalendarDay === day.day_number;
                    const dayStopCount = day.stops.length;
                    return (
                      <button
                        key={day.day_number}
                        type="button"
                        aria-pressed={isSelected}
                        ref={isSelected ? selectedColumnRef : undefined}
                        onClick={() => setSelectedCalendarDay(day.day_number)}
                        className={`py-1.5 px-2.5 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-700 ${
                          isSelected ? 'bg-[#f1f7f4]' : 'hover:bg-neutral-50/80'
                        }`}
                      >
                        <div className="planner-calendar-day-meta">
                          <span className="planner-calendar-day-name">Ngày {day.day_number} · {day.dayOfWeek}</span>
                          {dayStopCount > 0 && <span className="planner-calendar-day-count">{dayStopCount} điểm</span>}
                        </div>
                        <span className="planner-calendar-date">{day.dayOfMonth}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Các hàng giờ (07:00 đến 22:00) */}
              <div className="planner-calendar-timeline relative isolate z-0">
                {CALENDAR_HOURS.map((hour) => (
                  <div key={hour} className="planner-calendar-hour flex items-stretch border-b border-neutral-100 relative group/row" style={{ height: CALENDAR_HOUR_HEIGHT }}>
                    <div className="w-14 shrink-0 text-right pr-2.5 pt-1 text-xs text-neutral-600 font-medium tabular-nums select-none border-r border-neutral-100">
                      {formatCalendarHour(hour)}
                    </div>

                    <div className="flex-1 grid grid-flow-col auto-cols-fr divide-x divide-neutral-100 relative">
                      {calendarDaysMeta.map((day) => {
                        const isSelected = selectedCalendarDay === day.day_number;
                        const matchingStops = day.stops.filter((stop, idx) => {
                          const slot = getStopSlot(stop, idx);
                          return slot.hour === hour;
                        });

                        return (
                          <div
                            key={day.day_number}
                            onClick={() => {
                              setSelectedCalendarDay(day.day_number);
                              if (matchingStops.length === 0) {
                                setQuickAddSlot({ dayNumber: day.day_number, hour });
                              }
                            }}
                            className={`relative h-full p-0.5 transition-colors group/cell cursor-pointer ${
                              isSelected ? 'bg-[#f7faf8] hover:bg-[#eef6f1]' : 'hover:bg-neutral-50/90'
                            }`}
                          >
                            {matchingStops.length === 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedCalendarDay(day.day_number);
                                  setQuickAddSlot({ dayNumber: day.day_number, hour });
                                }}
                                aria-label={`Thêm hoạt động vào Ngày ${day.day_number} lúc ${formatCalendarHour(hour)}`}
                                className="no-print absolute inset-1 flex items-center justify-center gap-1 rounded-lg border border-dashed border-emerald-300 bg-white/90 text-xs font-semibold text-emerald-800 opacity-0 transition-opacity group-hover/cell:opacity-100 focus-visible:opacity-100 cursor-pointer"
                              >
                                <Plus size={12} aria-hidden="true" />
                                <span>{formatCalendarHour(hour)}</span>
                              </button>
                            )}
                            {matchingStops.map((stop) => {
                              const slot = getStopSlot(stop, day.stops.indexOf(stop));
                              const themeClass = getStopCategoryTheme(stop.category);
                              const stopKey = stop.poi_id || stop.stop_id;
                              const isActiveStop = selectedMapPoiId === stopKey;
                              const endMinutes = slot.hour * 60 + slot.minute + slot.duration;
                              const lane = day.lanes[stop.stop_id] || { lane: 0, lanes: 1 };
                              return (
                                <div
                                  key={stop.stop_id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedCalendarDay(day.day_number);
                                    setSelectedMapPoiId(stopKey);
                                  }}
                                  onMouseEnter={() => setHoveredStopId(stopKey)}
                                  onMouseLeave={() => setHoveredStopId(null)}
                                  role="group" aria-label={`${stop.title}, ${formatStopTime(slot.hour, slot.minute)}, ${slot.duration} phút, ngày ${day.day_number}`} data-selected={isActiveStop} data-compact={slot.duration < 60} data-short={slot.duration < 90} data-tiny={slot.duration < 30}
                                  className={`planner-calendar-event absolute inset-x-1 rounded-xl px-2 py-1.5 z-10 cursor-pointer transition-[background-color,box-shadow,border-color] border border-l-[3px] shadow-[0_1px_4px_rgba(28,25,23,0.06)] leading-snug ${themeClass} ${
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
                                  <div className="planner-event-time">{formatStopTime(slot.hour, slot.minute)} – {formatStopTime(Math.floor(endMinutes / 60) % 24, endMinutes % 60)}</div>
                                  <button type="button" aria-pressed={isActiveStop} aria-label={`${stop.title}, ${formatStopTime(slot.hour, slot.minute)}–${formatStopTime(Math.floor(endMinutes / 60) % 24, endMinutes % 60)}`} className="planner-event-title text-left font-semibold text-xs">{stop.title}</button>
                                  {slot.duration >= 120 && <div className="planner-event-context"><span>{formatCategoryLabel(stop.category || '') || 'Điểm dừng'}</span>{stop.city && <span> · {stop.city}</span>}</div>}
                                    <button
                                      type="button"
                                      aria-label={`Xóa ${stop.title} khỏi lịch`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteStop(day.day_number, stop.stop_id);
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
          {selectedMapStop && !isMapOpen && (() => {
            const currentSlot = getStopSlot(selectedMapStop, 0);
            const fallbackStart = formatStopTime(currentSlot.hour, currentSlot.minute);
            const endMins = currentSlot.hour * 60 + currentSlot.minute + currentSlot.duration;
            const fallbackEnd = formatStopTime(Math.floor(endMins / 60) % 24, endMins % 60);
            const isEditingTime = editingDetailStopId === selectedMapStop.stop_id;
            return (
              <aside className="planner-calendar-event-detail" aria-label="Chi tiết hoạt động đã chọn" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setEditingDetailStopId(null); setSelectedMapPoiId(null); } }}>
                <button type="button" className="planner-calendar-detail-close" aria-label="Đóng chi tiết hoạt động" onClick={() => { setEditingDetailStopId(null); setSelectedMapPoiId(null); }}><X size={16} /></button>
                <span>Ngày {selectedCalendarDay} · {selectedMapStop.start_time || fallbackStart} – {selectedMapStop.end_time || fallbackEnd}</span>
                <strong>{selectedMapStop.title}</strong>
                {selectedMapStop.city && <p>{selectedMapStop.city}{selectedMapStop.category ? ` · ${formatCategoryLabel(selectedMapStop.category)}` : ''}</p>}

                {isEditingTime ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <input
                      type="time"
                      aria-label="Giờ bắt đầu"
                      value={detailStartTime}
                      onChange={(e) => setDetailStartTime(e.target.value)}
                      className="rounded-lg border border-neutral-300 px-2 py-1 text-xs"
                    />
                    <span className="text-xs text-neutral-600">–</span>
                    <input
                      type="time"
                      aria-label="Giờ kết thúc"
                      value={detailEndTime}
                      onChange={(e) => setDetailEndTime(e.target.value)}
                      className="rounded-lg border border-neutral-300 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateStopTime(selectedCalendarDay, selectedMapStop.stop_id, detailStartTime, detailEndTime)}
                      className="min-h-8 rounded-full bg-emerald-800 px-3 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer"
                    >
                      Lưu
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingDetailStopId(null)}
                      className="min-h-8 rounded-full px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="planner-calendar-detail-map inline-flex items-center gap-1"
                      onClick={() => {
                        setDetailStartTime(selectedMapStop.start_time || fallbackStart);
                        setDetailEndTime(selectedMapStop.end_time || fallbackEnd);
                        setEditingDetailStopId(selectedMapStop.stop_id);
                      }}
                    >
                      <Clock size={13} aria-hidden="true" />
                      <span>Đổi giờ</span>
                    </button>
                    {selectedMapStop.stop_type !== 'rest' && (
                      <button type="button" className="planner-calendar-detail-map inline-flex items-center gap-1" onClick={() => setIsMapOpen(true)}>
                        <MapPin size={13} aria-hidden="true" />
                        <span>Xem trên bản đồ</span>
                      </button>
                    )}
                    <button type="button" className="planner-calendar-detail-map text-rose-700" onClick={() => { handleDeleteStop(selectedCalendarDay, selectedMapStop.stop_id); setEditingDetailStopId(null); setSelectedMapPoiId(null); }}>
                      Xóa
                    </button>
                  </div>
                )}

                {plan.days.length > 1 && (
                  <div className="mt-2.5 pt-2 border-t border-neutral-100 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-neutral-600">Chuyển:</span>
                    {plan.days
                      .filter((d) => d.day_number !== selectedCalendarDay)
                      .map((d) => (
                        <button
                          key={`move-${d.day_number}`}
                          type="button"
                          onClick={() => handleMoveStopToDay(selectedCalendarDay, selectedMapStop.stop_id, d.day_number)}
                          className="min-h-7 rounded-full border border-neutral-200 bg-neutral-50 hover:border-emerald-700 hover:bg-emerald-50 px-2.5 text-xs font-semibold text-neutral-800 cursor-pointer"
                        >
                          Ngày {d.day_number}
                        </button>
                      ))}
                  </div>
                )}
              </aside>
            );
          })()}

          {/* Popover thêm nhanh hoạt động khi bấm ô giờ trống trên Lịch */}
          {quickAddSlot && (
            <div
              className="no-print fixed inset-0 z-[1300] flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
              onClick={() => setQuickAddSlot(null)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label={`Thêm hoạt động vào Ngày ${quickAddSlot.dayNumber} lúc ${formatCalendarHour(quickAddSlot.hour)}`}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setQuickAddSlot(null);
                }}
                className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl space-y-4 animate-fadeIn"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-neutral-950">
                      Thêm vào Ngày {quickAddSlot.dayNumber} · {formatCalendarHour(quickAddSlot.hour)}
                    </h3>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      Chọn nhanh từ Ý tưởng chưa xếp hoặc tạo hoạt động riêng
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Đóng bảng thêm nhanh"
                    onClick={() => setQuickAddSlot(null)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950 cursor-pointer"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                {unscheduledIdeas.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-neutral-800">Ý tưởng chưa xếp ({unscheduledIdeas.length})</p>
                    <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 auto-hide-scrollbar">
                      {unscheduledIdeas.map((poi) => (
                        <button
                          key={`slot-idea-${poi.id}`}
                          type="button"
                          onClick={() => handleSchedulePoiAtSlot(quickAddSlot.dayNumber, poi, quickAddSlot.hour)}
                          className="w-full flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-left hover:border-emerald-700 hover:bg-emerald-50/40 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-neutral-950">{poi.name}</div>
                            <div className="truncate text-xs text-neutral-600">
                              {formatCategoryLabel(poi.category)} · {poi.city}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white">
                            +{formatCalendarHour(quickAddSlot.hour)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddRestOrCustomAtSlot(quickAddSlot.dayNumber, customActivityTitle, false, quickAddSlot.hour);
                  }}
                  className="space-y-2 pt-2 border-t border-neutral-100"
                >
                  <label htmlFor="calendar-custom-stop" className="block text-xs font-bold text-neutral-800">
                    Hoạt động tự do hoặc nghỉ ngơi
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="calendar-custom-stop"
                      type="text"
                      value={customActivityTitle}
                      onChange={(e) => setCustomActivityTitle(e.target.value)}
                      placeholder="VD: Cà phê sáng, Tham quan tự do..."
                      className="min-w-0 flex-1 rounded-xl border border-neutral-300 px-3 py-2 text-xs text-neutral-950 placeholder:text-neutral-500 focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!customActivityTitle.trim()}
                      className="min-h-10 shrink-0 rounded-xl bg-neutral-950 px-3.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 cursor-pointer"
                    >
                      Thêm
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(() => {
                      const restTitle =
                        quickAddSlot.hour < 11
                          ? 'Nghỉ ngơi / Ăn sáng'
                          : quickAddSlot.hour >= 14
                            ? 'Nghỉ chiều & giải lao'
                            : 'Nghỉ trưa';
                      return (
                        <button
                          type="button"
                          onClick={() => handleAddRestOrCustomAtSlot(quickAddSlot.dayNumber, restTitle, true, quickAddSlot.hour)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-3 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 cursor-pointer"
                        >
                          <Coffee size={13} aria-hidden="true" />
                          <span>{restTitle} (60p)</span>
                        </button>
                      );
                    })()}
                  </div>
                </form>
              </div>
            </div>
          )}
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
