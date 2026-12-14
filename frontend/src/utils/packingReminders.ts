import { canonicalIsoDate, dateAt, vietnamNow } from './tripDates';
import { getPackingItemsForSeason, inferWeatherSeasonFromTrip, loadPackingState, packingStorageKey } from './tripExportAndChecklist';

export const PACKING_REMINDERS = [
  { id: 'before', label: 'Trước khởi hành 1 ngày' },
  { id: 'evening', label: 'Tối hôm trước mỗi ngày' },
  { id: 'morning', label: 'Đầu ngày lúc 07:00' },
  { id: 'midway', label: 'Giữa chuyến đi' },
  { id: 'none', label: 'Không cần nhắc' },
] as const;
export type PackingReminder = typeof PACKING_REMINDERS[number]['id'];
export interface PackingExtras { items: Array<{ id: string; label: string }>; reminder: PackingReminder }

export function loadPackingExtras(tripId: string): PackingExtras {
  try {
    const value = JSON.parse(localStorage.getItem(packingStorageKey(tripId) + '_extras') || '{}');
    const seen = new Set<string>();
    const items = (Array.isArray(value.items) ? value.items : []).filter((item: { id?: unknown; label?: unknown }) => {
      if (typeof item?.id !== 'string' || !item.id.startsWith('personal-') || seen.has(item.id) || typeof item.label !== 'string' || !item.label.trim()) return false;
      seen.add(item.id); return true;
    }).slice(0, 100).map((item: { id: string; label: string }) => ({ id: item.id, label: item.label.trim().slice(0, 80) }));
    return { items, reminder: PACKING_REMINDERS.some(p => p.id === value.reminder) ? value.reminder : 'none' };
  } catch { return { items: [], reminder: 'none' }; }
}

export function savePackingExtras(tripId: string, value: PackingExtras): boolean {
  try {
    localStorage.setItem(packingStorageKey(tripId) + '_extras', JSON.stringify(value));
    window.dispatchEvent(new Event('packing-change'));
    return true;
  } catch { return false; }
}

export function packingReminderDue(mode: PackingReminder, start: string | null, days: number, now = new Date()): boolean {
  if (mode === 'none' || !start) return false;
  const today = vietnamNow(now);
  const end = dateAt(start, Math.max(1, days) - 1);
  if (today.date > end) return false;
  if (mode === 'before') return today.date >= dateAt(start, -1);
  if (mode === 'midway') return today.date >= dateAt(start, Math.floor(Math.max(1, days) / 2));
  if (mode === 'morning') return today.date >= start && today.minutes >= 7 * 60;
  return today.date >= dateAt(start, -1) && today.date < end && today.minutes >= 18 * 60;
}

export function packingNotification(trip: { id: string; startDate?: string; flexibleMonth?: string; daysCount?: number }, opened: boolean, now = new Date()) {
  const extras = loadPackingExtras(trip.id);
  const state = loadPackingState(trip.id, inferWeatherSeasonFromTrip(trip));
  const items = [...getPackingItemsForSeason(state.season), ...extras.items];
  const checked = new Set(state.checkedIds);
  const missing = items.filter(item => !checked.has(item.id)).length;
  return extras.reminder !== 'none' && missing > 0 && (opened || packingReminderDue(extras.reminder, canonicalIsoDate(trip.startDate), trip.daysCount || 1, now)) ? missing : 0;
}
