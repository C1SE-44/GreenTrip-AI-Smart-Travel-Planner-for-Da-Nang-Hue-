import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractTripIntentFromPrompt } from '../src/utils/vietnamesePromptExtractor.ts';

test('prompt extractor only marks explicitly mentioned fields', () => {
  const cityOnly = extractTripIntentFromPrompt('Tôi muốn đi Đà Nẵng');
  assert.equal(cityOnly.hasExplicitDestination, true);
  assert.equal(cityOnly.routeDisplay, 'Đà Nẵng');
  assert.equal(cityOnly.hasExplicitWhen, false);
  assert.equal(cityOnly.hasExplicitGuests, false);
  assert.equal(cityOnly.hasExplicitBudget, false);
  assert.equal(cityOnly.summaryPill, 'Đà Nẵng');

  const noDestination = extractTripIntentFromPrompt('thích đi biển thư giãn');
  assert.equal(noDestination.hasExplicitDestination, false);
  assert.equal(noDestination.hasExplicitWhen, false);
  assert.equal(noDestination.hasExplicitGuests, false);
  assert.equal(noDestination.hasExplicitBudget, false);
  assert.equal(noDestination.summaryPill, '');

  const fullPrompt = extractTripIntentFromPrompt('3 ngày ở Đà Nẵng với 2 người lớn ngân sách 5 triệu');
  assert.equal(fullPrompt.hasExplicitDestination, true);
  assert.equal(fullPrompt.hasExplicitWhen, true);
  assert.equal(fullPrompt.days, 3);
  assert.equal(fullPrompt.hasExplicitGuests, true);
  assert.equal(fullPrompt.guests.adults, 2);
  assert.equal(fullPrompt.hasExplicitBudget, true);
  assert.equal(fullPrompt.budgetAmountVnd, 5_000_000);
});

test('TripHeader, ExplorePage, and IdeationChatView avoid raw budget codes and forced defaults', () => {
  const exploreUtilsSrc = fs.readFileSync(new URL('../src/components/explore/exploreUtils.ts', import.meta.url), 'utf8');
  const tripHeaderSrc = fs.readFileSync(new URL('../src/components/planner/TripHeader.tsx', import.meta.url), 'utf8');
  const explorePageSrc = fs.readFileSync(new URL('../src/pages/ExplorePage.tsx', import.meta.url), 'utf8');
  const ideationSrc = fs.readFileSync(new URL('../src/components/planner/IdeationChatView.tsx', import.meta.url), 'utf8');

  assert.ok(exploreUtilsSrc.includes('export function formatTripBudgetLabel'));
  assert.ok(!tripHeaderSrc.includes('{trip.budgetTier}'), 'Compact header must not render a raw budget code');
  assert.ok(explorePageSrc.includes('formatTripBudgetLabel('));
  assert.ok(ideationSrc.includes('liveIntent?.hasExplicitWhen'));
  assert.ok(ideationSrc.includes('liveIntent?.hasExplicitGuests'));
  assert.ok(ideationSrc.includes('liveIntent?.hasExplicitBudget'));
});

test('TripParametersForm and BuildTripFromCollectionModal avoid forced defaults and raw English labels', () => {
  const paramsFormSrc = fs.readFileSync(new URL('../src/components/planner/TripParametersForm.tsx', import.meta.url), 'utf8');
  const buildModalSrc = fs.readFileSync(new URL('../src/components/saved/BuildTripFromCollectionModal.tsx', import.meta.url), 'utf8');

  assert.ok(paramsFormSrc.includes("useState<string>('')"));
  assert.ok(paramsFormSrc.includes('useState<string[]>([])'));
  assert.ok(!paramsFormSrc.includes('(Dynamic Cost Allocation)'));
  assert.ok(!paramsFormSrc.includes('title="Confirm & Check Trip Parameters"'));

  assert.ok(buildModalSrc.includes("const [startDate, setStartDate] = useState<string>('');"));
  assert.ok(buildModalSrc.includes('const [peopleCount, setPeopleCount] = useState<number | null>(null);'));
  assert.ok(buildModalSrc.includes('hasExplicitWhen: Boolean(startDate)'));
  assert.ok(buildModalSrc.includes('hasExplicitWho: peopleCount !== null'));
});
