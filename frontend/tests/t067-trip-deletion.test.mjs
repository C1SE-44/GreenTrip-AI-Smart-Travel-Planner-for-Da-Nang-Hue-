import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const ts=createRequire(import.meta.url)('typescript');
const plain=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
function module(file,deps,globals={}) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText,{exports,Date,Intl,console,URLSearchParams,AbortSignal,Error,...globals,require:name=>{
    if(!(name in deps))throw Error('Unmocked dependency '+name);
    return deps[name];
  }});
  return exports;
}
const plan=mode=>({version:1,confirmedAlternatives:[{alternativeId:'confirmed',itineraryFingerprint:'a'.repeat(64),selections:[{legId:'leg',mode,selectedAt:'2035-01-01T00:00:00+07:00'}]}]});
const transport=module('services/transport.ts',{'@/lib/api':{fetchJson:()=>{throw Error('Network forbidden');}}});
function setup(override) {
  const session={token:'A'},data=new Map(),tombstones=new Set(),calls=[],cleared=[];
  const storage={getItem:()=>session.token};
  const globals={localStorage:storage,sessionStorage:{getItem:()=>null}};
  const api=async(path,options={})=>{
    calls.push({path,options});
    const owner=options.headers?.Authorization?.slice(7)||session.token;
    const id=decodeURIComponent(path.split('/').at(-1));
    const key=owner+':'+id;
    const response=await override?.({path,options,key,session,data,tombstones});
    if(response!==undefined)return response;
    if(path==='/trip-workspaces')return {items:[...data].filter(([key])=>key.startsWith(owner+':')&&!tombstones.has(key)).map(([,trip])=>plain(trip)),deleted_ids:[...tombstones].filter(key=>key.startsWith(owner+':')).map(key=>key.slice(owner.length+1))};
    if(path==='/my-trips')return [];
    if(options.method==='DELETE'){
      tombstones.add(key);data.delete(key);
      return path.startsWith('/my-trips/')?{success:true,trip_id:id}:{deleted:true};
    }
    if(tombstones.has(key))throw Object.assign(Error('deleted'),{status:410});
    const stored=data.get(key);
    if(options.method==='PUT'){
      const body=JSON.parse(options.body);
      if(body.expected_revision!==(stored?.workspaceRevision||null))throw Object.assign(Error('revision conflict'),{status:409});
      const trip={...body.data,workspaceRevision:(stored?.workspaceRevision||0)+1};
      data.set(key,trip);return plain(trip);
    }
    if(!stored)throw Object.assign(Error('missing'),{status:404});
    return plain(stored);
  };
  const workspace=module('services/tripWorkspace.ts',{'@/lib/api':{fetchJson:api},'@/utils/accountTrips':{applyRemoteTripMetadata:value=>value||{}},'@/services/transport':transport},globals);
  const trips=module('services/tripService.ts',{'../lib/api':{fetchJson:api},'./itineraryService':{clearLocalTripCaches:id=>cleared.push({id,token:session.token})},'./tripWorkspace':workspace,'@/utils/pdfExport':{fetchTripPdfBlob:async()=>{throw Error('PDF export not used in T067');},triggerBrowserBlobDownload:()=>{throw Error('PDF export not used in T067');}}},globals);
  return {workspace,trips,api,session,data,tombstones,calls,cleared};
}
const seed=async env=>env.workspace.saveTripWorkspace({id:'trip',title:'Trip',transportPlan:plan('CAR')});

test('T067 coordinated deletion confirms backend cleanup before clearing local caches',async()=>{
  const env=setup();await seed(env);
  await env.trips.deleteMyTrip('trip');
  assert.equal(env.calls.filter(c=>c.options.method==='DELETE').length,1);
  assert.equal(env.calls.at(-1).path,'/my-trips/trip');
  assert.equal(env.cleared.length,1);
  await assert.rejects(env.workspace.loadTripWorkspace('trip'),/xóa|thay đổi/);
  await assert.rejects(env.workspace.saveTripWorkspace({id:'trip',transportPlan:plan('CAR')}),/xóa|thay đổi/);
});

test('T067 late GET cannot restore deleted transport or repopulate the saved cache',async()=>{
  const late=deferred();let hold=false;
  const env=setup(({path,options,data})=>hold&&path==='/trip-workspaces/trip'&&!options.method?late.promise:undefined);
  const previous=await seed(env);hold=true;
  const read=env.workspace.loadTripWorkspace('trip');await tick();
  const checked=assert.rejects(read,/xóa|thay đổi/);
  await env.trips.deleteMyTrip('trip');late.resolve(previous);await checked;
  assert.equal(env.data.has('A:trip'),false);
});

test('T067 deleting waits for queued PUT and ignores its late response',async()=>{
  const late=deferred();let hold=false;
  const env=setup(({path,options})=>hold&&options.method==='PUT'?late.promise:undefined);
  const previous=await seed(env);hold=true;
  const write=env.workspace.saveTripWorkspace({...previous,transportPlan:plan('TRAIN')});await tick();
  const rejected=assert.rejects(write,/xóa|thay đổi/);
  const deletion=env.trips.deleteMyTrip('trip');await tick();
  assert.equal(env.calls.filter(c=>c.options.method==='DELETE').length,0);
  await assert.rejects(env.workspace.saveTripWorkspace(previous),/xóa|thay đổi/);
  late.resolve({...previous,transportPlan:plan('TRAIN'),workspaceRevision:2});
  await rejected;await deletion;
  assert.equal(env.cleared.length,1);
});

test('T067 partial backend cleanup is an error; retry clears only after success',async()=>{
  let partial=true;
  const env=setup(({path,options,key,data,tombstones})=>{
    if(options.method==='DELETE'&&partial){data.delete(key);tombstones.add(key);throw Object.assign(Error('cleanup pending'),{status:503});}
  });
  await seed(env);
  await assert.rejects(env.trips.deleteMyTrip('trip'),e=>e.status===503);
  assert.equal(env.cleared.length,0);
  assert.equal(await env.workspace.loadTripWorkspace('trip'),undefined);
  partial=false;await env.trips.deleteMyTrip('trip');
  assert.equal(env.cleared.length,1);
});

test('T067 failed deletion does not permanently hide a still-existing authoritative workspace',async()=>{
  let offline=true;
  const env=setup(({options})=>{if(options.method==='DELETE'&&offline)throw Error('offline');});
  await seed(env);
  await assert.rejects(env.trips.deleteMyTrip('trip'),/offline/);
  assert.equal(env.cleared.length,0);offline=false;
  const restored=await env.workspace.loadTripWorkspace('trip');
  assert.equal(restored.transportPlan.confirmedAlternatives[0].selections[0].mode,'CAR');
});

test('T067 unchanged cached save must ask server and detect deletion on another client',async()=>{
  const env=setup();const previous=await seed(env);
  env.data.delete('A:trip');env.tombstones.add('A:trip');
  await assert.rejects(env.workspace.saveTripWorkspace(previous),e=>e.status===410);
  assert.equal(env.calls.at(-1).options.method,'PUT');
});

test('T067 stale list cannot reintroduce deleted workspace or legacy trip',async()=>{
  const late=deferred();let hold=false;
  const env=setup(({path})=>hold&&path==='/trip-workspaces'?late.promise:undefined);
  const previous=await seed(env);hold=true;
  const listing=env.workspace.listTripWorkspaces();await tick();
  await env.trips.deleteMyTrip('trip');
  late.resolve({items:[previous],deleted_ids:[]});
  assert.equal((await listing).length,0);
});

test('T067 remote tombstone purges warm saved cache and filters legacy listings',async()=>{
  const env=setup(({path})=>path==='/my-trips'?[{trip_id:'trip',title:'Old',destination:'Huế',days_count:1}]:undefined);
  await seed(env);env.data.delete('A:trip');env.tombstones.add('A:trip');
  assert.equal((await env.workspace.listTripWorkspaces()).length,0);
  await assert.rejects(env.workspace.saveTripWorkspace({id:'trip',transportPlan:plan('CAR')}),/xóa|thay đổi/);
});

test('T067 A deletion response cannot clear B cache or block B workspace',async()=>{
  const late=deferred();
  const env=setup(({options})=>options.method==='DELETE'?late.promise:undefined);
  await seed(env);const deletion=env.trips.deleteMyTrip('trip');await tick();
  const rejected=assert.rejects(deletion,/Tài khoản/);
  env.session.token='B';
  const b=await env.workspace.saveTripWorkspace({id:'trip',title:'B',transportPlan:plan('TRAIN')});
  late.resolve({success:true,trip_id:'trip'});await rejected;
  assert.equal(env.cleared.length,0);
  assert.equal((await env.workspace.loadTripWorkspace('trip')).title,'B');
  assert.equal(b.transportPlan.confirmedAlternatives[0].selections[0].mode,'TRAIN');
});

test('T067 repeated concurrent deletion shares one confirmed request',async()=>{
  const late=deferred();const env=setup(({options})=>options.method==='DELETE'?late.promise:undefined);
  await seed(env);const first=env.workspace.deleteTripAndWorkspace('trip'),second=env.workspace.deleteTripAndWorkspace('trip');
  assert.equal(first,second);await tick();
  assert.equal(env.calls.filter(c=>c.options.method==='DELETE').length,1);
  late.resolve({success:true,trip_id:'trip'});await first;
});

for(const result of [{success:false,trip_id:'trip'},{success:true,trip_id:'other'},{}])test('T067 malformed cleanup confirmation does not clear local data '+JSON.stringify(result),async()=>{
  const env=setup(({options})=>options.method==='DELETE'?result:undefined);
  await seed(env);
  await assert.rejects(env.trips.deleteMyTrip('trip'),/chưa xác nhận/);
  assert.equal(env.cleared.length,0);
});

test('T067 workspace-only deletion cannot impersonate full itinerary cleanup',async()=>{
  const late=deferred();let hold=true;
  const env=setup(({path,options})=>options.method==='DELETE'&&path.startsWith('/trip-workspaces/')&&hold?late.promise:undefined);
  await seed(env);
  const first=env.workspace.deleteTripWorkspace('trip');await tick();
  const full=env.workspace.deleteTripAndWorkspace('trip');
  late.resolve({deleted:true});await first;hold=false;await full;
  assert.deepEqual(env.calls.filter(c=>c.options.method==='DELETE').map(c=>c.path),['/trip-workspaces/trip','/my-trips/trip']);
});
