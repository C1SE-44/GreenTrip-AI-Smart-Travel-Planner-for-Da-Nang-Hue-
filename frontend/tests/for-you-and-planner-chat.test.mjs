import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import vm from 'node:vm';

const explorePagePath = path.resolve('src/pages/ExplorePage.tsx');
const plannerViewPath = path.resolve('src/components/planner/TripOverviewView.tsx');
const poiCardPath = path.resolve('src/components/poi/PoiCard.tsx');

test('Planner standalone Copilot dialog provides a touch-accessible close action in Unified Planner', () => {
  const source = fs.readFileSync(explorePagePath, 'utf8');
  const ast = ts.createSourceFile(explorePagePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const dialogs = [];
  const visit = (node) => {
    if (ts.isJsxElement(node) && node.openingElement.attributes.properties.some((attribute) =>
      ts.isJsxAttribute(attribute) && attribute.name.getText(ast) === 'aria-label'
      && attribute.initializer?.text === 'Hỏi GreenTrip AI')) dialogs.push(node.getText(ast));
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.equal(dialogs.length, 1, 'Cover the unified Planner standalone entry point');
  for (const jsx of dialogs) {
    const toggles = [];
    const context = {
      exports: {}, Suspense: createRequire(import.meta.url)('react').Suspense, require: createRequire(import.meta.url), plannerTrip: { id: 'test-trip' },
      allPois: [], currentUser: null, tripCopilotPlan: {},
      TripOverviewView: () => null, WorkspaceLoadingState: () => null, setIsTripCopilotOpen: (value) => toggles.push(value),
    };
    vm.runInNewContext(ts.transpileModule(`export const dialog = (${jsx});`, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, context);
    const tree = context.exports.dialog;
    const markup = renderToStaticMarkup(tree);
    assert.match(markup, /aria-label="Đóng Trợ lý AI"/);
    let close;
    const findClose = (element) => {
      if (!element || typeof element !== 'object') return;
      if (element.props?.['aria-label'] === 'Đóng Trợ lý AI') close = element;
      const children = element.props?.children;
      (Array.isArray(children) ? children : [children]).forEach(findClose);
    };
    findClose(tree);
    assert.ok(close, 'A real button is required; Escape/backdrop alone cannot close a full-width touch drawer');
    assert.equal(close.type, 'button');
    close.props.onClick();
    assert.deepEqual(toggles, [false]);
  }
});

test('Explore Page: TABS replaces "Tất cả" with "Dành cho bạn" and 4 categories', () => {
  const content = fs.readFileSync(explorePagePath, 'utf8');
  assert.ok(!content.includes("{ id: 'all', label: 'Tất cả' }"), 'Must NOT have "Tất cả" tab');
  assert.ok(content.includes("{ id: 'for-you', label: 'Dành cho bạn' }"), 'Must have "Dành cho bạn" as initial tab');
  assert.ok(content.includes("{ id: 'quan-an', label: 'Ẩm thực & Cafe' }"), 'Must have Ẩm thực category');
  assert.ok(content.includes("{ id: 'di-tich', label: 'Di tích & Lịch sử' }"), 'Must have Di tích category');
  assert.ok(content.includes("{ id: 'canh-quan', label: 'Cảnh quan & Thiên nhiên' }"), 'Must have Cảnh quan category');
  assert.ok(content.includes("{ id: 'chua', label: 'Chùa & Tâm linh' }"), 'Must have Chùa category');
});

test('Explore Page: filteredPois applies hidden recommendation ranking factoring in user favorites', () => {
  const content = fs.readFileSync(explorePagePath, 'utf8');
  const helperContent = fs.readFileSync(path.resolve('src/components/explore/exploreUtils.ts'), 'utf8');
  assert.ok(content.includes("activeTab === 'for-you'"), 'Must handle for-you in filteredPois');
  assert.ok(content.includes('rankPoisForYou(matched, allPois, savedIds)'), 'Explore must use its shared for-you ranking');
  assert.ok(helperContent.includes('likedPois') && helperContent.includes('isCuratedHighlight'), 'Shared ranking must retain favorite and Must-Try signals');
  assert.ok([
    'if (likedCategories.has(a.category)) scoreA += 30',
    'if (a.sub_category && likedSubcategories.has(a.sub_category.toLowerCase())) scoreA += 25',
    'if (likedCities.has(a.city)) scoreA += 15',
    'if (a.isGreen) scoreA += 35',
    'if (a.ecoScore) scoreA += a.ecoScore / 10',
    'scoreA += (a.rating || 4.0) * 10',
    'if (savedIds.has(a.id)) scoreA += 15',
    'if (isCuratedHighlight(a)) scoreA += 25',
    "if (a.category === 'luu-tru' && !likedCategories.has('luu-tru')) scoreA -= 15",
    'return scoreB - scoreA',
  ].every((signal) => helperContent.includes(signal)), 'Shared ranking must retain Explore’s current scoring signals and weights');
});

test('Explore Page: Curated sections render Must-Try for each category and limit map pins', () => {
  const content = fs.readFileSync(explorePagePath, 'utf8');
  assert.ok(content.includes('displayedMapPois'), 'Must define displayedMapPois to prevent map overcrowding');
  assert.ok(content.includes('pois={displayedMapPois}'), 'PoiMap must receive displayedMapPois');
  assert.ok(content.includes('sortMustTry'), 'Must prioritize must-try places');
});

test('PoiCard: Hides match percentage and explanation button by default', () => {
  const content = fs.readFileSync(poiCardPath, 'utf8');
  assert.ok(content.includes('showExplanation = false'), 'showExplanation defaults to false');
  assert.ok(content.includes('{showExplanation && recommendation && ('), 'Does not show % Phù hợp gu unless explicitly requested');
  assert.ok(content.includes('{showExplanation && !recommendation && ('), 'Does not show Vì sao nơi này button unless explicitly requested');
});

test('Planner opens the itinerary first and keeps Copilot in an optional drawer', () => {
  const pageContent = fs.readFileSync(explorePagePath, 'utf8');
  const content = fs.readFileSync(plannerViewPath, 'utf8');
  assert.ok(pageContent.includes("useState<'ideas' | 'itinerary' | 'calendar'>('itinerary')"), 'New Planner sessions must open the itinerary view');
  assert.ok(pageContent.includes('itineraryOutline: newTrip.itineraryOutline?.map((day) => ({ ...day, stops: [] }))'), 'A new trip must not inherit unselected template POIs as scheduled stops');
  assert.ok(pageContent.includes('isTripCopilotOpen'), 'ExplorePage must own the optional Copilot drawer state');
  assert.ok(pageContent.includes('isCopilotDrawer'), 'Copilot must render as a drawer');
  assert.ok(content.includes('Hỏi về chuyến đi...'), 'The existing trip chat input must remain available');
  assert.ok(content.includes('persistTripChatTranscript(trip.id, chatMessages)') && content.includes('greentrip_trip_copilot_${tripId}'), 'Trip chat history must survive closing and reopening the drawer');
});

test('Planner Itinerary Drawer: "Xem lịch theo ngày" opens TripItineraryView inside right card drawer container', () => {
  const plannerContent = fs.readFileSync(plannerViewPath, 'utf8');
  assert.ok(plannerContent.includes('showItineraryDrawer'), 'Must have showItineraryDrawer state');
  assert.ok(plannerContent.includes('setShowItineraryDrawer(true)'), 'Must open itinerary drawer on action');
  assert.ok(plannerContent.includes('<TripItineraryView'), 'Must embed TripItineraryView inside drawer');
  assert.ok(plannerContent.includes('isDrawerMode={true}'), 'Must pass isDrawerMode={true}');

  // Also assert that "Ý tưởng đã lưu" drawer is preserved intact when clicking Ideas
  assert.ok(plannerContent.includes('showIdeasView'), 'Must have showIdeasView state preserved');
  assert.ok(plannerContent.includes('Ý tưởng đã lưu'), 'Must retain original "Ý tưởng đã lưu" drawer title');
  assert.ok(plannerContent.includes('Thêm địa điểm bạn muốn đến.'), 'Must retain original polaroids empty state');

  const itineraryViewPath = path.resolve('src/components/planner/TripItineraryView.tsx');
  const itineraryContent = fs.readFileSync(itineraryViewPath, 'utf8');
  assert.ok(itineraryContent.includes('isDrawerMode'), 'TripItineraryView must support isDrawerMode prop');
  assert.ok(itineraryContent.includes('rounded-l-[24px]'), 'Drawer must have rounded-l-[24px] card styling');
  assert.ok(itineraryContent.includes('animate-slideInRight'), 'Drawer must slide in from right');
  assert.ok(itineraryContent.includes('!isDrawerMode &&'), 'Map column must only render when NOT in drawer mode');
});

test('PB14 Copilot: Existing chat features remain available from the optional drawer', () => {
  const content = fs.readFileSync(plannerViewPath, 'utf8');

  // 1. Integration with copilotService
  assert.ok(
    content.includes('streamCopilotChat') || content.includes('sendCopilotChat'),
    'Must import and use streamCopilotChat or sendCopilotChat'
  );
  assert.ok(content.includes('CopilotSuggestedPoi'), 'Must handle CopilotSuggestedPoi type');

  // 2. State & handling
  assert.ok(content.includes('isAiThinking'), 'Must track AI thinking/loading state');
  assert.ok(content.includes('quickPrompts'), 'Must support dynamic quick prompt chips');
  assert.ok(content.includes('handleSaveCopilotPoiToIdeas'), 'Must support saving suggested POIs to ideas');

  // 3. UI rendering in chat stream
  assert.ok(content.includes('avoidNotice'), 'Must render weather/safety avoid notices');
  assert.ok(content.includes('greenImpact'), 'Must render green CO2 reduction impact');
  assert.ok(content.includes('budgetImpact'), 'Must render budget savings impact');
  assert.ok(content.includes('suggestedPois'), 'Must render suggested POI recommendation cards');
  assert.ok(content.includes('pendingCopilotProposal'), 'Itinerary mutations must be staged as a proposal');
  assert.ok(content.includes('Từ chối') && content.includes('Xác nhận và áp dụng'), 'Copilot proposals must require explicit confirmation');
  assert.ok(content.includes('isCopilotDrawer && <section') || content.includes('!isCopilotDrawer && <section'), 'The drawer must use a focused panel layout');

  // 4. Strict layout invariance: Right column & drawers preserved
  assert.ok(content.includes('showIdeasView'), 'Ideas drawer preserved');
  assert.ok(content.includes('showItineraryDrawer'), 'Itinerary drawer preserved');
  assert.ok(content.includes('<PoiMap'), 'Right column map component preserved');
  assert.ok(content.includes('Xem lịch theo ngày'), 'Itinerary button preserved');
  assert.ok(content.includes('Ý tưởng'), 'Ideas button preserved');
});


test('Copilot collapses KG explanation variants only beside visual cards and keeps the follow-up visible', () => {
  const filename = path.resolve('src/components/planner/copilotMessageMarkdown.tsx');
  const require = createRequire(import.meta.url);
  const context = { exports: {}, require: (id) => id === './chatAttachmentUtils'
    ? { normalizeCopilotMessageSingleCta: (text) => text } : require(id) };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, context);
  const render = (text, hasVisualCards) => renderToStaticMarkup(context.exports.FormattedCopilotMessage({ text, hasVisualCards }));
  for (const heading of [
    'Gợi ý chọn lọc từ Đồ thị Tri thức GreenTrip:',
    '### Danh sách quán cà phê (kèm lý giải Đồ thị Tri thức & Điểm Xanh):',
    '**Danh sách địa điểm (Knowledge Graph):**',
  ]) {
    const text = 'Các điểm phù hợp với bạn.\n' + heading + '\n- Quán mẫu: không gian xanh.\nBạn muốn ghim quán nào?';
    const markup = render(text, true);
    assert.match(markup, /<details[^>]*>/);
    assert.match(markup, /Quán mẫu: không gian xanh/);
    assert.ok(markup.indexOf('Bạn muốn ghim quán nào?') < markup.indexOf('<details'), 'Follow-up stays outside the closed explanation');
    assert.doesNotMatch(render(text, false), /<details/);
  }
  assert.doesNotMatch(render('Danh sách địa điểm yêu thích:\n- Quán mẫu', true), /<details/);
  assert.match(render('### Danh sách điểm (Đồ thị Tri thức):\n- Quán mẫu', true), /<details/);
  const legacyReply = render('#### Ngày 1\n- [08:30 - 10:30] Chùa Bát Nhã\n- *Lý do:* Không gian yên tĩnh.\n- *Đồ thị tri thức (KG):* Đồ thị tri thức: IN_CATEGORY → Di tích\nBạn muốn thêm điểm này?', true);
  assert.doesNotMatch(legacyReply, /IN_CATEGORY|Đồ thị tri thức|\(KG\)/);
  assert.match(legacyReply, /Không gian yên tĩnh/);
  assert.match(legacyReply, /<details/);
  assert.ok(legacyReply.indexOf('Bạn muốn thêm điểm này?') < legacyReply.indexOf('<details'));
  assert.match(render('Phát thải ước tính: 19.56 kg CO₂e', false), /19.56 kg CO₂e/);
});

test('ExplorePage preserves AI ideation itinerary stops and opens itinerary while keeping normal trips empty', () => {
  const source = fs.readFileSync(explorePagePath, 'utf8');
  const ast = ts.createSourceFile(explorePagePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let modalProps;
  const visit = (node) => {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === 'CreateTripCopilotModal') {
      modalProps = new Map(node.attributes.properties
        .filter((attr) => ts.isJsxAttribute(attr) && attr.initializer && ts.isJsxExpression(attr.initializer) && attr.initializer.expression)
        .map((attr) => [attr.name.getText(ast), attr.initializer.expression.getText(ast)]));
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(modalProps?.has('defaultOpenItinerary') && modalProps?.has('onCreateTrip'));

  const runCase = (ideationDraft) => {
    const committed = [];
    const context = {
      exports: {},
      pendingPackageLaunch: null,
      ideationDraft,
      pendingAddToTripPoiIds: null,
      allPois: [],
      resolveTripCoverImage: () => '/cover.jpg',
      formatTripBudgetLabel: () => 'Tiêu chuẩn',
      commitCreatedTrip: (trip, openInItinerary) => { committed.push({ trip, openInItinerary }); return true; },
    };
    vm.runInNewContext(ts.transpileModule(
      `export const openByDefault = (${modalProps.get('defaultOpenItinerary')}); export const handleCreate = (${modalProps.get('onCreateTrip')});`,
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } },
    ).outputText, context);
    const aiStops = ideationDraft?.itineraryOutline ?? [{ day: 1, focus_city: 'Đà Nẵng', stops: [{ id: 'stop-template', name: 'Template' }] }];
    context.exports.handleCreate(
      { id: 'trip-1', title: 'Chuyến Đà Nẵng', destination: 'Đà Nẵng', daysCount: 1, peopleCount: 2, itineraryOutline: aiStops },
      { openInItinerary: context.exports.openByDefault },
    );
    return committed[0];
  };

  const fromAi = runCase({
    initialPrompt: 'Đi Đà Nẵng 1 ngày',
    itineraryOutline: [{ day: 1, focus_city: 'Đà Nẵng', stops: [{ id: 'poi-1', poiId: 'poi-1', name: 'Cầu Rồng', timeSlot: '18:00 - 19:30' }] }],
  });
  assert.equal(fromAi.openInItinerary, true);
  assert.equal(fromAi.trip.itineraryOutline[0].stops.length, 1);
  assert.equal(fromAi.trip.itineraryOutline[0].stops[0].poiId, 'poi-1');

  const normalTrip = runCase(null);
  assert.equal(normalTrip.openInItinerary, false);
  assert.equal(normalTrip.trip.itineraryOutline[0].stops.length, 0);
});
