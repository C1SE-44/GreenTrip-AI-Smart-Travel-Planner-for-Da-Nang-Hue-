import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source = readFileSync('src/components/planner/pacingPolicy.ts','utf8');
const compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {pacingUnavailableReason,redistributePacing} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const makeDays = counts => counts.map((n,i)=>({day_id:`d${i}`,day_number:i+1,date:null,title:'',stops:Array.from({length:n},(_,j)=>({stop_id:`${i}-${j}`,poi_id:`p${i}-${j}`,city:'Đà Nẵng',stop_type:'visit',duration_minutes:60,start_time:'08:00',end_time:'09:00',sequence:j,comment:'giữ ghi chú'}))}));
test('3-day thresholds allow limited shortages but require six relaxed stops',()=>{
 for(const [pace,min] of [['Relaxed',6],['Balanced',7],['Fast',11]]){
   assert.ok(pacingUnavailableReason(pace,3,min-1));
   assert.equal(pacingUnavailableReason(pace,3,min),undefined);
 }
});
test('customizing balanced pacing moves an existing stop to day 3 without importing ideas or losing stops',()=>{
 const days=makeDays([4,3,1,1]); const snapshot=JSON.stringify(days);
 const result=redistributePacing(days,'Balanced');
 assert.deepEqual(result.map(d=>d.stops.length),[3,3,2,1]);
 assert.deepEqual(result.flatMap(d=>d.stops.map(s=>s.stop_id)).sort(),days.flatMap(d=>d.stops.map(s=>s.stop_id)).sort());
 assert.equal(JSON.stringify(days),snapshot);
 assert.ok(result.flatMap(d=>d.stops).every(s=>s.comment==='giữ ghi chú'));
});
test('rests stay on their day and moved visits avoid their windows; cities are not mixed',()=>{
 const days=makeDays([4,1]); days[1].stops.push({stop_id:'rest',stop_type:'rest',start_time:'09:00',end_time:'10:00',sequence:1});
 const result=redistributePacing(days,'Balanced');
 assert.equal(result[1].stops.find(s=>s.stop_id==='rest').start_time,'09:00');
 const visits=result[1].stops.filter(s=>s.stop_type!=='rest');
 assert.ok(visits.every(s=>s.end_time<='09:00'||s.start_time>='10:00'));
 const cities=makeDays([4,1]);cities[1].stops[0].city='Huế';
 assert.deepEqual(redistributePacing(cities,'Balanced'),cities);
});
