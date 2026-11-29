import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const exports = {};
vm.runInNewContext(
  ts.transpileModule(
    readFileSync(new URL('../src/utils/copilotApplyGuard.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText,
  { exports },
);

const { applyCopilotProposalSafely } = exports;
const sampleProposal = () => ({ plan: { trip_id: 'trip-1', days: [] } });

test('T080: synchronous onApplyItineraryPlan commits and reports applied', async () => {
  let appliedPlan = null;
  let committed = 0;
  let errors = 0;
  const inFlightRef = { current: false };

  const outcome = await applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef,
    isCurrent: () => true,
    onApplyItineraryPlan: (plan) => { appliedPlan = plan; },
    saveTripItinerary: async () => { throw new Error('should not call fallback save'); },
    onCommitted: () => { committed += 1; },
    onError: () => { errors += 1; },
  });

  assert.equal(outcome, 'applied');
  assert.equal(appliedPlan.trip_id, 'trip-1');
  assert.equal(committed, 1);
  assert.equal(errors, 0);
  assert.equal(inFlightRef.current, false);
});

test('T080: asynchronous onApplyItineraryPlan is awaited before commit/success toast', async () => {
  let resolveSave;
  let committed = 0;
  const pendingStates = [];
  const inFlightRef = { current: false };

  const promise = applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef,
    isCurrent: () => true,
    onApplyItineraryPlan: () => new Promise((resolve) => { resolveSave = resolve; }),
    saveTripItinerary: async () => undefined,
    onCommitted: () => { committed += 1; },
    onError: () => { assert.fail('unexpected error'); },
    onPendingChange: (p) => pendingStates.push(p),
  });

  // Before async save resolves, commit must NOT have fired (no false success)
  assert.equal(committed, 0);
  assert.equal(inFlightRef.current, true);

  resolveSave();
  const outcome = await promise;
  assert.equal(outcome, 'applied');
  assert.equal(committed, 1);
  assert.equal(inFlightRef.current, false);
  assert.deepEqual(pendingStates, [true, false]);
});

test('T080: rejected async callback reports error, preserves proposal, and never emits false success', async () => {
  let committed = 0;
  let capturedError = '';
  const inFlightRef = { current: false };

  const outcome = await applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef,
    isCurrent: () => true,
    onApplyItineraryPlan: async () => { throw new Error('Network offline'); },
    saveTripItinerary: async () => undefined,
    onCommitted: () => { committed += 1; },
    onError: (msg) => { capturedError = msg; },
  });

  assert.equal(outcome, 'failed');
  assert.equal(committed, 0);
  assert.match(capturedError, /Network offline/);
  assert.equal(inFlightRef.current, false);
});

test('T080: HTTP 409 conflict does not report success and surfaces conflict message', async () => {
  let committed = 0;
  let capturedError = '';
  const conflict = Object.assign(new Error(''), { status: 409 });

  const outcome = await applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef: { current: false },
    isCurrent: () => true,
    onApplyItineraryPlan: async () => { throw conflict; },
    saveTripItinerary: async () => undefined,
    onCommitted: () => { committed += 1; },
    onError: (msg) => { capturedError = msg; },
  });

  assert.equal(outcome, 'failed');
  assert.equal(committed, 0);
  assert.match(capturedError, /409|tải lại/i);
});

test('T080: expired credentials (401) do not report success and surface session error', async () => {
  let committed = 0;
  let capturedError = '';
  const unauth = Object.assign(new Error(''), { status: 401 });

  const outcome = await applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef: { current: false },
    isCurrent: () => true,
    onApplyItineraryPlan: async () => { throw unauth; },
    saveTripItinerary: async () => undefined,
    onCommitted: () => { committed += 1; },
    onError: (msg) => { capturedError = msg; },
  });

  assert.equal(outcome, 'failed');
  assert.equal(committed, 0);
  assert.match(capturedError, /hết hạn|đăng nhập/i);
});

test('T080: rapid double-click prevents duplicate apply while first save is pending', async () => {
  let callCount = 0;
  let resolveFirst;
  const inFlightRef = { current: false };

  const first = applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef,
    isCurrent: () => true,
    onApplyItineraryPlan: () => {
      callCount += 1;
      return new Promise((resolve) => { resolveFirst = resolve; });
    },
    saveTripItinerary: async () => undefined,
    onCommitted: () => undefined,
    onError: () => assert.fail('unexpected error'),
  });

  const second = await applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef,
    isCurrent: () => true,
    onApplyItineraryPlan: () => { callCount += 1; },
    saveTripItinerary: async () => undefined,
    onCommitted: () => assert.fail('second click must not commit'),
    onError: () => assert.fail('second click must not error'),
  });

  assert.equal(second, 'busy');
  assert.equal(callCount, 1);

  resolveFirst();
  assert.equal(await first, 'applied');
  assert.equal(inFlightRef.current, false);
});

test('T080: stale trip/account context after async save ignores completion without false toast', async () => {
  let current = true;
  let resolveSave;
  let committed = 0;

  const promise = applyCopilotProposalSafely({
    proposal: sampleProposal(),
    inFlightRef: { current: false },
    isCurrent: () => current,
    onApplyItineraryPlan: () => new Promise((resolve) => { resolveSave = resolve; }),
    saveTripItinerary: async () => undefined,
    onCommitted: () => { committed += 1; },
    onError: () => assert.fail('stale must not error'),
  });

  current = false;
  resolveSave();
  assert.equal(await promise, 'stale');
  assert.equal(committed, 0);
});

test('T080: TripOverviewView wires applyCopilotProposalSafely with Promise|void callback and disabled state', () => {
  const src = readFileSync(new URL('../src/components/planner/TripOverviewView.tsx', import.meta.url), 'utf8');
  assert.match(src, /onApplyItineraryPlan\?: \(plan: TripItinerary\) => Promise<void> \| void;/);
  assert.match(src, /await applyCopilotProposalSafely\(\{/);
  assert.match(src, /disabled=\{isApplyingProposal\}/);
});
