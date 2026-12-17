import type { ItineraryDay } from '@/services/itineraryService';
export type Pacing = 'Relaxed' | 'Balanced' | 'Fast';
export const pacingTarget = (level: Pacing) => level === 'Relaxed' ? 2 : level === 'Balanced' ? 3 : 5;
export function pacingUnavailableReason(level: Pacing, dayCount: number, count: number): string | undefined {
  const target = pacingTarget(level) * dayCount;
  const tolerance = level === 'Relaxed' ? 0 : (level === 'Balanced' ? 1 : 2) * Math.max(0, dayCount - 1);
  const minimum = target - tolerance;
  if (!dayCount || count < minimum) return `Chưa đủ địa điểm: cần ít nhất ${minimum} điểm cho ${dayCount} ngày, hiện có ${count}. Hãy thêm địa điểm vào ${'lịch hoặc Ý tưởng'}.`;
}

// Change distribution only; preserve IDs, notes, rest stops and every existing visit.
export function redistributePacing(days: ItineraryDay[], level: Pacing): ItineraryDay[] {
  const target = pacingTarget(level);
  const result = days.map(day => ({ ...day, stops: day.stops.map(stop => ({ ...stop })) }));
  const visits = (index: number) => result[index].stops.filter(stop => stop.stop_type !== 'rest');
  const changed = new Set<number>();
  for (let from = 0; from < result.length; from++) {
    while (visits(from).length > target) {
      const candidates = [...visits(from)].reverse();
      let moved = false;
      for (const stop of candidates) {
        const destinations = result.map((_, i) => i).filter(i => i !== from && visits(i).length < target
          && (!stop.city || visits(i).every(other => !other.city || other.city === stop.city)));
        destinations.sort((a,b) => visits(a).length - visits(b).length || a-b);
        const to = destinations[0];
        if (to === undefined) continue;
        result[from].stops = result[from].stops.filter(item => item.stop_id !== stop.stop_id);
        result[to].stops.push(stop);
        changed.add(from); changed.add(to); moved = true; break;
      }
      if (!moved) break;
    }
  }
  const minute = (time: string) => Number(time.slice(0,2))*60 + Number(time.slice(3,5));
  const clock = (value: number) => `${Math.floor(value/60).toString().padStart(2,'0')}:${(value%60).toString().padStart(2,'0')}`;
  for (const index of changed) {
    const day = result[index];
    const rests = day.stops.filter(stop => stop.stop_type === 'rest');
    const windows = rests.filter(stop => stop.start_time && stop.end_time).map(stop => ({ start: minute(stop.start_time!), end: minute(stop.end_time!) })).sort((a,b)=>a.start-b.start);
    let cursor = 8*60;
    day.stops = day.stops.filter(stop => stop.stop_type !== 'rest').map(stop => {
      const duration = Math.max(15, stop.duration_minutes || (stop.start_time && stop.end_time ? minute(stop.end_time)-minute(stop.start_time) : 60));
      for (const rest of windows) if (cursor < rest.end && cursor + duration > rest.start) cursor = rest.end + 15;
      const start = cursor; cursor += duration + 15;
      return { ...stop, start_time: cursor-15 <= 1439 ? clock(start) : null, end_time: cursor-15 <= 1439 ? clock(cursor-15) : null };
    });
    day.stops.push(...rests);
    day.stops.sort((a,b) => (a.start_time ? minute(a.start_time) : 1440) - (b.start_time ? minute(b.start_time) : 1440));
    day.stops = day.stops.map((stop, sequence) => ({ ...stop, sequence }));
  }
  return result;
}
