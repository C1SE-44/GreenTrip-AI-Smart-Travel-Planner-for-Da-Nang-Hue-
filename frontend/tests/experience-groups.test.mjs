import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function loadTsModule(relPath) {
  const fullPath = path.resolve(process.cwd(), relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', transpiled.outputText);
  fn(mod.exports, () => ({}), mod);
  return mod.exports;
}

const {
  EXPERIENCE_GROUPS,
  isExperienceGroupId,
  matchesExperienceGroup,
  formatQuickVisitSummary,
} = loadTsModule('src/data/experienceGroups.ts');

test('EXPERIENCE_GROUPS exposes 6 curated groups and validates IDs', () => {
  assert.equal(EXPERIENCE_GROUPS.length, 6);
  assert.equal(isExperienceGroupId('iconic-night'), true);
  assert.equal(isExperienceGroupId('craft-eco'), true);
  assert.equal(isExperienceGroupId('unknown-group'), false);
  assert.equal(isExperienceGroupId(null), false);
});

test('matchesExperienceGroup classifies flagship Da Nang & Hue POIs accurately', () => {
  const cauRong = {
    name: 'Cầu Rồng',
    category: 'canh-quan',
    best_time: ['18:30 - 22:00 (phun lửa/nước 21:00 T6, T7, CN)', 'evening', 'night'],
  };
  const myKhe = { name: 'Bãi Biển Mỹ Khê', category: 'canh-quan' };
  const daiNoi = { name: 'Đại Nội Huế (Hoàng Thành & Tử Cấm Thành)', category: 'di-tich' };
  const thienMu = { name: 'Chùa Thiên Mụ (Linh Mụ Tự)', category: 'chua' };
  const langHuong = { name: 'Làng Hương Thủy Xuân', category: 'di-tich' };
  const choHan = { name: 'Chợ Hàn', category: 'di-tich' };
  const ecoStay = { name: 'Sena homestay Cầu Rồng Đà Nẵng', category: 'luu-tru' };

  assert.equal(matchesExperienceGroup(cauRong, 'iconic-night'), true);
  assert.equal(matchesExperienceGroup(myKhe, 'beach-lagoon'), true);
  assert.equal(matchesExperienceGroup(daiNoi, 'heritage-tombs'), true);
  assert.equal(matchesExperienceGroup(thienMu, 'spiritual-zen'), true);
  assert.equal(matchesExperienceGroup(langHuong, 'craft-eco'), true);
  assert.equal(matchesExperienceGroup(langHuong, 'heritage-tombs'), false);
  assert.equal(matchesExperienceGroup(choHan, 'food-cafe'), true);
  assert.equal(matchesExperienceGroup(choHan, 'heritage-tombs'), false);
  assert.equal(matchesExperienceGroup(ecoStay, 'iconic-night'), false);
});

test('formatQuickVisitSummary renders normalized best_time and average_visit_minutes', () => {
  assert.equal(
    formatQuickVisitSummary({
      category: 'canh-quan',
      best_time: ['18:30 - 22:00 (phun lửa/nước 21:00 T6, T7, CN)', 'evening'],
      average_visit_minutes: 60,
    }),
    '18:30 - 22:00 (phun lửa/nước 21:00 T6, T7, CN) · 1 giờ',
  );
  assert.equal(
    formatQuickVisitSummary({
      category: 'di-tich',
      best_time: ['morning', 'afternoon'],
      average_visit_minutes: 90,
    }),
    'Sáng · Chiều · 1,5 giờ',
  );
  assert.equal(
    formatQuickVisitSummary({
      category: 'luu-tru',
      best_time: ['evening', 'night'],
      average_visit_minutes: 60,
    }),
    null,
  );
  assert.equal(
    formatQuickVisitSummary({
      category: 'canh-quan',
      best_time: [],
      average_visit_minutes: null,
    }),
    null,
  );
});
