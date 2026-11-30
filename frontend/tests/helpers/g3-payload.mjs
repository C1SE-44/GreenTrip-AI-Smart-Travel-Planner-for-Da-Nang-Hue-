import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const { items, startDate, tripId } = JSON.parse(input);
const server = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
try {
  const { normalizePoi } = await server.ssrLoadModule('/src/data/pois.ts');
  const scheduler = await server.ssrLoadModule('/src/utils/savedCollectionScheduler.ts');
  const pois = items.map(item => normalizePoi(item, true));
  if (pois.some(poi => !poi)) throw new Error('Saved POI cannot be normalized');
  const preview = scheduler.buildItineraryFromSavedCollection({ savedPois: pois, allPois: pois, collectionName: 'QA collection', daysCount: 2, startDate, includeRestBreaks: false });
  const plan = scheduler.rebaseSavedCollectionPlan(preview.itinerary, tripId);
  plan.metadata = { peopleCount: 3, ideas: pois.map(p => p.id), pacingLevel: 'Balanced' };
  process.stdout.write(JSON.stringify(plan));
} finally { await server.close(); }
