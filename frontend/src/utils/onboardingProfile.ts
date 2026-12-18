export const ONBOARDING_PROFILE_KEY = 'greentrip_onboarding_profile';
export const ONBOARDING_COMPLETED_KEY = 'greentrip_onboarding_completed';
export const ONBOARDING_UPDATED_EVENT = 'onboarding-profile-updated';

export type AssistantPersonality = 'binh_thuong' | 'trung_lap';

export interface HomeCityOption {
  id: string;
  name: string;
  region: string;
  country: string;
  tag: 'Miền Bắc' | 'Miền Trung' | 'Miền Nam' | 'Quốc tế';
}

export const HOME_CITY_OPTIONS: HomeCityOption[] = [
  { id: 'hanoi', name: 'Hà Nội', region: 'Thủ đô · Miền Bắc', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'hcm', name: 'TP. Hồ Chí Minh', region: 'Trung tâm phía Nam', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'danang', name: 'Đà Nẵng', region: 'Thành phố biển · Miền Trung', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'hue', name: 'Huế', region: 'Thừa Thiên Huế · Miền Trung', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'hoian', name: 'Hội An', region: 'Quảng Nam · Miền Trung', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'haiphong', name: 'Hải Phòng', region: 'Thành phố Cảng', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'cantho', name: 'Cần Thơ', region: 'Đồng bằng sông Cửu Long', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'nhatrang', name: 'Nha Trang', region: 'Khánh Hòa · Nam Trung Bộ', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'dalat', name: 'Đà Lạt', region: 'Lâm Đồng · Tây Nguyên', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'quynhon', name: 'Quy Nhơn', region: 'Bình Định · Nam Trung Bộ', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'vungtau', name: 'Vũng Tàu', region: 'Bà Rịa – Vũng Tàu', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'phuquoc', name: 'Phú Quốc', region: 'Kiên Giang', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'vinh', name: 'Vinh', region: 'Nghệ An · Bắc Trung Bộ', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'thanhhoa', name: 'Thanh Hóa', region: 'Bắc Trung Bộ', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'halong', name: 'Hạ Long', region: 'Quảng Ninh · Đông Bắc', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'ninhbinh', name: 'Ninh Bình', region: 'Đồng bằng sông Hồng', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'sapa', name: 'Sa Pa', region: 'Lào Cai · Tây Bắc', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'hagiang', name: 'Hà Giang', region: 'Đông Bắc Bộ', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'bacninh', name: 'Bắc Ninh', region: 'Đồng bằng sông Hồng', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'thainguyen', name: 'Thái Nguyên', region: 'Trung du Miền Bắc', country: 'Việt Nam', tag: 'Miền Bắc' },
  { id: 'hatinh', name: 'Hà Tĩnh', region: 'Bắc Trung Bộ', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'donghoi', name: 'Đồng Hới', region: 'Quảng Bình · Bắc Trung Bộ', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'dongha', name: 'Đông Hà', region: 'Quảng Trị · Bắc Trung Bộ', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'tamky', name: 'Tam Kỳ', region: 'Quảng Nam · Miền Trung', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'quangngai', name: 'Quảng Ngãi', region: 'Duyên hải Miền Trung', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'tuyhoa', name: 'Tuy Hòa', region: 'Phú Yên · Duyên hải Miền Trung', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'phanthiet', name: 'Phan Thiết', region: 'Bình Thuận · Nam Trung Bộ', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'buonmathuot', name: 'Buôn Ma Thuột', region: 'Đắk Lắk · Tây Nguyên', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'pleiku', name: 'Pleiku', region: 'Gia Lai · Tây Nguyên', country: 'Việt Nam', tag: 'Miền Trung' },
  { id: 'bienhoa', name: 'Biên Hòa', region: 'Đồng Nai · Đông Nam Bộ', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'binhduong', name: 'Thủ Dầu Một', region: 'Bình Dương · Đông Nam Bộ', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'tayninh', name: 'Tây Ninh', region: 'Đông Nam Bộ', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'longxuyen', name: 'Long Xuyên', region: 'An Giang · Miền Tây', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'rachgia', name: 'Rạch Giá', region: 'Kiên Giang · Miền Tây', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'camau', name: 'Cà Mau', region: 'Đất Mũi · Miền Nam', country: 'Việt Nam', tag: 'Miền Nam' },
  { id: 'abroad', name: 'Nước ngoài / Việt kiều', region: 'Khởi hành quốc tế', country: 'Quốc tế', tag: 'Quốc tế' },
];

export const QUICK_HOME_CITIES = [
  'Hà Nội',
  'TP. Hồ Chí Minh',
  'Đà Nẵng',
  'Huế',
  'Hội An',
  'Hải Phòng',
  'Cần Thơ',
  'Nha Trang',
  'Đà Lạt',
  'Quy Nhơn',
];

export interface OnboardingProfile {
  firstName?: string;
  lastName?: string;
  city?: string;
  personality?: AssistantPersonality | string;
  hasPlan?: boolean | null;
  tripDetails?: string;
  whereTarget?: string;
  byCar?: boolean;
  flexibleDays?: number;
  selectedMonth?: string;
  adults?: number;
  children?: number;
  infants?: number;
  pets?: number;
  companions?: string[];
  budget?: string;
  splurges?: string[];
  otherSplurge?: string;
  restaurants?: string[];
  otherRestaurant?: string;
  diets?: string[];
  otherDiet?: string;
  activities?: string[];
  otherActivity?: string;
  finalNotes?: string;
  completedAt?: string;
  skippedAt?: string;
}

export interface OnboardingDerivedDefaults {
  fullName: string;
  city: string;
  personality: AssistantPersonality;
  personalityLabel: string;
  interests: string[];
  budgetTier: 'budget' | 'standard' | 'luxury' | null;
  preferenceText: string;
  starterPrompt: string;
  summaryChips: string[];
}

export function readOnboardingProfile(): OnboardingProfile | null {
  try {
    const raw = localStorage.getItem(ONBOARDING_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as OnboardingProfile) : null;
  } catch {
    return null;
  }
}

export function saveOnboardingProfile(profile: OnboardingProfile, completed = true): void {
  try {
    localStorage.setItem(ONBOARDING_PROFILE_KEY, JSON.stringify(profile));
    if (completed) {
      localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
    }
    window.dispatchEvent(new Event(ONBOARDING_UPDATED_EVENT));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
    window.dispatchEvent(new Event(ONBOARDING_UPDATED_EVENT));
  } catch {
    // Ignore storage write errors cleanly
  }
}

export function isOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_COMPLETED_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Only auto-launch 7-step Onboarding for newly registered users who did NOT come
 * from a guest planner draft/save flow or an AI chat prompt flow.
 */
export function shouldLaunchOnboardingOnNewAccount(context: {
  pathname: string;
  hasGuestTrips: boolean;
  hasGuestSaveIntent: boolean;
  hasPendingAiPrompt?: boolean;
}): boolean {
  const path = context.pathname.toLowerCase();
  if (context.hasGuestTrips || context.hasGuestSaveIntent || context.hasPendingAiPrompt) {
    return false;
  }
  if (path.startsWith('/planner') || path.startsWith('/chat') || path.startsWith('/my-trips') || path.startsWith('/trips')) {
    return false;
  }
  return true;
}

export function getPersonalityLabel(personality?: string): string {
  if (personality === 'trung_lap') return 'Ngắn gọn & Thực tế';
  return 'Thân thiện & Gợi mở';
}

export function deriveOnboardingDefaults(profile: OnboardingProfile | null): OnboardingDerivedDefaults {
  if (!profile) {
    return {
      fullName: '',
      city: '',
      personality: 'binh_thuong',
      personalityLabel: getPersonalityLabel('binh_thuong'),
      interests: [],
      budgetTier: null,
      preferenceText: '',
      starterPrompt: '',
      summaryChips: [],
    };
  }

  const firstName = (profile.firstName ?? '').trim();
  const lastName = (profile.lastName ?? '').trim();
  const fullName = [lastName, firstName].filter(Boolean).join(' ').trim();
  const city = (profile.city ?? '').trim();
  const personality: AssistantPersonality =
    profile.personality === 'trung_lap' ? 'trung_lap' : 'binh_thuong';

  const textPool = [
    ...(profile.restaurants ?? []),
    profile.otherRestaurant ?? '',
    ...(profile.diets ?? []),
    profile.otherDiet ?? '',
    ...(profile.activities ?? []),
    profile.otherActivity ?? '',
    ...(profile.splurges ?? []),
    profile.otherSplurge ?? '',
    profile.finalNotes ?? '',
  ]
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase();

  const interestSet = new Set<string>();
  if ((profile.restaurants ?? []).length > 0 || /am thuc|duong pho|hai san|mon ngon|dac san|banh/.test(textPool)) {
    interestSet.add('food');
  }
  if (/ca phe|cafe|tiem tra|tra|chill/.test(textPool)) {
    interestSet.add('coffee');
  }
  if (/ngoai troi|thien nhien|nui|thac|kham pha|sinh thai/.test(textPool)) {
    interestSet.add('nature');
  }
  if (/bien|the thao nuoc|tam bien|my khe|lang co/.test(textPool)) {
    interestSet.add('beach');
  }
  if (/van hoa|di san|nghe thuat|bao tang|lang nghe|di tich/.test(textPool)) {
    interestSet.add('culture');
  }
  if (/chup anh|check in|checkin|song ao/.test(textPool)) {
    interestSet.add('checkin');
  }
  if (/nghi duong|spa|thu gian|cham soc suc khoe|luu tru|o lai/.test(textPool)) {
    interestSet.add('relaxation');
  }
  if (/tam linh|chua|hanh huong/.test(textPool)) {
    interestSet.add('spiritual');
  }
  if (/dia phuong|ban dia|duong pho|lang nghe|cho dem/.test(textPool)) {
    interestSet.add('local');
  }
  if (/phieu luu|the thao|leo nui|kayak|sup/.test(textPool)) {
    interestSet.add('adventure');
  }

  let budgetTier: 'budget' | 'standard' | 'luxury' | null = null;
  const rawBudget = (profile.budget ?? '').toLowerCase();
  if (rawBudget.includes('hạn chế') || rawBudget.includes('tiết kiệm')) budgetTier = 'budget';
  else if (rawBudget.includes('hợp lý') || rawBudget.includes('$$ ')) budgetTier = 'standard';
  else if (rawBudget.includes('cao cấp') || rawBudget.includes('sang trọng') || rawBudget.includes('$$$')) {
    budgetTier = 'luxury';
  }

  const noteParts: string[] = [];
  const activeDiets = (profile.diets ?? []).filter((d) => d !== 'Khác' && d !== 'Không hạn chế');
  if (activeDiets.length > 0) noteParts.push(`Ăn uống: ${activeDiets.join(', ')}`);
  if (profile.otherDiet?.trim()) noteParts.push(profile.otherDiet.trim());
  if (profile.otherRestaurant?.trim()) noteParts.push(profile.otherRestaurant.trim());
  if (profile.otherActivity?.trim()) noteParts.push(profile.otherActivity.trim());
  if (profile.finalNotes?.trim()) noteParts.push(profile.finalNotes.trim());

  let starterPrompt = '';
  if (profile.hasPlan) {
    if (profile.tripDetails?.trim()) {
      starterPrompt = profile.tripDetails.trim();
    } else if (profile.whereTarget?.trim()) {
      const daysPart = profile.flexibleDays ? `${profile.flexibleDays} ngày` : '3 ngày';
      const guestTotal = (profile.adults ?? 1) + (profile.children ?? 0);
      const guestPart = guestTotal > 1 ? ` cho ${guestTotal} người` : '';
      starterPrompt = `Lên lịch trình ${profile.whereTarget.trim()} ${daysPart}${guestPart}`;
    }
  }

  const summaryChips = Array.from(new Set([
    ...activeDiets,
    ...(profile.companions ?? []),
    ...(profile.restaurants ?? []).filter((r) => r !== 'Khác').slice(0, 2),
    ...(profile.activities ?? []).filter((a) => a !== 'Khác').slice(0, 2),
  ])).slice(0, 6);

  return {
    fullName,
    city,
    personality,
    personalityLabel: getPersonalityLabel(personality),
    interests: Array.from(interestSet),
    budgetTier,
    preferenceText: noteParts.join('. ').trim(),
    starterPrompt,
    summaryChips,
  };
}
