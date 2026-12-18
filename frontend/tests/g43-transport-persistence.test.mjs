import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const plain = value => JSON.parse(JSON.stringify(value));
const stamp = '2030-01-01T00:00:00Z';
const fingerprint = 'a'.repeat(64);
const plan = (mode = 'CAR', legId = 'leg-1') => ({ version: 1, confirmedAlternatives: [{
  alternativeId: 'confirmed', itineraryFingerprint: fingerprint, selections: [{ legId, mode, selectedAt: stamp }],
}] });
function module(file, deps, globals = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => deps[name] || {}, AbortSignal, ...globals });
  return exports;
}
const transport = module('services/transport.ts', { '@/lib/api': {} });
function workspace(fetchJson, session) {
  return module('services/tripWorkspace.ts', {
    '@/lib/api': { fetchJson }, '@/services/transport': transport,
    '@/utils/accountTrips': { applyRemoteTripMetadata: value => value || {} },
  }, { localStorage: { getItem: () => session.token }, sessionStorage: { getItem: () => null } });
}

function server() {
  const data = new Map();
  const calls = [];
  const fetchJson = async (url, init) => {
    calls.push({ url, init });
    const id = decodeURIComponent(url.split('/').at(-1));
    const owner = init.headers.Authorization;
    const key = `${owner}:${id}`;
    const stored = data.get(key);
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body);
      if ((stored?.workspaceRevision || null) !== body.expected_revision) throw Object.assign(new Error('conflict'), { status: 409 });
      const saved = { ...body.data, workspaceRevision: (stored?.workspaceRevision || 0) + 1 };
      data.set(key, saved); return plain(saved);
    }
    if (!stored) throw Object.assign(new Error('missing'), { status: 404 });
    return plain(stored);
  };
  return { data, calls, fetchJson };
}

test('production service save → fresh module reload → trip A/B/A restores exact scoped choices', async () => {
  const api = server(), session = { token: 'account-A' };
  let service = workspace(api.fetchJson, session);
  await service.saveTripWorkspace({ id: 'trip-A', title: 'A', transportPlan: plan('CAR') });
  await service.saveTripWorkspace({ id: 'trip-B', title: 'B', transportPlan: plan('TRAIN') });
  service = workspace(api.fetchJson, session); // F5 loses every module/React cache.
  for (const [id, mode] of [['trip-A', 'CAR'], ['trip-B', 'TRAIN'], ['trip-A', 'CAR']]) {
    const loaded = await service.loadTripWorkspace(id);
    assert.equal(loaded.transportPlan.confirmedAlternatives[0].selections[0].mode, mode);
  }
  const a = await service.loadTripWorkspace('trip-A');
  assert.equal((await service.saveTripWorkspace({ ...a, transportPlan: plan('PRIVATE_CAR') })).workspaceRevision, 2);
  assert.ok(api.calls.every(({ init }) => init.signal));
});

test('account B never receives cached account A transport, including same trip ID', async () => {
  const api = server(), session = { token: 'A' }, service = workspace(api.fetchJson, session);
  await service.saveTripWorkspace({ id: 'same-id', transportPlan: plan('CAR') });
  session.token = 'B';
  assert.equal(await service.loadTripWorkspace('same-id'), undefined);
  await service.saveTripWorkspace({ id: 'same-id', transportPlan: plan('TRAIN') });
  session.token = 'A';
  assert.equal((await service.loadTripWorkspace('same-id')).transportPlan.confirmedAlternatives[0].selections[0].mode, 'CAR');
});

test('transport-only apply preserves workspace progress and metadata omitted by parent', async () => {
  const api = server(), session = { token: 'A' };
  const service = workspace(api.fetchJson, session);
  await service.saveTripWorkspace({ id: 'trip', title: 'Workspace title', actualProgress: { visited: ['p1'] }, transportPlan: plan() });
  await service.loadTripWorkspace('trip');
  const saved = await service.saveTripWorkspace({ id: 'trip', title: 'Parent title', transportPlan: plan('TRAIN'), workspaceRevision: 1 }, { transportOnly: true });
  assert.equal(saved.title, 'Workspace title');
  assert.deepEqual(plain(saved.actualProgress), { visited: ['p1'] });
  assert.equal(saved.transportPlan.confirmedAlternatives[0].selections[0].mode, 'TRAIN');
});

for (const operation of ['load', 'save']) {
  test(`late ${operation} result after account change is rejected`, async () => {
    const session = { token: 'A' }; let resolve;
    const service = workspace(() => new Promise(r => resolve = r), session);
    const pending = operation === 'load' ? service.loadTripWorkspace('trip') : service.saveTripWorkspace({ id: 'trip', transportPlan: plan() });
    await new Promise(r => setImmediate(r));
    session.token = 'B';
    resolve({ id: 'trip', workspaceRevision: 1, transportPlan: plan() });
    await assert.rejects(pending, /Tài khoản đã thay đổi/);
  });
}

test('persistence error rejects and leaves prior saved data unchanged', async () => {
  const api = server(), session = { token: 'A' };
  const first = workspace(api.fetchJson, session);
  await first.saveTripWorkspace({ id: 'trip', transportPlan: plan() });
  const before = plain([...api.data]);
  const failing = workspace(async (_url, init) => {
    if (init.method === 'PUT') throw Object.assign(new Error('workspace down'), { status: 503 });
    return api.fetchJson(_url, init);
  }, session);
  const trip = await failing.loadTripWorkspace('trip');
  await assert.rejects(failing.saveTripWorkspace({ ...trip, transportPlan: plan('TRAIN') }), /workspace down/);
  assert.deepEqual(plain([...api.data]), before);
});

test('malformed/foreign workspace and wrong save acknowledgement are rejected', async () => {
  const session = { token: 'A' };
  await assert.rejects(workspace(async () => ({ id: 'other-trip', workspaceRevision: 1 }), session).loadTripWorkspace('trip'), /không khớp/);
  await assert.rejects(workspace(async () => ({ id: 'trip', workspaceRevision: 1, transportPlan: plan('TRAIN') }), session)
    .saveTripWorkspace({ id: 'trip', transportPlan: plan('CAR') }), /chưa xác nhận/);
});

test('invalid mode, removed leg, unselectable option and stale fingerprint are never restored', () => {
  const legs = [{ leg_id: 'leg-1', options: [{ mode: 'CAR', availability: 'AVAILABLE', route_status: 'ROUTED' }] }];
  assert.deepEqual(plain(transport.currentTransportSelections(plan(), 'confirmed', fingerprint, legs)), { 'leg-1': 'CAR' });
  for (const [saved, fp, current] of [[plan('spaceship'), fingerprint, legs], [plan(), fingerprint, []],
    [plan(), 'b'.repeat(64), legs], [plan('TRAIN'), fingerprint, legs]]) {
    assert.deepEqual(plain(transport.currentTransportSelections(saved, 'confirmed', fp, current)), {});
  }
  assert.equal(transport.normalizeTransportPlan({ version: 1, confirmedAlternatives: 'bad' }), undefined);
});

const panelSource = readFileSync(new URL('../src/components/planner/TransportOptionsPanel.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('Panel.tsx', panelSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let apply, hydrate;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'applySelections') apply = node.initializer.getText(ast);
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
    && node.arguments[0].getText(ast).includes('loadTripWorkspace')) hydrate = node.arguments[0].getText(ast);
  ts.forEachChild(node, visit);
}
visit(ast);
function panelHarness(save, load = async () => ({ id: 'trip-A', transportPlan: plan(), workspaceRevision: 3 })) {
  const state = {};
  const context = {
    response: { alternative_id: 'confirmed', itinerary_fingerprint: fingerprint,
      legs: [{ leg_id: 'leg-1', options: [{ mode: 'CAR', availability: 'AVAILABLE', route_status: 'ROUTED' }] }] },
    canApply: true, saveInFlight: { current: false }, scopeKey: 'scope-A', currentScope: { current: 'scope-A' }, token: 'A', tokenNow: () => 'A',
    trip: { id: 'trip-A', title: 'Old title' }, latestTrip: { current: { id: 'trip-A', title: 'Latest title' } },
    workspaceRevision: 3, draft: { 'leg-1': 'CAR' }, estimatedDraft: { scope: 'scope-A', choices: {} }, storedPlan: undefined,
    buildConfirmedTransportPlan: transport.buildConfirmedTransportPlan, canSelectTransportOption: transport.canSelectTransportOption,
    saveTripWorkspace: save, loadTripWorkspace: load, AbortController, Error,
    transportLegKey: (leg) => leg.leg_id,
    setDraft: next => { state.draft = typeof next === 'function' ? next(context.draft) : next; },
    setEstimatedDraft: next => { state.estimatedDraft = next(context.estimatedDraft); },
    onTripUpdate: trip => { state.updatedTrip = trip; },
  };
  for (const key of ['Saving', 'SaveError', 'SaveMessage', 'StoredPlan', 'WorkspaceRevision', 'WorkspaceReady']) {
    context[`set${key}`] = value => { state[key] = value; };
  }
  vm.runInNewContext(ts.transpileModule(`globalThis.apply = ${apply}; globalThis.hydrate = ${hydrate};`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  return { context, state };
}

test('actual hydration effect reads workspace without overwriting parent trip metadata', async () => {
  const { context, state } = panelHarness(async () => ({}));
  const cleanup = context.hydrate();
  await new Promise(r => setImmediate(r));
  assert.equal(state.StoredPlan.confirmedAlternatives[0].selections[0].mode, 'CAR');
  assert.equal(state.WorkspaceRevision, 3);
  assert.equal(state.WorkspaceReady, 'scope-A');
  assert.equal(state.updatedTrip, undefined);
  cleanup();
});

test('actual hydration effect discards late old-trip result and reports failure', async () => {
  let resolve;
  const { context, state } = panelHarness(async () => ({}), () => new Promise(r => resolve = r));
  const cleanup = context.hydrate();
  context.currentScope.current = 'scope-B';
  resolve({ transportPlan: plan(), workspaceRevision: 3 });
  await new Promise(r => setImmediate(r));
  assert.equal(state.StoredPlan, undefined);
  assert.equal(state.WorkspaceReady, '');
  cleanup();
  const failed = panelHarness(async () => ({}), async () => { throw new Error('down'); });
  failed.context.hydrate();
  await new Promise(r => setImmediate(r));
  assert.match(failed.state.SaveError, /Chưa tải được/);
  assert.equal(failed.state.WorkspaceReady, '');
});

test('actual apply waits for persistence, merges only transport into latest metadata, and prevents duplicate clicks', async () => {
  let resolve, calls = 0;
  const { context, state } = panelHarness(async () => { calls++; return new Promise(r => resolve = r); });
  const first = context.apply(); await context.apply();
  assert.equal(calls, 1); assert.equal(state.updatedTrip, undefined); assert.equal(state.SaveMessage, '');
  resolve({ id: 'trip-A', title: 'Stale server metadata', transportPlan: plan(), workspaceRevision: 4 });
  await first;
  assert.equal(state.updatedTrip.title, 'Latest title');
  assert.equal(state.updatedTrip.workspaceRevision, 4);
  assert.match(state.SaveMessage, /Đã lưu/);
});

test('actual apply reports persistence error without success; old success cannot update another trip', async () => {
  const failed = panelHarness(async () => { throw new Error('failed persistence'); });
  await failed.context.apply();
  assert.equal(failed.state.updatedTrip, undefined);
  assert.equal(failed.state.SaveMessage, '');
  assert.equal(failed.state.SaveError, 'failed persistence');
  let resolve;
  const old = panelHarness(() => new Promise(r => resolve = r));
  const pending = old.context.apply(); old.context.currentScope.current = 'scope-B';
  resolve({ transportPlan: plan(), workspaceRevision: 4 }); await pending;
  assert.equal(old.state.updatedTrip, undefined);
  assert.equal(old.state.SaveMessage, '');
});


test('saved mode resolves only the exact ordered day/stop leg, never default motorcycle or another leg', () => {
  const option = { mode:'CAR', availability:'AVAILABLE', route_status:'ROUTED', duration_seconds:480, distance_meters:6300, emissions_status:'UNAVAILABLE', estimated_co2e_kg:null };
  const legs = [1,2].map(day => ({day_number:day,leg_id:'leg-'+day,origin:{point_type:'POI',point_id:'a'},destination:{point_type:'POI',point_id:'b'},options:[option]}));
  const response = { legs };
  const confirmed = transport.currentTransportSelections(plan(), 'confirmed', fingerprint, legs);
  const resolved = transport.resolveTransportLeg(response,confirmed,1,'a','b');
  assert.equal(resolved.option.mode,'CAR');
  assert.equal(resolved.option.duration_seconds,480);
  assert.equal(resolved.option.estimated_co2e_kg,null);
  assert.equal(transport.resolveTransportLeg(response,confirmed,2,'a','b').option,undefined);
  assert.equal(transport.resolveTransportLeg(response,confirmed,1,'b','a').leg,undefined);
  const stale = transport.currentTransportSelections(plan(),'confirmed','b'.repeat(64),legs);
  assert.equal(transport.resolveTransportLeg(response,stale,1,'a','b').option,undefined);
});

test('contextual save preserves other confirmed legs and does not apply their unsaved drafts', async () => {
  let sent;
  const {context} = panelHarness(async trip => {sent=trip;return {...trip,workspaceRevision:4};});
  context.confirmed={'leg-2':'TRAIN'};
  context.draft={'leg-1':'CAR','leg-2':'CAR'};
  context.response.legs.push({leg_id:'leg-2',options:[{mode:'TRAIN',availability:'USER_PROVIDED',train_departure_at:'08:00',train_arrival_at:'09:00',train_ticket_status:'NOT_CONFIRMED'}]});
  await context.apply('leg-1');
  assert.equal(sent.transportPlan.confirmedAlternatives[0].selections.find(item=>item.legId==='leg-2').mode,'TRAIN');
});


test('Task4 local popover draft saves exact leg without changing shared draft, rejects unsupported choices', async () => {
  let calls=0,sent;
  const {context,state}=panelHarness(async trip=>{calls++;sent=trip;return {...trip,workspaceRevision:4};});
  Object.assign(context,{workspaceReady:'scope-A',disabled:false,loading:false,saving:false,canApply:false,confirmed:{'leg-2':'TRAIN'},draft:{}});
  context.response.legs.push({leg_id:'leg-2',options:[{mode:'TRAIN',availability:'USER_PROVIDED',train_departure_at:'08:00',train_arrival_at:'09:00',train_ticket_status:'NOT_CONFIRMED'}]});
  assert.equal(await context.apply('leg-1','WALKING'),false);
  assert.equal(calls,0);
  assert.equal(await context.apply('leg-1','CAR'),true);
  assert.equal(calls,1);
  assert.deepEqual(plain(context.draft),{});
  assert.equal(sent.transportPlan.confirmedAlternatives[0].selections.find(item=>item.legId==='leg-2').mode,'TRAIN');
  assert.equal(state.StoredPlan.confirmedAlternatives[0].selections.find(item=>item.legId==='leg-1').mode,'CAR');
});

test('saving from leg details applies the override without committing or discarding another draft', async () => {
  let sent;
  const { context, state } = panelHarness(async trip => {
    sent = trip;
    return { ...trip, workspaceRevision: 4 };
  });
  Object.assign(context, {
    workspaceReady: 'scope-A', disabled: false, loading: false, saving: false,
    confirmed: { 'leg-1': 'MOTORCYCLE', 'leg-2': 'TRAIN' },
    draft: { 'leg-1': 'BUS', 'leg-2': 'CAR' },
    estimatedDraft: { scope: 'scope-A', choices: { 'leg-1': 'BUS', 'leg-2': 'CAR' } },
  });
  context.response.legs.push({
    leg_id: 'leg-2',
    options: [{ mode: 'TRAIN', availability: 'USER_PROVIDED', train_departure_at: '08:00', train_arrival_at: '09:00', train_ticket_status: 'NOT_CONFIRMED' }],
  });
  assert.equal(await context.apply('leg-1', 'CAR'), true);
  assert.deepEqual(plain(transport.currentTransportSelections(sent.transportPlan, 'confirmed', fingerprint)), {
    'leg-1': 'CAR', 'leg-2': 'TRAIN',
  });
  assert.deepEqual(plain(state.draft), { 'leg-1': 'CAR', 'leg-2': 'CAR' });
  assert.deepEqual(plain(state.estimatedDraft.choices), { 'leg-2': 'CAR' });
});


test('Task4 overview filters missing/invalid coordinates and grouping preserves every place deterministically', () => {
  const helpers=module('components/planner/plannerMapScope.ts',{});
  const pois=[{id:'a',lat:16,lng:108},{id:'a',lat:16,lng:108},{id:'bad',lat:null,lng:108},{id:'range',lat:100,lng:108},{id:'b',lat:16.47,lng:107.58}];
  assert.deepEqual(plain(helpers.validPlannerPois(pois)).map(p=>p.id),['a','b']);
  const points=[{id:'c',x:200,y:300},{id:'b',x:12,y:14},{id:'a',x:10,y:10}];
  const groups=helpers.groupOverviewPoints(points);
  assert.deepEqual(plain(groups).map(g=>g.map(p=>p.id)),[['a','b'],['c']]);
  assert.deepEqual(plain(helpers.groupOverviewPoints([...points].reverse())),plain(groups));
});

test('Task4 late route result cannot overwrite a newer day, even if provider ignores abort', async () => {
  const source=readFileSync(new URL('../src/components/planner/ItineraryRouteMap.tsx',import.meta.url),'utf8');
  const routeAst=ts.createSourceFile('route.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let callback;
  function walk(node){if(ts.isVariableDeclaration(node)&&node.name.getText(routeAst)==='loadDayRoute')callback=node.initializer.arguments[0].getText(routeAst);ts.forEachChild(node,walk);}walk(routeAst);
  const pending=new Map(),seen=[];
  const context={routeRequestRef:{current:0},routeCacheRef:{current:new Map()},getLiveStopsForDay:n=>[{poi_id:'poi'+n,latitude:16+n/100,longitude:108}],computeDynamicRoute:(_s,_p,_id,n)=>new Promise(r=>pending.set(n,r)),setRouteData:data=>{if(data)seen.push(data.day_number);},setLoading:()=>{},setError:()=>{},priorityProfile:'balanced',itineraryId:'isolated',propTotalDays:2,days:[],console};
  context.routeInputsKey=JSON.stringify([1,2].map(n=>[n,context.getLiveStopsForDay(n)])); context.routeTotalDays=context.propTotalDays; context.hasLiveDays=true;
  vm.runInNewContext(ts.transpileModule('globalThis.load='+callback,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
  const first=context.load(1),second=context.load(2);
  pending.get(2)({day_number:2});await second;
  pending.get(1)({day_number:1});await first;
  assert.deepEqual(seen,[2]);
  assert.equal(context.routeCacheRef.current.size,1);
});


test('Focused route presentation uses only confirmed provider metrics and never invents missing CO2', () => {
  const presentation=module('components/planner/transportPresentation.ts',{'@/services/transport':transport});
  assert.equal(presentation.confirmedLegSummary(), 'Chưa xác nhận phương tiện cho chặng này');
  const option={mode:'CAR',distance_meters:1800,duration_seconds:120,emissions_status:'ESTIMATED',estimated_co2e_kg:0.3078};
  const label=presentation.confirmedLegSummary(option);
  assert.ok(label.includes('1,8 km') && label.includes('2 phút') && label.includes('0,308 kg CO₂e'));
  assert.ok(!presentation.confirmedLegSummary({...option,emissions_status:'UNAVAILABLE'}).includes('CO₂e'));
  assert.ok(!presentation.confirmedLegSummary({...option,distance_meters:null,duration_seconds:null,estimated_co2e_kg:null}).includes('km'));
});

test('Unavailable routes are not presented as measured zero distance or zero carbon',()=>{
  const available=module('components/planner/transportPresentation.ts',{'@/services/transport':transport}).routeMetricsAvailable;
  assert.equal(available(null),false);
  assert.equal(available({routing_provider:'client_unavailable'}),false);
  assert.equal(available({routing_provider:'osrm',distance_meters:0}),true,'Co-located measured stops legitimately have zero distance');
  assert.equal(available({routing_provider:'fallback',distance_meters:1000}),true,'Labeled provider estimates remain usable');
});

test('A failed route request preserves real stops and is not cached as a zero-distance success', async()=>{
  const {createServer}=await import('vite');
  const server=await createServer({server:{middlewareMode:true},appType:'custom',logLevel:'silent'});
  const helpers=await server.ssrLoadModule('/src/components/planner/routeLegPresentation.ts');
  try {
  const source=readFileSync('src/components/planner/ItineraryRouteMap.tsx','utf8');
  const ast=ts.createSourceFile('route.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let callback;
  const walk=node=>{if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='loadDayRoute')callback=node.initializer.arguments[0].getText(ast);ts.forEachChild(node,walk);};walk(ast);
  const stops=[{poi_id:'a',latitude:16.47,longitude:107.58},{poi_id:'b',latitude:16.48,longitude:107.59}];
  let shown;
  const context={estimateFallbackRoute:helpers.estimateFallbackRoute,routeRequestRef:{current:0},routeCacheRef:{current:new Map()},getLiveStopsForDay:()=>stops,computeDynamicRoute:async()=>{throw Object.assign(new Error('rate limit'),{status:429});},setRouteData:data=>{shown=data;},setLoading:()=>{},setError:()=>{},priorityProfile:'balanced',itineraryId:'trip',propTotalDays:1,days:[],console:{warn:()=>{}}};
  context.routeInputsKey=JSON.stringify([1,2].map(n=>[n,context.getLiveStopsForDay(n)])); context.routeTotalDays=context.propTotalDays; context.hasLiveDays=true;
  vm.runInNewContext(ts.transpileModule('globalThis.load='+callback,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
  await context.load(1);
  assert.equal(shown.routing_provider,'client_estimate');
  assert.ok(shown.distance_meters > 0 && shown.duration_seconds > 0);
  assert.deepEqual(plain(shown.stops),stops);
  assert.equal(context.routeCacheRef.current.size,1,'The labeled fallback prevents a render from retrying the API');
  } finally { await server.close(); }
});
