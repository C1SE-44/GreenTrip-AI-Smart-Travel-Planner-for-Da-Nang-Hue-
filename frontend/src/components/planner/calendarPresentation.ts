// Presentation geometry only; stored itinerary times and durations remain unchanged.
export const CALENDAR_HOUR_HEIGHT = 52;
export function calendarEventGeometry(minute: number, duration: number) {
  const safeMinute = Number.isFinite(minute) ? Math.min(59, Math.max(0, minute)) : 0;
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 60;
  return { top: safeMinute / 60 * CALENDAR_HOUR_HEIGHT + 2, height: Math.max(2, safeDuration / 60 * CALENDAR_HOUR_HEIGHT - 4) };
}

/** Overlapping appointments share lanes; their time and duration never change. */
export function calendarEventLanes(events: { id: string; start: number; duration: number }[]) {
  const result: Record<string, { lane: number; lanes: number }> = {};
  let group: { id: string; lane: number }[] = [];
  let ends: number[] = [];
  const flush = () => {
    group.forEach(({ id, lane }) => { result[id] = { lane, lanes: ends.length }; });
    group = [];
    ends = [];
  };
  [...events].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id)).forEach((event) => {
    if (ends.length && event.start >= Math.max(...ends)) flush();
    let lane = ends.findIndex((end) => end <= event.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = event.start + Math.max(1, event.duration);
    group.push({ id: event.id, lane });
  });
  flush();
  return result;
}
