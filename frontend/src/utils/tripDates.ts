export function vietnamNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (name: string) => parts.find((p) => p.type === name)?.value || '00';
  return {
    date: `${value('year')}-${value('month')}-${value('day')}`,
    minutes: Number(value('hour')) * 60 + Number(value('minute')),
  };
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function dateAt(start: string, offset = 0): string {
  const date = new Date(`${start}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}

export function isValidIsoDate(raw?: string | null): boolean {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function canonicalIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return isValidIsoDate(trimmed) ? trimmed : null;
}

export function calendarDaysInclusive(start: Date, end: Date): number {
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUtc - startUtc) / 86_400_000) + 1;
}

export function formatFlexibleMonthLabel(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const isoMonth = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (isoMonth) {
    const monthNum = Number(isoMonth[2]);
    if (monthNum >= 1 && monthNum <= 12) {
      return `Tháng ${monthNum}, ${isoMonth[1]}`;
    }
  }
  return trimmed;
}

export function currentYearMonthValue(now = new Date(), offsetMonths = 0): string {
  const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function tripStartDate(raw?: string | null): string | null {
  if (!raw || /ngày\s*•|linh hoạt/i.test(raw)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return isValidIsoDate(raw) ? raw : null;
  const crossMonth = raw.match(/^(\d{1,2})\/(\d{1,2})\s*[-–]\s*\d{1,2}\/\d{1,2}/);
  if (crossMonth) {
    const year = raw.match(/\b\d{4}\b/)?.[0] || vietnamNow().date.slice(0, 4);
    const candidate = `${year}-${crossMonth[2].padStart(2, '0')}-${crossMonth[1].padStart(2, '0')}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }
  const range = raw.match(/(?:Ngày\s*)?(\d+)\s*[-–]\s*\d+\s*(?:tháng|thg|\/)\s*(\d+)(?:,?\s*(\d{4}))?/i);
  const single = raw.match(/(?:Từ\s*)?(\d+)\s*(?:tháng|thg|\/)\s*(\d+)(?:,?\s*(\d{4}))?/i);
  const match = range || single;
  if (!match) return null;
  const candidate = `${match[3] || vietnamNow().date.slice(0, 4)}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return isValidIsoDate(candidate) ? candidate : null;
}

export function tripRangeLabel(raw: string | null | undefined, days: number): string {
  const start = tripStartDate(raw);
  if (!start) return 'Linh hoạt';
  const end = dateAt(start, days - 1);
  const short = (value: string) => `${Number(value.slice(8))}/${Number(value.slice(5, 7))}`;
  return days === 1 ? short(start) : `${short(start)} – ${short(end)}`;
}

export function tripWhenLabel(trip: {
  startDate?: string | null;
  daysCount?: number | null;
  dateMode?: 'dates' | 'flex' | null;
  flexibleDays?: number | null;
  flexibleMonth?: string | null;
  hasExplicitWhen?: boolean | null;
}): string {
  if (trip.hasExplicitWhen === false) return 'Chưa chọn ngày';
  const days = Math.max(1, trip.daysCount || trip.flexibleDays || 1);
  const canonical = trip.dateMode === 'flex' ? null : canonicalIsoDate(trip.startDate);
  if (canonical) {
    const end = dateAt(canonical, days - 1);
    const crossesYear = canonical.slice(0, 4) !== end.slice(0, 4);
    const fmt = (value: string) =>
      crossesYear
        ? `${Number(value.slice(8))}/${Number(value.slice(5, 7))}/${value.slice(0, 4)}`
        : `${Number(value.slice(8))}/${Number(value.slice(5, 7))}`;
    return days === 1 ? fmt(canonical) : `${fmt(canonical)} – ${fmt(end)}`;
  }
  const monthLabel = formatFlexibleMonthLabel(trip.flexibleMonth);
  if (trip.dateMode === 'flex' || (trip.startDate && /ngày\s*•|linh hoạt/i.test(trip.startDate))) {
    if (monthLabel) return `${trip.flexibleDays || days} ngày • ${monthLabel}`;
    if (trip.startDate?.trim()) return trip.startDate.trim();
    return `${trip.flexibleDays || days} ngày • Linh hoạt`;
  }
  if (trip.startDate?.trim()) {
    const legacy = tripStartDate(trip.startDate);
    if (legacy) return tripRangeLabel(legacy, days);
    return trip.startDate.trim();
  }
  return monthLabel ? `${days} ngày • ${monthLabel}` : 'Linh hoạt';
}
