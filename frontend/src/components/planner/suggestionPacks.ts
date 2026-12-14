import type { Poi } from '@/data/pois';
import { getPoiImage } from './tripItineraryUtils';

export interface SuggestionPack<T extends Poi = Poi> {
  id: 'spiritual' | 'cafe' | 'food' | 'nature' | 'stay';
  title: string;
  subtitle: string;
  matchesPreference: boolean;
  pois: T[];
  poiIds: Set<string>;
  previewImages: string[];
}

interface PackRule {
  id: SuggestionPack['id'];
  title: string;
  subtitle: string;
  preferenceTokens: string[];
}

const PACK_RULES: PackRule[] = [
  {
    id: 'spiritual',
    title: 'Tâm linh & Di sản',
    subtitle: 'Chùa, di tích lịch sử và không gian văn hóa đặc trưng',
    preferenceTokens: ['spiritual', 'culture', 'heritage', 'tâm linh', 'văn hóa', 'di tích', 'chùa'],
  },
  {
    id: 'cafe',
    title: 'Cà phê & Không gian chill',
    subtitle: 'Quán cà phê, tiệm trà thư giãn và góc nghỉ chân',
    preferenceTokens: ['coffee', 'cafe', 'relaxation', 'cà phê', 'trà', 'thư giãn', 'chill'],
  },
  {
    id: 'food',
    title: 'Ẩm thực địa phương',
    subtitle: 'Quán ăn đặc sản và hương vị bản địa',
    preferenceTokens: ['food', 'local', 'culinary', 'ẩm thực', 'ăn uống', 'đặc sản', 'bản địa'],
  },
  {
    id: 'nature',
    title: 'Thiên nhiên & Cảnh quan',
    subtitle: 'Biển, núi, thắng cảnh xanh và trải nghiệm ngoài trời',
    preferenceTokens: ['nature', 'beach', 'adventure', 'eco', 'checkin', 'thiên nhiên', 'biển', 'cảnh quan', 'sinh thái'],
  },
  {
    id: 'stay',
    title: 'Lưu trú & Nghỉ dưỡng',
    subtitle: 'Homestay, resort và điểm nghỉ chân xanh',
    preferenceTokens: ['stay', 'relaxation', 'family', 'lưu trú', 'nghỉ dưỡng', 'homestay'],
  },
];

function classifyPoiPack(poi: Poi): SuggestionPack['id'] {
  const category = (poi.category || '').toLowerCase();
  const sub = (poi.sub_category || '').toLowerCase();
  const name = (poi.name || '').toLowerCase();

  if (category === 'luu-tru') return 'stay';
  if (
    sub.includes('cafe') ||
    sub.includes('coffee') ||
    /coffee|cafe|cà phê|tiệm trà|workspace/i.test(name)
  ) {
    return 'cafe';
  }
  if (category === 'quan-an') return 'food';
  if (category === 'chua' || category === 'di-tich') return 'spiritual';
  return 'nature';
}

export function buildSuggestionPacks<T extends Poi>(
  pois: T[],
  scheduledPoiIds: Set<string>,
  tripPreferences?: string[],
  tripPreferenceText?: string
): SuggestionPack<T>[] {
  const available = pois.filter((poi) => !scheduledPoiIds.has(poi.id));
  if (available.length === 0) return [];

  const prefHaystack = [
    ...(tripPreferences || []),
    tripPreferenceText || '',
  ]
    .join(' ')
    .toLowerCase();

  const grouped = new Map<SuggestionPack['id'], T[]>();
  for (const poi of available) {
    const packId = classifyPoiPack(poi);
    const list = grouped.get(packId) || [];
    list.push(poi);
    grouped.set(packId, list);
  }

  const packs: SuggestionPack<T>[] = [];
  for (const rule of PACK_RULES) {
    const items = grouped.get(rule.id);
    if (!items || items.length === 0) continue;

    const matchesPreference =
      prefHaystack.trim().length > 0 &&
      rule.preferenceTokens.some((token) => prefHaystack.includes(token));

    packs.push({
      id: rule.id,
      title: rule.title,
      subtitle: rule.subtitle,
      matchesPreference,
      pois: items,
      poiIds: new Set(items.map((item) => item.id)),
      previewImages: items.slice(0, 3).map((item) => getPoiImage(item)),
    });
  }

  return packs.sort((a, b) => {
    if (a.matchesPreference !== b.matchesPreference) {
      return a.matchesPreference ? -1 : 1;
    }
    return b.pois.length - a.pois.length;
  });
}
