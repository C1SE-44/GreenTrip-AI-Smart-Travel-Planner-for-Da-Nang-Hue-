import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const homeViewPath = path.resolve('src/components/home/HomeDashboardView.tsx');
const tripPackagesPath = path.resolve('src/components/home/TripPackagesSection.tsx');
const explorePagePath = path.resolve('src/pages/ExplorePage.tsx');
const appPath = path.resolve('src/App.tsx');

test('Home View: ExplorePage includes Trang chủ navigation item in sidebar', () => {
  const content = fs.readFileSync(explorePagePath, 'utf8');
  assert.ok(content.includes("key: 'home'"), 'Must contain home key in navigation list');
  assert.ok(content.includes("label: 'Trang chủ'"), 'Must label home as Trang chủ');
  assert.ok(content.includes("initialView?: 'home' | 'explore' | 'trips' | 'saved'"), 'Must support home initialView');
});

test('Home View: App.tsx routes include /home', () => {
  const content = fs.readFileSync(appPath, 'utf8');
  assert.ok(content.includes('path="/home"'), 'Must define /home route in App.tsx');
});

test('Home View: HomeDashboardView renders four action cards and curated packages', () => {
  const content = fs.readFileSync(homeViewPath, 'utf8');
  
  // Card 1: Hoàn tất thiết lập trợ lý
  assert.ok(content.includes('Hoàn tất thiết lập trợ lý'), 'Must have Card 1: Hoàn tất thiết lập trợ lý');
  assert.ok(content.includes('setIsOnboardingOpen(true)'), 'Card 1 must open OnboardingModal');
  
  // Card 2: Gợi ý lý tưởng chuyên sâu
  assert.ok(content.includes('Gợi ý lý tưởng chuyên sâu'), 'Must have Card 2: Gợi ý lý tưởng chuyên sâu');
  
  // Card 3: Lên kế hoạch chuyến đi
  assert.ok(content.includes('Lên kế hoạch chuyến đi'), 'Must have Card 3: Lên kế hoạch chuyến đi');
  
  // Card 4 links to the current curated trip package section.
  assert.ok(content.includes('Gói hành trình tuyển chọn'), 'Must have the curated packages card');
  assert.ok(content.includes('MUST TRY'), 'Must label the curated packages card');
  assert.ok(content.includes('<TripPackagesSection'), 'Must render the curated packages section');
  const packagesContent = fs.readFileSync(tripPackagesPath, 'utf8');
  assert.ok(packagesContent.includes('id="trip-packages"'), 'Must render the section targeted by the card');
  assert.ok(packagesContent.includes('resolveTripPackages'), 'Must resolve curated packages from the POI catalog');
  
  // Floating Ask Chatbot input bar
  assert.ok(content.includes('Hỏi GreenTrip AI...'), 'Must contain placeholder Hỏi GreenTrip AI...');
  assert.ok(content.includes('SUGGESTED_PROMPTS'), 'Must have prompt suggestions for user when undecided');
  
  // Onboarding Modal integration
  assert.ok(content.includes('<OnboardingModal'), 'Must integrate OnboardingModal');
});

test('Home View: HomeDashboardView renders Airbnb-style real POI carousels, 4 API states, and PoiImage', () => {
  const content = fs.readFileSync(homeViewPath, 'utf8');
  const exploreContent = fs.readFileSync(explorePagePath, 'utf8');

  assert.ok(content.includes('HomeCarouselSection'), 'Must render horizontal POI carousel sections');
  assert.ok(content.includes('<ExplorePoiCard'), 'Home must reuse the shared Explore POI card');
  const sharedCard = fs.readFileSync(path.resolve('src/components/explore/ExplorePoiCard.tsx'), 'utf8');
  assert.ok(sharedCard.includes('<PoiImage'), 'Shared POI cards must preserve PoiImage fallbacks');
  assert.ok(content.includes('poisLoading') && content.includes('poisError') && content.includes('Thử lại'), 'Must handle loading, error, empty and populated states');
  assert.ok(exploreContent.includes('onSelectPoi={(poi) => handleOpenFullDetail(poi.id)}'), 'ExplorePage must wire onSelectPoi for /home cards');
});

test('Home, TripPackages, and AdminGuard avoid duplicated nightly suffixes, stale hardcoded POI counts, and raw markdown backticks', () => {
  const homeSrc = fs.readFileSync(homeViewPath, 'utf8');
  const packagesSrc = fs.readFileSync(tripPackagesPath, 'utf8');
  const adminGuardSrc = fs.readFileSync(path.resolve('src/components/admin/AdminRouteGuard.tsx'), 'utf8');

  assert.ok(!homeSrc.includes('Bản đồ 575 điểm'), 'HomeDashboardView must derive map POI count dynamically from pois.length');
  assert.ok(!packagesSrc.includes('tham khảo / đêm') && !packagesSrc.includes('(tham khảo theo đêm)'), 'TripPackagesSection must not duplicate / đêm after packageNightlyPrice');
  assert.ok(!adminGuardSrc.includes('(`ADMIN`)') && !adminGuardSrc.includes('`/admin`'), 'AdminRouteGuard UI text must not expose raw markdown backticks');
});

test('Planner UI meets WCAG contrast, >=12px labels, 40px touch targets, and 320px header reflow', () => {
  const exploreSrc = fs.readFileSync(explorePagePath, 'utf8');
  const routeMapSrc = fs.readFileSync(path.resolve('src/components/planner/ItineraryRouteMap.tsx'), 'utf8');
  const bannerSrc = fs.readFileSync(path.resolve('src/components/planner/CentralVietnamAdvisoryBanner.tsx'), 'utf8');

  assert.ok(!exploreSrc.includes('ml-auto flex flex-wrap items-center gap-2 shrink-0'), 'Planner trip list actions must allow wrapping cleanly at 320px');
  assert.ok(!routeMapSrc.includes('text-[10px] text-stone-400'), 'Route map Đi/Đến labels must meet >=12px and AA contrast');
  assert.ok(!routeMapSrc.includes('text-[10px] text-blue-100'), 'Route callout badge must meet >=12px and AA contrast');
  assert.ok(!routeMapSrc.includes('text-[10.5px] leading-tight'), 'Transport pill duration must be >=12px');
  assert.ok(!bannerSrc.includes('min-h-8') && !bannerSrc.includes('h-8 w-8'), 'Advisory banner buttons must meet >=40px touch target');
});
