import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import { resolveConfig } from 'vite';

const ts = createRequire(import.meta.url)('typescript');
function load(file, dependencies = {}, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: name => dependencies[name] || {}, URL, Error, ...globals });
  return exports;
}
const config = load('utils/deploymentConfig.ts');

for (const base of ['/api', '/api/', 'https://api.example.invalid', 'https://api.example.invalid/api']) {
  test(`production API base accepts ${base}`, () => assert.doesNotThrow(() => config.validateBuildApiBase(base)));
}
for (const base of ['http://localhost:8000', 'https://localhost', 'https://127.0.0.1', 'https://[::1]',
  'https://[::ffff:127.0.0.1]', 'https://0.0.0.0', '//foreign.example.invalid', '/not-proxied',
  'https://user:secret@api.example.invalid', 'https://api.example.invalid?key=secret', '']) {
  test(`unsafe API base ${base.replace(/secret/g, 'placeholder')} is rejected without echoing value`, () => {
    assert.throws(() => config.validateBuildApiBase(base), error => !error.message.includes('secret') && /Production/.test(error.message));
  });
}

test('actual Vite config rejects loopback on build but keeps development proxy', async () => {
  const previous = process.env.VITE_API_URL;
  try {
    process.env.VITE_API_URL = 'http://localhost:8000';
    await assert.rejects(resolveConfig({ configFile: path.resolve('vite.config.ts'), mode: 'production' }, 'build'), /Production VITE_API/);
    const dev = await resolveConfig({ configFile: path.resolve('vite.config.ts'), mode: 'development' }, 'serve');
    assert.ok(dev.server.proxy['/api']);
    process.env.VITE_API_URL = '/api';
    assert.ok(await resolveConfig({ configFile: path.resolve('vite.config.ts'), mode: 'production' }, 'build'));
  } finally {
    if (previous === undefined) delete process.env.VITE_API_URL;
    else process.env.VITE_API_URL = previous;
  }
});

for (const dev of [false, true]) {
  for (const failure of ['network', '404']) {
    test(`${dev ? 'development' : 'production'} ${failure} message preserves rejection and correct audience`, async () => {
      const service = load('services/tripService.ts', { '../lib/api': { API_BASE_URL: '/api', IS_DEVELOPMENT: dev } }, {
        fetch: async () => {
          if (failure === 'network') throw new Error('offline');
          return { ok: false, status: 404, json: async () => ({}) };
        },
      });
      await assert.rejects(service.validateTripParameters({ destination: 'Huế', days: 1, num_people: 2 }), error => {
        assert.equal(error.name, 'ValidationError');
        assert.match(error.message, /dịch vụ lập chuyến đi|Dịch vụ lập chuyến đi/);
        assert.doesNotMatch(error.message, /localhost|FastAPI|8000|\/api/);
        return true;
      });
    });
  }
}

test('422 field validation still rejects without mutating input or touching persistence', async () => {
  const input = { destination: 'Huế', days: 0, num_people: 2 }, before = JSON.stringify(input);
  const service = load('services/tripService.ts', { '../lib/api': { API_BASE_URL: '/api', IS_DEVELOPMENT: false } }, {
    fetch: async () => ({ ok: false, status: 422, json: async () => ({ detail: [{ loc: ['body', 'days'], msg: 'Invalid days' }] }) }),
    localStorage: { setItem: () => assert.fail('validation error must not write storage') },
  });
  await assert.rejects(service.validateTripParameters(input), error => error.errors.days === 'Invalid days');
  assert.equal(JSON.stringify(input), before);
});
