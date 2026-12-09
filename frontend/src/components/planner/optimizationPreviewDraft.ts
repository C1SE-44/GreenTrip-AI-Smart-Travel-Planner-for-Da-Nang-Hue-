import { minutesFromTime, stopFromPoi, type ItineraryDay, type ItineraryStop } from '@/services/itineraryService';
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
