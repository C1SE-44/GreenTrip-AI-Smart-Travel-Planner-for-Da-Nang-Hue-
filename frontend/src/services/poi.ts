import { fetchJson } from '@/lib/api';
import type { BackendPoiItem, PaginatedPoisResponse, Poi } from '@/data/pois';
import type { BudgetTier, EcoPriority } from '@/components/poi/ExploreFilterModal';

export interface GetPoisParams {
  page?: number;
  limit?: number;
  category?: string;
  city?: string;
  sub_category?: string;
  cuisine?: string;
  green_weight?: number;
  budget_weight?: number;
  eco_priority?: EcoPriority;
  budget_tier?: BudgetTier;
  eco_certified_only?: boolean;
  green_transit_only?: boolean;
  local_authentic_only?: boolean;
}

export const ECO_PRIORITY_WEIGHT_MAP: Record<EcoPriority, number> = {
  all: 50,
  basic: 30,
  balanced: 55,
  eco: 75,
  pure: 90,
};

export const BUDGET_SCORE_CAP = 1_000_000;
export const DEFAULT_MISSING_GREEN_SCORE = 0.5;
export const DEFAULT_MISSING_BUDGET_SCORE = 0.5;
export const ECO_CERTIFIED_MIN_SCORE = 75;

export const BUDGET_TIER_SCORE_FALLBACK: Record<string, number> = {
  free: 1.0,
  $: 0.9,
  $$: 0.65,
  $$$: 0.3,
  $$$$: 0.0,
};

export const GREEN_TRANSIT_KEYWORDS = [
  'transit',
  'bus',
  'bike',
  'bicycle',
  'walk',
  'walking',
  'pedestrian',
  'electric',
  'ev',
  'xe buýt',
  'xe đạp',
  'đi bộ',
  'xe điện',
  'giao thông xanh',
];

export interface NormalizedSliderWeights {
  normGreen: number;
  normBudget: number;
  zeroWeightsFallback: boolean;
}

/**
 * Chuẩn hóa cặp trọng số (green, budget) trong khoảng [0, 100] về tổng = 1.0.
 * Khớp 100% với hàm normalize_weights ở backend/app/pois/weights.py.
 */
export function normalizeSliderWeights(
  green: number,
  budget: number
): NormalizedSliderWeights {
  const safeGreen = Math.max(0, Math.min(100, Number(green) || 0));
  const safeBudget = Math.max(0, Math.min(100, Number(budget) || 0));
  const total = safeGreen + safeBudget;

  if (total <= 0) {
    return {
      normGreen: 0.5,
      normBudget: 0.5,
      zeroWeightsFallback: true,
    };
  }

  const normGreen = Math.round((safeGreen / total) * 10000) / 10000;
  const normBudget = Math.round((1.0 - normGreen) * 10000) / 10000;
  return {
    normGreen,
    normBudget,
    zeroWeightsFallback: false,
  };
}

/**
 * Chuẩn hóa điểm xanh của POI về [0.0, 1.0] (hỗ trợ cả thang 0..1 và 0..100).
 * Khớp 100% với compute_green_score_normalized ở Backend.
 */
export function computeGreenScoreNormalized(
  ecoScore: number | null | undefined
): number {
  if (ecoScore === null || ecoScore === undefined || !Number.isFinite(Number(ecoScore))) {
    return DEFAULT_MISSING_GREEN_SCORE;
  }
  const val = Number(ecoScore);
  if (val < 0) return 0;
  const eco100 = val <= 1 ? Math.min(100, val * 100) : Math.min(100, val);
  return Math.round((eco100 / 100) * 1_000_000) / 1_000_000;
}

/**
 * Chuẩn hóa điểm phù hợp ngân sách của POI về [0.0, 1.0].
 * Khớp 100% với compute_budget_score_normalized ở Backend:
 * S_b(p) = max(0, 1 - min(C_p, 1_000_000) / 1_000_000), fallback sang budget_tier nếu thiếu C_p.
 */
export function computeBudgetScoreNormalized(
  estimatedCost: number | null | undefined,
  budgetTier?: string | null
): number {
  if (
    estimatedCost !== null &&
    estimatedCost !== undefined &&
    Number.isFinite(Number(estimatedCost))
  ) {
    const cost = Math.max(0, Number(estimatedCost));
    const score = Math.max(0, 1 - Math.min(cost, BUDGET_SCORE_CAP) / BUDGET_SCORE_CAP);
    return Math.round(score * 1_000_000) / 1_000_000;
  }

  if (budgetTier) {
    const tierKey = budgetTier.trim().toLowerCase();
    if (tierKey in BUDGET_TIER_SCORE_FALLBACK) {
      return BUDGET_TIER_SCORE_FALLBACK[tierKey];
    }
  }

  return DEFAULT_MISSING_BUDGET_SCORE;
}

/**
 * Tính điểm đa mục tiêu thống nhất giữa Backend và Frontend:
 * Score(p) = w_g * S_g(p) + w_b * S_b(p)
 */
export function computePoiWeightedScore(
  poi: Pick<Poi, 'ecoScore' | 'estimatedCost' | 'budget_tier'>,
  greenWeight: number,
  budgetWeight: number
): number {
  const { normGreen, normBudget } = normalizeSliderWeights(greenWeight, budgetWeight);
  const sGreen = computeGreenScoreNormalized(poi.ecoScore);
  const sBudget = computeBudgetScoreNormalized(poi.estimatedCost, poi.budget_tier);
  const score = normGreen * sGreen + normBudget * sBudget;
  return Math.round(score * 1_000_000) / 1_000_000;
}

/**
 * Kiểm tra POI đạt chuẩn Eco-Certified (khớp với is_poi_eco_certified ở Backend).
 */
export function isPoiEcoCertified(
  poi: Pick<Poi, 'ecoScore' | 'eco_features'>
): boolean {
  if (poi.ecoScore !== null && poi.ecoScore !== undefined && poi.ecoScore >= ECO_CERTIFIED_MIN_SCORE) {
    return true;
  }
  if (Array.isArray(poi.eco_features) && poi.eco_features.length > 0) {
    return true;
  }
  return false;
}

/**
 * Kiểm tra POI hỗ trợ phương tiện di chuyển xanh (khớp với is_poi_green_transit ở Backend).
 */
export function isPoiGreenTransit(
  poi: Pick<Poi, 'eco_features' | 'ai_metadata'>
): boolean {
  if (Array.isArray(poi.eco_features)) {
    for (const feature of poi.eco_features) {
      const lower = String(feature).toLowerCase();
      if (GREEN_TRANSIT_KEYWORDS.some((kw) => kw === 'ev' ? /\bev\b/.test(lower) : lower.includes(kw))) {
        return true;
      }
    }
  }

  const meta = poi.ai_metadata;
  if (meta) {
    if (meta.green_transit === true) {
      return true;
    }
    if (
      typeof meta.carbon_footprint_score === 'number' &&
      meta.carbon_footprint_score >= 75
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Gọi Backend API lấy danh sách POI với các query parameters đã lọc & chuẩn hóa
 */
export async function getPois(params: GetPoisParams = {}): Promise<PaginatedPoisResponse> {
  const query = new URLSearchParams();

  if (params.page !== undefined && params.page > 0) {
    query.set('page', String(params.page));
  }
  if (params.limit !== undefined && params.limit > 0) {
    const safeLimit = Math.min(Math.floor(params.limit), 100);
    query.set('limit', String(safeLimit));
  }
  if (params.category && params.category !== 'all') {
    query.set('category', params.category);
  }
  if (params.city && params.city !== 'all') {
    query.set('city', params.city);
  }
  if (params.sub_category) {
    query.set('sub_category', params.sub_category);
  }
  if (params.cuisine) {
    query.set('cuisine', params.cuisine);
  }

  // Tách bạch trọng số xếp hạng (green_weight, budget_weight) khỏi ngưỡng lọc (eco_priority)
  if (params.green_weight !== undefined) {
    query.set('green_weight', String(params.green_weight));
  }
  if (params.budget_weight !== undefined) {
    query.set('budget_weight', String(params.budget_weight));
  }
  if (params.eco_priority && params.eco_priority !== 'all') {
    query.set('eco_priority', params.eco_priority);
  }

  if (params.budget_tier && params.budget_tier !== 'all') {
    query.set('budget_tier', params.budget_tier);
  }

  if (params.eco_certified_only) {
    query.set('eco_certified_only', 'true');
  }

  if (params.green_transit_only) {
    query.set('green_transit_only', 'true');
  }

  if (params.local_authentic_only) {
    query.set('local_authentic_only', 'true');
  }

  const queryString = query.toString();
  const path = queryString ? `/pois?${queryString}` : '/pois';

  return fetchJson<PaginatedPoisResponse>(path);
}

const ALL_POIS_CACHE_TTL_MS = 10 * 60 * 1000;
const PUBLIC_CATALOGUE_STORAGE_KEY = 'greentrip_public_pois_v1';
const MAX_CONCURRENT_POI_PAGES = 2;
const allPoisCache = new Map<string, { expiresAt: number; data: PaginatedPoisResponse }>();
const allPoisInFlight = new Map<string, Promise<PaginatedPoisResponse>>();
let allPoisCacheGeneration = 0;

function readPublicCatalogue(): { expiresAt: number; data: PaginatedPoisResponse } | null {
  try {
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PUBLIC_CATALOGUE_STORAGE_KEY) : null;
    if (!raw) return null;
    const entry = JSON.parse(raw) as { expiresAt: number; data: PaginatedPoisResponse };
    const items = entry?.data?.items;
    if (!Number.isFinite(entry.expiresAt) || entry.expiresAt <= Date.now()
      || entry.expiresAt > Date.now() + ALL_POIS_CACHE_TTL_MS || !Array.isArray(items)
      || entry.data.pagination?.total !== items.length || entry.data.pagination?.has_next !== false
      || items.some((item) => !item || !['string', 'number'].includes(typeof item.id) || !String(item.id).trim())
      || new Set(items.map((item) => String(item.id))).size !== items.length) return null;
    return entry;
  } catch { return null; }
}

function buildAllPoisCacheKey(params: GetPoisParams): string {
  const normalizedEntries = (Object.keys(params) as (keyof GetPoisParams)[])
    .sort()
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .map((key) => `${key}=${String(params[key])}`);
  return normalizedEntries.join('&');
}

export function clearAllPoisCache(): void {
  allPoisCacheGeneration += 1;
  allPoisCache.clear();
  poiProgressSnapshots.clear();
  try { sessionStorage.removeItem("greentrip_poi_preview_v1"); } catch { /* Optional public cache. */ }
  allPoisInFlight.clear();
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(PUBLIC_CATALOGUE_STORAGE_KEY); } catch { /* RAM cache remains available when storage is restricted. */ }
}

/**
 * Lấy toàn bộ danh sách POI (hỗ trợ tự động phân trang nếu backend giới hạn số lượng trên 1 trang).
 * Chỉ cache một snapshot phân trang đầy đủ; dữ liệu thay đổi cần tải lại từ trang đầu.
 */
async function loadAllPois(params: GetPoisParams = {}): Promise<PaginatedPoisResponse> {
  const pageSize =
    params.limit !== undefined && params.limit > 0
      ? Math.min(Math.floor(params.limit), 100)
      : 100;
  const cacheKey = buildAllPoisCacheKey({ ...params, limit: pageSize });
  // Persist only the complete, unfiltered public catalogue, never account or recommendation state.
  if (cacheKey === 'limit=100' && !allPoisCache.has(cacheKey)) {
    const restored = readPublicCatalogue();
    if (restored) allPoisCache.set(cacheKey, restored);
  }

  const cached = allPoisCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return { ...cached.data, items: [...cached.data.items] };
  }

  const existingInFlight = allPoisInFlight.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const generation = allPoisCacheGeneration;
  const requestPromise = (async () => {
    const firstPage = await getPois({ ...params, page: 1, limit: pageSize });
    const totalPages = firstPage?.pagination?.total_pages;
    const total = firstPage?.pagination?.total;
    const validatePage = (page: PaginatedPoisResponse, number: number) => {
      const pagination = page?.pagination;
      if (!Array.isArray(page?.items) || !pagination || !Number.isInteger(total) || total < 0
          || !Number.isInteger(totalPages) || totalPages < (total === 0 ? 0 : 1)
          || pagination.total !== total || pagination.total_pages !== totalPages
          || (pagination.page !== undefined && pagination.page !== number)
          || (pagination.has_next !== undefined && pagination.has_next !== (number < totalPages))
          || (page.items.length === 0 && total > 0)
          || page.items.some((item) => !item || !['string', 'number'].includes(typeof item.id)
            || !String(item.id).trim() || (typeof item.id === 'number' && !Number.isFinite(item.id)))) {
        throw new Error('Danh sách địa điểm thay đổi hoặc phân trang chưa đầy đủ. Vui lòng tải lại.');
      }
    };
    validatePage(firstPage, 1);
    const items = [...firstPage.items];
    if (generation === allPoisCacheGeneration) publishPoiProgress(cacheKey, items);
    if (generation === allPoisCacheGeneration && cacheKey === 'limit=100') {
      try { sessionStorage.setItem('greentrip_poi_preview_v1', JSON.stringify({ at: Date.now(), items: items.slice(0, 100) })); }
      catch { /* Optional public cache. */ }
    }

    if (totalPages > 1) {
      for (let p = 2; p <= totalPages; p += MAX_CONCURRENT_POI_PAGES) {
        const batchPages: number[] = [];
        for (let offset = 0; offset < MAX_CONCURRENT_POI_PAGES && p + offset <= totalPages; offset += 1) {
          batchPages.push(p + offset);
        }
        const batchResults = await Promise.all(
          batchPages.map((pageNum) => getPois({ ...params, page: pageNum, limit: pageSize })),
        );
        for (const [index, page] of batchResults.entries()) {
          validatePage(page, batchPages[index]);
          items.push(...page.items);
          if (generation === allPoisCacheGeneration) publishPoiProgress(cacheKey, items);
        }
      }
    }

    const uniqueItems = [...new Map(items.map((item) => [String(item.id), item])).values()];
    if (uniqueItems.length !== total) {
      throw new Error('Chưa tải đủ danh sách địa điểm. Vui lòng tải lại để cập nhật.');
    }
    const result: PaginatedPoisResponse = {
      items: uniqueItems,
      pagination: {
        page: 1,
        limit: uniqueItems.length,
        total: uniqueItems.length,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    };
    if (generation === allPoisCacheGeneration) {
      const entry = {
        expiresAt: Date.now() + ALL_POIS_CACHE_TTL_MS,
        data: result,
      };
      allPoisCache.set(cacheKey, entry);
      if (cacheKey === 'limit=100') {
        try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(PUBLIC_CATALOGUE_STORAGE_KEY, JSON.stringify(entry)); }
        catch { /* Quota/disabled storage must not block a complete network result. */ }
      }
    }
    return { ...result, items: [...result.items] };
  })();

  allPoisInFlight.set(cacheKey, requestPromise);
  try {
    return await requestPromise;
  } finally {
    if (allPoisInFlight.get(cacheKey) === requestPromise) {
      allPoisInFlight.delete(cacheKey);
    }
  }
}

// Partial results are presentation-only; the canonical cache still requires every page.
const poiProgressListeners = new Map<string, Set<(items: BackendPoiItem[]) => void>>();
const poiProgressSnapshots = new Map<string, BackendPoiItem[]>();
function publishPoiProgress(key: string, items: BackendPoiItem[]) {
  const snapshot = [...items];
  poiProgressSnapshots.set(key, snapshot);
  for (const listener of poiProgressListeners.get(key) || []) listener(snapshot);
}
let cataloguePreviewRequest: Promise<BackendPoiItem[] | null> | null = null;
function loadCataloguePreview(): Promise<BackendPoiItem[] | null> {
  if (!cataloguePreviewRequest) {
    cataloguePreviewRequest = fetch('/catalogue-preview.json', { signal: AbortSignal.timeout(4000) })
      .then(async response => {
        if (!response.ok) return null;
        const preview = await response.json();
        return Array.isArray(preview?.items) && preview.items.length <= 24
          && preview.items.every((item: BackendPoiItem) => item && item.id && item.name) ? preview.items : null;
      }).catch(() => null);
  }
  return cataloguePreviewRequest;
}
export async function getAllPois(
  params: GetPoisParams = {}, onProgress?: (items: BackendPoiItem[]) => void,
): Promise<PaginatedPoisResponse> {
  const limit = params.limit && params.limit > 0 ? Math.min(Math.floor(params.limit), 100) : 100;
  const key = buildAllPoisCacheKey({ ...params, limit });
  const listeners = poiProgressListeners.get(key) || new Set();
  if (onProgress) {
    listeners.add(onProgress);
    poiProgressListeners.set(key, listeners);
    if (key === 'limit=100' && !poiProgressSnapshots.has(key)) {
      try {
        const preview = JSON.parse(sessionStorage.getItem('greentrip_poi_preview_v1') || 'null');
        if (preview && Date.now() - preview.at >= 0 && Date.now() - preview.at < 86_400_000
            && Array.isArray(preview.items) && preview.items.length <= 100
            && preview.items.every((item: BackendPoiItem) => item && item.id && item.name)) {
          poiProgressSnapshots.set(key, preview.items);
        }
      } catch { /* Preview never replaces network validation. */ }
    }
    const snapshot = poiProgressSnapshots.get(key);
    if (snapshot) onProgress([...snapshot]);
    else if (key === 'limit=100' && typeof window !== 'undefined') {
      const generation = allPoisCacheGeneration;
      void loadCataloguePreview().then((items) => {
        if (items && generation === allPoisCacheGeneration && !poiProgressSnapshots.has(key)) {
          publishPoiProgress(key, items);
        }
      });
    }
  }
  try { return await loadAllPois(params); }
  finally { if (onProgress) listeners.delete(onProgress); }
}

export function normalizePoiSearchText(value: unknown): string {
  return typeof value === 'string'
    ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
      .toLowerCase().replace(/\s+/g, ' ').trim()
    : '';
}

function hasSearchWordPrefix(haystack: string, term: string): boolean {
  if (!haystack || !term) return false;
  return haystack.split(/[^a-z0-9]+/).some((token) => token.startsWith(term));
}

export function scorePoiSearchMatch(poi: Partial<Poi>, query: string): number {
  const q = normalizePoiSearchText(query);
  if (!q) return 0;
  const terms = q.split(' ').filter(Boolean);
  if (!terms.length) return 0;

  const nameText = normalizePoiSearchText(poi.name || poi.cleanName);
  const altNameText = normalizePoiSearchText(poi.cleanName);
  const addressText = [poi.address, poi.city].map(normalizePoiSearchText).filter(Boolean).join(' ');
  const menu = poi.ai_metadata?.menu_items;
  const extraParts: unknown[] = [poi.description, poi.cuisine, poi.sub_category];
  if (Array.isArray(menu)) {
    for (const item of menu) extraParts.push(item?.name, item?.description);
  }
  const extraText = extraParts.map(normalizePoiSearchText).filter(Boolean).join(' ');

  if (nameText === q || (altNameText && altNameText === q)) return 100;
  if (nameText.startsWith(q) || (altNameText && altNameText.startsWith(q))) return 90;
  if (nameText.includes(q) || (altNameText && altNameText.includes(q))) return 80;
  if (terms.every((t) => hasSearchWordPrefix(nameText, t))) return 70;
  if (addressText.includes(q)) return 55;
  if (extraText.includes(q)) return 40;
  if (terms.length === 1 && hasSearchWordPrefix(`${addressText} ${extraText}`, terms[0])) return 25;
  return 0;
}

export function matchesPoiSearch(poi: Partial<Poi>, query: string): boolean {
  const q = normalizePoiSearchText(query);
  if (!q) return true;
  return scorePoiSearchMatch(poi, q) > 0;
}

export async function getPoisByIds(ids: string[]): Promise<BackendPoiItem[]> {
  const requestedIds = new Set(ids.map(String));
  if (requestedIds.size === 0) return [];

  const all = await getAllPois({ limit: 100 });
  return all.items.filter((poi) => requestedIds.has(String(poi.id)));
}

// ─────────────────────────────────────────────
// PB10: Neo4j Knowledge Graph Explanation Facts API
// ─────────────────────────────────────────────

export interface ExplanationFact {
  relationship: string;
  target_type: string;
  target_key: string;
  target_name: string | null;
}

export interface ExplanationPoi {
  id: string;
  name: string | null;
  is_local_business: boolean | null;
  local_business_type: string | null;
  source: string | null;
}

export interface PoiExplanationFactsResponse {
  poi: ExplanationPoi;
  facts: ExplanationFact[];
  fact_source?: 'NEO4J' | 'POSTGRESQL_FALLBACK' | 'CSV_FALLBACK' | null;
}

/**
 * Gọi API lấy dữ kiện giải thích POI; fact_source cho biết dữ kiện đến từ Neo4j hay nguồn dự phòng.
 * Nếu cả Neo4j lẫn nguồn dự phòng không truy xuất được, hàm trả về null.
 */
export async function getPoiExplanationFacts(
  poiId: string
): Promise<PoiExplanationFactsResponse | null> {
  try {
    return await fetchJson<PoiExplanationFactsResponse>('/pois/' + encodeURIComponent(poiId) + '/explanation-facts');
  } catch (error) {
    console.warn('[KnowledgeGraph] Could not fetch explanation facts for POI ' + poiId + ':', error);
    return null;
  }
}
