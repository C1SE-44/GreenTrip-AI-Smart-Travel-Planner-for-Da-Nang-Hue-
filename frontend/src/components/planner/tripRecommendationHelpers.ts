import type { UserTrip } from '@/pages/ExplorePage';
import type { Poi } from '@/data/pois';
import type {
  RecommendationBudgetTier,
  RecommendationScoreBreakdown,
} from '@/services/recommendations';
import type { ValidatedTripData } from '@/services/tripService';
import {
  type CategoryBudgets,
  normalizeCategoryBudgets,
  resolveSemanticBudgetTier,
} from './tripOverviewConstants';
import { canonicalIsoDate, dateAt } from '@/utils/tripDates';

export type PlannerRecommendationPoi = Poi & {
  recommendationScoreBreakdown?: RecommendationScoreBreakdown | null;
  recommendationEstimatedCost?: number | null;
  recommendationExplanationSnippet?: string | null;
};

export function normalizeRecommendationBudgetTier(value?: string): RecommendationBudgetTier | undefined {
  if (value === 'any' || value === 'budget' || value === 'standard' || value === 'upgrade' || value === 'luxury') {
    return value;
  }
  return undefined;
}

export function categoryBudgetToRecommendationTier(value: string): ValidatedTripData['budget_tier'] | undefined {
  if (value === '$') return 'budget';
  if (value === '$$') return 'standard';
  if (value === '$$$') return 'luxury';
  return undefined;
}

export function hasUserEnteredBudget(value?: number | null): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function withUpdatedRecommendationData(trip: UserTrip, categoryBudgets?: CategoryBudgets): UserTrip {
  const previous = trip.recommendationTripData;
  const parsedCategories = normalizeCategoryBudgets(categoryBudgets ?? trip.categoryBudgets, trip.budgetTier);
  if (!previous) {
    return categoryBudgets ? { ...trip, categoryBudgets: parsedCategories } : trip;
  }

  const days = Math.max(1, trip.daysCount || previous.days);
  const people = Math.max(1, trip.peopleCount || previous.num_people);
  const tier = previous.budget_tier;
  const totalBudget = hasUserEnteredBudget(trip.totalBudget) ? trip.totalBudget : null;
  const semanticTier = resolveSemanticBudgetTier(parsedCategories, trip.budgetTier);
  const categoryTier = (semanticTier === 'budget' || semanticTier === 'standard' || semanticTier === 'luxury')
    ? semanticTier
    : categoryBudgetToRecommendationTier(
        parsedCategories.activities !== 'any' ? parsedCategories.activities : parsedCategories.dining,
      );
  const startDate = canonicalIsoDate(trip.startDate);
  const minBudget = 200_000 * days * people;
  const budgetData = totalBudget === null ? {} : {
    total_budget: totalBudget,
    daily_budget_per_person: totalBudget / (days * people),
    min_recommended_budget: minBudget,
    is_budget_sufficient: totalBudget >= minBudget,
    budget_warning: totalBudget >= minBudget ? null : `Ngân sách thấp hơn mức tham khảo ${minBudget.toLocaleString('vi-VN')} VNĐ.`,
  };

  return {
    ...trip,
    ...(categoryBudgets ? { categoryBudgets: parsedCategories } : {}),
    totalBudget: trip.totalBudget === null ? null : (totalBudget ?? undefined),
    recommendationTripData: {
      ...previous,
      destination: trip.destination,
      days,
      num_people: people,
      budget_tier: categoryTier ?? tier,
      preferences: trip.preferences ?? [],
      start_date: startDate,
      end_date: startDate ? dateAt(startDate, days - 1) : null,
      ...budgetData,
    },
  };
}

export function poiMatchesDestination(poi: Poi, destination: string): boolean {
  const includesDaNang = /đà\s*nẵng|da\s*nang/i.test(destination);
  const includesHue = /huế|hue/i.test(destination);
  const inDaNang = /đà\s*nẵng|da\s*nang/i.test(poi.city);
  const inHue = /huế|hue/i.test(poi.city);
  return (!includesDaNang && !includesHue) || (includesDaNang && inDaNang) || (includesHue && inHue);
}
