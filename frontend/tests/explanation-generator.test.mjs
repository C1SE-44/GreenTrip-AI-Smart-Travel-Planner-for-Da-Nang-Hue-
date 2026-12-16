import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadGenerator(callback) {
  const source = await readFile(new URL('../src/utils/explanationGenerator.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;
  const module = await import(moduleUrl);
  await callback(module.generateExplanationParagraph);
}

test('explains a recommendation only when PB09 interest and supporting facts are provided', async () => {
  await loadGenerator((generate) => {
    const paragraph = generate({
      poiName: 'Bãi biển mẫu',
      facts: [
        { relationship: 'IN_CATEGORY', targetLabel: 'Cảnh quan và thiên nhiên' },
        { relationship: 'OFFERS_ACTIVITY', targetLabel: 'Vui chơi dưới nước' },
        { relationship: 'LOCATED_IN', targetLabel: 'Đà Nẵng' },
      ],
      personalizationEvidence: [
        { interestLabel: 'Biển', targetLabel: 'Vui chơi dưới nước', targetType: 'Activity' },
      ],
    });

    assert.match(paragraph, /sở thích Biển được đối chiếu với hoạt động Vui chơi dưới nước/);
    assert.match(paragraph, /thuộc danh mục Cảnh quan và thiên nhiên/);
    assert.match(paragraph, /hoạt động Vui chơi dưới nước tại đây/);
    assert.match(paragraph, /nằm tại Đà Nẵng/);
    assert.equal(paragraph.match(/[.!?](?:\s|$)/g)?.length, 4);
  });
});

test('describes available facts without claiming personalization when interests are absent', async () => {
  await loadGenerator((generate) => {
    const paragraph = generate({
      poiName: 'Đại Nội Huế',
      facts: [
        { relationship: 'IN_CATEGORY', targetLabel: 'Văn hóa – Lịch sử' },
        { relationship: 'OFFERS_ACTIVITY', targetLabel: 'Tham quan văn hóa, lịch sử' },
        { relationship: 'LOCATED_IN', targetLabel: 'Huế' },
      ],
      personalizationEvidence: [],
    });

    assert.match(paragraph, /Đại Nội Huế thuộc danh mục Văn hóa – Lịch sử/);
    assert.match(paragraph, /nằm tại Huế/);
    assert.doesNotMatch(paragraph, /sở thích|phù hợp với gu|đã được chọn/);
    assert.equal(paragraph.match(/[.!?](?:\s|$)/g)?.length, 3);
  });
});

test('omits unsupported and empty facts instead of inventing an explanation', async () => {
  await loadGenerator((generate) => {
    const paragraph = generate({
      poiName: 'Unverified POI',
      facts: [],
      personalizationEvidence: [
        { interestLabel: 'Biển', targetLabel: '', targetType: 'Activity' },
      ],
    });

    assert.equal(paragraph, '');
  });
});

test('uses only the supplied source facts and deduplicates repeated labels', async () => {
  await loadGenerator((generate) => {
    const paragraph = generate({
      facts: [
        { relationship: 'IN_CATEGORY', targetLabel: 'Ẩm thực' },
        { relationship: 'IN_CATEGORY', targetLabel: 'Ẩm thực' },
        { relationship: 'LOCATED_IN', targetLabel: 'Huế' },
      ],
      personalizationEvidence: [],
    });

    assert.equal(paragraph, 'Địa điểm này thuộc danh mục Ẩm thực. Địa điểm này nằm tại Huế.');
    assert.doesNotMatch(paragraph, /chi phí|đông đúc|chứng nhận xanh|điểm xanh/);
  });
});
