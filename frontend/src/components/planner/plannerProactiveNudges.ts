import type { UserTrip } from '@/pages/ExplorePage';
import type { TripItinerary } from '@/services/itineraryService';

export interface PlannerProactiveNudge {
  id: string;
  tone: 'pace' | 'rain' | 'eco';
  title: string;
  summary: string;
  chips: string[];
}

function resolveTripMonths(trip: UserTrip): number[] {
  const months = new Set<number>();
  const rawTexts = [trip.startDate, trip.endDate, trip.flexibleMonth].filter(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );

  for (const raw of rawTexts) {
    const isoMatch = raw.match(/\b\d{4}-(\d{1,2})-\d{1,2}\b/);
    if (isoMatch) {
      const m = Number.parseInt(isoMatch[1], 10);
      if (m >= 1 && m <= 12) months.add(m);
    }

    const viMonthMatches = raw.matchAll(/(?:tháng|thg|\/)\s*(\d{1,2})/gi);
    for (const mMatch of viMonthMatches) {
      const m = Number.parseInt(mMatch[1], 10);
      if (m >= 1 && m <= 12) months.add(m);
    }
  }

  return [...months];
}

function isCentralRainyWindow(trip: UserTrip, fallbackMonth?: number): boolean {
  const months = resolveTripMonths(trip);
  if (months.length > 0) {
    return months.some((m) => m >= 9 || m === 1);
  }
  const checkMonth = fallbackMonth ?? new Date().getMonth() + 1;
  return checkMonth >= 9 || checkMonth === 1;
}

/**
 * Generates up to 3 Mindtrip-inspired proactive suggestions grounded strictly
 * in the active trip's real itinerary stops, dates, and Central Vietnam climate.
 */
export function buildPlannerProactiveNudges(
  trip: UserTrip,
  plan: TripItinerary | null | undefined,
  referenceMonth?: number,
): PlannerProactiveNudge[] {
  const nudges: PlannerProactiveNudge[] = [];

  const days = plan?.days ?? [];
  const heaviestDay = days.reduce<{ dayNumber: number; stopCount: number } | null>(
    (best, day) => {
      const count = day.stops.filter((stop) => stop.stop_type !== 'rest').length;
      if (count >= 5 && (!best || count > best.stopCount)) {
        return { dayNumber: day.day_number, stopCount: count };
      }
      return best;
    },
    null,
  );

  if (heaviestDay) {
    nudges.push({
      id: `pace-day-${heaviestDay.dayNumber}`,
      tone: 'pace',
      title: `Nhịp độ Ngày ${heaviestDay.dayNumber}`,
      summary: `Ngày ${heaviestDay.dayNumber} đang có ${heaviestDay.stopCount} điểm dừng, khá dày. Muốn AI giúp giãn nhịp thư thả hơn không?`,
      chips: [`Giảm tải lịch trình Ngày ${heaviestDay.dayNumber} cho đỡ mệt`],
    });
  }

  if (isCentralRainyWindow(trip, referenceMonth)) {
    nudges.push({
      id: 'central-rain-backup',
      tone: 'rain',
      title: 'Dự phòng thời tiết miền Trung',
      summary:
        'Đà Nẵng – Huế đang vào giai đoạn dễ có mưa bất chợt. Bạn có thể chuyển nhanh các điểm ngoài trời sang phương án trong nhà.',
      chips: ['Đổi các điểm ngoài trời sang điểm trong nhà nếu trời mưa'],
    });
  }

  const destinationLabel = trip.destination?.trim() || 'Đà Nẵng & Huế';
  nudges.push({
    id: 'eco-local-angle',
    tone: 'eco',
    title: 'Góc nhìn du lịch xanh',
    summary: `Tối ưu lộ trình xanh cho ${destinationLabel}: ưu tiên cụm gần nhau, làng nghề bản địa ít đông và giảm phát thải CO₂.`,
    chips: [
      'Gợi ý cách làm lịch trình này xanh và ít CO₂ hơn',
      'Thêm làng nghề bản địa ít đông phù hợp chuyến đi',
    ],
  });

  return nudges.slice(0, 3);
}
