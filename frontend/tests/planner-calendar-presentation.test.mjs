import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/components/planner/calendarPresentation.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText, {exports,Number,Math});
const {calendarEventGeometry, CALENDAR_HOUR_HEIGHT, calendarEventLanes} = exports;
test('Calendar respects stored half-hour and quarter-hour offsets without modifying itinerary data', () => {
  const stop={start_time:'08:30',duration_minutes:150}; const before=JSON.stringify(stop);
  assert.equal(calendarEventGeometry(30,stop.duration_minutes).top, CALENDAR_HOUR_HEIGHT/2+2);
  assert.equal(calendarEventGeometry(15,60).top, CALENDAR_HOUR_HEIGHT/4+2);
  assert.equal(JSON.stringify(stop),before);
});

test('Short appointments keep minute-accurate geometry instead of inflating to a 44px visual block', () => {
  for (const duration of [15, 30, 45, 60, 195]) {
    const geometry = calendarEventGeometry(15, duration);
    assert.equal(geometry.height + 4, duration / 60 * CALENDAR_HOUR_HEIGHT);
  }
});

test('Overlaps across hour boundaries share lanes; adjacent events regain full width', () => {
  const input = [
    {id:'a',start:8*60+30,duration:120},
    {id:'b',start:9*60,duration:15},
    {id:'c',start:9*60+15,duration:30},
    {id:'d',start:10*60+30,duration:60},
  ];
  const before = JSON.stringify(input);
  const lanes = calendarEventLanes(input);
  assert.deepEqual(JSON.parse(JSON.stringify(lanes)), {a:{lane:0,lanes:2},b:{lane:1,lanes:2},c:{lane:1,lanes:2},d:{lane:0,lanes:1}});
  assert.equal(JSON.stringify(input), before);
});

const scopeExports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/components/planner/plannerMapScope.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText, {exports:scopeExports,Number,Math,Set,Map});
test('Planner camera fits a new scope or size, but preserves manual pan/zoom through same-scope rerenders', () => {
  const {plannerScopeNeedsFit} = scopeExports;
  assert.equal(plannerScopeNeedsFit('day1:coords','all:coords','500:600','500:600'),true);
  assert.equal(plannerScopeNeedsFit('all:coords','all:hydrated','500:600','500:600'),true);
  assert.equal(plannerScopeNeedsFit('all:coords','all:coords','500:600','500:600'),false);
  assert.equal(plannerScopeNeedsFit('all:coords','all:coords','500:600','350:600'),true);
  assert.equal(plannerScopeNeedsFit('','all:coords','',''),false);
});
test('Planner overview groups by real city before screen-space clustering, retaining every POI', () => {
  const points = [{id:'a',city:'Đà Nẵng',x:0,y:0},{id:'b',city:'Đà Nẵng',x:80,y:5},{id:'c',city:'Huế',x:10,y:0}];
  const {groupPlannerMapPoints} = scopeExports;
  assert.equal(groupPlannerMapPoints(points,9).length,2);
  assert.equal(groupPlannerMapPoints(points,13).length,2);
  assert.equal(groupPlannerMapPoints(points,16).length,3);
  assert.equal(groupPlannerMapPoints(points,9).flat().map(p=>p.id).sort().join(','),'a,b,c');
});
test('Long calendar events retain their real duration rather than an arbitrary visual cap', () => {
  assert.equal(calendarEventGeometry(50,195).height,195/60*CALENDAR_HOUR_HEIGHT-4);
  assert.ok(calendarEventGeometry(0,195).height > calendarEventGeometry(0,90).height);
  assert.equal(calendarEventGeometry(NaN,-10).height,CALENDAR_HOUR_HEIGHT-4);
});
