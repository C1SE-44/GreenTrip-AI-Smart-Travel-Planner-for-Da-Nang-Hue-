import { durationBetween, minutesFromTime, timeFromMinutes, type ItineraryDay, type ItineraryStop } from '@/services/itineraryService';

export function dayDisplayTitle(day: Pick<ItineraryDay, 'title'>): string {
  const title = (day.title || '').trim().replace(/^Ngày\s+\d+\s*[·:–—-]?\s*/iu, '').trim();
  return /^(Huế|Đà Nẵng|Đà Nẵng\s*&\s*Huế)$/iu.test(title) ? '' : title;
}

export function dayDisplayLabel(day: Pick<ItineraryDay, 'title' | 'day_number'>): string {
  const title = dayDisplayTitle(day);
  return `Ngày ${day.day_number}${title ? ` · ${title}` : ''}`;
}

export function dropIndexAt(pointerY: number, centers: number[]): number {
  const index = centers.findIndex(center => pointerY < center);
  return index < 0 ? centers.length : index;
}

// Retain earlier appointments; move later visits only when insertion needs room.
export function insertStopInDay(day: ItineraryDay, stop: ItineraryStop, insertIndex: number, now: { date: string; minutes: number }): ItineraryDay {
  if (stop.poi_id && day.stops.some(item => item.poi_id === stop.poi_id)) throw new Error('Địa điểm đã có trong ngày này.');
  const index = Math.max(0, Math.min(day.stops.length, insertIndex));
  const stops = [...day.stops];
  stops.splice(index, 0, stop);
  const previous = stops[index - 1];
  let cursor = previous?.end_time ? minutesFromTime(previous.end_time) + 15
    : day.stops[0]?.start_time ? minutesFromTime(day.stops[0].start_time) : 8 * 60;
  if (day.date === now.date) cursor = Math.max(cursor, now.minutes + 15);
  const updated = stops.map((item, sequence) => {
    if (sequence < index) return { ...item, sequence };
    const duration = Math.max(15, item.duration_minutes || (item.start_time && item.end_time ? durationBetween(item.start_time, item.end_time) : null) || 60);
    const start = sequence === index ? cursor : Math.max(cursor, item.start_time ? minutesFromTime(item.start_time) : cursor);
    const end = start + duration;
    if (end >= 24 * 60) throw new Error('Ngày này chưa đủ thời gian để chèn điểm. Chọn ngày khác hoặc rút ngắn thời gian tham quan.');
    cursor = end + 15;
    return { ...item, sequence, duration_minutes: duration, start_time: timeFromMinutes(start), end_time: timeFromMinutes(end) };
  });
  return { ...day, stops: updated };
}

// Allow free manual placement anywhere in a day even when the day is already packed or late.
export function insertStopInDayFlexible(day: ItineraryDay, stop: ItineraryStop, insertIndex: number, now: { date: string; minutes: number }): ItineraryDay {
  try {
    return insertStopInDay(day, stop, insertIndex, now);
  } catch (cause) {
    if (cause instanceof Error && cause.message.includes('đã có')) throw cause;
    const index = Math.max(0, Math.min(day.stops.length, insertIndex));
    const stops = [...day.stops];
    const duration = Math.max(15, Math.min(180, stop.duration_minutes || 60));
    const previous = stops[index - 1];
    const next = stops[index];
    const baseStart = previous?.end_time
      ? minutesFromTime(previous.end_time) + 15
      : next?.start_time
        ? Math.max(8 * 60, minutesFromTime(next.start_time) - duration - 15)
        : 8 * 60;
    const start = Math.max(0, Math.min(baseStart, 23 * 60 + 45 - duration));
    const end = Math.min(23 * 60 + 59, start + duration);
    stops.splice(index, 0, {
      ...stop,
      duration_minutes: duration,
      start_time: timeFromMinutes(start),
      end_time: timeFromMinutes(end),
    });
    return {
      ...day,
      stops: stops.map((item, sequence) => ({ ...item, sequence })),
    };
  }
}
