import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');

function makeJwt(sub) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub })).toString('base64url');
  return `${header}.${payload}.signature`;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function loadPackingModule(env = {}) {
  const source = readFileSync(new URL('../src/utils/tripExportAndChecklist.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const listeners = new Map();
  const win = {
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent: (type) => {
      for (const fn of listeners.get(type) ?? []) fn();
    },
  };
  const localStorage = env.localStorage ?? createMemoryStorage();
  const sessionStorage = env.sessionStorage ?? createMemoryStorage();
  vm.runInNewContext(compiled, {
    exports,
    require: () => ({ parseStartDateFromTrip: () => ({ month: 11 }) }),
    TextEncoder,
    atob: (str) => Buffer.from(str, 'base64').toString('binary'),
    localStorage,
    sessionStorage,
    window: win,
  });
  return { mod: exports, localStorage, sessionStorage, win };
}

test('T098: Account A and Account B using the same tripId stay completely isolated', () => {
  const store = createMemoryStorage();
  const { mod, localStorage } = loadPackingModule({ localStorage: store });

  localStorage.setItem('access_token', makeJwt('user-alpha'));
  mod.savePackingState('trip-shared-1', { checkedIds: ['refill-bottle', 'tote-bag'], season: 'rainy' }, store);

  localStorage.setItem('access_token', makeJwt('user-beta'));
  const betaLoaded = mod.loadPackingState('trip-shared-1', 'sunny', store);
  assert.deepEqual(JSON.parse(JSON.stringify(betaLoaded)), { checkedIds: [], season: 'sunny' });

  mod.savePackingState('trip-shared-1', { checkedIds: ['sun-hat-glasses'], season: 'sunny' }, store);

  // Switch back to Account A: original state preserved
  localStorage.setItem('access_token', makeJwt('user-alpha'));
  const alphaReload = mod.loadPackingState('trip-shared-1', 'sunny', store);
  assert.deepEqual(JSON.parse(JSON.stringify(alphaReload)), {
    checkedIds: ['refill-bottle', 'tote-bag'],
    season: 'rainy',
  });
});

test('T098: Same account reload preserves packing checklist state', () => {
  const store = createMemoryStorage();
  const token = makeJwt('user-reload-1');
  store.setItem('access_token', token);

  const first = loadPackingModule({ localStorage: store });
  first.mod.savePackingState('trip-hue-2', { checkedIds: ['compact-umbrella'], season: 'rainy' }, store);

  // Fresh module load simulating browser reload with same token
  const second = loadPackingModule({ localStorage: store });
  const loaded = second.mod.loadPackingState('trip-hue-2', 'sunny', store);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded)), {
    checkedIds: ['compact-umbrella'],
    season: 'rainy',
  });
});

test('T098: Guest state is isolated from authenticated accounts and logout does not leak A into guest', () => {
  const store = createMemoryStorage();
  const { mod, localStorage } = loadPackingModule({ localStorage: store });

  // Guest checks item
  mod.savePackingState('trip-guest-1', { checkedIds: ['walking-shoes'], season: 'sunny' }, store);
  assert.equal(mod.packingStorageKey('trip-guest-1'), 'greentrip_packing_guest_trip-guest-1');

  // Login as User A -> does NOT see guest checklist
  localStorage.setItem('access_token', makeJwt('user-a'));
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.loadPackingState('trip-guest-1', 'rainy', store))),
    { checkedIds: [], season: 'rainy' },
  );

  // User A saves own item, then logs out -> guest still sees only guest item
  mod.savePackingState('trip-guest-1', { checkedIds: ['rain-suit-2piece'], season: 'rainy' }, store);
  localStorage.removeItem('access_token');
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.loadPackingState('trip-guest-1', 'sunny', store))),
    { checkedIds: ['walking-shoes'], season: 'sunny' },
  );
});

test('T098: Legacy unscoped key greentrip_packing_<tripId> is NEVER imported into any account or guest', () => {
  const store = createMemoryStorage();
  store.setItem('greentrip_packing_trip-legacy', JSON.stringify({ checkedIds: ['refill-bottle'], season: 'rainy' }));
  const { mod, localStorage } = loadPackingModule({ localStorage: store });

  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.loadPackingState('trip-legacy', 'sunny', store))),
    { checkedIds: [], season: 'sunny' },
  );

  localStorage.setItem('access_token', makeJwt('user-new'));
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.loadPackingState('trip-legacy', 'sunny', store))),
    { checkedIds: [], season: 'sunny' },
  );
});

test('T098: Sample-trip checklist is isolated across Account A, Account B, and Guest', () => {
  const store = createMemoryStorage();
  const { mod, localStorage } = loadPackingModule({ localStorage: store });
  const sampleId = 'sample-danang-hue-3d';

  localStorage.setItem('access_token', makeJwt('user-a'));
  mod.savePackingState(sampleId, { checkedIds: ['modest-attire'], season: 'rainy' }, store);

  localStorage.setItem('access_token', makeJwt('user-b'));
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.loadPackingState(sampleId, 'sunny', store))),
    { checkedIds: [], season: 'sunny' },
  );

  localStorage.removeItem('access_token');
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.loadPackingState(sampleId, 'sunny', store))),
    { checkedIds: [], season: 'sunny' },
  );
});

test('T098: Account switch while UI is mounted notifies subscriber and loads new account state', () => {
  const store = createMemoryStorage();
  const { mod, localStorage, win } = loadPackingModule({ localStorage: store });

  localStorage.setItem('access_token', makeJwt('user-a'));
  mod.savePackingState('trip-live', { checkedIds: ['tote-bag'], season: 'rainy' }, store);

  let uiState = mod.loadPackingState('trip-live', 'sunny', store);
  let notifications = 0;
  const unsubscribe = mod.subscribePackingAccountSwitch(() => {
    notifications += 1;
    uiState = mod.loadPackingState('trip-live', 'sunny', store);
  });

  // Switch to Account B and dispatch auth-change
  localStorage.setItem('access_token', makeJwt('user-b'));
  win.dispatchEvent('auth-change');

  assert.equal(notifications, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(uiState)), { checkedIds: [], season: 'sunny' });
  unsubscribe();
});

test('T098: Raw access tokens are never used as localStorage keys', () => {
  const store = createMemoryStorage();
  const opaqueSecret = 'opaque-secret-token-value-987654321';
  const jwtToken = makeJwt('user-secret-sub');
  const { mod, localStorage } = loadPackingModule({ localStorage: store });

  localStorage.setItem('access_token', opaqueSecret);
  const opaqueKey = mod.packingStorageKey('trip-1');
  assert.ok(!opaqueKey.includes(opaqueSecret), 'opaque raw token must be hashed, never embedded in key');
  assert.match(opaqueKey, /^greentrip_packing_account-token-[a-z0-9]+_trip-1$/);

  localStorage.setItem('access_token', jwtToken);
  const jwtKey = mod.packingStorageKey('trip-1');
  assert.ok(!jwtKey.includes(jwtToken), 'raw JWT must never be embedded in key');
  assert.equal(jwtKey, 'greentrip_packing_account-user-secret-sub_trip-1');
});
