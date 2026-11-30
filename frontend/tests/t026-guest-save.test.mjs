import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
const ts=createRequire(import.meta.url)('typescript');
const oldURL=new URL('./t033-saved-request-safety.test.mjs',import.meta.url);
let harness=readFileSync(oldURL,'utf8').split('\ntest(')[0];
harness=harness.replaceAll('import.meta.url',JSON.stringify(oldURL.href))
  .replace('const names = {',`const names = { navbar: ['../src/components/layout/Navbar.tsx','Navbar','handleCloseModal,handleLoginSuccess,getReturnTo','authModal,isAuthenticated'],`)
  .replace("if (dep === 'react')", "if (overrides.modules?.[dep]) return overrides.modules[dep]; if (dep === 'react')")
  .replace('useLocation: () => location','useLocation: () => q.location || location')
  .replace('let navigate = () => {};','let navigate = q.navigate || (() => {});');
const helpers=await import('data:text/javascript;base64,'+Buffer.from(harness+'\nexport { service, component, tick, ready, compile, storage };').toString('base64'));
const jwt=id=>'eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({sub:id})).toString('base64url')+'.test-signature';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};

function setup({post}={}) {
  let q, now=Date.now();
  const records=new Map(), calls=[];
  q=helpers.service(async(path,init)=>{
    calls.push({path,init});
    assert.equal(path,'/saved-places');
    const id=JSON.parse(init.body).poi_id;
    if(post) return post(id,init);
    const account=init.headers.get('Authorization');
    if(!records.has(account))records.set(account,new Set());
    records.get(account).add(id);
    return {poi_id:id,saved:true,changed:true};
  });
  q.s.removeItem('access_token');
  const data=new Map();
  q.ss={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  q.location={pathname:'/explore',search:'?city=hue',hash:'#poi'};
  q.navigation=[];
  q.navigate=(path,options)=>{q.navigation.push({path,options});q.location={pathname:path,search:'',hash:'',state:options?.state};};
  function load(path,modules={}) {
    const exports={};
    vm.runInNewContext(helpers.compile(readFileSync(new URL(path,import.meta.url),'utf8')),{
      exports,require:name=>{assert.ok(name in modules,'Unexpected dependency '+name);return modules[name];},
      localStorage:q.s,sessionStorage:q.ss,window:q.window,Event,atob,crypto:{randomUUID},Date:{now:()=>now},
      fetch:()=>{throw new Error('Network forbidden');},console,
    });
    return exports;
  }
  const intent=load('../src/services/guestSaveIntent.ts');
  const auth=load('../src/services/auth.ts',{'./guestSaveIntent':intent,'../lib/api':{},'../types/auth':{normalizeUserRole:x=>x}});
  const modules={'@/services/guestSaveIntent':intent,'@/services/auth':auth};
  const api={getSavedPlaces:async()=>({items:[...(records.get('Bearer '+q.s.getItem('access_token')) || [])].map(id=>({id}))}),savePlace:q.api.savePlace};
  return {q,intent,auth,records,calls,data,modules,advance:ms=>{now+=ms;},provider:()=>helpers.component('provider',q,{modules,api}),
    navbar:()=>helpers.component('navbar',q,{modules})};
}
async function settle(h){await helpers.tick();h.render();await helpers.tick();h.render();}
async function guestClick(t){const h=t.provider();await helpers.ready(h);await h.h.toggleSaved('exact-poi');h.render();return h;}

test('T026 guest login resumes exact POI once, preserves returnTo, reload never toggles it off',async()=>{
  const t=setup(),h=await guestClick(t);
  assert.equal(t.q.navigation[0].options.state.returnTo,'/explore?city=hue#poi');
  const id=t.intent.readGuestSaveIntent().id;
  await h.h.toggleSaved('exact-poi');
  assert.equal(t.intent.readGuestSaveIntent().id,id);
  assert.equal(t.calls.length,0);
  t.auth.saveAuthSession(jwt('A'));await settle(h);
  assert.equal(t.calls.length,1);
  assert.equal(t.calls[0].init.headers.get('Authorization'),'Bearer '+jwt('A'));
  assert.equal(t.intent.readGuestSaveIntent(),null);
  assert.equal(h.state.feedback.isError,false);
  h.unmount();const reload=t.provider();await helpers.ready(reload);await settle(reload);
  assert.equal(t.calls.length,1);
  assert.equal(reload.state.places[0].id,'exact-poi');
  assert.ok([...t.data.values()].every(value=>!value.includes(jwt('A'))||value===jwt('A')));
  reload.unmount();
});

test('T026 login cancellation and leaving auth routes discard an unbound intent',async()=>{
  const t=setup(),h=await guestClick(t);
  const navbar=t.navbar();await helpers.ready(navbar);
  navbar.h.handleCloseModal();
  assert.equal(t.intent.readGuestSaveIntent(),null);
  t.auth.saveAuthSession(jwt('A'));await settle(h);assert.equal(t.calls.length,0);
  navbar.unmount();h.unmount();
});

test('T026 success callback retains original navigation while closing modal',async()=>{
  const t=setup(),h=await guestClick(t),navbar=t.navbar();await helpers.ready(navbar);
  t.auth.saveAuthSession(jwt('A'));
  navbar.h.handleCloseModal();navbar.h.handleLoginSuccess();
  assert.equal(t.q.navigation.at(-1).path,'/explore?city=hue#poi');
  await settle(h);assert.equal(t.calls.length,1);
  navbar.unmount();h.unmount();
});

test('T026 intent survives login-page reload and is bound only by explicit login callback',async()=>{
  const t=setup(),h=await guestClick(t);h.unmount();
  const reload=t.provider();await helpers.ready(reload);
  // A token appearing from another tab is not permission to claim this guest action.
  t.q.s.setItem('access_token',jwt('B'));t.q.window.dispatchEvent(new Event('storage'));await settle(reload);
  assert.equal(t.calls.length,0);
  t.auth.clearAuthSession();await settle(reload);
  t.auth.saveAuthSession(jwt('A'));await settle(reload);
  assert.equal(t.calls.length,1);assert.equal(t.calls[0].init.headers.get('Authorization'),'Bearer '+jwt('A'));
  reload.unmount();
});

test('T026 account switch in flight never sends to B or displays stale success',async()=>{
  const delayed=deferred(),t=setup({post:()=>delayed.promise}),h=await guestClick(t);
  t.auth.saveAuthSession(jwt('A'));await settle(h);
  assert.equal(t.calls.length,1);assert.equal(h.state.feedback,null);
  t.auth.saveAuthSession(jwt('B'));await settle(h);
  delayed.resolve({poi_id:'exact-poi',saved:true});await settle(h);
  assert.equal(t.calls.length,1);assert.equal(h.state.feedback,null);
  assert.equal(h.state.pendingIds.size,0);assert.equal(t.intent.readGuestSaveIntent(),null);
  h.unmount();
});

test('T026 server failure does not show success or retry mutation automatically after reload',async()=>{
  const t=setup({post:async()=>{throw Object.assign(new Error('offline'),{status:503});}}),h=await guestClick(t);
  t.auth.saveAuthSession(jwt('A'));await settle(h);
  assert.equal(t.calls.length,1);assert.equal(h.state.feedback.isError,true);assert.equal(h.state.pendingIds.size,0);
  h.unmount();const reload=t.provider();await helpers.ready(reload);await settle(reload);
  assert.equal(t.calls.length,1);assert.equal(reload.state.feedback.isError,true);
  reload.unmount();
});

test('T026 lost successful response reconciles by GET after reload without another POST',async()=>{
  const t=setup({post:async(id,init)=>{
    t.records.set(init.headers.get('Authorization'),new Set([id]));throw new Error('response lost');
  }}),h=await guestClick(t);
  t.auth.saveAuthSession(jwt('A'));await settle(h);assert.equal(h.state.feedback.isError,true);
  h.unmount();const reload=t.provider();await helpers.ready(reload);await settle(reload);
  assert.equal(t.calls.length,1);assert.equal(t.intent.readGuestSaveIntent(),null);assert.equal(reload.state.places[0].id,'exact-poi');
  reload.unmount();
});

test('T026 expired intent, malformed scope and storage quota cannot trigger save',async()=>{
  const t=setup(),h=await guestClick(t);
  t.advance(t.intent.GUEST_SAVE_INTENT_TTL_MS+1);t.auth.saveAuthSession(jwt('A'));await settle(h);
  assert.equal(t.calls.length,0);h.unmount();
  const blocked=setup();blocked.q.ss.setItem=()=>{throw new Error('quota');};const b=blocked.provider();await helpers.ready(b);
  await b.h.toggleSaved('exact-poi');b.render();assert.equal(blocked.q.navigation.length,0);assert.equal(b.state.feedback.isError,true);b.unmount();
});

test('T026 StrictMode discarded mount does not consume pending mutation',async()=>{
  const t=setup();t.q.location={pathname:'/login',search:'',hash:''};
  t.intent.beginGuestSaveIntent('exact-poi','/explore');t.auth.saveAuthSession(jwt('A'));
  const first=t.provider();first.render();first.unmount();
  const second=t.provider();await helpers.ready(second);await settle(second);
  assert.equal(t.calls.length,1);assert.equal(t.intent.readGuestSaveIntent(),null);second.unmount();
});

test('T026 attempted marker is owner-scoped and stores no token or legacy saved state',()=>{
  const t=setup();t.intent.beginGuestSaveIntent('p','/explore');t.intent.bindGuestSaveIntent(jwt('A'));
  const raw=[...t.data.values()].join('');assert.ok(!raw.includes(jwt('A'))&&!raw.includes('access_token'));
  assert.equal(t.intent.claimGuestSaveIntent(jwt('A')).send,true);
  assert.equal(t.intent.claimGuestSaveIntent(jwt('A')).send,false);
  assert.equal(t.intent.claimGuestSaveIntent(jwt('B')),null);
  t.q.s.setItem('greentrip_saved_places','["legacy-poi"]');assert.equal(t.intent.readGuestSaveIntent(),null);
});

test('T026 explicit retry clears failed intent only after confirmed save',async()=>{
  let fail=true;
  const t=setup({post:async(id,init)=>{
    if(fail)throw new Error('offline');
    t.records.set(init.headers.get('Authorization'),new Set([id]));return {poi_id:id,saved:true};
  }}),h=await guestClick(t);
  t.auth.saveAuthSession(jwt('A'));await settle(h);assert.equal(h.state.feedback.isError,true);
  fail=false;await h.h.toggleSaved('exact-poi');await settle(h);
  assert.equal(t.calls.length,2);assert.equal(t.intent.readGuestSaveIntent(),null);assert.equal(h.state.feedback.isError,false);h.unmount();
});

test('T026 malformed confirmation is not success; route cancellation prevents later save',async()=>{
  const t=setup({post:async()=>({poi_id:'wrong-poi',saved:true})}),h=await guestClick(t);
  t.auth.saveAuthSession(jwt('A'));await settle(h);assert.equal(h.state.feedback.isError,true);
  assert.equal(t.intent.readGuestSaveIntent().phase,'attempted');h.unmount();
  const c=setup(),g=await guestClick(c);c.q.location={pathname:'/explore',search:'',hash:''};g.render();
  assert.equal(c.intent.readGuestSaveIntent(),null);c.auth.saveAuthSession(jwt('A'));await settle(g);assert.equal(c.calls.length,0);g.unmount();
});

test('T029 duplicate create in picker shows conflict and never adds POI or success',async()=>{
  const t=setup();t.q.s.setItem('access_token',jwt('A'));
  let adds=0;
  const h=helpers.component('modal',t.q,{modules:t.modules,api:{
    createSavedCollection:async()=>{throw Object.assign(new Error('duplicate'),{status:409});},
    addPlaceToCollection:async()=>{adds++;},
  }});
  await helpers.ready(h);h.h.setCollectionName('Duplicate');h.render();await h.h.createAndSave({preventDefault(){}});h.render();
  assert.match(h.state.error,/đã tồn tại/);assert.equal(h.state.message,null);assert.equal(adds,0);h.unmount();
});

test('T029 duplicate rename keeps dialog open with clear conflict',async()=>{
  const t=setup();t.q.s.setItem('access_token',jwt('A'));
  const h=helpers.component('view',t.q,{modules:t.modules,api:{renameSavedCollection:async()=>{throw Object.assign(new Error('duplicate'),{status:409});}}});
  await helpers.ready(h);h.h.setDialog({mode:'rename',collection:{collection_id:'c'}});h.render();
  await h.h.saveCollectionName('Duplicate');h.render();assert.match(h.state.dialogError,/đã tồn tại/);assert.ok(h.state.dialog);h.unmount();
});
