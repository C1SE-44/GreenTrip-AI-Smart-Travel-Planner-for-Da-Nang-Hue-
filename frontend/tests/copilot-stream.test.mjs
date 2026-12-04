import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadCopilotService(fetchImpl) {
  const source = readFileSync(new URL('../src/services/copilotService.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  const exports = {};
  const deps = {
    '../lib/api': {
      API_BASE_URL: 'http://127.0.0.1:8000',
      fetchJson: async (path, init) => {
        const res = await fetchImpl(`http://127.0.0.1:8000${path}`, init);
        return await res.json();
      },
    },
  };

  vm.runInNewContext(compiled, {
    exports,
    require: (name) => deps[name] || {},
    fetch: fetchImpl,
    Headers,
    TextDecoder,
    Promise,
    JSON,
    Error,
    console,
    AbortController,
    DOMException,
    setTimeout,
    clearTimeout,
  });
  return exports;
}

test('parseSseChunkBuffer handles split UTF-8 Vietnamese frames cleanly', () => {
  const service = loadCopilotService(async () => ({}));
  const firstHalf = 'event: status\ndata: {"message":"Đang tìm..."}\n\nevent: del';
  const secondHalf = 'ta\ndata: {"text":"Xin chào Đà Nẵng"}\n\n';

  const res1 = service.parseSseChunkBuffer(firstHalf);
  assert.equal(res1.events.length, 1);
  assert.equal(res1.events[0].event, 'status');
  assert.equal(res1.remainder, 'event: del');

  const res2 = service.parseSseChunkBuffer(res1.remainder + secondHalf);
  assert.equal(res2.events.length, 1);
  assert.equal(res2.events[0].event, 'delta');
  assert.equal(JSON.parse(res2.events[0].data).text, 'Xin chào Đà Nẵng');
  assert.equal(res2.remainder, '');
});

const validReply = { reply_text: 'rất rất đẹp', intent: 'general_chat', suggested_pois: [], action_type: 'none' };
const request = { message: 'test', trip_context: { destination: 'Huế', days_count: 1, current_day: 1 } };
function sseFetch(events) {
  return async () => {
    let index = 0;
    const frames = events.map(([event, data]) => new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    return { ok: true, status: 200, body: { getReader: () => ({
      read: async () => index < frames.length ? { done: false, value: frames[index++] } : { done: true },
      cancel: async () => {}, releaseLock() {},
    }) } };
  };
}

test('backend token/delta aliases append once and preserve legitimate repeated words', async () => {
  const events = ['rất ', 'rất ', 'đẹp'].flatMap(text => [['token', { text }], ['delta', { text }]]);
  let delta = '', token = '';
  const result = await loadCopilotService(sseFetch([...events, ['complete', validReply], ['done', validReply]]))
    .streamCopilotChat(request, { onDelta: text => delta += text, onToken: text => token += text });
  assert.equal(delta, 'rất rất đẹp');
  assert.equal(token, delta);
  assert.equal(result.reply_text, delta);
});

for (const event of ['token', 'delta']) {
  test(`${event}-only repeated chunks are preserved`, async () => {
    let text = '';
    await loadCopilotService(sseFetch([[event, { text: 'rất ' }], [event, { text: 'rất ' }], ['done', validReply]]))
      .streamCopilotChat(request, { onDelta: chunk => text += chunk });
    assert.equal(text, 'rất rất ');
  });
}

for (const [index, payload] of [
  { ...validReply, reply_text: 123 },
  { ...validReply, updated_itinerary_state: [{}] },
  { ...validReply, updated_itinerary_state: [] },
  { ...validReply, updated_itinerary_state: [{ day_number: 1, stops: [{}] }] },
  { ...validReply, updated_itinerary_state: [{ day_number: 1, stops: [{ name: 'A', poi_id: {} }] }] },
  { ...validReply, updated_itinerary_state: [{ day_number: 1, stops: [{ name: 'A', start_time: '25:99' }] }] },
  { ...validReply, trip_memory: { city: {} } },
  { ...validReply, suggested_pois: [{}] },
].entries()) {
  test(`invalid payload ${index + 1} rejects HTTP/SSE and preserves existing plan`, async () => {
    const existingPlan = [{ day_number: 1, stops: [{ name: 'Giữ nguyên' }] }];
    let plan = existingPlan;
    await assert.rejects(async () => {
      const response = await loadCopilotService(sseFetch([['done', payload]])).streamCopilotChat(request);
      plan = response.updated_itinerary_state;
    }, /không đúng cấu trúc/);
    assert.equal(plan, existingPlan);
    await assert.rejects(loadCopilotService(async () => ({ json: async () => payload })).sendCopilotChat(request), /không đúng cấu trúc/);
  });
}

test('valid preview/persisted itineraries allow rest/custom and empty days', async () => {
  for (const stops of [[{ order: 1, poi_id: 'p1', name: 'Điểm A', lat: 16, lng: 108 }],
    [{ stop_id: 's1', poi_id: null, title: 'Nghỉ trưa', stop_type: 'rest', start_time: '12:00', end_time: '13:00', sequence: 0 }], []]) {
    const reply = { ...validReply, updated_itinerary_state: [{ day_number: 1, stops }] };
    assert.equal((await loadCopilotService(sseFetch([['done', reply]])).streamCopilotChat(request)).updated_itinerary_state[0].day_number, 1);
  }
});

test('interrupted stream rejects without HTTP retry', async () => {
  let calls = 0;
  const fetch = sseFetch([['delta', { text: 'partial' }]]);
  await assert.rejects(loadCopilotService((...args) => { calls++; return fetch(...args); }).streamCopilotChat(request), /kết thúc trước/);
  assert.equal(calls, 1);
});

test('500 without body never retries a possibly mutating request', async () => {
  let calls = 0;
  await assert.rejects(loadCopilotService(async () => { calls++; return { status: 500, ok: false, body: null }; }).streamCopilotChat(request), /500/);
  assert.equal(calls, 1);
});

test('fallback keeps the exact composed signal', async () => {
  const signals = [];
  await loadCopilotService(async (_url, init) => {
    signals.push(init.signal);
    return signals.length === 1 ? { status: 405, body: null } : { json: async () => validReply };
  }).streamCopilotChat(request, { signal: new AbortController().signal });
  assert.equal(signals.length, 2);
  assert.equal(signals[0], signals[1]);
});

test('fallback shares deadline and cannot succeed after timeout', async () => {
  let resolve, calls = 0, fallbackSignal;
  const result = loadCopilotService(async (_url, init) => {
    calls++;
    if (calls === 1) return { status: 404, body: null };
    fallbackSignal = init.signal;
    return { json: () => new Promise(r => resolve = r) };
  }).streamCopilotChat(request, { timeoutMs: 10 });
  await assert.rejects(result, error => error.name === 'TimeoutError');
  assert.equal(fallbackSignal.aborted, true);
  resolve(validReply);
});

test('abort cancels reader and suppresses late chunks', async () => {
  const controller = new AbortController();
  let read, cancelled = false, preview = '';
  const result = loadCopilotService(async () => ({ ok: true, status: 200, body: { getReader: () => ({
    read: () => new Promise(resolve => read = resolve), cancel: async () => { cancelled = true; }, releaseLock() {},
  }) } })).streamCopilotChat(request, { signal: controller.signal, onDelta: text => preview += text });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(result, error => error.name === 'AbortError');
  assert.equal(cancelled, true);
  read({ done: false, value: new TextEncoder().encode('event: delta\ndata: {"text":"late"}\n\n') });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(preview, '');
});

test('pre-aborted requests never fetch; HTTP-only requests also time out', async () => {
  let calls = 0;
  const service = loadCopilotService(async () => { calls++; return new Promise(() => {}); });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(service.streamCopilotChat(request, { signal: controller.signal }), error => error.name === 'AbortError');
  assert.equal(calls, 0);
  await assert.rejects(service.sendCopilotChat(request, { timeoutMs: 10 }), error => error.name === 'TimeoutError');
});

test('scope isolates trip/unmount cancellation and late A completion after B', async () => {
  const scope = loadCopilotService(async () => ({})).createCopilotRequestScope();
  let releaseA, state = 'trip A';
  const a = scope.start();
  const completionA = new Promise(resolve => releaseA = resolve).then(() => { if (a.isCurrent()) state = 'late A'; });
  scope.cancel();
  assert.equal(a.signal.aborted, true);
  const b = scope.start();
  if (b.isCurrent()) state = 'response B';
  releaseA(); await completionA;
  assert.equal(state, 'response B');
  a.finish(); assert.equal(b.isCurrent(), true);
  const c = scope.start();
  assert.equal(b.signal.aborted, true);
  assert.equal(b.isCurrent(), false);
  scope.cancel(); assert.equal(c.isCurrent(), false);
});

test('both callers wire cancellation and guard completion, errors and cleanup', () => {
  for (const file of ['IdeationChatView', 'TripOverviewView']) {
    const source = readFileSync(new URL(`../src/components/planner/${file}.tsx`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.match(source, /return \(\) => scope.cancel\(\)/);
    assert.match(source, /signal: activeRequest.signal/);
    assert.match(source, /if \(!isCurrent\(\)\) return;\n\s*(?:if \(res.detected_constraints\)|\/\/ 1\.)/);
    assert.match(source, /catch \(err\) \{\n\s*if \(!isCurrent\(\)\) return;/);
    assert.match(source, /finally \{\n\s*if \(isCurrent\(\)\)/);
  }
  const overview = readFileSync(new URL('../src/components/planner/TripOverviewView.tsx', import.meta.url), 'utf8');
  assert.match(overview, /currentTripId.current === requestTripId/);
});

// Execute the production handler, not a reimplementation of its state guards.
function loadIdeationHandler(streamCopilotChat) {
  const source = readFileSync(new URL('../src/components/planner/IdeationChatView.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('IdeationChatView.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'handleSend') handler = node.initializer.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(handler);
  const state = { Messages: [], CurrentItineraryState: [{ day_number: 1, stops: [{ name: 'Original' }] }] };
  const scope = loadCopilotService(async () => ({})).createCopilotRequestScope();
  const context = {
    requestScope: { current: scope }, streamCopilotChat, pendingAttachment: null, input: '', isSending: false,
    messages: [], combinedUserText: '', selectedIdeaPoiIds: [], suggestedPlacesHistory: [], activeConstraints: [], tripMemory: {},
    currentItineraryState: state.CurrentItineraryState, streamingSources: [], nowHHMM: () => '10:00',
    extractTripIntentFromPrompt: () => ({}), sanitizeCopilotReplyText: text => text, console, Error,
  };
  for (const key of ['Messages', 'Input', 'PendingAttachment', 'ErrorMessage', 'LastFailedPrompt', 'StreamingText', 'StreamingStatus',
    'IsSending', 'StreamingSources', 'ActiveConstraints', 'TripMemory', 'CurrentItineraryState', 'IsSplitMapCollapsed']) {
    context[`set${key}`] = value => { state[key] = typeof value === 'function' ? value(state[key]) : value; };
  }
  const compiled = ts.transpileModule(`globalThis.handler = ${handler}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(compiled, context);
  return { send: context.handler, state, scope };
}

test('actual Ideation handler ignores old success and callbacks after newer response', async () => {
  const pending = [];
  const { send, state } = loadIdeationHandler((_request, callbacks) => new Promise(resolve => pending.push({ resolve, callbacks })));
  const a = send('A');
  const b = send('B');
  pending[1].resolve({ ...validReply, reply_text: 'response B' });
  await b;
  pending[0].callbacks.onDelta('late A');
  pending[0].callbacks.onStatus('late status');
  pending[0].resolve({ ...validReply, reply_text: 'response A', updated_itinerary_state: [{ day_number: 1, stops: [] }] });
  await a;
  assert.equal(state.Messages.at(-1).text, 'response B');
  assert.equal(state.StreamingText, '');
  assert.equal(state.StreamingStatus, null);
  assert.equal(state.CurrentItineraryState[0].stops[0].name, 'Original');
});

test('actual Ideation unmount cancellation ignores late errors and does not clean up newer request state', async () => {
  let rejectA;
  const { send, state, scope } = loadIdeationHandler(() => new Promise((_resolve, reject) => rejectA = reject));
  const a = send('A');
  scope.cancel();
  state.IsSending = 'new screen';
  rejectA(new Error('late error'));
  await a;
  assert.equal(state.ErrorMessage, null);
  assert.equal(state.IsSending, 'new screen');
});

test('actual Ideation reports invalid response without replacing its itinerary', async () => {
  const service = loadCopilotService(sseFetch([['done', { ...validReply, updated_itinerary_state: [{}] }]]));
  const { send, state } = loadIdeationHandler(service.streamCopilotChat);
  await send('edit itinerary');
  assert.match(state.ErrorMessage, /không đúng cấu trúc/);
  assert.equal(state.CurrentItineraryState[0].stops[0].name, 'Original');
  assert.equal(state.Messages.filter(message => message.sender === 'assistant').length, 0);
  assert.equal(state.IsSending, false);
});

test('hanging stream times out and cancels reader', async () => {
  let cancelled = false;
  const service = loadCopilotService(async () => ({ ok: true, status: 200, body: { getReader: () => ({
    read: () => new Promise(() => {}), cancel: async () => { cancelled = true; }, releaseLock() {},
  }) } }));
  await assert.rejects(service.streamCopilotChat(request, { timeoutMs: 10 }), error => error.name === 'TimeoutError');
  assert.equal(cancelled, true);
});

test('actual Overview handler ignores old trip response even before effect cleanup', async () => {
  const source = readFileSync(new URL('../src/components/planner/TripOverviewView.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('TripOverviewView.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'handleSendChatMessage') handler = node.initializer.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(handler);
  let resolve, callbacks;
  const state = { ChatMessages: [] };
  const context = {
    requestScope: { current: loadCopilotService(async () => ({})).createCopilotRequestScope() },
    currentTripId: { current: 'trip A' }, trip: { id: 'trip A', budgetTier: 'standard' },
    chatMessages: [], pendingAttachment: null, chatInput: '', isAiThinking: false,
    persistTripChatTranscript() {}, categoryBudgets: {}, dayTargetForAdd: 1, currentUser: null,
    children: 0, infants: 0, adults: 2, tripIdeas: [], activeConstraints: [], tripMemory: {}, itineraryPlan: { days: [] },
    streamCopilotChat: (_request, cb) => { callbacks = cb; return new Promise(r => resolve = r); }, Error,
  };
  for (const key of ['ChatMessages', 'ChatInput', 'PendingAttachment', 'StreamingText', 'StreamingStatus', 'IsAiThinking', 'PendingCopilotProposal']) {
    context[`set${key}`] = value => { state[key] = typeof value === 'function' ? value(state[key]) : value; };
  }
  vm.runInNewContext(ts.transpileModule(`globalThis.handler = ${handler}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, context);
  const response = context.handler('edit trip A');
  context.currentTripId.current = 'trip B';
  state.StreamingText = 'B preview'; state.IsAiThinking = 'B request';
  callbacks.onDelta('late A');
  resolve({ ...validReply, updated_itinerary_state: [{ day_number: 1, stops: [] }] });
  await response;
  assert.equal(state.StreamingText, 'B preview');
  assert.equal(state.IsAiThinking, 'B request');
  assert.equal(state.PendingCopilotProposal, undefined);
  assert.equal(state.ChatMessages.filter(message => message.sender === 'ai').length, 0);
});

test('streamCopilotChat streams status, delta chunks, and returns final done payload', async () => {
  const encoder = new TextEncoder();
  const sseChunks = [
    encoder.encode('event: status\ndata: {"message":"Đang phân tích..."}\n\n'),
    encoder.encode('event: delta\ndata: {"text":"Quán chay "}\n\n'),
    encoder.encode('event: delta\ndata: {"text":"An Nhiên"}\n\n'),
    encoder.encode('event: done\ndata: {"reply_text":"Quán chay An Nhiên","intent":"swap_meal_vegetarian","suggested_pois":[],"action_type":"none"}\n\n'),
  ];

  let idx = 0;
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () => {
          if (idx >= sseChunks.length) return { done: true, value: undefined };
          return { done: false, value: sseChunks[idx++] };
        },
      }),
    },
  });

  const service = loadCopilotService(mockFetch);
  const statuses = [];
  let streamedText = '';

  const finalRes = await service.streamCopilotChat(
    { message: 'đổi quán chay', trip_context: { destination: 'Đà Nẵng', days_count: 3, current_day: 1 } },
    {
      onStatus: (msg) => statuses.push(msg),
      onDelta: (chunk) => {
        streamedText += chunk;
      },
    }
  );

  assert.deepEqual(statuses, ['Đang phân tích...']);
  assert.equal(streamedText, 'Quán chay An Nhiên');
  assert.equal(finalRes.reply_text, 'Quán chay An Nhiên');
  assert.equal(finalRes.intent, 'swap_meal_vegetarian');
});

test('streamCopilotChat falls back to POST /trips/copilot/chat on 404', async () => {
  const calledUrls = [];
  const mockFetch = async (url) => {
    calledUrls.push(url);
    if (String(url).endsWith('/stream')) {
      return { ok: false, status: 404, body: null };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        reply_text: 'Fallback thành công',
        intent: 'general_chat',
        suggested_pois: [],
        action_type: 'none',
      }),
    };
  };

  const service = loadCopilotService(mockFetch);
  const res = await service.streamCopilotChat({
    message: 'xin chào',
    trip_context: { destination: 'Đà Nẵng', days_count: 3, current_day: 1 },
  });

  assert.equal(calledUrls.length, 2);
  assert.ok(calledUrls[1].endsWith('/trips/copilot/chat'));
  assert.equal(res.reply_text, 'Fallback thành công');
});

test('TripOverviewView & IdeationChatView wire streamCopilotChat and safe past-date save handling', () => {
  const overviewSource = readFileSync(
    new URL('../src/components/planner/TripOverviewView.tsx', import.meta.url),
    'utf8'
  );
  const ideationSource = readFileSync(
    new URL('../src/components/planner/IdeationChatView.tsx', import.meta.url),
    'utf8'
  );

  assert.ok(overviewSource.includes('streamCopilotChat'), 'TripOverviewView must use streamCopilotChat');
  assert.ok(overviewSource.includes('streamingText'), 'TripOverviewView must render progressive streamingText');
  assert.ok(
    overviewSource.includes('pendingCopilotProposal')
      && overviewSource.includes('confirmCopilotProposal')
      && overviewSource.includes('errMsg.includes(\'quá khứ\')'),
    'TripOverviewView must stage Copilot mutations for confirmation and handle past-date save rejection'
  );
  assert.ok(
    !overviewSource.includes('saveTripItinerary(nextPlan).catch'),
    'Copilot itinerary mutations must not save before user confirmation'
  );
  assert.ok(ideationSource.includes('streamCopilotChat'), 'IdeationChatView must use streamCopilotChat');
  assert.ok(ideationSource.includes('streamingText'), 'IdeationChatView must render progressive streamingText');
});
