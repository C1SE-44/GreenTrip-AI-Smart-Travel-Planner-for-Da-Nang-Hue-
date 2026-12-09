import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

async function withViteSsr(fn) {
  const server = await createServer({
    root: frontendRoot,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
  try {
    return await fn(server);
  } finally {
    await server.close();
  }
}

test('extractApiErrorMessage normalizes FastAPI 422 validation arrays and common auth errors into Vietnamese', async () => {
  await withViteSsr(async (server) => {
    const authMod = await server.ssrLoadModule('/src/services/auth.ts');

    assert.match(
      authMod.extractApiErrorMessage(
        { detail: [{ loc: ['body', 'password'], msg: 'String should have at least 8 characters' }] },
        'Fallback'
      ),
      /ít nhất 8 ký tự/i
    );

    assert.match(
      authMod.extractApiErrorMessage(
        { detail: [{ loc: ['body', 'email'], msg: 'Value error, Invalid email format.' }] },
        'Fallback'
      ),
      /email không hợp lệ/i
    );

    assert.match(
      authMod.extractApiErrorMessage({ detail: 'Invalid email or password' }, 'Fallback'),
      /Email hoặc mật khẩu không chính xác/i
    );

    assert.match(
      authMod.extractApiErrorMessage({ detail: 'Email is already registered.' }, 'Fallback'),
      /đã được đăng ký/i
    );

    assert.equal(authMod.extractApiErrorMessage(null, 'Lỗi mặc định'), 'Lỗi mặc định');
  });
});

test('LoginModal and Navbar enforce Mindtrip/Wanderlog Auth UX without fake mock tokens', async () => {
  const [loginModalSrc, navbarSrc] = await Promise.all([
    fs.readFile(path.join(frontendRoot, 'src/components/auth/LoginModal.tsx'), 'utf8'),
    fs.readFile(path.join(frontendRoot, 'src/components/layout/Navbar.tsx'), 'utf8'),
  ]);

  assert.ok(!loginModalSrc.includes('MOCK_USERS'), 'LoginModal must not contain MOCK_USERS');
  assert.ok(!loginModalSrc.includes('mock-user-token'), 'LoginModal must never write fake mock-user-token');
  assert.ok(!loginModalSrc.includes('confirmPassword'), 'LoginModal must not force redundant confirm-password input');
  assert.ok(!loginModalSrc.includes('greentrip-auth-fullname'), 'LoginModal must not force redundant full-name input on registration (Wanderlog pattern)');
  assert.ok(loginModalSrc.includes('password.length >= 8'), 'LoginModal must enforce 8+ character password rule');
  assert.ok(loginModalSrc.includes('suggestDisplayNameFromEmail'), 'LoginModal must auto-derive display name from email');
  assert.ok(loginModalSrc.includes('saveAuthSession'), 'LoginModal must persist session consistently via saveAuthSession');
  assert.ok(loginModalSrc.includes('aria-modal="true"'), 'LoginModal must declare aria-modal="true"');
  assert.ok(!navbarSrc.includes('UserPlus'), 'Navbar should have a single unified Log in button like Mindtrip AI');
  assert.ok(
    navbarSrc.includes("localStorage.setItem('greentrip_onboarding_completed', 'true')"),
    'Navbar handleLoginSuccess/handleRegisterSuccess should take users straight into the app without mandatory 7-step survey'
  );
});

// Exercise the production completion helper, including the no-callback fallback.
test('Successful auth preserves the return intent instead of calling cancellation', async () => {
  const { createRequire } = await import('node:module');
  const vm = await import('node:vm');
  const ts = createRequire(import.meta.url)('typescript');
  const text = await fs.readFile(path.join(frontendRoot, 'src/components/auth/LoginModal.tsx'), 'utf8');
  const ast = ts.createSourceFile('LoginModal.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let helper;
  const visit = node => { if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'finishAuthentication') helper = node.initializer.getText(ast); ts.forEachChild(node, visit); };
  visit(ast); assert.ok(helper);
  const events=[];
  const context={exports:{},onClose:()=>events.push('cancel'),navigate:url=>events.push(url)};
  vm.runInNewContext(ts.transpileModule('export const finish = '+helper,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
  context.exports.finish(()=>events.push('resume-exact-trip'));
  assert.deepEqual(events,['resume-exact-trip']);
  events.length=0; context.exports.finish();
  assert.deepEqual(events,['cancel','/explore']);
});

test('Guest itinerary login resumes the exact draft and selected Planner mode', async () => {
  const { createRequire } = await import('node:module');
  const vm = await import('node:vm');
  const ts = createRequire(import.meta.url)('typescript');
  const source = await fs.readFile(path.join(frontendRoot, 'src/components/planner/TripItineraryView.tsx'), 'utf8');
  const ast = ts.createSourceFile('TripItineraryView.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let loginHandler;
  const visit = node => {
    if (ts.isJsxAttribute(node) && node.name.getText(ast) === 'onClick'
      && node.initializer?.expression?.getText(ast).includes("navigate('/login'")) {
      loginHandler = node.initializer.expression.getText(ast);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(loginHandler);
  await withViteSsr(async server => {
    const navigation = await server.ssrLoadModule('/src/components/explore/exploreNavigation.ts');
    for (const activeTab of ['itinerary', 'calendar', 'ideas']) {
      let destination;
      const context = {
        exports: {}, trip: { id: 'guest Huế & 1' }, activeTab,
        buildPlannerHref: navigation.buildPlannerHref,
        navigate: (url, options) => { destination = { url, options }; },
      };
      vm.runInNewContext(ts.transpileModule('export const login = ' + loginHandler,
        { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
      context.exports.login();
      assert.equal(destination.url, '/login');
      const resume = new URL(destination.options.state.returnTo, 'http://localhost');
      assert.equal(resume.pathname, '/planner');
      assert.equal(resume.searchParams.get('trip'), context.trip.id);
      assert.equal(resume.searchParams.get('tab'), activeTab);
    }
  });
});
