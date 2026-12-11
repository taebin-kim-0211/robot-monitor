import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rankOverviewSeries,isBarSeries} from '../public/lib/robot-overview.js';
import {chainedSeries} from '../public/lib/robot-subsector-index.js';
import {validateSupplyCoverage} from '../scripts/lib/robot-supply-coverage.mjs';
import {loadServiceUniverse} from '../src/universe.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url),'utf8'));
test('historical index bars are rendered as lines; only turnover display flags request columns',()=>{
  const index={id:'drive',bars:[[0,1,1,10,1,1,1],[5,1,1,20,1,1,1]]};
  const derived={...index,...chainedSeries(index.bars,0,1)};
  assert.equal(isBarSeries(derived),false);
  assert.equal(isBarSeries({unit:'cap',values:[10,20]}),false);
  assert.equal(isBarSeries({unit:'amount',bars:true,values:[10,20]}),true);
});
test('overview ranks negatives correctly, excluding gaps, total and benchmarks without mutating input',()=>{
  const rows=[{id:'b',return:-4},{id:'a',return:-2},{id:'missing',return:null},{id:'total',return:15,reference:true},{id:'KOSDAQ',return:50,benchmark:true}];
  assert.deepEqual(rankOverviewSeries(rows).map(s=>s.id),['a','b']);
  assert.equal(rows[0].id,'b');
});
test('changing period changes ranking; selecting fewer series never rebases their returns',()=>{
  const row=r=>[r,1,1,1,1,1,1];
  const groups=[{id:'a',bars:[row(0),row(50),row(-10)]},{id:'b',bars:[row(0),row(0),row(20)]}];
  const all=groups.map(g=>({...g,...chainedSeries(g.bars,0,2)}));
  assert.equal(rankOverviewSeries(all)[0].id,'a');
  assert.equal(rankOverviewSeries(groups.map(g=>({...g,...chainedSeries(g.bars,1,2)})))[0].id,'b');
  assert.equal(rankOverviewSeries([all[1]])[0].return,all[1].return);
});
test('every supply listing is covered, subsidiaries and similarly named entities stay distinct',()=>{
  const makers=read('robot-manufacturers.json').manufacturers;
  const stocks=[...read('robot-members.json').stocks,...read('robot-overseas.json')];
  validateSupplyCoverage(makers,stocks);
  assert.throws(()=>validateSupplyCoverage(makers,stocks.filter(s=>s.id!=='087600')),/087600/);
  const suppliers=makers.flatMap(m=>(m.supplyGroups||[]).flatMap(g=>g.suppliers));
  assert.equal(suppliers.find(s=>s.companyId==='bh-evs').parentStockId,'090460');
  assert.equal(suppliers.find(s=>s.companyId==='ctr').stockId,undefined);
  const live=loadServiceUniverse().stocks;
  assert.equal(new Set(live.map(s=>s.id)).size,live.length);
  assert.ok(live.filter(s=>s.kind==='KR').length<=200);
  for(const s of stocks)assert.ok(live.some(t=>t.id===s.id),s.id+' live feed');
});
