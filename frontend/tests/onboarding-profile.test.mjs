import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const sourcePath = path.resolve('src/utils/onboardingProfile.ts');
const source = fs.readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});

const moduleObj = { exports: {} };
vm.runInNewContext(compiled.outputText, {
  module: moduleObj,
  exports: moduleObj.exports,
});

const {
  HOME_CITY_OPTIONS,
  deriveOnboardingDefaults,
  shouldLaunchOnboardingOnNewAccount,
} = moduleObj.exports;

test('shouldLaunchOnboardingOnNewAccount opens 7-step survey only for normal new signups', () => {
  assert.equal(
    shouldLaunchOnboardingOnNewAccount({
      pathname: '/register',
      hasGuestTrips: false,
      hasGuestSaveIntent: false,
    }),
    true,
  );
  assert.equal(
    shouldLaunchOnboardingOnNewAccount({
      pathname: '/explore',
      hasGuestTrips: false,
      hasGuestSaveIntent: false,
    }),
    true,
  );
  // Skip onboarding when user already created a guest planner trip or came from planner/chat
  assert.equal(
    shouldLaunchOnboardingOnNewAccount({
      pathname: '/explore',
      hasGuestTrips: true,
      hasGuestSaveIntent: false,
    }),
    false,
  );
  assert.equal(
    shouldLaunchOnboardingOnNewAccount({
      pathname: '/planner',
      hasGuestTrips: false,
      hasGuestSaveIntent: false,
    }),
    false,
  );
  assert.equal(
    shouldLaunchOnboardingOnNewAccount({
      pathname: '/chat',
      hasGuestTrips: false,
      hasGuestSaveIntent: false,
      hasPendingAiPrompt: true,
    }),
    false,
  );
});

test('HOME_CITY_OPTIONS covers broad Vietnamese cities and derives planner defaults accurately', () => {
  assert.ok(HOME_CITY_OPTIONS.length >= 30);
  assert.ok(HOME_CITY_OPTIONS.some((c) => c.name === 'Hà Nội'));
  assert.ok(HOME_CITY_OPTIONS.some((c) => c.name === 'TP. Hồ Chí Minh'));
  assert.ok(HOME_CITY_OPTIONS.some((c) => c.name === 'Cần Thơ'));
  assert.ok(HOME_CITY_OPTIONS.some((c) => c.name === 'Sa Pa'));

  const defaults = deriveOnboardingDefaults({
    firstName: 'An',
    lastName: 'Nguyễn',
    city: 'Hà Nội',
    personality: 'trung_lap',
    hasPlan: true,
    tripDetails: 'Đà Nẵng 4 ngày cho 2 người',
    budget: '$$ Giá hợp lý',
    restaurants: ['Cà phê & Tiệm trà', 'Hải sản'],
    diets: ['Ăn chay'],
    activities: ['Biển & Thể thao nước', 'Văn hóa & Di sản'],
  });

  assert.equal(defaults.fullName, 'Nguyễn An');
  assert.equal(defaults.city, 'Hà Nội');
  assert.equal(defaults.personality, 'trung_lap');
  assert.equal(defaults.personalityLabel, 'Ngắn gọn & Thực tế');
  assert.equal(defaults.budgetTier, 'standard');
  assert.ok(defaults.interests.includes('food'));
  assert.ok(defaults.interests.includes('coffee'));
  assert.ok(defaults.interests.includes('beach'));
  assert.ok(defaults.interests.includes('culture'));
  assert.ok(defaults.preferenceText.includes('Ăn chay'));
  assert.equal(defaults.starterPrompt, 'Đà Nẵng 4 ngày cho 2 người');
});
