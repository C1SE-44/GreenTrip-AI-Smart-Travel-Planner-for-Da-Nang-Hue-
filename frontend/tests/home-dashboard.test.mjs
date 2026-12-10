import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import vm from 'node:vm';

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

test('Home prioritizes curated packages, compact experience choices and the composer without duplicate shortcut tiles', () => {
  const content = fs.readFileSync(homeViewPath, 'utf8');
  assert.ok(!content.includes('Bắt đầu nhanh với GreenTrip AI'));
  assert.ok(!content.includes('EXPERIENCE_GROUP_GRADIENTS'));
  assert.ok(content.includes('Chọn nhóm trải nghiệm') && content.includes('matchesExperienceGroup'));
  assert.ok(content.includes('<TripPackagesSection'));
  const packagesContent = fs.readFileSync(tripPackagesPath, 'utf8');
  assert.ok(packagesContent.includes('id="trip-packages"') && packagesContent.includes('resolveTripPackages'));
  assert.ok(content.includes('Hỏi GreenTrip AI...') && content.includes('SUGGESTED_PROMPTS'));
  assert.ok(content.includes('<OnboardingModal') && content.includes('setIsOnboardingOpen(true)'));
  const app = fs.readFileSync(appPath, 'utf8');
  assert.ok(app.includes('<Route path="/trips" element={<ExplorePage initialView="trips" />} />'));
  const trips = fs.readFileSync(explorePagePath, 'utf8');
  assert.ok(!trips.includes('tripsSubTab') && !trips.includes('Gợi ý trải nghiệm xanh cho chuyến đi của bạn'));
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


test('Opening a trip enters the full Planner and preserves the selected trip and requested mode', () => {
  const source = fs.readFileSync(explorePagePath, 'utf8');
  const ast = ts.createSourceFile(explorePagePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let statement;
  const find = (node) => {
    if (ts.isVariableStatement(node) && node.declarationList.declarations.some((item) => item.name.getText(ast) === 'openTripWorkspace')) statement = node;
    ts.forEachChild(node, find);
  };
  find(ast);
  assert.ok(statement, 'A single entry point owns trip selection and navigation');
  const state = {};
  const context = { exports: {}, buildPlannerHref: navigation.buildPlannerHref,
    setActiveOverviewTrip: (trip) => { state.active = trip; },
    setSelectedTripForDetails: (trip) => { state.selected = trip; },
    setActiveTripSubTab: (mode) => { state.mode = mode; },
    navigate: (url) => { state.url = url; },
  };
  vm.runInNewContext(ts.transpileModule('export ' + statement.getText(ast), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  const trip = { id: 'owned-trip', title: 'Huế 3 ngày' };
  context.exports.openTripWorkspace(trip);
  assert.equal(state.active, trip);
  assert.equal(state.selected, trip);
  assert.equal(state.mode, 'itinerary');
  assert.equal(state.url, '/planner?trip=owned-trip&tab=itinerary');
  context.exports.openTripWorkspace(trip, 'ideas');
  assert.equal(state.active, trip);
  assert.equal(state.selected, null);
  assert.equal(state.mode, 'ideas');
  assert.equal(state.url, '/planner?trip=owned-trip&tab=ideas');
});


const navigation = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/components/explore/exploreNavigation.ts','utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText, {exports:navigation,URLSearchParams});

test('Home search transfers Unicode city and query, including empty search, through a reloadable Explore URL', () => {
  const href=navigation.buildExploreHref('quan-an',undefined,{city:'Huế',query:'  bún bò & cafe  '});
  const url=new URL(href,'http://localhost');
  assert.equal(url.pathname,'/explore');
  assert.equal(url.searchParams.get('tab'),'quan-an');
  assert.deepEqual(JSON.parse(JSON.stringify(navigation.readExploreSearch(url.search))),{city:'Huế',query:'bún bò & cafe'});
  assert.deepEqual(JSON.parse(JSON.stringify(navigation.readExploreSearch(navigation.buildExploreHref('for-you',undefined,{city:'all',query:''}).split('?')[1]))),{city:'all',query:''});
  assert.equal(navigation.buildExploreHref(),'/explore');
  assert.equal(new URL(navigation.buildExploreHref('for-you','heritage'), 'http://localhost').searchParams.get('exp'),'heritage');
  assert.deepEqual(JSON.parse(JSON.stringify(navigation.readExploreSearch('?city=unknown'))),{});
});

test('Planner URL survives absent navigation state and restores only trips available to the current owner', () => {
  const href=navigation.buildPlannerHref('owned & trip','calendar');
  assert.deepEqual(JSON.parse(JSON.stringify(navigation.readPlannerLocation(href.split('?')[1]))),{tripId:'owned & trip',tab:'calendar'});
  assert.equal(navigation.readPlannerLocation('?tab=calendar'),null);
  assert.equal(navigation.readPlannerLocation('?trip=owned&tab=invalid').tab,'itinerary');
  const code=fs.readFileSync(explorePagePath,'utf8');
  const ast=ts.createSourceFile(explorePagePath,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let callback;
  const visit=(node)=>{
    if(ts.isCallExpression(node) && node.expression.getText(ast)==='useEffect' && node.arguments[0]?.getText(ast).includes('handledPlannerLocationRef.current === key')) callback=node.arguments[0];
    ts.forEachChild(node,visit);
  };
  visit(ast); assert.ok(callback);
  const selections=[];
  const context={exports:{},readPlannerLocation:navigation.readPlannerLocation,
    location:{pathname:'/planner',search:'?trip=owned&tab=calendar',key:'location-1'},
    userTrips:[],handledPlannerLocationRef:{current:null},
    setActiveOverviewTrip:trip=>selections.push(trip.id),setSelectedTripForDetails:()=>{},setActiveTripSubTab:()=>{},setViewMode:()=>{}};
  vm.runInNewContext(ts.transpileModule('export const restore = '+callback.getText(ast),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
  context.exports.restore(); assert.deepEqual(selections,[]);
  context.userTrips=[{id:'other-owner-trip'}];context.exports.restore();assert.deepEqual(selections,[]);
  context.userTrips=[{id:'owned'}];context.exports.restore();assert.deepEqual(selections,['owned']);
  context.exports.restore();assert.deepEqual(selections,['owned'],'Metadata rerenders must not reset the active mode');
});

test('Scheduled POIs disappear from both suggestion sections without hiding selected unscheduled ideas',()=>{
  const code=fs.readFileSync('src/components/planner/TripItineraryView.tsx','utf8');
  const ast=ts.createSourceFile('TripItineraryView.tsx',code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let relatedDeclaration, visibility;
  const visit=node=>{
    if(ts.isVariableStatement(node)&&node.declarationList.declarations.some(item=>item.name.getText(ast)==='unscheduledForYouPois'))relatedDeclaration=node.getText(ast);
    if(ts.isCallExpression(node)&&node.expression.getText(ast)==='recommendationCards.map'){
      let body=node.arguments[0].body;
      while(ts.isParenthesizedExpression(body)) body=body.expression;
      if(ts.isBinaryExpression(body)) visibility=body.left.getText(ast);
    }
    ts.forEachChild(node,visit);
  };
  visit(ast);assert.ok(relatedDeclaration);assert.ok(visibility);
  const recommendations=[{id:'scheduled'},{id:'selected-idea'},{id:'new'}];
  const related=[{poi:{id:'scheduled'},reason:'nearby'},{poi:{id:'related'},reason:'culture'}];
  const context={exports:{},useMemo:factory=>factory(),forYouPois:related,scheduledPoiIds:new Set(['scheduled']),matchesTripCityScope:()=>true};
  const executable='export '+relatedDeclaration+';export const visible = (poi) => '+visibility;
  vm.runInNewContext(ts.transpileModule(executable,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
  assert.deepEqual(recommendations.filter(context.exports.visible).map(poi=>poi.id),['selected-idea','new']);
  assert.deepEqual(Array.from(context.exports.unscheduledForYouPois,item=>item.poi.id),['related']);
  assert.equal(recommendations.length,3);assert.equal(related.length,2);
});
test('Explore filter preview shares applied city, query, budget and rating semantics', () => {
  const source = fs.readFileSync(explorePagePath, 'utf8');
  const ast = ts.createSourceFile(explorePagePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let selector;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'selectExplorePois') selector = node.initializer.arguments[0].getText(ast);
    ts.forEachChild(node, visit);
  };
  visit(ast); assert.ok(selector);
  const pois = [
    { id: 'match', name: 'Cafe Huế', city: 'Huế', category: 'quan-an', budget_tier: '$', rating: 4.8 },
    { id: 'other-city', name: 'Cafe Đà Nẵng', city: 'Đà Nẵng', category: 'quan-an', budget_tier: '$', rating: 4.9 },
    { id: 'expensive', name: 'Cafe sang', city: 'Huế', category: 'quan-an', budget_tier: '$$', rating: 4.9 },
    { id: 'low-rating', name: 'Cafe nhỏ', city: 'Huế', category: 'quan-an', budget_tier: '$', rating: 3.5 },
    { id: 'other-search', name: 'Chùa', city: 'Huế', category: 'chua', budget_tier: '$', rating: 5 },
  ];
  const context = { exports: {}, allPois: pois, cityFilter: 'Huế', search: 'Cafe', categoryFilter: 'all', activeTab: 'for-you', mapAreaBounds: null, selectedExperienceGroup: null, savedIds: new Set(), matchesPoiSearch: (poi,q) => poi.name.includes(q), rankPoisForYou: list => list };
  vm.runInNewContext(ts.transpileModule('export const select = '+selector, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  const filters = { budget: '$', ecoPriority: 'all', minRating: 4.5, categories: [], cuisines: [], subCategories: [], features: [], timeOfDay: [], radiusKm: null };
  const preview = context.exports.select(filters);
  const applied = context.exports.select({ ...filters });
  assert.deepEqual(Array.from(preview, poi => poi.id), ['match']);
  assert.deepEqual(Array.from(applied, poi => poi.id), ['match']);
  assert.equal(pois.length, 5);
});
