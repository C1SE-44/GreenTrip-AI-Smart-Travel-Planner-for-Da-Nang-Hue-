import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
let server, packing, checklist, routes, transport;
before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  packing = await server.ssrLoadModule('/src/utils/packingReminders.ts');
  checklist = await server.ssrLoadModule('/src/utils/tripExportAndChecklist.ts');
  routes = await server.ssrLoadModule('/src/components/planner/routeLegPresentation.ts');
  transport = await server.ssrLoadModule('/src/services/transport.ts');
});
after(async () => { await server?.close(); });

test('Failed map routing caches the fallback; only an explicit retry recomputes it', async () => {
  const ts = createRequire(import.meta.url)('typescript');
  const source = readFileSync('src/components/planner/ItineraryRouteMap.tsx', 'utf8');
  const ast = ts.createSourceFile('Map.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  const visit = node => { if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'loadDayRoute') callback = node.initializer.arguments[0].getText(ast); ts.forEachChild(node, visit); };
  visit(ast); assert.ok(callback);
  let calls = 0, data, loading;
  const stops = [{poi_id:'a',latitude:16,longitude:108},{poi_id:'b',latitude:16.1,longitude:108.1}];
  const context = {exports:{}, itineraryId:'qa',priorityProfile:'balanced',routeInputsKey:JSON.stringify([[1,stops]]),routeTotalDays:1,hasLiveDays:true,
    routeRequestRef:{current:0},routeCacheRef:{current:new Map()},setRouteData:value=>data=value,setLoading:value=>loading=value,setError(){},
    computeDynamicRoute:async()=>{calls++;throw new Error('503');},estimateFallbackRoute:()=>({distance_meters:1000,duration_seconds:120}),console:{warn(){}}};
  vm.runInNewContext(ts.transpileModule('export default '+callback,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
  const load = context.exports.default;
  await load(1); const fallback=data;
  await load(1); assert.equal(calls,1); assert.equal(data,fallback); assert.equal(loading,false);
  assert.equal(data.routing_provider,'client_estimate');
  await load(1,undefined,true); assert.equal(calls,2);
  const dependencies = source.slice(source.indexOf('const loadDayRoute'),source.indexOf('// Chuyển đổi tọa độ GeoJSON'));
  assert.ok(!dependencies.includes('[itineraryId, priorityProfile, getLiveStopsForDay]'));
});

function plannerHandler(name, context) {
  const ts = createRequire(import.meta.url)('typescript');
  const source = readFileSync('src/components/planner/TripItineraryView.tsx', 'utf8');
  const ast = ts.createSourceFile('TripItineraryView.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler;
  const visit = node => { if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) handler = node.initializer.getText(ast); ts.forEachChild(node, visit); };
  visit(ast); assert.ok(handler, name);
  context.exports = {};
  vm.runInNewContext(ts.transpileModule('export default ' + handler, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context.exports.default;
}

test('Pacing scheduling previews actual engine output without saving; confirmation saves once and keeps undo', async () => {
  const service = await server.ssrLoadModule('/src/services/itineraryService.ts');
  const trip = { id: 'preview-qa', destination: 'Huế', daysCount: 2, peopleCount: 2 };
  const plan = service.createEmptyItinerary(trip);
  const poi = (id, category, index) => ({ id, name: id, category, city: 'Huế', lat: 16.4 + index * .003, lng: 107.5, average_visit_minutes: 60, estimatedCost: 0 });
  const ideas = [poi('chosen-culture', 'di-tich', 0), poi('chosen-nature', 'canh-quan', 1)];
  const extra = [poi('extra-culture', 'di-tich', 2), poi('extra-temple', 'chua', 3), poi('extra-nature', 'canh-quan', 4)];
  let saves = 0, metadata = 0, undo;
  const context = { ...service, isLoading: false, plan, trip, pacingLevel: 'Balanced', dismissedRecommendationIds: [], ideaPois: ideas,
    scheduleRecommendations: extra, tripIdeas: ideas.map(p => p.id), tradeoffMode: 'fast', transportMode: 'motorcycle',
    hasUserEnteredBudget: value => value > 0, setPacingOverride() {}, setOptimizationPreview: value => context.optimizationPreview = value,
    latestPlan: { current: plan }, persistPlan: value => { saves++; context.latestPlan.current = value; undo = null; },
    setSmartScheduleUndoPlan: value => undo = value, setTripIdeas() {}, onUpdateTrip: () => metadata++, setAssistantInsight() {},
    setLastOptimizeUndo() {}, setTradeoffMode() {}, setOptimizeFeedback() {}, setShowAdvancedOptions() {} };
  const initial = JSON.stringify(plan);
  const run = plannerHandler('runSmartSchedule', context);
  const apply = plannerHandler('applyOptimizationPreview', context);
  for (const pace of ['Relaxed', 'Balanced', 'Fast']) {
    run(pace);
    assert.equal(saves, 0); assert.equal(metadata, 0);
    assert.equal(JSON.stringify(plan), initial);
    assert.equal(context.optimizationPreview.pacing, pace);
    assert.ok(context.optimizationPreview.after.flatMap(d => d.stops).some(s => s.poi_id === ideas[0].id));
    assert.ok(context.optimizationPreview.scheduledIdeas.includes(ideas[0].id));
  }
  const pending = context.optimizationPreview;
  context.latestPlan.current = { ...plan, days: [] };
  apply(); assert.equal(saves, 0, 'Stale preview cannot overwrite a newer plan');
  context.latestPlan.current = plan;
  apply(); assert.equal(saves, 1); assert.equal(metadata, 1);
  assert.equal(undo, pending.basePlan);
  assert.equal(context.latestPlan.current.days, pending.after);
});

test('Inline preview supports successive edits without changing originals, identities or other stops', async () => {
  const { editPreviewStop, findPreviewStop } = await server.ssrLoadModule('/src/components/planner/optimizationPreviewDraft.ts');
  const first = { stop_id: 'chosen', poi_id: 'poi', title: 'Old', start_time: '09:15', end_time: '10:15', duration_minutes: 60, sequence: 0, comment: 'Keep note' };
  const second = { ...first, stop_id: 'second', poi_id: 'second-poi', title: 'Second', sequence: 1 };
  const before = [{ day_number: 2, stops: [first, second] }];
  const original = JSON.stringify(before);
  let after = editPreviewStop(before, 2, 'chosen', { start: '10:00', end: '11:30' });
  after = editPreviewStop(after, 2, 'chosen', { poi: { id: 'new-poi', name: 'New', city: 'Huế', lat: 16.4, lng: 107.5, category: 'di-tich' } });
  after = editPreviewStop(after, 2, 'second', { start: '14:00', end: '15:00' });
  assert.equal(JSON.stringify(before), original);
  assert.equal(after[0].stops[0].title, 'New'); assert.equal(after[0].stops[0].start_time, '10:00');
  assert.equal(after[0].stops[0].comment, first.comment); assert.equal(after[0].stops[0].source, 'manual');
  assert.equal(findPreviewStop(after, first).stop.stop_id, 'chosen', 'Replacement stays linked to its original row');
  const reordered = [{ day_number: 3, stops: [...after[0].stops].reverse() }];
  assert.equal(findPreviewStop(reordered, first).index, 1); assert.equal(findPreviewStop(reordered, first).day.day_number, 3);
  assert.throws(() => editPreviewStop(after, 2, 'chosen', { start: '10:00', end: '09:00' }));
  assert.throws(() => editPreviewStop(after, 2, 'chosen', { poi: { id: 'second-poi' } }));
  const modal = readFileSync('src/components/planner/OptimizationPreviewModal.tsx', 'utf8');
  assert.ok(modal.includes('onApply(draftAfter)')); assert.ok(!modal.includes('onEditCurrentStop'));
  assert.ok(!modal.includes('Phương án sẽ đóng'));
});

test('Coordinate transport choices stay provisional and reconcile only to canonical selectable endpoints', async () => {
  const { comparisonTransportLegs, reconcileEstimatedTransportChoices, transportLegKey } = await server.ssrLoadModule('/src/components/planner/transportEstimates.ts');
  const request = transport.buildTransportPreviewRequest({ id: 'coordinate-qa', peopleCount: 2 }, { days: [{ day_number: 1, stops: [
    { stop_id: 'a', title: 'A', city: 'Huế', latitude: 16.4, longitude: 107.5 },
    { stop_id: 'b', title: 'B', city: 'Huế', latitude: 16.41, longitude: 107.51 },
    { stop_id: 'c', title: 'C', city: 'Đà Nẵng', latitude: 16.05, longitude: 108.2 },
    { stop_id: 'missing', title: 'Unknown', city: 'Đà Nẵng', latitude: null, longitude: null },
  ] }] });
  const estimates = comparisonTransportLegs(null, request);
  assert.deepEqual(estimates[0].options.map(o => o.mode), ['CAR','MOTORCYCLE','BUS','WALKING']);
  assert.ok(estimates[0].options.every(o => transport.canSelectTransportOption(o)));
  assert.ok(estimates[0].options[0].distance_meters > 1000);
  assert.equal(estimates[0].options.find(o => o.mode === 'WALKING').estimated_co2e_kg, 0);
  assert.equal(estimates[0].options.find(o => o.mode === 'BUS').estimated_fare, null);
  assert.ok(estimates[1].options.some(o => o.mode === 'TRAIN' && !transport.canSelectTransportOption(o)));
  assert.ok(estimates[2].options.every(o => o.distance_meters === null && !transport.canSelectTransportOption(o)));
  const first = estimates[0], second = estimates[1];
  const canonical = { ...first, leg_id: 'server-leg', options: [{ ...first.options[0], availability: 'AVAILABLE', route_status: 'ROUTED', provider: 'OSRM' }] };
  const response = { legs: [canonical] };
  const choices = { [transportLegKey(first)]: 'MOTORCYCLE', [transportLegKey(second)]: 'BUS' };
  let reconciled = reconcileEstimatedTransportChoices(response, choices, {});
  assert.equal(Object.keys(reconciled.selections).length, 0, 'Missing backend mode must never be confirmed locally');
  response.legs[0] = { ...canonical, options: [...canonical.options, first.options.find(o => o.mode === 'MOTORCYCLE')] };
  reconciled = reconcileEstimatedTransportChoices(response, choices, {});
  assert.equal(reconciled.selections['server-leg'], 'MOTORCYCLE');
  assert.equal(reconciled.remaining[transportLegKey(second)], 'BUS');
  assert.equal(Object.keys(choices).length, 2, 'Reconciliation does not mutate local choices');
  const full = comparisonTransportLegs(response, request);
  assert.equal(full[0].options[0].provider, 'OSRM');
});

test('Single-stop time editor rejects reversed or short times and preserves other stops', async () => {
  const service = await server.ssrLoadModule('/src/services/itineraryService.ts');
  let saved, warning;
  const other = { stop_id: 'other', start_time: '12:00', end_time: '13:00' };
  const context = { plan: { days: [{ day_number: 1, stops: [{ stop_id: 'edit', source: 'assistant' }, other] }] },
    editStartTime: '10:00', editEndTime: '09:00', minutesFromTime: service.minutesFromTime,
    setAssistantInsight: value => warning = value, persistPlan: value => saved = value, setEditingStopId() {} };
  const save = plannerHandler('handleSaveEditTime', context);
  save(1, 'edit'); assert.equal(saved, undefined); assert.ok(warning);
  context.editEndTime = '10:10'; save(1, 'edit'); assert.equal(saved, undefined);
  context.editEndTime = '11:00'; save(1, 'edit');
  assert.equal(saved.days[0].stops[0].duration_minutes, 60);
  assert.equal(saved.days[0].stops[0].source, 'manual');
  assert.equal(saved.days[0].stops[1], other);
});

test('The local preference toggle changes the actual PB09 input and preserves selected interests', async () => {
  const ts = createRequire(import.meta.url)('typescript');
  const { normalizeCategoryBudgets, resolveSemanticBudgetTier } = await server.ssrLoadModule('/src/components/planner/tripOverviewConstants.ts');
  const source = readFileSync('src/components/planner/TripItineraryView.tsx', 'utf8');
  const ast = ts.createSourceFile('TripItineraryView.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  const visit = node => { if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'recommendationRequest') callback = node.initializer.arguments[0].getText(ast); ts.forEachChild(node, visit); };
  visit(ast); assert.ok(callback);
  const context = { exports: {}, recommendationTrip: { destination: 'Huế', preferences: ['culture'], daysCount: 2 }, plan: { days: [{},{}] }, preferLocalAuthentic: false, normalizeCategoryBudgets, normalizeRecommendationBudgetTier: () => undefined, resolveSemanticBudgetTier, hasUserEnteredBudget: () => false };
  vm.runInNewContext(ts.transpileModule('export const request = ' + callback, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  assert.deepEqual(Array.from(context.exports.request().interests), ['culture']);
  context.preferLocalAuthentic = true;
  assert.deepEqual(Array.from(context.exports.request().interests), ['culture','local']);
  assert.deepEqual(context.recommendationTrip.preferences, ['culture']);
});

test('Default green bus forecast uses the same model factor as confirmed electric bus legs', async () => {
  const service = await server.ssrLoadModule('/src/services/itineraryService.ts');
  assert.equal(service.estimateCarbonFootprint(1500, 'transit').co2Grams, 38);
  assert.equal(transport.buildTransportPreviewRequest({id:'qa',peopleCount:2,hasExplicitWho:true}, {days:[]}).travelers.human_count, 2);
  assert.equal(transport.buildTransportPreviewRequest({id:'qa',peopleCount:2,hasExplicitWho:false}, {days:[]}).travelers, undefined);
});

test('Mixed-mode carbon totals sum confirmed group estimates and keep unknown legs explicit', async () => {
  const { confirmedCarbonTotals } = await server.ssrLoadModule('/src/components/planner/transportPresentation.ts');
  const base = { origin: { point_type: 'POI' }, destination: { point_type: 'POI' }, day_number: 1 };
  const response = { legs: [
    { ...base, leg_id: 'walk', options: [{ mode: 'WALKING', emissions_status: 'PARTIAL', estimated_co2e_kg: 0 }] },
    { ...base, leg_id: 'bike', options: [{ mode: 'MOTORCYCLE', emissions_status: 'PARTIAL', estimated_co2e_kg: 0.216 }] },
    { ...base, day_number: 2, leg_id: 'bus', options: [{ mode: 'BUS', emissions_status: 'PARTIAL', estimated_co2e_kg: 0.075 }] },
    { ...base, day_number: 2, leg_id: 'car', options: [{ mode: 'CAR', emissions_status: 'UNAVAILABLE', estimated_co2e_kg: null }] },
  ] };
  const selected = { walk: 'WALKING', bike: 'MOTORCYCLE', bus: 'BUS', car: 'CAR' };
  assert.equal(confirmedCarbonTotals(response, selected, 1).kg, 0.216);
  assert.equal(confirmedCarbonTotals(response, selected).missing, 1);
  assert.ok(Math.abs(confirmedCarbonTotals(response, selected).kg - 0.291) < 0.0001);
  assert.equal(confirmedCarbonTotals(response, {}).selected, false);
});

test('Packing reminders respect Vietnamese day/hour boundaries and flexible dates', () => {
  const due = packing.packingReminderDue;
  assert.equal(due('morning', '2030-01-02', 3, new Date('2030-01-01T23:59:00Z')), false);
  assert.equal(due('morning', '2030-01-02', 3, new Date('2030-01-02T00:00:00Z')), true);
  assert.equal(due('before', '2030-01-02', 3, new Date('2029-12-31T17:00:00Z')), true);
  assert.equal(due('evening', '2030-01-02', 3, new Date('2030-01-01T10:59:00Z')), false);
  assert.equal(due('evening', '2030-01-02', 3, new Date('2030-01-01T11:00:00Z')), true);
  assert.equal(due('midway', '2030-01-02', 3, new Date('2030-01-02T17:00:00Z')), true);
  assert.equal(due('before', '2030-01-02', 3, new Date('2030-01-05T00:00:00Z')), false);
  assert.equal(due('before', null, 3), false);
  assert.equal(due('none', '2030-01-02', 3, new Date('2030-01-02')), false);
});

test('Packing personal items survive reload, stay owner/trip scoped, and stop reminding when complete', () => {
  const values = new Map();
  const previous = { storage: globalThis.localStorage, window: globalThis.window };
  globalThis.localStorage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  globalThis.window = new EventTarget();
  try {
    const trip = { id: 'packing-qa', startDate: '2030-01-02', daysCount: 3 };
    const extras = { items: [{ id: 'personal-medicine', label: 'Đồ cá nhân' }], reminder: 'morning' };
    assert.equal(packing.savePackingExtras(trip.id, extras), true);
    assert.deepEqual(packing.loadPackingExtras(trip.id), extras);
    assert.equal(packing.loadPackingExtras('other-trip').items.length, 0);
    const beforeTrip = new Date('2029-12-01T00:00:00Z');
    assert.equal(packing.packingNotification(trip, false, beforeTrip), 0);
    assert.ok(packing.packingNotification(trip, true, beforeTrip) > 0);
    const all = checklist.getPackingItemsForSeason('rainy').map(item => item.id).concat('personal-medicine');
    checklist.savePackingState(trip.id, { season: 'rainy', checkedIds: all });
    assert.equal(packing.packingNotification(trip, true, beforeTrip), 0);
    values.set('access_token', 'different-account');
    assert.equal(packing.loadPackingExtras(trip.id).items.length, 0);
    assert.equal(checklist.loadPackingState(trip.id, 'rainy').checkedIds.length, 0);
    assert.equal(checklist.savePackingState(trip.id, { season: 'rainy', checkedIds: [] }, { getItem: () => null, setItem: () => { throw new Error('quota'); } }), false);
  } finally {
    if (previous.storage === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous.storage;
    if (previous.window === undefined) delete globalThis.window; else globalThis.window = previous.window;
  }
});

test('Real road geometry stays ordered across per-leg colors and confirmed modes', () => {
  const a = { poi_id: 'a', name: 'A', latitude: 16, longitude: 108 };
  const b = { poi_id: 'b', name: 'B', latitude: 16.01, longitude: 108.01 };
  const c = { poi_id: 'c', name: 'C', latitude: 16.02, longitude: 108.02 };
  const road = { day_number: 1, stops: [a,b,c], route: { coordinates: [[108,16],[108.005,16.005],[108.01,16.01],[108.02,16.02]] } };
  const day = { stops: [a,b,c].map((item, i) => ({ stop_id: 'stop-' + i, poi_id: item.poi_id, title: item.name })) };
  const option = { mode: 'WALKING', availability: 'ESTIMATE_UNVERIFIED', route_status: 'HEURISTIC', distance_meters: 1600 };
  const response = { legs: [{ leg_id: 'leg-one', day_number: 1, origin: { point_type: 'POI', point_id: 'stop-0' }, destination: { point_type: 'POI', point_id: 'stop-1' }, options: [option] }] };
  const legs = routes.presentRouteLegs(road, day, response, { 'leg-one': 'WALKING' }, 'motorcycle');
  assert.equal(legs.length, 2);
  assert.equal(legs[0].mode, 'walking');
  assert.equal(legs[1].mode, 'motorcycle');
  assert.deepEqual(legs[0].geometry, [[16,108],[16.005,108.005],[16.01,108.01]]);
  assert.notEqual(routes.legStyle('walking',0).color, routes.legStyle('motorcycle',1).color);
  assert.equal(routes.legStyle('walking',0).dashArray, '3, 7');
  assert.equal(routes.legStyle('transit',0).dashArray, '10, 6');
  assert.equal(routes.legStyle('driving',0).weight, 5.5);
  assert.ok(routes.estimateFallbackRoute([a,b]).distance_meters > 1500);
  assert.equal(routes.estimateFallbackRoute([a,a]).distance_meters, 0);
  for (const mode of ['MOTORCYCLE','BUS','WALKING']) {
    const value = transport.buildConfirmedTransportPlan(undefined, 'confirmed', 'f'.repeat(64), { leg: mode }, '2030-01-01T00:00:00Z');
    assert.equal(transport.currentTransportSelections(value,'confirmed','f'.repeat(64)).leg, mode);
  }
});


test('Day labels hide generated city titles and insertion targets use stable card centers', async () => {
  const { dayDisplayLabel, dayDisplayTitle, dropIndexAt } = await server.ssrLoadModule('/src/components/planner/plannerDayUtils.ts');
  assert.equal(dayDisplayLabel({ day_number: 2, title: 'Ngày 2 · Huế' }), 'Ngày 2');
  assert.equal(dayDisplayTitle({ title: 'Ngày 1 - Đà Nẵng' }), '');
  assert.equal(dayDisplayLabel({ day_number: 2, title: 'Đi chợ và ăn sáng' }), 'Ngày 2 · Đi chợ và ăn sáng');
  assert.equal(dayDisplayLabel({ day_number: 2, title: 'Ngày 2 · Di sản' }), 'Ngày 2 · Di sản');
  assert.equal(dropIndexAt(10, []), 0);
  assert.equal(dropIndexAt(40, [70, 170, 270]), 0);
  assert.equal(dropIndexAt(180, [70, 170, 270]), 2);
  assert.equal(dropIndexAt(300, [70, 170, 270]), 3);
});

test('Recommendation cards expose one add action for the selected day with duplicate protection', async () => {
  const { default: Card } = await server.ssrLoadModule('/src/components/planner/RecommendationPoiCard.tsx');
  let scheduled = 0, saved = 0;
  const props = { poi: { id: 'a', name: 'A', city: 'Huế', category: 'di-tich' }, quickAddDayNumber: 2,
    onQuickAddToDay: () => scheduled++, onAdd: () => saved++ };
  const addButtons = node => !node || typeof node !== 'object' ? [] : [
    ...(node.props?.['aria-label']?.startsWith('Thêm A') || node.props?.['aria-pressed'] !== undefined ? [node] : []),
    ...[].concat(node.props?.children || []).flatMap(addButtons),
  ];
  const [add] = addButtons(Card(props));
  assert.equal(addButtons(Card(props)).length, 1);
  assert.equal(add.props['aria-label'], 'Thêm A vào Ngày 2');
  add.props.onClick(); assert.equal(scheduled, 1); assert.equal(saved, 0);
  assert.equal(addButtons(Card({ ...props, isInSchedule: true }))[0].props.disabled, true);
  const [idea] = addButtons(Card({ ...props, onQuickAddToDay: undefined, quickAddDayNumber: undefined }));
  idea.props.onClick(); assert.equal(saved, 1);
  assert.equal(addButtons(Card({ ...props, onQuickAddToDay: undefined, isAdded: true }))[0].props.disabled, true);
});

test('Drop insertion preserves identity, notes and earlier appointments while making room without overlaps', async () => {
  const { insertStopInDay } = await server.ssrLoadModule('/src/components/planner/plannerDayUtils.ts');
  const visit = (id, start, end) => ({ stop_id: id, poi_id: id, title: id, start_time: start, end_time: end, duration_minutes: 60, sequence: 0, comment: 'Keep note' });
  const day = { day_number: 2, date: '2030-01-02', title: 'My day', stops: [visit('a','08:00','09:00'), visit('b','09:15','10:15'), visit('c','15:00','16:00')] };
  const original = JSON.stringify(day), now = { date:'2030-01-01', minutes: 0 };
  const inserted = insertStopInDay(day, visit('new',null,null), 1, now);
  assert.deepEqual(inserted.stops.map(s => s.stop_id), ['a','new','b','c']);
  assert.equal(inserted.stops[0].start_time, '08:00');
  assert.equal(inserted.stops[1].start_time, '09:15');
  assert.equal(inserted.stops[2].start_time, '10:30');
  assert.equal(inserted.stops[3].start_time, '15:00');
  assert.equal(inserted.stops[2].comment, 'Keep note');
  assert.deepEqual(inserted.stops.map(s => s.sequence), [0,1,2,3]);
  assert.equal(JSON.stringify(day), original);
  assert.equal(insertStopInDay({ ...day, stops: [] }, visit('new',null,null), 0, now).stops[0].start_time, '08:00');
  assert.equal(insertStopInDay(day, visit('new',null,null), 0, {date: day.date, minutes: 600}).stops[0].start_time, '10:15');
  assert.throws(() => insertStopInDay(day, visit('a',null,null), 0, now), /đã có/);
  assert.throws(() => insertStopInDay({ ...day, stops: [visit('late','22:30','23:30')] }, visit('new',null,null), 1, now), /chưa đủ/);
});

test('Pointer dragging inserts at the hovered slot, cancels safely and suppresses the trailing card click', async () => {
  const ts = createRequire(import.meta.url)('typescript');
  const { dropIndexAt } = await server.ssrLoadModule('/src/components/planner/plannerDayUtils.ts');
  const source = readFileSync('src/components/planner/usePlannerIdeaDrag.ts', 'utf8');
  const listeners = new Map(), states = [], drops = [];
  const react = { useRef: value => ({current: value}), useEffect: () => {}, useState: value => {
    const index = states.length; states.push(value);
    return [value, next => states[index] = typeof next === 'function' ? next(states[index]) : next];
  } };
  const day = { dataset: { plannerDropDay: '2' }, querySelectorAll: () => [50,150].map(top => ({
    offsetTop: top, offsetHeight: 80, offsetParent: { getBoundingClientRect: () => ({top: 0}) }, querySelector: () => null,
  })) };
  const document = { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name),
    elementFromPoint: () => ({ closest: selector => selector === '[data-planner-drop-day]' ? day : null }) };
  const frames = new Map(); let frameId = 0;
  const pane = { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 140 }) };
  const window = { requestAnimationFrame: fn => { frames.set(++frameId, fn); return frameId; }, cancelAnimationFrame: id => frames.delete(id) };
  const context = { exports: {}, document, window, require: name => name === 'react' ? react : { dropIndexAt } };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  const drag = context.exports.usePlannerIdeaDrag({ disabled: false, getScrollContainer: () => pane, onDrop: (id,target) => drops.push({id,...target}), onOpenDayPicker() {}, onSelectDay() {} });
  const down = {button:0, pointerId:7, clientX:0, clientY:0, target:{closest:()=>null}};
  const move = {pointerId:7, clientX:10, clientY:120, preventDefault(){}};
  drag.startDrag(down, 'poi'); listeners.get('pointermove')(move);
  const tick = frames.values().next().value; frames.clear(); tick();
  assert.ok(pane.scrollTop > 0, 'Holding near the bottom scrolls even without another pointer move');
  assert.equal(states[0], 'poi'); assert.equal(states[1].insertIndex, 1);
  listeners.get('pointerup')({...move, type:'pointerup'});
  assert.equal(drops.length, 1); assert.equal(drops[0].dayNumber, 2); assert.equal(drops[0].insertIndex, 1);
  assert.equal(listeners.size, 0); assert.equal(states[0], null);
  let blocked = false; drag.stopClickAfterDrag({preventDefault(){blocked=true;},stopPropagation(){}}); assert.equal(blocked,true);
  drag.startDrag(down,'cancel'); listeners.get('pointermove')(move); listeners.get('keydown')({key:'Escape',preventDefault(){}});
  assert.equal(drops.length,1); assert.equal(listeners.size,0); assert.equal(states[0],null);
});

test('Planner label placement keeps nearby names readable without changing map coordinates', () => {
  const ts = createRequire(import.meta.url)('typescript');
  const source = readFileSync('src/components/poi/PoiMap.tsx', 'utf8');
  const ast = ts.createSourceFile('PoiMap.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  const visit = node => { if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'computeOffsets') callback = node.initializer.arguments[0].getText(ast); ts.forEachChild(node, visit); };
  visit(ast); assert.ok(callback);
  const pois = ['Cafe A','Cafe B','Cafe C'].map((name,index) => ({id:String(index),name,lat:200,lng:200,category:'quan-an'}));
  let offsets;
  const context = { exports: {}, map: { getZoom:()=>14, getSize:()=>({x:600,y:500}), latLngToContainerPoint:([x,y])=>({x,y}) },
    displayedPois:pois, selectedPoiId:null, hoveredPoiId:null, plannerScope:true, cleanPoiName:name=>name,
    setCurrentZoom(){}, setHiddenLabelIds(){}, setOffsets:value=>offsets=value };
  vm.runInNewContext(ts.transpileModule('export default '+callback, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText, context);
  context.exports.default();
  assert.equal(Object.keys(offsets).length,3);
  const boxes = pois.map(poi => { const offset=offsets[poi.id], width=Math.min(170,Math.max(48,poi.name.length*7.2+32));
    const x=poi.lat+(offset.xOffset||0), y=poi.lng+(offset.yOffset||0);
    return {left:offset.position==='left'?x+14-width:x-14,right:offset.position==='left'?x+14:x-14+width,top:y-16,bottom:y+16}; });
  for(let i=0;i<boxes.length;i++) for(let j=i+1;j<boxes.length;j++) {
    const a=boxes[i],b=boxes[j]; assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);
  }
  assert.ok(pois.every(poi=>poi.lat===200&&poi.lng===200));
});

test('handleAddIdeaToDay adds luu-tru and regular POIs into the target day and ideas list', async () => {
  const service = await server.ssrLoadModule('/src/services/itineraryService.ts');
  const { insertStopInDayFlexible } = await server.ssrLoadModule('/src/components/planner/plannerDayUtils.ts');
  const { getPoiVisitDurationMinutes } = await server.ssrLoadModule('/src/components/planner/tripItineraryUtils.tsx');
  const trip = { id: 'stay-add-qa', destination: 'Đà Nẵng', daysCount: 2, peopleCount: 2 };
  const plan = service.createEmptyItinerary(trip);
  let savedPlan = null;
  const addedIdeas = [];
  const context = {
    ...service,
    insertStopInDayFlexible,
    getPoiVisitDurationMinutes,
    vietnamNow: () => ({ date: '2026-12-10', minutes: 8 * 60 }),
    plan,
    tripIdeas: [],
    setDismissedRecommendationIds() {},
    setSyncFeedback(msg) { throw new Error(`Unexpected feedback: ${msg}`); },
    handleToggleIdeaInTrip: (id, action) => addedIdeas.push({ id, action }),
    persistPlan: (next) => { savedPlan = next; },
  };
  const add = plannerHandler('handleAddIdeaToDay', context);
  const stayPoi = { id: 'stay-1', name: 'An Nam Hue Boutique', category: 'luu-tru', city: 'Huế', lat: 16.46, lng: 107.59, average_visit_minutes: 720 };
  add(2, stayPoi, 0);
  assert.ok(savedPlan, 'persistPlan should be called for luu-tru POI');
  assert.equal(savedPlan.days[1].stops.length, 1);
  assert.equal(savedPlan.days[1].stops[0].poi_id, 'stay-1');
  assert.equal(savedPlan.days[1].stops[0].duration_minutes, 60);
  assert.deepEqual(addedIdeas, [{ id: 'stay-1', action: 'add' }]);

  const lateDay = { ...plan.days[1], stops: [{ stop_id: 'late', poi_id: 'late-poi', title: 'Late', start_time: '22:30', end_time: '23:30', duration_minutes: 60, sequence: 0 }] };
  const flexible = insertStopInDayFlexible(lateDay, { stop_id: 'free', poi_id: 'free-poi', title: 'Free', duration_minutes: 60, sequence: 1 }, 1, { date: '2026-12-10', minutes: 8 * 60 });
  assert.equal(flexible.stops.length, 2);
});

test('buildSuggestionPacks groups POIs by theme, omits empty packs, and prioritizes preference matches', async () => {
  const { buildSuggestionPacks } = await server.ssrLoadModule('/src/components/planner/suggestionPacks.ts');
  const pois = [
    { id: 'p-spiritual', name: 'Chùa Thiên Mụ', category: 'chua', city: 'Huế', lat: 16.45, lng: 107.54 },
    { id: 'p-cafe', name: 'Đi Lạc Coffee', category: 'quan-an', sub_category: 'cafe', city: 'Đà Nẵng', lat: 16.06, lng: 108.22 },
    { id: 'p-food', name: 'Bún Bò Huế', category: 'quan-an', city: 'Huế', lat: 16.46, lng: 107.59 },
    { id: 'p-scheduled', name: 'Đồi Thiên An', category: 'canh-quan', city: 'Huế', lat: 16.41, lng: 107.58 },
  ];
  const packs = buildSuggestionPacks(pois, new Set(['p-scheduled']), ['coffee'], '');
  assert.deepEqual(packs.map((p) => p.id), ['cafe', 'spiritual', 'food']);
  assert.equal(packs[0].matchesPreference, true);
  assert.equal(packs.some((p) => p.id === 'nature' || p.id === 'stay'), false);
});
