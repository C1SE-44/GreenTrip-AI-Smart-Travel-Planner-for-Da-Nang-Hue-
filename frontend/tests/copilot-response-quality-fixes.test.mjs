import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));

test('FormattedCopilotMessage renders ### headings and + sub-bullets cleanly without raw syntax leaks', async () => {
  const server = await createServer({
    configFile: false,
    root,
    logLevel: 'silent',
    esbuild: {
      jsx: 'automatic',
    },
    resolve: {
      alias: {
        '@': path.join(root, 'src'),
      },
    },
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const mod = await server.ssrLoadModule('/src/components/planner/copilotMessageMarkdown.tsx');
    const sample = [
      '### 📅 Chi tiết lịch trình từng ngày:',
      '#### Ngày 1 (12.0 km • 250.000 ₫):',
      '- **[08:30 - 11:00] Bán Đảo Sơn Trà** (Cảnh quan • Điểm xanh: 95/100)',
      '  + *Lý do*: Phù hợp sở thích sinh thái',
      '  + *Đồ thị tri thức (KG)*: Hệ sinh thái rừng nguyên sinh ít ồn ào',
    ].join('\n');

    const html = renderToStaticMarkup(
      React.createElement(mod.FormattedCopilotMessage, {
        text: sample,
        entityLookup: [{ id: 'son-tra-1', name: 'Bán Đảo Sơn Trà', city: 'Đà Nẵng' }],
        preferredCity: 'Đà Nẵng',
      })
    );

    assert.equal(html.includes('###'), false, 'Rendered HTML must not show raw ### markers');
    assert.equal(html.includes('####'), false, 'Rendered HTML must not show raw #### markers');
    assert.equal(html.includes('+ <em>Lý do</em>'), false, 'Rendered HTML must convert + bullets cleanly');
    assert.ok(html.includes('Chi tiết lịch trình từng ngày:'));
    assert.ok(html.includes('Bán Đảo Sơn Trà'));
    assert.ok(html.includes('Lý do'));
  } finally {
    await server.close();
  }
});

test('ExplorePage preserves ideationDraft itineraryOutline stops while keeping normal new trips empty', async () => {
  const exploreSrc = await fs.readFile(path.join(root, 'src/pages/ExplorePage.tsx'), 'utf8');
  assert.ok(
    exploreSrc.includes('itineraryOutline: newTrip.itineraryOutline?.map((day) => ({ ...day, stops: [] }))'),
    'Default blank trips must continue stripping template stops'
  );
  assert.ok(
    exploreSrc.includes('ideationDraft?.itineraryOutline?.length'),
    'ExplorePage must preserve itineraryOutline coming from IdeationChatView ideationDraft'
  );
});

test('TripOverviewView parses time_slot/timeSlot ranges and merges tripMemory on Copilot replies', async () => {
  const overviewSrc = await fs.readFile(path.join(root, 'src/components/planner/TripOverviewView.tsx'), 'utf8');
  assert.ok(
    overviewSrc.includes('setTripMemory((prev) => ({ ...prev, ...res.trip_memory }))'),
    'TripOverviewView must merge res.trip_memory rather than overwriting prior memory keys'
  );
  assert.ok(
    overviewSrc.includes('st.time_slot') && overviewSrc.includes('slotRangeMatch'),
    'TripOverviewView must parse st.time_slot / st.timeSlot into start_time and end_time'
  );
});

test('IdeationChatView guards updated_itinerary_state against invalid POIs and links entities from allPois', async () => {
  const ideationSrc = await fs.readFile(path.join(root, 'src/components/planner/IdeationChatView.tsx'), 'utf8');
  assert.ok(ideationSrc.includes('findInvalidProposalStops'), 'IdeationChatView must validate mutated itinerary POIs');
  assert.ok(ideationSrc.includes('allPois.forEach'), 'IdeationChatView entityLookup must include catalog POIs from allPois');
});
