import type { Poi } from '@/data/pois';
import type { UserTrip } from '@/pages/ExplorePage';
import {
  checkStopOpeningHours,
  minutesFromTime,
  sameItineraryContent,
  timeFromMinutes,
  type ItineraryDay,
  type ItineraryStop,
  type TripItinerary,
} from '@/services/itineraryService';
import { canonicalIsoDate, dateAt, tripStartDate } from '@/utils/tripDates';

export const MAX_ITINERARY_HISTORY = 20;

export interface TripDayOption {
  dayNumber: number;
  label: string;
  shortLabel: string;
  dateIso: string | null;
}

export interface SuggestedTimeSlot {
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export type OpeningHoursQuickFix =
  | {
      kind: 'change_time';
      label: string;
      startTime: string;
      endTime: string;
      durationMinutes: number;
    }
  | {
      kind: 'move_day';
      label: string;
      targetDayNumber: number;
      startTime: string;
      endTime: string;
      durationMinutes: number;
    };

export interface ItineraryHistoryState {
  past: TripItinerary[];
  future: TripItinerary[];
}

interface TimeWindow {
  start: number;
  end: number;
}

const WEEKDAY_SHORT_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

export function parseOpeningWindows(text?: string | null): TimeWindow[] {
  if (!text) return [];
  const ranges: TimeWindow[] = [];
  const regex = /(\d{1,2})[:h](\d{2})\s*[–—-]\s*(\d{1,2})[:h](\d{2})/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const startH = Number(match[1]);
    const startM = Number(match[2]);
    const endH = Number(match[3]);
    const endM = Number(match[4]);
    if (startH > 24 || startM >= 60 || endH > 24 || endM >= 60) continue;
    const start = startH * 60 + startM;
    let end = endH * 60 + endM;
    if (end <= start) end += 24 * 60;
    ranges.push({ start, end });
  }
  return ranges;
}

function formatSlotTime(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return timeFromMinutes(normalized);
}

function resolveDefaultPoiDuration(poi?: Pick<Poi, 'category' | 'sub_category' | 'name' | 'average_visit_minutes' | 'visitDuration'> | null): number {
  if (!poi) return 90;
  if (poi.category === 'luu-tru') return 60;
  let raw = 0;
  if (poi.average_visit_minutes && poi.average_visit_minutes > 0) {
    raw = poi.average_visit_minutes;
  } else if (poi.visitDuration) {
    const m = poi.visitDuration.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]);
      if (/giờ|hour|h\b/i.test(poi.visitDuration)) raw = Math.round(n * 60);
      else if (/phút|min/i.test(poi.visitDuration)) raw = Math.round(n);
    }
  }
  const sub = (poi.sub_category || '').toLowerCase();
  const name = (poi.name || '').toLowerCase();
  if (sub.includes('cafe') || sub.includes('coffee') || /coffee|cafe|cà phê|tiệm trà/i.test(name)) {
    return raw > 0 && raw <= 90 ? raw : 45;
  }
  if (poi.category === 'quan-an') return raw > 0 && raw <= 120 ? raw : 60;
  if (poi.category === 'di-tich' || poi.category === 'chua' || poi.category === 'canh-quan') {
    return raw > 0 && raw <= 180 ? raw : 90;
  }
  return raw > 0 && raw <= 180 ? raw : 90;
}

function resolveLastNonRestEndMinutes(dayStops: ItineraryStop[]): number | null {
  let latestEnd: number | null = null;
  for (const stop of dayStops) {
    if (stop.stop_type === 'rest') continue;
    let endMin: number | null = null;
    if (stop.end_time && /^\d{1,2}:\d{2}$/.test(stop.end_time)) {
      endMin = minutesFromTime(stop.end_time);
    } else if (stop.start_time && /^\d{1,2}:\d{2}$/.test(stop.start_time)) {
      endMin = minutesFromTime(stop.start_time) + Math.max(15, stop.duration_minutes || 60);
    }
    if (endMin !== null && Number.isFinite(endMin)) {
      latestEnd = latestEnd === null ? endMin : Math.max(latestEnd, endMin);
    }
  }
  return latestEnd;
}

function pickWindowSlot(openRangeLabel: string | null | undefined, desiredDuration: number): SuggestedTimeSlot | null {
  const windows = parseOpeningWindows(openRangeLabel);
  if (windows.length === 0) return null;

  const fullFit = windows.find((w) => w.end - w.start >= desiredDuration);
  if (fullFit) {
    return {
      startTime: formatSlotTime(fullFit.start),
      endTime: formatSlotTime(fullFit.start + desiredDuration),
      durationMinutes: desiredDuration,
    };
  }

  const longest = [...windows].sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  const span = longest ? longest.end - longest.start : 0;
  if (longest && span >= 15) {
    return {
      startTime: formatSlotTime(longest.start),
      endTime: formatSlotTime(longest.end),
      durationMinutes: span,
    };
  }
  return null;
}

export function getTripDayOptions(
  trip: Pick<UserTrip, 'daysCount' | 'startDate' | 'dateMode' | 'flexibleDays'>
): TripDayOption[] {
  const rawDays = Number.isFinite(trip.daysCount)
    ? Math.trunc(trip.daysCount as number)
    : Number.isFinite(trip.flexibleDays)
      ? Math.trunc(trip.flexibleDays as number)
      : 1;
  const count = Math.max(1, Math.min(14, rawDays > 0 ? rawDays : 1));
  const startIso = trip.dateMode === 'flex' ? null : (canonicalIsoDate(trip.startDate) || tripStartDate(trip.startDate));

  return Array.from({ length: count }, (_, idx) => {
    const dayNumber = idx + 1;
    const dateIso = startIso ? dateAt(startIso, idx) : null;
    if (!dateIso) {
      return {
        dayNumber,
        label: `Ngày ${dayNumber}`,
        shortLabel: `Ngày ${dayNumber}`,
        dateIso: null,
      };
    }
    const weekdayIdx = new Date(`${dateIso}T12:00:00`).getDay();
    const weekday = WEEKDAY_SHORT_VI[weekdayIdx] || '';
    const dateShort = `${Number(dateIso.slice(8))}/${Number(dateIso.slice(5, 7))}`;
    return {
      dayNumber,
      label: `Ngày ${dayNumber} (${weekday} ${dateShort})`,
      shortLabel: `Ngày ${dayNumber} · ${dateShort}`,
      dateIso,
    };
  });
}

export function suggestNextStopTimeSlot(
  dayStops: ItineraryStop[],
  poi: Poi,
  dayDate?: string | null,
  durationMinutes?: number
): SuggestedTimeSlot {
  const dur = Math.max(15, Math.min(240, durationMinutes ?? resolveDefaultPoiDuration(poi)));
  const lastEnd = resolveLastNonRestEndMinutes(dayStops);
  const rawBaseline = lastEnd !== null ? lastEnd + 15 : 8 * 60;
  const safeBaseline = Math.max(0, Math.min(rawBaseline, 23 * 60 + 45 - dur));

  const check = checkStopOpeningHours(
    { stop_type: 'poi', start_time: '', end_time: '', duration_minutes: dur },
    poi,
    dayDate
  );

  if (check.status !== 'closed') {
    const windows = parseOpeningWindows(check.openRangeLabel);
    if (windows.length > 0) {
      for (const w of windows) {
        const candidateStart = Math.max(rawBaseline, w.start);
        if (candidateStart + dur <= w.end) {
          return {
            startTime: formatSlotTime(candidateStart),
            endTime: formatSlotTime(candidateStart + dur),
            durationMinutes: dur,
          };
        }
      }
      const firstOpenSlot = pickWindowSlot(check.openRangeLabel, dur);
      if (firstOpenSlot) return firstOpenSlot;
    }
  }

  return {
    startTime: formatSlotTime(safeBaseline),
    endTime: formatSlotTime(safeBaseline + dur),
    durationMinutes: dur,
  };
}

export function suggestOpeningHoursQuickFix(
  stop: Pick<ItineraryStop, 'stop_type' | 'start_time' | 'end_time' | 'duration_minutes'> & Partial<Pick<ItineraryStop, 'stop_id'>>,
  poi: Poi | undefined,
  days: ItineraryDay[],
  currentDayNumber: number
): OpeningHoursQuickFix | null {
  if (!poi || stop.stop_type === 'rest' || !stop.start_time) return null;

  const currentDay = days.find((day) => day.day_number === currentDayNumber);
  const check = checkStopOpeningHours(stop, poi, currentDay?.date);
  if (check.status === 'ok' || check.status === 'unknown') return null;

  const originalStart = minutesFromTime(stop.start_time);
  const originalEnd = stop.end_time ? minutesFromTime(stop.end_time) : NaN;
  const duration = Number.isFinite(originalEnd) && originalEnd !== originalStart
    ? (originalEnd - originalStart + 1440) % 1440
    : stop.duration_minutes || resolveDefaultPoiDuration(poi);
  if (!Number.isFinite(originalStart) || duration <= 0 || duration >= 1440) return null;

  const findSlot = (day: ItineraryDay): SuggestedTimeSlot | null => {
    const hours = checkStopOpeningHours(stop, poi, day.date);
    if (hours.status === 'closed' || hours.status === 'unknown') return null;
    const windows = hours.openRangeLabel === 'Mở cửa cả ngày'
      ? [{ start: 0, end: 1440 }]
      : parseOpeningWindows(hours.openRangeLabel);
    const busy = day.stops.filter((item) => item.stop_id !== stop.stop_id && item !== stop && item.start_time)
      .map((item) => {
        const start = minutesFromTime(item.start_time!);
        let end = item.end_time ? minutesFromTime(item.end_time) : start + (item.duration_minutes || 60);
        if (end <= start) end += 1440;
        return { start: start - 15, end: end + 15 };
      })
      .filter((window) => Number.isFinite(window.start) && Number.isFinite(window.end))
      .sort((a, b) => a.start - b.start);
    let bestStart: number | null = null;
    for (const window of windows) {
      // Planner stores visits on one calendar day, so do not propose a visit crossing midnight.
      const end = Math.min(window.end, 1439);
      let freeStart = window.start;
      for (const occupied of [...busy, { start: end, end }]) {
        if (occupied.end <= freeStart) continue;
        const latestStart = Math.min(occupied.start, end) - duration;
        if (latestStart >= freeStart) {
          const candidate = Math.max(freeStart, Math.min(originalStart, latestStart));
          if (bestStart === null || Math.abs(candidate - originalStart) < Math.abs(bestStart - originalStart)) {
            bestStart = candidate;
          }
        }
        freeStart = Math.max(freeStart, occupied.end);
        if (freeStart >= end) break;
      }
    }
    if (bestStart === null) return null;
    const slot = { startTime: formatSlotTime(bestStart), endTime: formatSlotTime(bestStart + duration), durationMinutes: duration };
    return checkStopOpeningHours({ ...stop, start_time: slot.startTime, end_time: slot.endTime, duration_minutes: duration }, poi, day.date).status === 'ok' ? slot : null;
  };

  const slot = currentDay ? findSlot(currentDay) : null;
  if (slot) return { kind: 'change_time', label: `Đổi sang ${slot.startTime}–${slot.endTime}`, ...slot };

  const otherDays = days.filter((day) => day.day_number !== currentDayNumber)
    .sort((a, b) => Math.abs(a.day_number - currentDayNumber) - Math.abs(b.day_number - currentDayNumber));
  for (const day of otherDays) {
    const alternative = findSlot(day);
    if (alternative) return {
      kind: 'move_day',
      label: `Chuyển sang Ngày ${day.day_number} (${alternative.startTime})`,
      targetDayNumber: day.day_number,
      ...alternative,
    };
  }
  return null;
}

export function createItineraryHistory(): ItineraryHistoryState {
  return { past: [], future: [] };
}

export function pushItineraryHistory(
  state: ItineraryHistoryState,
  previousPlan: TripItinerary,
  nextPlan: TripItinerary,
  maxSteps = MAX_ITINERARY_HISTORY
): ItineraryHistoryState {
  if (sameItineraryContent(previousPlan, nextPlan)) return state;
  const limit = Math.max(1, maxSteps);
  const nextPast = [...state.past, previousPlan].slice(-limit);
  return { past: nextPast, future: [] };
}

export function undoItineraryHistory(
  state: ItineraryHistoryState,
  currentPlan: TripItinerary,
  maxSteps = MAX_ITINERARY_HISTORY
): { targetPlan: TripItinerary; nextState: ItineraryHistoryState } | null {
  if (state.past.length === 0) return null;
  const limit = Math.max(1, maxSteps);
  const targetPlan = state.past[state.past.length - 1];
  return {
    targetPlan,
    nextState: {
      past: state.past.slice(0, -1),
      future: [currentPlan, ...state.future].slice(0, limit),
    },
  };
}

export function redoItineraryHistory(
  state: ItineraryHistoryState,
  currentPlan: TripItinerary,
  maxSteps = MAX_ITINERARY_HISTORY
): { targetPlan: TripItinerary; nextState: ItineraryHistoryState } | null {
  if (state.future.length === 0) return null;
  const limit = Math.max(1, maxSteps);
  const targetPlan = state.future[0];
  return {
    targetPlan,
    nextState: {
      past: [...state.past, currentPlan].slice(-limit),
      future: state.future.slice(1),
    },
  };
}
