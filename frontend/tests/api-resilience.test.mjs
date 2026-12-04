import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadApiModule(fetchImpl) {
  const raw = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8')
    .replace(/import\.meta\.env\.VITE_API_URL/g, '""')
    .replace(/import\.meta\.env\.VITE_API_BASE_URL/g, '""')
    .replace(/import\.meta\.env\.DEV/g, 'false');

  const transpiled = ts.transpileModule(raw, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  const exportsObj = {};
  const storage = { getItem: () => null };
  vm.runInNewContext(transpiled, {
    exports: exportsObj,
    module: { exports: exportsObj },
    fetch: fetchImpl,
    Headers,
    AbortController,
    setTimeout,
    clearTimeout,
    localStorage: storage,
    sessionStorage: storage,
  });
  return exportsObj;
}

test('fetchJson aborts and throws typed TIMEOUT error when request exceeds timeoutMs', async () => {
  const api = loadApiModule((_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    });
  }));

  await assert.rejects(
    () => api.fetchJson('/slow', { timeoutMs: 25 }),
    (err) => err.code === 'TIMEOUT' && /thời gian chờ/i.test(err.message),
  );
});

test('fetchJson distinguishes external ABORTED vs NETWORK failure', async () => {
  const external = new AbortController();
  const abortApi = loadApiModule((_url, init) => new Promise((_resolve, reject) => {
    if (init.signal.aborted) {
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    }
  }));
  external.abort();
  await assert.rejects(
    () => abortApi.fetchJson('/cancelled', { signal: external.signal }),
    (err) => err.code === 'ABORTED',
  );

  const networkApi = loadApiModule(async () => {
    throw new TypeError('Failed to fetch');
  });
  await assert.rejects(
    () => networkApi.fetchJson('/offline'),
    (err) => err.code === 'NETWORK',
  );
});

test('fetchJson classifies HTTP status codes, captures X-Request-ID, and forwards X-Idempotency-Key', async () => {
  let capturedHeaders = null;
  const api = loadApiModule(async (_url, init) => {
    capturedHeaders = init.headers;
    return {
      ok: false,
      status: 429,
      headers: new Headers({ 'X-Request-ID': 'req-rate-123' }),
      json: async () => ({ detail: 'Too many requests' }),
    };
  });

  await assert.rejects(
    () => api.fetchJson('/trips', { method: 'POST', idempotencyKey: 'idem-trip-1' }),
    (err) =>
      err.status === 429 &&
      err.code === 'RATE_LIMITED' &&
      err.requestId === 'req-rate-123' &&
      err.detail === 'Too many requests',
  );
  assert.equal(capturedHeaders.get('X-Idempotency-Key'), 'idem-trip-1');
});
