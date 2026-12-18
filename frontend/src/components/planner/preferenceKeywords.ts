import { TRIP_INTERESTS } from './TripPreferencesModal';

export type TripInterestId = (typeof TRIP_INTERESTS)[number]['id'];

const INTEREST_KEYWORDS: Record<TripInterestId, string[]> = {
  beach: [
    'bien', 'bai bien', 'bo bien', 'tam bien', 'my khe', 'lang co',
    'cu lao cham', 'hoang hon', 'binh minh', 'beach', 'sea', 'coastal', 'surf',
  ],
  nature: [
    'thien nhien', 'canh quan', 'sinh thai', 'nui', 'thac', 'suoi', 'ho',
    'rung', 'deo', 'ban dao', 'son tra', 'ba na', 'bach ma', 'nature', 'eco',
  ],
  culture: [
    'van hoa', 'lich su', 'di san', 'di tich', 'bao tang', 'co do', 'kinh thanh',
    'lang tam', 'dai noi', 'pho co', 'hoi an', 'culture', 'heritage', 'history',
  ],
  food: [
    'am thuc', 'an uong', 'mon an', 'dac san', 'hai san', 'bun bo', 'mi quang',
    'banh xeo', 'an vat', 'cho dem', 'quan an', 'nha hang', 'food', 'seafood',
  ],
  coffee: [
    'ca phe', 'cafe', 'coffee', 'tiem tra', 'tra sua', 'matcha', 'roastery',
    'quan nuoc',
  ],
  checkin: [
    'check in', 'checkin', 'chup anh', 'song ao', 'viewpoint', 'cau rong',
    'cau vang', 'toan canh', 'ngam canh',
  ],
  adventure: [
    'phieu luu', 'kham pha', 'ngoai troi', 'leo nui', 'cheo sup', 'kayak',
    'lan bien', 'trekking', 'hiking', 'cycling', 'adventure',
  ],
  relaxation: [
    'thu gian', 'nghi duong', 'yen tinh', 'yen binh', 'chill', 'spa',
    'homestay', 'resort', 'nghi ngoi', 'relax',
  ],
  spiritual: [
    'tam linh', 'chua', 'nha tho', 'den', 'mieu', 'linh ung', 'thien vien',
    'hanh huong', 'spiritual',
  ],
  local: [
    'ban dia', 'dia phuong', 'lang nghe', 'cho han', 'cho dong ba',
    'trai nghiem dia phuong', 'local',
  ],
};

export function normalizePreferenceText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLocaleLowerCase('vi-VN')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsKeyword(normalizedText: string, keyword: string): boolean {
  if (!normalizedText || !keyword) return false;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(^|\\s)${escaped}(?=\\s|$)`).test(normalizedText);
}

/** Extract canonical TRIP_INTERESTS IDs from free-text Vietnamese/English input. */
export function extractPreferenceIdsFromText(text: string): TripInterestId[] {
  const normalized = normalizePreferenceText(text);
  if (!normalized) return [];
  const matched: TripInterestId[] = [];
  for (const interest of TRIP_INTERESTS) {
    const keywords = INTEREST_KEYWORDS[interest.id] ?? [];
    if (keywords.some((kw) => containsKeyword(normalized, kw))) {
      matched.push(interest.id);
    }
  }
  return matched;
}

/** Split free-text preference string into clean search phrases for backend & related ranking. */
export function splitPreferencePhrases(text: string): string[] {
  return text
    .split(/[,;/\n]+|\s+(?:và|với|hoặc|cùng)\s+/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
}

/** Build combined preference tokens for backend PB09 request without duplicates. */
export function buildCombinedInterests(
  selectedInterests: string[] = [],
  preferenceText?: string,
  extraTags: string[] = [],
): string[] {
  const trimmedText = (preferenceText ?? '').trim();
  const extractedIds = trimmedText ? extractPreferenceIdsFromText(trimmedText) : [];
  const phrases = trimmedText ? splitPreferencePhrases(trimmedText) : [];
  return Array.from(new Set([
    ...selectedInterests,
    ...extractedIds,
    ...extraTags,
    ...phrases,
  ].map((item) => item.trim()).filter(Boolean)));
}

export function getPreferenceLabel(interestId: string): string {
  return TRIP_INTERESTS.find((item) => item.id === interestId)?.label ?? interestId;
}

export function getPreferenceKeywords(interestId: string): string[] {
  return INTEREST_KEYWORDS[interestId as TripInterestId] ?? [normalizePreferenceText(interestId)];
}
