import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));

async function loadCoreUxModule() {
  const tripDatesSource = await readFile(path.join(root, 'src/utils/tripDates.ts'), 'utf8');
  const tripDatesCode = ts.transpileModule(tripDatesSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const tripDatesUrl = `data:text/javascript;base64,${Buffer.from(tripDatesCode).toString('base64')}`;

  const accountTripsStubUrl = `data:text/javascript;base64,${Buffer.from(
    'export function extractTripMetadata() { return {}; }\nexport function guestClaimOwnerKey(tripId) { return `greentrip_guest_claim_owner_${tripId}`; }\n',
  ).toString('base64')}`;

  const serviceSource = await readFile(path.join(root, 'src/services/itineraryService.ts'), 'utf8');
  const testableService = serviceSource
    .replace(
      "import { fetchJson } from '@/lib/api';",
      'const fetchJson = async () => { throw new Error("Network is not used by these tests"); };',
    )
    .replace("from '@/utils/tripDates';", `from '${tripDatesUrl}';`)
    .replace("from '@/utils/accountTrips';", `from '${accountTripsStubUrl}';`);
  const serviceCode = ts.transpileModule(testableService, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const serviceUrl = `data:text/javascript;base64,${Buffer.from(serviceCode).toString('base64')}`;

  const uxSource = await readFile(path.join(root, 'src/utils/itineraryCoreUx.ts'), 'utf8');
  const testableUx = uxSource
    .replace("from '@/services/itineraryService';", `from '${serviceUrl}';`)
    .replace("from '@/utils/tripDates';", `from '${tripDatesUrl}';`);
  const uxCode = ts.transpileModule(testableUx, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(uxCode).toString('base64')}`);
}

function makePlan(version, titleSuffix = '') {
  return {
    trip_id: 'trip-1',
    title: `Kế hoạch${titleSuffix}`,
    destination: 'Đà Nẵng',
    days_count: 2,
    days: [
      {
        day_id: 'day-1',
        day_number: 1,
        date: '2026-12-14',
        stops: [
          {
            stop_id: `stop-${version}`,
            poi_id: `poi-${version}`,
            title: `Điểm ${version}`,
            stop_type: 'poi',
            source: 'manual',
            sequence: 0,
            duration_minutes: 90,
            start_time: '08:30',
            end_time: '10:00',
          },
        ],
      },
      {
        day_id: 'day-2',
        day_number: 2,
        date: '2026-12-15',
        stops: [],
      },
    ],
  };
}

test('getTripDayOptions generates dated labels, flexible labels, and clamps invalid day counts', async () => {
  const { getTripDayOptions } = await loadCoreUxModule();

  const dated = getTripDayOptions({ daysCount: 3, startDate: '2026-12-14', dateMode: 'dates' });
  assert.strictEqual(dated.length, 3);
  assert.deepStrictEqual(dated[0], {
    dayNumber: 1,
    label: 'Ngày 1 (T2 14/12)',
    shortLabel: 'Ngày 1 · 14/12',
    dateIso: '2026-12-14',
  });
  assert.strictEqual(dated[2].dateIso, '2026-12-16');

  const flex = getTripDayOptions({ daysCount: 2, startDate: '2026-12-14', dateMode: 'flex' });
  assert.deepStrictEqual(flex[0], {
    dayNumber: 1,
    label: 'Ngày 1',
    shortLabel: 'Ngày 1',
    dateIso: null,
  });

  assert.strictEqual(getTripDayOptions({ daysCount: 0 }).length, 1);
  assert.strictEqual(getTripDayOptions({ daysCount: 99 }).length, 14);
});

test('suggestNextStopTimeSlot respects opening hours, buffer, overnight hours, and closed-day fallback', async () => {
  const { suggestNextStopTimeSlot } = await loadCoreUxModule();

  const museumPoi = {
    id: 'poi-cham',
    name: 'Bảo tàng Chăm',
    category: 'di-tich',
    opening_hours: { weekday_text: ['Thứ Hai: 09:00 - 17:00'] },
  };
  const firstSlot = suggestNextStopTimeSlot([], museumPoi, '2026-12-14');
  assert.deepStrictEqual(firstSlot, {
    startTime: '09:00',
    endTime: '10:30',
    durationMinutes: 90,
  });

  const existingStops = [
    {
      stop_id: 's1',
      poi_id: 'poi-cham',
      title: 'Bảo tàng Chăm',
      stop_type: 'poi',
      start_time: '09:00',
      end_time: '10:30',
      duration_minutes: 90,
      sequence: 0,
    },
  ];
  const foodPoi = {
    id: 'poi-pho',
    name: 'Quán ngon Đà Nẵng',
    category: 'quan-an',
    opening_hours: { weekday_text: ['Thứ Hai: 07:00 - 22:00'] },
  };
  const nextSlot = suggestNextStopTimeSlot(existingStops, foodPoi, '2026-12-14');
  assert.deepStrictEqual(nextSlot, {
    startTime: '10:45',
    endTime: '11:45',
    durationMinutes: 60,
  });

  const nightPoi = {
    id: 'poi-sky',
    name: 'Bar đêm',
    category: 'quan-an',
    opening_hours: { weekday_text: ['Thứ Hai: 18:00 - 02:00'] },
  };
  const nightSlot = suggestNextStopTimeSlot([], nightPoi, '2026-12-14');
  assert.deepStrictEqual(nightSlot, {
    startTime: '18:00',
    endTime: '19:00',
    durationMinutes: 60,
  });

  const closedMondayPoi = {
    id: 'poi-closed-mon',
    name: 'Chợ đêm mẫu',
    category: 'quan-an',
    opening_hours: { weekday_text: ['Thứ Hai: Đóng cửa', 'Thứ Ba: 17:00 - 23:00'] },
  };
  const closedFallback = suggestNextStopTimeSlot(existingStops, closedMondayPoi, '2026-12-14');
  assert.deepStrictEqual(closedFallback, {
    startTime: '10:45',
    endTime: '11:45',
    durationMinutes: 60,
  });
});

test('suggestOpeningHoursQuickFix returns change_time, move_day, or null accurately', async () => {
  const { suggestOpeningHoursQuickFix } = await loadCoreUxModule();

  const days = [
    { day_id: 'd1', day_number: 1, date: '2026-12-14', stops: [] }, // Thứ Hai
    { day_id: 'd2', day_number: 2, date: '2026-12-15', stops: [] }, // Thứ Ba
  ];

  const outsidePoi = {
    id: 'poi-museum',
    name: 'Bảo tàng',
    category: 'di-tich',
    opening_hours: { weekday_text: ['Thứ Hai: 08:30 - 17:00', 'Thứ Ba: 08:30 - 17:00'] },
  };
  const fixTime = suggestOpeningHoursQuickFix(
    { stop_type: 'poi', start_time: '06:30', end_time: '08:00', duration_minutes: 90 },
    outsidePoi,
    days,
    1,
  );
  assert.deepStrictEqual(fixTime, {
    kind: 'change_time',
    label: 'Đổi sang 08:30–10:00',
    startTime: '08:30',
    endTime: '10:00',
    durationMinutes: 90,
  });

  const closedMonOpenTuePoi = {
    id: 'poi-helio',
    name: 'Chợ đêm Helio',
    category: 'quan-an',
    opening_hours: { weekday_text: ['Thứ Hai: Đóng cửa', 'Thứ Ba: 17:00 - 23:00'] },
  };
  const moveWithTime = suggestOpeningHoursQuickFix(
    { stop_type: 'poi', start_time: '09:00', end_time: '10:00', duration_minutes: 60 },
    closedMonOpenTuePoi,
    days,
    1,
  );
  assert.deepStrictEqual(moveWithTime, {
    kind: 'move_day',
    label: 'Chuyển sang Ngày 2 (17:00)',
    targetDayNumber: 2,
    startTime: '17:00',
    endTime: '18:00',
    durationMinutes: 60,
  });

  const moveSameTime = suggestOpeningHoursQuickFix(
    { stop_type: 'poi', start_time: '18:00', end_time: '19:00', duration_minutes: 60 },
    closedMonOpenTuePoi,
    days,
    1,
  );
  assert.deepStrictEqual(moveSameTime, {
    kind: 'move_day',
    label: 'Chuyển sang Ngày 2 (18:00)',
    targetDayNumber: 2,
    startTime: '18:00',
    endTime: '19:00',
    durationMinutes: 60,
  });

  const alwaysClosedPoi = {
    id: 'poi-temp-closed',
    name: 'Đang sửa chữa',
    category: 'di-tich',
    opening_hours: { is_temporarily_closed: true, weekday_text: ['Thứ Hai: Đóng cửa', 'Thứ Ba: Đóng cửa'] },
  };
  assert.strictEqual(
    suggestOpeningHoursQuickFix(
      { stop_type: 'poi', start_time: '09:00', end_time: '10:00', duration_minutes: 60 },
      alwaysClosedPoi,
      days,
      1,
    ),
    null,
  );

  assert.strictEqual(
    suggestOpeningHoursQuickFix(
      { stop_type: 'poi', start_time: '10:00', end_time: '11:30', duration_minutes: 90 },
      outsidePoi,
      days,
      1,
    ),
    null,
  );
});

test('ItineraryHistoryState dedupes identical plans, caps at 20 steps, and clears future after new edit', async () => {
  const {
    createItineraryHistory,
    pushItineraryHistory,
    undoItineraryHistory,
    redoItineraryHistory,
    MAX_ITINERARY_HISTORY,
  } = await loadCoreUxModule();

  assert.strictEqual(MAX_ITINERARY_HISTORY, 20);
  let state = createItineraryHistory();

  // Deduplicate identical edits
  const p0 = makePlan(0);
  state = pushItineraryHistory(state, p0, makePlan(0));
  assert.strictEqual(state.past.length, 0);

  // Push 25 distinct steps -> capped at 20 (most recent 20 kept)
  let current = p0;
  for (let i = 1; i <= 25; i += 1) {
    const next = makePlan(i);
    state = pushItineraryHistory(state, current, next);
    current = next;
  }
  assert.strictEqual(state.past.length, 20);
  assert.strictEqual(state.past[0].days[0].stops[0].stop_id, 'stop-5');
  assert.strictEqual(state.past[19].days[0].stops[0].stop_id, 'stop-24');

  // Undo twice then Redo once
  const undo1 = undoItineraryHistory(state, current);
  assert.ok(undo1);
  assert.strictEqual(undo1.targetPlan.days[0].stops[0].stop_id, 'stop-24');
  assert.strictEqual(undo1.nextState.future.length, 1);

  const undo2 = undoItineraryHistory(undo1.nextState, undo1.targetPlan);
  assert.ok(undo2);
  assert.strictEqual(undo2.targetPlan.days[0].stops[0].stop_id, 'stop-23');
  assert.strictEqual(undo2.nextState.future.length, 2);

  const redo1 = redoItineraryHistory(undo2.nextState, undo2.targetPlan);
  assert.ok(redo1);
  assert.strictEqual(redo1.targetPlan.days[0].stops[0].stop_id, 'stop-24');
  assert.strictEqual(redo1.nextState.future.length, 1);

  // New edit after Undo clears future branch
  const branched = pushItineraryHistory(redo1.nextState, redo1.targetPlan, makePlan(99));
  assert.strictEqual(branched.future.length, 0);
  assert.strictEqual(redoItineraryHistory(branched, makePlan(99)), null);
});

test('Planner P1 UX UI components wire day selection, opening hours quick-fix, and menu Undo/Redo safely', async () => {
  const modalSource = await readFile(path.join(root, 'src/components/planner/AddToTripModal.tsx'), 'utf8');
  assert.ok(modalSource.includes('Ý tưởng'), 'AddToTripModal saves directly to Ý tưởng');

  const exploreSource = await readFile(path.join(root, 'src/pages/ExplorePage.tsx'), 'utf8');
  assert.ok(exploreSource.includes('commitTripPlacesToDay'), 'ExplorePage commits POI straight into trip day');
  assert.ok(exploreSource.includes('getTripItinerary(tripId)'), 'ExplorePage reads latest itinerary before appending');
  assert.ok(exploreSource.includes('saveTripItineraryWithStatus(nextItinerary)'), 'ExplorePage persists updated itinerary');
  assert.ok(exploreSource.includes('status === 404') && exploreSource.includes('apiErr.status === 409'), 'ExplorePage handles 404 and 409 safely');

  const viewSource = await readFile(path.join(root, 'src/components/planner/TripItineraryView.tsx'), 'utf8');
  assert.ok(viewSource.includes('suggestOpeningHoursQuickFix'), 'Stop warning computes 1-click quick fix');
  assert.ok(viewSource.includes('handleApplyOpeningHoursQuickFix'), 'Stop card applies 1-click quick fix');
  assert.ok(viewSource.includes('handleUndoItinerary') && viewSource.includes('handleRedoItinerary'), 'TripItineraryView implements global Undo/Redo');
  assert.ok(viewSource.includes("['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)"), 'Keyboard shortcuts skip form inputs');
});

test('Opening-hours quick fix preserves visit duration, avoids occupied slots and finds the nearest day', async () => {
  const { suggestOpeningHoursQuickFix } = await loadCoreUxModule();
  const stop = { stop_id: 'target', stop_type: 'poi', start_time: '15:34', end_time: '16:34', duration_minutes: 60 };
  const poi = { id: 'target', name: 'Quán ăn', opening_hours: { status_text: '16:00–22:00' } };
  const occupied = { stop_id: 'busy', stop_type: 'poi', start_time: '16:00', end_time: '17:00', duration_minutes: 60 };
  const day = { day_number: 1, date: '2026-12-14', stops: [stop, occupied] };
  const fix = suggestOpeningHoursQuickFix(stop, poi, [day], 1);
  assert.equal(fix.startTime, '17:15');
  assert.equal(fix.endTime, '18:15');
  assert.equal(fix.durationMinutes, 60);
  const fullDay = { ...day, stops: [stop, { ...occupied, start_time: '16:00', end_time: '22:00' }] };
  assert.equal(suggestOpeningHoursQuickFix(stop, poi, [fullDay], 1), null);
  const alternate = suggestOpeningHoursQuickFix(stop, poi, [fullDay, { day_number: 2, date: '2026-12-15', stops: [] }], 1);
  assert.equal(alternate.targetDayNumber, 2);
  assert.equal(alternate.startTime, '16:00');
  assert.equal(alternate.endTime, '17:00');
  const shortHours = { ...poi, opening_hours: { status_text: '16:00–16:30' } };
  assert.equal(suggestOpeningHoursQuickFix(stop, shortHours, [{ ...day, stops: [stop] }], 1), null);
});
