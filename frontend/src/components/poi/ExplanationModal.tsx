import { useState, useEffect, useRef, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle } from 'lucide-react';
import { AppModalShell, AppPillButton } from '@/components/ui';
import type { RecommendationScoreBreakdown } from '@/services/recommendations';
import { generateExplanationParagraph } from '@/utils/explanationGenerator';
import {
  getPoiExplanationFacts,
  type ExplanationFact,
  type GreenScorePillar,
  type PoiExplanationResponse,
} from '@/services/poiExplanation';

export interface ExplanationModalProps {
  poiId: string;
  poiName: string;
  explanationSnippet?: string;
  scoreBreakdown?: RecommendationScoreBreakdown;
  selectedInterests?: string[];
  tripDestination?: string;
  estimatedCost?: number | null;
  isOpen: boolean;
  onClose: () => void;
}

function normalizeForMatch(value: string): string {
  return value.toLocaleLowerCase('vi-VN')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[_\-–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const INTEREST_ALIASES: Record<string, string[]> = {
  beach: ['beach', 'sea', 'seaside', 'coast', 'biển'],
  nature: ['nature', 'thiên nhiên'],
  culture: ['culture', 'history', 'heritage', 'văn hóa', 'lịch sử', 'văn hóa lịch sử'],
  food: ['food', 'cuisine', 'ẩm thực'],
  coffee: ['coffee', 'cafe', 'cà phê'],
  checkin: ['checkin', 'check in', 'photography', 'chụp ảnh'],
  adventure: ['adventure', 'phiêu lưu'],
  relaxation: ['relaxation', 'relax', 'nghỉ dưỡng'],
  spiritual: ['spiritual', 'tâm linh'],
  local: ['local', 'trải nghiệm địa phương'],
};

const INTEREST_LABELS: Record<string, string> = {
  beach: 'Biển',
  nature: 'Thiên nhiên',
  culture: 'Văn hóa – Lịch sử',
  food: 'Ẩm thực',
  coffee: 'Cà phê',
  checkin: 'Check-in',
  adventure: 'Phiêu lưu',
  relaxation: 'Nghỉ dưỡng',
  spiritual: 'Tâm linh',
  local: 'Trải nghiệm địa phương',
};

// Keys mirror the category/activity taxonomy written by the Graph Builder.
const INTEREST_FACT_KEYS: Record<string, { activities: string[]; categories: string[] }> = {
  beach: { activities: ['water_recreation'], categories: [] },
  nature: { activities: ['nature_exploration'], categories: ['nature_landscape'] },
  culture: { activities: ['cultural_sightseeing'], categories: ['historical_culture'] },
  food: { activities: ['food_experience'], categories: ['food_dining'] },
  coffee: { activities: ['cafe_experience'], categories: ['cafe_refreshment'] },
  checkin: { activities: ['photography'], categories: [] },
  adventure: { activities: [], categories: [] },
  relaxation: { activities: ['wellness_relaxation'], categories: [] },
  spiritual: { activities: ['spiritual_visit'], categories: ['spiritual_religion'] },
  local: { activities: ['local_experience'], categories: [] },
};

const FACT_TARGET_LABELS: Record<string, string> = {
  water_recreation: 'Vui chơi dưới nước',
  nature_exploration: 'Khám phá thiên nhiên',
  cultural_sightseeing: 'Tham quan văn hóa, lịch sử',
  food_experience: 'Trải nghiệm ẩm thực',
  cafe_experience: 'Thưởng thức cà phê',
  photography: 'Chụp ảnh',
  wellness_relaxation: 'Chăm sóc sức khỏe và thư giãn',
  spiritual_visit: 'Trải nghiệm tâm linh',
  local_experience: 'Trải nghiệm địa phương',
  nightlife_entertainment: 'Giải trí buổi tối',
  nature_landscape: 'Cảnh quan và thiên nhiên',
  historical_culture: 'Văn hóa và lịch sử',
  food_dining: 'Ẩm thực',
  cafe_refreshment: 'Cà phê và giải khát',
  spiritual_religion: 'Tâm linh và tôn giáo',
};

const CATEGORY_TARGET_LABELS: Record<string, string> = {
  food_dining: 'Ẩm thực và quán ăn',
  cafe_refreshment: 'Quán cà phê và giải khát',
  historical_culture: 'Di tích lịch sử và văn hóa',
  nature_landscape: 'Cảnh quan và thiên nhiên',
  lodging_stay: 'Lưu trú và nghỉ dưỡng',
  spiritual_religion: 'Tâm linh và tôn giáo',
};

const LOCATION_TARGET_LABELS: Record<string, string> = {
  DANANG: 'Đà Nẵng',
  HUE: 'Huế',
};

const LOCAL_BUSINESS_TYPE_LABELS: Record<string, string> = {
  restaurant: 'Ẩm thực địa phương',
  cafe: 'Quán cà phê',
  sightseeing: 'Điểm tham quan',
  homestay: 'Homestay bản địa',
  heritage: 'Di sản & văn hóa',
  attraction: 'Điểm tham quan nổi bật',
  local_hotel: 'Khách sạn địa phương',
  resort: 'Khu nghỉ dưỡng',
  spiritual: 'Điểm tâm linh',
  boutique_villa: 'Biệt thự nghỉ dưỡng',
  eco_lodge: 'Eco-lodge xanh',
  spiritual_sanctuary: 'Không gian tâm linh',
  craft_workshop: 'Làng nghề & xưởng thủ công',
  museum: 'Bảo tàng',
  traditional_market: 'Chợ truyền thống',
  cultural_venue: 'Không gian văn hóa',
  art_gallery: 'Không gian nghệ thuật',
  organic_farm: 'Nông trại hữu cơ',
  eco_camping: 'Cắm trại sinh thái',
  wellness_center: 'Chăm sóc sức khỏe',
  community_tourism: 'Du lịch cộng đồng',
};

/** Maps internal taxonomy keys like `craft_workshop` to user-facing Vietnamese labels. */
export function formatLocalBusinessTypeLabel(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  const mapped = LOCAL_BUSINESS_TYPE_LABELS[raw.toLowerCase()];
  if (mapped) return mapped;
  return /^[a-z0-9_]+$/.test(raw) && raw.includes('_') ? null : raw;
}

function canonicalInterest(value: string): string | null {
  const normalized = normalizeForMatch(value);
  return Object.entries(INTEREST_ALIASES).find(([, aliases]) =>
    aliases.some((alias) => normalizeForMatch(alias) === normalized),
  )?.[0] ?? null;
}

function personalizedInterests(
  scoreBreakdown: RecommendationScoreBreakdown | undefined,
  selectedInterests: string[] | undefined,
): string[] {
  if (!scoreBreakdown || !selectedInterests?.length) return [];
  const preferenceFactor = scoreBreakdown.factors.find((factor) => factor.key === 'preference_similarity');
  if (!preferenceFactor || preferenceFactor.contribution_points <= 0) return [];

  const selected = new Set(selectedInterests.map(canonicalInterest).filter((interest): interest is string => Boolean(interest)));
  return [...new Set((scoreBreakdown.matched_interests ?? [])
    .map(canonicalInterest)
    .filter((interest): interest is string => interest !== null && selected.has(interest)))];
}

function factSupportsInterest(interest: string, fact: ExplanationFact): boolean {
  const evidence = INTEREST_FACT_KEYS[interest];
  if (!evidence) return false;
  if (fact.relationship === 'OFFERS_ACTIVITY' && fact.target_type === 'Activity') {
    return evidence.activities.includes(fact.target_key);
  }
  if (fact.relationship === 'IN_CATEGORY' && fact.target_type === 'Category') {
    return evidence.categories.includes(fact.target_key);
  }
  return false;
}

function factTargetLabel(fact: ExplanationFact): string {
  const key = fact.target_key.trim();
  if (fact.target_type === 'Activity' && FACT_TARGET_LABELS[key]) {
    return FACT_TARGET_LABELS[key];
  }
  if (fact.target_type === 'Category' && CATEGORY_TARGET_LABELS[key]) {
    return CATEGORY_TARGET_LABELS[key];
  }
  if (fact.target_type === 'Location' && LOCATION_TARGET_LABELS[key.toUpperCase()]) {
    return LOCATION_TARGET_LABELS[key.toUpperCase()];
  }
  return FACT_TARGET_LABELS[fact.target_key] ?? fact.target_name ?? fact.target_key;
}

type FetchState = 'idle' | 'loading' | 'success' | 'error' | 'empty';

export default function ExplanationModal({
  poiId,
  poiName,
  scoreBreakdown,
  selectedInterests,
  isOpen,
  onClose,
}: ExplanationModalProps) {
  const [fetchState, setFetchState] = useState<FetchState>('idle');
  const [facts, setFacts] = useState<ExplanationFact[]>([]);
  const [kgPoi, setKgPoi] = useState<PoiExplanationResponse['poi'] | null>(null);
  const [, setFactSource] = useState<PoiExplanationResponse['fact_source']>(null);
  const [, setPillars] = useState<GreenScorePillar[]>([]);
  const [, setSourceTag] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const [loadedPoiId, setLoadedPoiId] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const headingId = useId();

  const fetchFacts = useCallback(async (targetPoiId: string) => {
    // Abort any previous in-flight request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setFetchState('loading');
    setLoadedPoiId(targetPoiId);
    setFacts([]);
    setKgPoi(null);
    setFactSource(null);
    setPillars([]);
    setSourceTag(null);
    setErrorMsg('');

    try {
      const data = await getPoiExplanationFacts(targetPoiId, controller.signal);

      // Guard against stale response
      if (controller.signal.aborted || abortRef.current !== controller) return;

      if (data.poi.id !== targetPoiId) {
        throw new Error('Dữ liệu giải thích không khớp địa điểm đang chọn. Vui lòng thử lại.');
      }

      setKgPoi(data.poi);
      setFactSource(data.fact_source ?? null);
      if (data.facts.length === 0) {
        setFetchState('empty');
      } else {
        setFacts(data.facts);
        setKgPoi(data.poi);
        setPillars(Array.isArray(data.green_score_breakdown) ? data.green_score_breakdown : []);
        setSourceTag(data.explanation_source ?? null);
        setFetchState('success');
      }
    } catch (err: unknown) {
      if (controller.signal.aborted || abortRef.current !== controller) return;

      const status = typeof err === 'object' && err !== null && 'status' in err
        && typeof err.status === 'number'
        ? err.status
        : undefined;
      if (status === 404) {
        setFetchState('empty');
        setErrorMsg('Không tìm thấy địa điểm đang hoạt động.');
      } else if (status === 503) {
        setFetchState('error');
        setErrorMsg('Thông tin giải thích tạm thời chưa khả dụng. Vui lòng thử lại sau.');
      } else {
        setFetchState('error');
        setErrorMsg(status
          ? 'Không thể tải thông tin giải thích. Vui lòng thử lại.'
          : err instanceof Error
            ? err.message
            : 'Đã xảy ra lỗi khi tải thông tin giải thích.');
      }
    }
  }, []);

  useEffect(() => {
    if (isOpen && poiId) {
      void fetchFacts(poiId);
    }

    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen, poiId, fetchFacts]);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    wrapperRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Never render facts from the previous POI while the next effect starts.
  const visibleState = loadedPoiId === poiId ? fetchState : 'loading';
  const supportedPersonalizedInterests = personalizedInterests(scoreBreakdown, selectedInterests)
    .flatMap((interest) => {
      const supportedFact = facts.find((fact) => factSupportsInterest(interest, fact));
      return supportedFact ? [{ interest, fact: supportedFact }] : [];
    });
  const explanationParagraph = generateExplanationParagraph({
    poiName: kgPoi?.name ?? poiName,
    facts: facts.map((fact) => ({
      relationship: fact.relationship,
      targetLabel: factTargetLabel(fact),
    })),
    personalizationEvidence: supportedPersonalizedInterests.map(({ interest, fact }) => ({
      interestLabel: INTEREST_LABELS[interest],
      targetLabel: factTargetLabel(fact),
      targetType: fact.target_type === 'Activity' ? 'Activity' : 'Category',
    })),
  });

  return createPortal(
    <div
      ref={wrapperRef}
      tabIndex={-1}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') {
          event.stopPropagation();
        }
      }}
      className="outline-none"
    >
      <AppModalShell
        title="Vì sao nơi này?"
        titleId={headingId}
        subtitle={poiName}
        closeLabel="Đóng"
        onClose={onClose}
        maxWidthClass="max-w-lg"
        zIndexClass="z-[9999]"
        bodyClassName="space-y-4 sm:space-y-5 auto-hide-scrollbar"
      >
        {visibleState === 'success' && explanationParagraph && (
          <section aria-label="Giải thích địa điểm" className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className="text-sm leading-relaxed text-neutral-800">{explanationParagraph}</p>
          </section>
        )}

        {(visibleState === 'loading' || visibleState === 'idle' || visibleState === 'empty' || visibleState === 'error' || (visibleState === 'success' && !explanationParagraph)) && (
          <section aria-label="Trạng thái giải thích" aria-live="polite" aria-busy={visibleState === 'loading'}>
            {(visibleState === 'loading' || visibleState === 'idle') && (
              <div className="space-y-2.5" aria-label="Đang tải thông tin giải thích">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-xl bg-neutral-50 px-4 py-3 animate-pulse">
                    <div className="h-5 w-5 rounded bg-neutral-200" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-20 rounded bg-neutral-200" />
                      <div className="h-3 w-36 rounded bg-neutral-200" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(visibleState === 'empty' || (visibleState === 'success' && !explanationParagraph)) && (
              <div className="flex flex-col items-center rounded-xl border border-dashed border-neutral-200 py-6 text-center">
                <AlertCircle className="mb-2 w-6 h-6 text-neutral-300" aria-hidden="true" />
                <p className="text-[13px] font-medium text-neutral-600">
                  {errorMsg || 'Chưa có thông tin giải thích cho địa điểm này.'}
                </p>
                <AppPillButton variant="secondary" size="sm" onClick={() => fetchFacts(poiId)} className="mt-3">
                  Thử lại
                </AppPillButton>
              </div>
            )}

            {visibleState === 'error' && (
              <div className="flex flex-col items-center rounded-xl border border-red-200 bg-red-50 py-6 text-center">
                <AlertCircle className="mb-2 w-6 h-6 text-red-500" aria-hidden="true" />
                <p role="alert" className="text-[13px] font-medium text-red-700">{errorMsg}</p>
                <AppPillButton variant="secondary" size="sm" onClick={() => fetchFacts(poiId)} className="mt-3">
                  Thử lại
                </AppPillButton>
              </div>
            )}
          </section>
        )}
      </AppModalShell>
    </div>,
    document.body,
  );
}
