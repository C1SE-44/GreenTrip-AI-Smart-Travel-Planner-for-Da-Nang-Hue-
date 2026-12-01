import type { Poi } from './pois';

export type ExperienceGroupId =
  | 'iconic-night'
  | 'beach-lagoon'
  | 'heritage-tombs'
  | 'spiritual-zen'
  | 'craft-eco'
  | 'food-cafe';

export interface ExperienceGroupDefinition {
  id: ExperienceGroupId;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: string;
  accentClass: string;
}

export const EXPERIENCE_GROUPS: readonly ExperienceGroupDefinition[] = [
  {
    id: 'iconic-night',
    label: 'Biểu tượng & Đêm',
    shortLabel: 'Biểu tượng & Đêm',
    subtitle: 'Cầu Rồng, Bà Nà, Cầu Trường Tiền, chợ đêm & show',
    icon: 'ph-sparkle',
    accentClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  {
    id: 'beach-lagoon',
    label: 'Biển, Vịnh & Đầm phá',
    shortLabel: 'Biển & Đầm phá',
    subtitle: 'Mỹ Khê, Sơn Trà, Vịnh Lăng Cô, Đầm Lập An, Tam Giang',
    icon: 'ph-waves',
    accentClass: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  {
    id: 'heritage-tombs',
    label: 'Di sản & Lăng tẩm',
    shortLabel: 'Di sản & Lăng tẩm',
    subtitle: 'Đại Nội Huế, lăng vua Nguyễn & bảo tàng văn hóa',
    icon: 'ph-bank',
    accentClass: 'bg-stone-100 text-stone-900 border-stone-300',
  },
  {
    id: 'spiritual-zen',
    label: 'Tâm linh & An yên',
    shortLabel: 'Tâm linh & An yên',
    subtitle: 'Chùa Linh Ứng, Chùa Thiên Mụ, Ngũ Hành Sơn, thiền viện',
    icon: 'ph-hands-praying',
    accentClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  },
  {
    id: 'craft-eco',
    label: 'Làng nghề & Sinh thái',
    shortLabel: 'Làng nghề & Xanh',
    subtitle: 'Làng hương Thủy Xuân, Rú Chá, VQG Bạch Mã, Túy Loan',
    icon: 'ph-plant',
    accentClass: 'bg-teal-50 text-teal-900 border-teal-200',
  },
  {
    id: 'food-cafe',
    label: 'Ẩm thực, Chợ & Cafe',
    shortLabel: 'Ẩm thực & Cafe',
    subtitle: 'Chợ Hàn, Chợ Cồn, Chợ Đông Ba, đặc sản & cafe chill',
    icon: 'ph-fork-knife',
    accentClass: 'bg-orange-50 text-orange-900 border-orange-200',
  },
] as const;

const VALID_EXPERIENCE_GROUP_IDS = new Set<string>(EXPERIENCE_GROUPS.map((g) => g.id));

export function isExperienceGroupId(value: string | null | undefined): value is ExperienceGroupId {
  return Boolean(value && VALID_EXPERIENCE_GROUP_IDS.has(value));
}

function combinedSearchText(poi: Poi): string {
  const dna = Array.isArray(poi.ai_metadata?.dna_tags)
    ? poi.ai_metadata.dna_tags.join(' ')
    : '';
  return [
    poi.name,
    poi.sub_category || '',
    poi.description || '',
    dna,
  ]
    .join(' ')
    .toLocaleLowerCase('vi-VN');
}

export function matchesExperienceGroup(poi: Poi, groupId: ExperienceGroupId): boolean {
  if (poi.category === 'luu-tru') {
    return false;
  }

  const nameLower = (poi.name || '').toLocaleLowerCase('vi-VN');
  const subLower = (poi.sub_category || '').toLocaleLowerCase('vi-VN');
  const text = combinedSearchText(poi);
  const bestTimeJoined = (poi.best_time || []).join(' ').toLocaleLowerCase('vi-VN');

  switch (groupId) {
    case 'iconic-night': {
      if (
        /cầu rồng|cầu quay|cầu tình yêu|cầu trường tiền|cầu tràng tiền|cầu vàng|bà nà|công viên apec|chợ đêm|phố đi bộ|du thuyền|ca huế|charming|hồn việt|tuồng|nhà hát|rooftop|sky bar|cocktail|pub\b/.test(
          nameLower,
        )
      ) {
        return true;
      }
      if (/nightlife|bar|pub|show/.test(subLower)) {
        return true;
      }
      if (/fire_breathing_show|night_lights|iconic_urban_landmarks/.test(text)) {
        return true;
      }
      return poi.category !== 'quan-an' && /\b(night|evening)\b|18:00|18:30|19:00|19:30|21:00/.test(bestTimeJoined);
    }

    case 'beach-lagoon': {
      return (
        /biển|bãi |vịnh|đầm |phá |sơn trà|rạn nam ô|ghềnh|bán đảo|cửa đại|thuận an|cảnh dương|lăng cô|lập an|tam giang|chèo sup/.test(
          nameLower,
        ) || /beach|lagoon|bay|coastal/.test(subLower)
      );
    }

    case 'heritage-tombs': {
      if (poi.category === 'di-tich') {
        if (/chợ |làng |show |tuồng|ca huế|phố đi bộ/.test(nameLower)) {
          return false;
        }
        return true;
      }
      return /đại nội|hoàng thành|lăng |bảo tàng|cố đô|di tích|hải vân quan|cầu ngói|đình làng|phố cổ/.test(nameLower);
    }

    case 'spiritual-zen': {
      return (
        poi.category === 'chua' ||
        /chùa |thiền viện|nhà thờ|đan viện|ngũ hành sơn|tổ đình|điện hòn chén|tượng đài quan thế âm|sound healing/.test(
          nameLower,
        )
      );
    }

    case 'craft-eco': {
      return (
        /làng |rừng |rú chá|bạch mã|đồi thiên an|đồi vọng cảnh|suối |thác |hồ truồi|hồ khe ngang|farm|sinh thái|hòa phú thành|nước mắm|bánh tráng túy loan|đúc đồng|tranh dân gian|hoa giấy|hương thủy xuân|thủy biều|đan lát|camping|trekking|khoáng nóng|onsen|đèo hải vân/.test(
          nameLower,
        ) || /craft_village|eco_tourism|ecotourism|national_park|waterfall|farm/.test(subLower)
      );
    }

    case 'food-cafe': {
      return (
        poi.category === 'quan-an' ||
        /chợ hàn|chợ cồn|chợ đông ba|chợ an cựu|chợ bến ngự|cafe|coffee|cà phê|trà quán|roastery|ẩm thực|nhà hàng|quán /.test(
          nameLower,
        )
      );
    }

    default:
      return true;
  }
}

function formatDurationCompact(minutes?: number | null): string | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) {
    return null;
  }
  const rounded = Math.round(minutes);
  if (rounded < 60) {
    return `${rounded} phút`;
  }
  const hours = rounded / 60;
  if (Number.isInteger(hours)) {
    return `${hours} giờ`;
  }
  return `${hours.toFixed(1).replace('.', ',')} giờ`;
}

function formatBestTimeHint(bestTime?: string[]): string | null {
  if (!Array.isArray(bestTime) || bestTime.length === 0) {
    return null;
  }
  const explicitWindow = bestTime.find((item) => /\d{1,2}:\d{2}/.test(item));
  if (explicitWindow) {
    return explicitWindow.trim();
  }
  const labels: string[] = [];
  const joined = bestTime.join(' ').toLocaleLowerCase('vi-VN');
  if (/\bmorning\b|sáng/.test(joined)) labels.push('Sáng');
  if (/\bafternoon\b|chiều/.test(joined)) labels.push('Chiều');
  if (/\bevening\b|\bnight\b|tối|đêm/.test(joined)) labels.push('Tối');
  return labels.length > 0 ? labels.join(' · ') : null;
}

export function formatQuickVisitSummary(poi: Pick<Poi, 'best_time' | 'average_visit_minutes' | 'category'>): string | null {
  if (poi.category === 'luu-tru') {
    return null;
  }
  const timeHint = formatBestTimeHint(poi.best_time);
  const durationHint = formatDurationCompact(poi.average_visit_minutes);
  const parts = [timeHint, durationHint].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(' · ') : null;
}
