import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const ts = createRequire(import.meta.url)('typescript');
const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
function load(text, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, console, URLSearchParams, require: name => {
      assert.equal(name, '@/lib/api'); return { fetchJson: () => { throw Error('External API forbidden'); } };
    }, ...globals });
  return exports;
}
const data = load(source('../src/data/pois.ts'));
const service = load(source('../src/services/poi.ts'));
const local = changes => data.evaluateLocalAuthentic({city:'Huế',category:'di-tich',ecoScore:80,popularityScore:3,lng:107.5,isLocalBusiness:true,...changes}).isLocalAuthentic;

for (const flag of [null, undefined, false]) test(`T024 local flag ${flag} cannot qualify`, () => {
  assert.equal(local({isLocalBusiness:flag,localBusinessType:'craft_workshop'}),false);
});
test('T024 explicit local flag, quality and low crowd match backend', () => {
  assert.equal(local({}),true);
  assert.equal(local({ecoScore:60,isGreen:true}),false);
  assert.equal(local({ecoScore:60,sub_category:'craft_villages'}),false);
  assert.equal(local({ecoScore:60,localBusinessType:'craft_workshop',popularityScore:4.9}),true);
  assert.equal(local({popularityScore:4}),false);
});
test('T024 Da Nang eatery longitude and crowd boundaries', () => {
  assert.equal(local({city:'Đà Nẵng',category:'quan-an',lng:108.223,popularityScore:3.65}),true);
  assert.equal(local({city:'Đà Nẵng',category:'quan-an',lng:108.224,popularityScore:3.65}),false);
  assert.equal(local({city:'Đà Nẵng',category:'quan-an',lng:108.223,popularityScore:3.66}),false);
});
for (const [features,metadata,expected] of [
  [[],{},false], [['walk'],{},true], [['xe đạp'],{},true], [['EV'],{},true],
  [['review'],{},false], [[],{green_transit:true},true], [[],{green_transit:'true'},false],
  [[],{carbon_footprint_score:75},true], [[],{carbon_footprint_score:74.9},false],
]) test(`T024 green transit ${JSON.stringify([features,metadata])}`, () => {
  assert.equal(service.isPoiGreenTransit({eco_features:features,ai_metadata:metadata}),expected);
});
test('T024 eco threshold does not round invalid score up; unknown budget remains unknown', () => {
  const poi = data.normalizePoi({id:'qa',name:'QA Place',city:'Huế',category:'di-tich',latitude:16.4,longitude:107.5,green_score:.749,budget_tier:null});
  assert.ok(poi); assert.equal(poi.ecoScore,74.9);
  assert.equal(poi.budget_tier,null);
  assert.equal(service.isPoiEcoCertified(poi),false);
  assert.equal(service.isPoiEcoCertified({ecoScore:75,eco_features:[]}),true);
  assert.equal(service.isPoiEcoCertified({ecoScore:50,eco_features:['water-saving']}),true);
});
const text = source('../src/pages/ExplorePage.tsx');
const tree = ts.createSourceFile('ExplorePage.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (!callback && ts.isArrowFunction(node) && node.parameters.length===1 && node.parameters[0].name.getText(tree)==='poi' && node.getText(tree).includes('let matchBudget')) callback=node.getText(tree);
  ts.forEachChild(node,visit);
}
visit(tree); assert.ok(callback);
function filter(changes={}) {
  const filterValues={budget:'all',freeTicketOnly:false,ecoPriority:'all',minRating:null,ecoCertifiedOnly:false,greenTransitOnly:false,localAuthenticOnly:false,cuisines:[],subCategories:[],features:[],categories:[],radiusKm:null,timeOfDay:[],...changes};
  return load(`export const run=${callback};`, {draftFilters:filterValues,localAuthenticPoiIds:new Set(['qualified']),mapAreaBounds:null,selectedExperienceGroup:null,cityFilter:'all',categoryFilter:'all',search:'',...service}).run;
}
for (const tier of ['free','$','$$','$$$','$$$$']) test(`T024 Explore uses exact API budget tier ${tier}`, () => {
  const run=filter({budget:tier});
  assert.equal(run({city:'Huế',category:'di-tich',budget_tier:tier,estimatedCost:99999999}),true);
  assert.equal(run({city:'Huế',category:'di-tich',budget_tier:'other',estimatedCost:0}),false);
});
test('T024 missing cost is not free and strict local cannot accept unknown', () => {
  assert.equal(filter({freeTicketOnly:true})({estimatedCost:null,budget_tier:null}),false);
  assert.equal(filter({freeTicketOnly:true})({estimatedCost:0}),true);
  assert.equal(filter({localAuthenticOnly:true})({isLocalBusiness:null}),false);
  assert.equal(filter({localAuthenticOnly:true})({isLocalBusiness:true}),false);
  assert.equal(filter({localAuthenticOnly:true})({id:'qualified',isLocalBusiness:true}),true);
});
test('T024 green transit chip is visible and removes only its own filter', () => {
  const chip=/<span>Giao thông xanh<\/span>[\s\S]*?onClick=\{\(\) => setFilterValues\(p => \(\{ \.\.\.p, greenTransitOnly: false \}\)\)\}/;
  assert.match(text,chip);
  assert.ok(text.includes('filterValues.ecoCertifiedOnly || filterValues.greenTransitOnly || filterValues.localAuthenticOnly'));
});
