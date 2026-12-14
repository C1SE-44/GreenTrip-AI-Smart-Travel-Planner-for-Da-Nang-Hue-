// Danh mục bộ lọc & hằng số ngân sách cho TripOverviewView
export type ModalCategory =
  | 'for-you'
  | 'all'
  | 'di-tich'
  | 'canh-quan'
  | 'chua'
  | 'quan-an'
  | 'luu-tru'
  | 'experiences'
  | 'restaurants'
  | 'scenic';

export const MODAL_CATEGORY_TABS: { id: ModalCategory; label: string }[] = [
  { id: 'for-you', label: 'Dành cho bạn' },
  { id: 'all', label: 'Tất cả' },
  { id: 'di-tich', label: 'Di tích' },
  { id: 'canh-quan', label: 'Cảnh quan' },
  { id: 'chua', label: 'Chùa' },
  { id: 'quan-an', label: 'Quán ăn' },
  { id: 'luu-tru', label: 'Lưu trú' },
];

export type BudgetCategoryTier = 'any' | '$' | '$$' | '$$$';

export interface CategoryBudgets {
  dining: string;
  lodging: string;
  activities: string;
}

const VALID_CATEGORY_TIERS = new Set<string>(['any', '$', '$$', '$$$']);

function normalizeCategoryTierValue(value: unknown): BudgetCategoryTier {
  return typeof value === 'string' && VALID_CATEGORY_TIERS.has(value)
    ? (value as BudgetCategoryTier)
    : 'any';
}

export function normalizeCategoryBudgets(raw?: unknown, fallbackTier?: string | null): CategoryBudgets {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    return {
      dining: normalizeCategoryTierValue(obj.dining),
      lodging: normalizeCategoryTierValue(obj.lodging),
      activities: normalizeCategoryTierValue(obj.activities),
    };
  }
  return parseCategoryBudgets(fallbackTier ?? undefined);
}

export function formatCategoryBudgetsTier(categories: CategoryBudgets): string {
  const normalized = normalizeCategoryBudgets(categories);
  return `dining:${normalized.dining};lodging:${normalized.lodging};activities:${normalized.activities}`;
}

export function resolveSemanticBudgetTier(
  categories: CategoryBudgets,
  rawTier?: string | null,
): 'budget' | 'standard' | 'luxury' | undefined {
  if (rawTier === 'budget' || rawTier === 'standard' || rawTier === 'luxury') {
    return rawTier;
  }
  const normalized = normalizeCategoryBudgets(categories, rawTier);
  if (normalized.activities === '$$$' || normalized.dining === '$$$' || normalized.lodging === '$$$') {
    return 'luxury';
  }
  if (normalized.activities === '$' || normalized.dining === '$' || normalized.lodging === '$') {
    return 'budget';
  }
  if (normalized.activities === '$$' || normalized.dining === '$$' || normalized.lodging === '$$') {
    return 'standard';
  }
  return undefined;
}

export const MAX_MODAL_TOTAL_BUDGET_VND = 1_000_000_000;

export function parseOptionalTripTotalBudget(raw: string): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null, error: null };
  }
  if (trimmed.startsWith('-')) {
    return { value: null, error: 'Tổng ngân sách không được là số âm.' };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { value: null, error: 'Vui lòng nhập số nguyên VNĐ hợp lệ, không dùng số thập phân hoặc ký tự khác.' };
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return { value: null, error: 'Số tiền ngân sách không hợp lệ.' };
  }
  if (parsed > MAX_MODAL_TOTAL_BUDGET_VND) {
    return { value: null, error: 'Tổng ngân sách không được vượt quá 1.000.000.000 VNĐ.' };
  }
  return { value: parsed, error: null };
}

export function parseCategoryBudgets(raw?: string): CategoryBudgets {
  const def: CategoryBudgets = { dining: 'any', lodging: 'any', activities: 'any' };
  if (!raw) return def;
  if (raw.includes('dining:') || raw.includes('lodging:') || raw.includes('activities:')) {
    const parts = raw.split(';');
    for (const p of parts) {
      const [k, v] = p.split(':');
      if (k === 'dining') def.dining = normalizeCategoryTierValue(v);
      if (k === 'lodging') def.lodging = normalizeCategoryTierValue(v);
      if (k === 'activities') def.activities = normalizeCategoryTierValue(v);
    }
    return def;
  }
  if (raw === '$' || raw === 'budget') {
    return { dining: '$', lodging: '$', activities: '$' };
  }
  if (raw === '$$$' || raw === 'luxury' || raw === 'upgrade') {
    return { dining: '$$$', lodging: '$$$', activities: '$$$' };
  }
  if (raw === '$$' || raw === 'standard') {
    return { dining: '$$', lodging: '$$', activities: '$$' };
  }
  return def;
}

export function buildUpdatedTripBudgetFields(
  previous: {
    totalBudget?: number | null;
    budgetInputAmount?: number | null;
    budgetScope?: 'TOTAL_GROUP' | 'PER_PERSON' | null;
  },
  categoryDraft: CategoryBudgets,
  totalBudgetDraft: number | null,
): {
  categoryBudgets: CategoryBudgets;
  budgetTier: string;
  totalBudget: number | null | undefined;
  budgetInputAmount: number | null | undefined;
  budgetScope: 'TOTAL_GROUP' | 'PER_PERSON' | null | undefined;
} {
  const normalizedCategories = normalizeCategoryBudgets(categoryDraft);
  const budgetTier = formatCategoryBudgetsTier(normalizedCategories);
  const isValidInt = (value?: number | null): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

  const previousTotal = isValidInt(previous.totalBudget) ? previous.totalBudget : null;
  const nextTotal = isValidInt(totalBudgetDraft) ? totalBudgetDraft : null;

  if (nextTotal === previousTotal) {
    return {
      categoryBudgets: normalizedCategories,
      budgetTier,
      totalBudget: previousTotal ?? undefined,
      budgetInputAmount: previousTotal !== null ? (previous.budgetInputAmount ?? previousTotal) : undefined,
      budgetScope: previousTotal !== null ? (previous.budgetScope ?? undefined) : undefined,
    };
  }

  if (nextTotal !== null) {
    return {
      categoryBudgets: normalizedCategories,
      budgetTier,
      totalBudget: nextTotal,
      budgetInputAmount: nextTotal,
      budgetScope: 'TOTAL_GROUP',
    };
  }

  return {
    categoryBudgets: normalizedCategories,
    budgetTier,
    totalBudget: null,
    budgetInputAmount: null,
    budgetScope: null,
  };
}

export const DINING_BUDGET_OPTIONS = [
  { id: 'any', label: 'Tất cả', desc: 'Mọi mức giá' },
  { id: '$', label: '$', desc: '< 100k', sub: 'Bình dân / chợ đêm' },
  { id: '$$', label: '$$', desc: '150k – 300k', sub: 'Tiêu chuẩn / nhà hàng' },
  { id: '$$$', label: '$$$', desc: '> 500k', sub: 'Cao cấp / Michelin' },
];

export const LODGING_BUDGET_OPTIONS = [
  { id: 'any', label: 'Tất cả', desc: 'Mọi loại phòng' },
  { id: '$', label: '$', desc: '< 400k/đêm', sub: 'Homestay / Hostel' },
  { id: '$$', label: '$$', desc: '500k – 1tr/đêm', sub: 'Khách sạn 3 sao' },
  { id: '$$$', label: '$$$', desc: '> 1.5tr/đêm', sub: 'Resort / 4–5 sao' },
];

export const ACTIVITIES_BUDGET_OPTIONS = [
  { id: 'any', label: 'Tất cả', desc: 'Mọi hoạt động' },
  { id: '$', label: '$', desc: '< 100k/vé', sub: 'Miễn phí / vé rẻ' },
  { id: '$$', label: '$$', desc: '150k – 400k/vé', sub: 'Tour / Vé phổ thông' },
  { id: '$$$', label: '$$$', desc: '> 500k/vé', sub: 'Trải nghiệm cao cấp' },
];
