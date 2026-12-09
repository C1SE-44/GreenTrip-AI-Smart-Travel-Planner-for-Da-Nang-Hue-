import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
let server;
before(async () => { server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' }); });
after(async () => { await server?.close(); });

test('Concurrent profile consumers share one request, retry after failures and reject an account switch', async () => {
  const auth = await server.ssrLoadModule('/src/services/auth.ts');
  const originalFetch = globalThis.fetch;
  const originalLocal = globalThis.localStorage, originalSession = globalThis.sessionStorage;
  let token = 'account-a', count = 0, release;
  globalThis.localStorage = { getItem: () => token };
  globalThis.sessionStorage = { getItem: () => null };
  const gate = new Promise(resolve => { release = resolve; });
  globalThis.fetch = async () => { count++; await gate; return { ok: true, json: async () => ({ user_id: 'a', email: 'a@example.test', role: 'USER' }) }; };
  try {
    const calls = [auth.getMe(), auth.getMe(), auth.getMe()];
    release();
    const results = await Promise.all(calls);
    assert.equal(count, 1);
    assert.equal(results[0].user_id, 'a');
    await auth.getMe();
    assert.equal(count, 2, 'No persisted profile/session cache skips subsequent server authorization');
    let resolveChanged;
    const changed = new Promise(resolve => { resolveChanged = resolve; });
    globalThis.fetch = async () => { await changed; return { ok: true, json: async () => ({ user_id: 'a', email: 'a@example.test' }) }; };
    const pending = auth.getMe();
    token = 'account-b'; resolveChanged();
    await assert.rejects(pending, /đã thay đổi/);
    globalThis.fetch = async () => { throw new Error('offline'); };
    await assert.rejects(auth.getMe(), /offline/);
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ user_id: 'b', email: 'b@example.test' }) });
    assert.equal((await auth.getMe()).user_id, 'b');
  } finally { globalThis.fetch = originalFetch; globalThis.localStorage = originalLocal; globalThis.sessionStorage = originalSession; }
});

test('Explore city/category/slider changes do not rerun the production catalogue load effect', async () => {
  const ts = (await import('typescript')).default;
  const vm = await import('node:vm');
  const source = readFileSync('src/pages/ExplorePage.tsx', 'utf8');
  const ast = ts.createSourceFile('view.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let dependencyExpression;
  const visit = node => {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect' && node.arguments[0]?.getText(ast).includes('async function loadPois')) dependencyExpression = node.arguments[1].getText(ast);
    ts.forEachChild(node, visit);
  };
  visit(ast); assert.ok(dependencyExpression);
  const context = { exports: {}, needsPois: true, filterValues: { localAuthenticOnly: false, budget: 'all', ecoPriority: 'all' }, poiReloadKey: 0, cityFilter: 'all', categoryFilter: 'all' };
  const code = ts.transpileModule('export const deps = () => ' + dependencyExpression, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, context);
  const initial = Array.from(context.exports.deps());
  context.cityFilter = 'Huế'; context.categoryFilter = 'quan-an'; context.filterValues.budget = '$'; context.filterValues.ecoPriority = 'pure';
  assert.deepEqual(Array.from(context.exports.deps()), initial);
  context.filterValues.localAuthenticOnly = true;
  assert.notDeepEqual(Array.from(context.exports.deps()), initial, 'KG qualification remains server-backed');
});
