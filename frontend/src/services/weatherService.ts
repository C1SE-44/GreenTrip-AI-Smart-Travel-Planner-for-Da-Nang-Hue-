import type { UserTrip } from '@/pages/ExplorePage';
import type { TripItinerary } from '@/services/itineraryService';

export type WeatherCityKey = 'danang' | 'hue';

export interface CityWeatherDay {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  rainProbPct: number;
  weatherCode: number;
  conditionLabel: string;
  rainWindowLabel: string | null;
}

export interface CityWeatherForecast {
  cityKey: WeatherCityKey;
  cityName: string;
  currentTempC: number;
  currentCondition: string;
  todayRainWindow: string | null;
  todaySummary: string;
  shouldPreferIndoor: boolean;
  days: CityWeatherDay[];
  fetchedAt: number;
}

const CITY_COORDS: Record<WeatherCityKey, { name: string; lat: number; lng: number }> = {
  danang: { name: 'Đà Nẵng', lat: 16.0544, lng: 108.2022 },
  hue: { name: 'Huế', lat: 16.4637, lng: 107.5909 },
};

const CACHE_TTL_MS = 30 * 60 * 1000;
const weatherCache = new Map<WeatherCityKey, CityWeatherForecast>();
const inflightRequests = new Map<WeatherCityKey, Promise<CityWeatherForecast | null>>();

export function describeWeatherCode(code: number): { label: string; isRainy: boolean } {
  if (code === 0) return { label: 'Trời quang, nắng đẹp', isRainy: false };
  if (code === 1 || code === 2) return { label: 'Nắng nhẹ, ít mây', isRainy: false };
  if (code === 3) return { label: 'Nhiều mây', isRainy: false };
  if (code === 45 || code === 48) return { label: 'Có sương mù nhẹ', isRainy: false };
  if (code >= 51 && code <= 57) return { label: 'Mưa phùn nhẹ', isRainy: true };
  if (code >= 61 && code <= 67) return { label: 'Có mưa', isRainy: true };
  if (code >= 71 && code <= 77) return { label: 'Mưa lạnh', isRainy: true };
  if (code >= 80 && code <= 82) return { label: 'Mưa rào rải rác', isRainy: true };
  if (code >= 95) return { label: 'Có mưa dông', isRainy: true };
  return { label: 'Thời tiết ổn định', isRainy: false };
}

export function detectTripWeatherCities(
  trip: Pick<UserTrip, 'destination'>,
  plan?: TripItinerary | null,
): WeatherCityKey[] {
  const haystackParts: string[] = [trip.destination || ''];
  if (plan?.destination) haystackParts.push(plan.destination);
  if (plan?.days) {
    for (const day of plan.days) {
      if (day.title) haystackParts.push(day.title);
      for (const stop of day.stops) {
        if (stop.city) haystackParts.push(stop.city);
      }
    }
  }
  const combined = haystackParts.join(' ').toLowerCase();
  const hasHue = /hu[eế]/.test(combined);
  const hasDaNang = /đà nẵng|da nang|danang|hội an|hoi an/.test(combined);

  if (hasDaNang && hasHue) return ['danang', 'hue'];
  if (hasHue) return ['hue'];
  return ['danang'];
}

function summarizeHourlyRainWindow(
  hourlyTimes: string[],
  hourlyRainProbs: number[],
  hourlyCodes: number[],
  targetDate: string,
): string | null {
  const rainyHours: number[] = [];
  for (let i = 0; i < hourlyTimes.length; i += 1) {
    const ts = hourlyTimes[i];
    if (!ts.startsWith(targetDate)) continue;
    const hour = Number(ts.slice(11, 13));
    if (!Number.isFinite(hour) || hour < 6 || hour > 22) continue;
    const prob = hourlyRainProbs[i] ?? 0;
    const code = hourlyCodes[i] ?? 0;
    if (prob >= 45 || describeWeatherCode(code).isRainy) {
      rainyHours.push(hour);
    }
  }
  if (!rainyHours.length) return null;
  const startH = Math.min(...rainyHours);
  const endH = Math.min(23, Math.max(...rainyHours) + 1);
  if (endH - startH >= 12) return 'cả ngày';
  return `${String(startH).padStart(2, '0')}:00–${String(endH).padStart(2, '0')}:00`;
}

export function buildTodayWeatherSummary(
  cityName: string,
  currentTempC: number,
  today: CityWeatherDay | undefined,
): { summary: string; shouldPreferIndoor: boolean } {
  if (!today) {
    return {
      summary: `Hôm nay ${cityName} khoảng ${Math.round(currentTempC)}°C.`,
      shouldPreferIndoor: false,
    };
  }
  const roundedNow = Math.round(currentTempC);
  const minC = Math.round(today.tempMinC);
  const maxC = Math.round(today.tempMaxC);
  const rainPct = Math.round(today.rainProbPct);
  const { isRainy } = describeWeatherCode(today.weatherCode);

  if (today.rainWindowLabel || rainPct >= 50 || isRainy) {
    const windowPart = today.rainWindowLabel
      ? today.rainWindowLabel === 'cả ngày'
        ? ' rải rác cả ngày'
        : ` vào khoảng ${today.rainWindowLabel}`
      : '';
    return {
      summary: `Hôm nay ${cityName} ${roundedNow}°C (${minC}°–${maxC}°C), khả năng mưa ${rainPct}%${windowPart}. Nên ưu tiên điểm trong nhà vào khung giờ mưa.`,
      shouldPreferIndoor: true,
    };
  }

  return {
    summary: `Hôm nay ${cityName} ${today.conditionLabel.toLowerCase()}, ${roundedNow}°C (${minC}°–${maxC}°C), khả năng mưa thấp (${rainPct}%) — thuận lợi đi ngoài trời.`,
    shouldPreferIndoor: false,
  };
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
  };
  daily?: {
    time?: string[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
    weather_code?: number[];
  };
  hourly?: {
    time?: string[];
    precipitation_probability?: number[];
    weather_code?: number[];
  };
}

export async function fetchCityWeatherForecast(
  cityKey: WeatherCityKey,
  signal?: AbortSignal,
): Promise<CityWeatherForecast | null> {
  const cached = weatherCache.get(cityKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const existing = inflightRequests.get(cityKey);
  if (existing) return existing;

  const meta = CITY_COORDS[cityKey];
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${meta.lat}&longitude=${meta.lng}` +
    `&current=temperature_2m,weather_code` +
    `&hourly=precipitation_probability,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&timezone=Asia%2FBangkok&forecast_days=5`;

  const promise = (async (): Promise<CityWeatherForecast | null> => {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) return null;
      const data = (await response.json()) as OpenMeteoResponse;
      const dailyTimes = data.daily?.time ?? [];
      const maxTemps = data.daily?.temperature_2m_max ?? [];
      const minTemps = data.daily?.temperature_2m_min ?? [];
      const rainProbs = data.daily?.precipitation_probability_max ?? [];
      const dailyCodes = data.daily?.weather_code ?? [];
      const hourlyTimes = data.hourly?.time ?? [];
      const hourlyProbs = data.hourly?.precipitation_probability ?? [];
      const hourlyCodes = data.hourly?.weather_code ?? [];

      const days: CityWeatherDay[] = dailyTimes.map((date, idx) => {
        const code = dailyCodes[idx] ?? 0;
        const { label } = describeWeatherCode(code);
        return {
          date,
          tempMinC: minTemps[idx] ?? 22,
          tempMaxC: maxTemps[idx] ?? 30,
          rainProbPct: rainProbs[idx] ?? 0,
          weatherCode: code,
          conditionLabel: label,
          rainWindowLabel: summarizeHourlyRainWindow(hourlyTimes, hourlyProbs, hourlyCodes, date),
        };
      });

      const currentTempC = data.current?.temperature_2m ?? days[0]?.tempMaxC ?? 28;
      const currentCode = data.current?.weather_code ?? days[0]?.weatherCode ?? 0;
      const currentCondition = describeWeatherCode(currentCode).label;
      const { summary, shouldPreferIndoor } = buildTodayWeatherSummary(meta.name, currentTempC, days[0]);

      const forecast: CityWeatherForecast = {
        cityKey,
        cityName: meta.name,
        currentTempC,
        currentCondition,
        todayRainWindow: days[0]?.rainWindowLabel ?? null,
        todaySummary: summary,
        shouldPreferIndoor,
        days,
        fetchedAt: Date.now(),
      };
      weatherCache.set(cityKey, forecast);
      return forecast;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(cityKey);
    }
  })();

  inflightRequests.set(cityKey, promise);
  return promise;
}
