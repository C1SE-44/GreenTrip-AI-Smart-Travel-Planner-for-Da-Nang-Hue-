import { durationBetween, minutesFromTime, stopFromPoi, timeFromMinutes, type ItineraryDay, type ItineraryStop } from '@/services/itineraryService';
import type { Poi } from '@/data/pois';

export function findPreviewStop(days: ItineraryDay[], stop: ItineraryStop) {
  for (const day of days) {
    const index = day.stops.findIndex(candidate => candidate.stop_id === stop.stop_id);
    if (index >= 0) return { day, stop: day.stops[index], index };
  }
  for (const day of days) {
    const index = day.stops.findIndex(candidate => Boolean(stop.poi_id && candidate.poi_id === stop.poi_id));
    if (index >= 0) return { day, stop: day.stops[index], index };
  }
  return null;
}

function recalculatePreviewTimes(stops: ItineraryStop[]): ItineraryStop[] {
  const timedStarts = stops
    .map((s) => (s.start_time ? minutesFromTime(s.start_time) : null))
    .filter((v): v is number => v !== null && Number.isFinite(v));
  let cursor = timedStarts.length > 0 ? Math.min(...timedStarts) : 8 * 60 + 30;
  return stops.map((stop, sequence) => {
    const duration = Math.max(
      15,
      stop.duration_minutes || (stop.start_time && stop.end_time ? durationBetween(stop.start_time, stop.end_time) : null) || 60
    );
    const start = Math.min(cursor, 23 * 60 + 45 - duration);
    const end = Math.min(23 * 60 + 59, start + duration);
    cursor = end + 15;
    return {
      ...stop,
      sequence,
      duration_minutes: duration,
      start_time: timeFromMinutes(Math.max(0, start)),
      end_time: timeFromMinutes(Math.max(15, end)),
    };
  });
}

export function reorderPreviewStop(days: ItineraryDay[], dayNumber: number, fromIndex: number, toIndex: number): ItineraryDay[] {
  if (fromIndex === toIndex) return days;
  return days.map((day) => {
    if (day.day_number !== dayNumber) return day;
    if (fromIndex < 0 || fromIndex >= day.stops.length || toIndex < 0 || toIndex >= day.stops.length) return day;
    const nextStops = [...day.stops];
    const [moved] = nextStops.splice(fromIndex, 1);
    nextStops.splice(toIndex, 0, { ...moved, source: 'manual' as const });
    return { ...day, stops: recalculatePreviewTimes(nextStops) };
  });
}

export function removePreviewStop(days: ItineraryDay[], dayNumber: number, stopId: string): ItineraryDay[] {
  return days.map((day) => {
    if (day.day_number !== dayNumber) return day;
    const nextStops = day.stops.filter((stop) => stop.stop_id !== stopId);
    return { ...day, stops: recalculatePreviewTimes(nextStops) };
  });
}

export function insertOrMovePreviewStop(days: ItineraryDay[], dayNumber: number, stop: ItineraryStop, insertIndex: number): ItineraryDay[] {
  return days.map((day) => {
    if (day.day_number !== dayNumber) return day;
    const existingIdx = day.stops.findIndex(
      (item) => item.stop_id === stop.stop_id || (Boolean(stop.poi_id) && item.poi_id === stop.poi_id)
    );
    const nextStops = [...day.stops];
    let targetIdx = Math.max(0, Math.min(nextStops.length, insertIndex));
    if (existingIdx >= 0) {
      const [existing] = nextStops.splice(existingIdx, 1);
      if (existingIdx < targetIdx) targetIdx = Math.max(0, targetIdx - 1);
      nextStops.splice(targetIdx, 0, { ...existing, source: 'manual' as const });
    } else {
      nextStops.splice(targetIdx, 0, { ...stop, source: 'manual' as const });
    }
    return { ...day, stops: recalculatePreviewTimes(nextStops) };
  });
}

export function editPreviewStop(days: ItineraryDay[], dayNumber: number, stopId: string, change: { start: string; end: string } | { poi: Poi }): ItineraryDay[] {
  if ('start' in change && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(change.start)
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(change.end) || minutesFromTime(change.end) - minutesFromTime(change.start) < 15)) {
    throw new Error('Giờ kết thúc phải sau giờ bắt đầu ít nhất 15 phút.');
  }
  if ('poi' in change && days.some(day => day.stops.some(stop => stop.poi_id === change.poi.id && stop.stop_id !== stopId))) {
    throw new Error('Địa điểm này đã có trong phương án.');
  }
  return days.map(day => day.day_number !== dayNumber ? day : { ...day, stops: day.stops.map(stop => {
    if (stop.stop_id !== stopId) return stop;
    if ('start' in change) return { ...stop, source: 'manual' as const, start_time: change.start, end_time: change.end,
      duration_minutes: minutesFromTime(change.end) - minutesFromTime(change.start) };
    return { ...stopFromPoi(change.poi, 'manual'), stop_id: stop.stop_id, sequence: stop.sequence,
      start_time: stop.start_time, end_time: stop.end_time, duration_minutes: stop.duration_minutes, comment: stop.comment };
  }) });
}
