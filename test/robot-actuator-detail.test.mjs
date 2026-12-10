import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {actuatorSuppliers,renderActuatorDetail,selectActuatorPart} from '../public/robot-actuator-detail.js';

const componentMaker={name:'구동 부품 예시',supplyGroups:[{detail:'actuator',suppliers:[
  {companyId:'component-vendor',name:'부품 공급사',product:'모터·제어기',status:'공급 협의',evidence:'ir',components:['motor','controller']}
]}]};
const mixedMaker={name:'통합·부품 공급 예시',supplyGroups:[
  {detail:'actuator',suppliers:[{companyId:'assembly-vendor',name:'통합 공급사',product:'액추에이터',status:'협력 보도',evidence:'reported',components:['assembly']}]},
  ...componentMaker.supplyGroups,
  {detail:'actuator',suppliers:[{companyId:'reducer-vendor',name:'감속기 공급사',product:'감속기',status:'협력 보도',evidence:'reported',components:['reducer']}]}
]};

test('component supply never implies a complete actuator contract',()=>{
  assert.deepEqual(actuatorSuppliers(componentMaker,'assembly'),[]);
  assert.equal(actuatorSuppliers(componentMaker,'motor')[0].companyId,'component-vendor');
  assert.equal(actuatorSuppliers(componentMaker,'controller')[0].companyId,'component-vendor');
  assert.deepEqual(actuatorSuppliers(componentMaker,'reducer'),[]);
  assert.equal(actuatorSuppliers(mixedMaker,'assembly')[0].companyId,'assembly-vendor');
});

test('filtering components retains each relationship evidence category',()=>{
  assert.equal(actuatorSuppliers(mixedMaker,'motor')[0].evidence,'ir');
  assert.equal(actuatorSuppliers(mixedMaker,'reducer')[0].evidence,'reported');
  assert.equal(actuatorSuppliers(mixedMaker).length,3);
});

test('component selection highlights only the explicit supplier scope',()=>{
  const parts=['assembly','motor','reducer','controller'];
  const buttons=parts.concat('all').map(p=>({dataset:{actuatorPart:p},setAttribute(k,v){this[k]=v;}}));
  const art=parts.map(p=>({dataset:{actuatorArt:p},classList:{toggle(k,v){this[k]=v;}}}));
  const supplier={dataset:{actuatorSupplier:'motor controller'},hidden:false};
  const fields=Object.fromEntries(['empty','part-title','role'].map(k=>['[data-actuator-'+k+']',{}]));
  const dialog={dataset:{},querySelectorAll(q){return {'[data-actuator-part]':buttons,'[data-actuator-art]':art,'[data-actuator-supplier]':[supplier]}[q];},querySelector(q){return fields[q];}};
  selectActuatorPart(dialog,componentMaker,'all');
  assert.deepEqual(art.filter(el=>!el.classList['is-muted']).map(el=>el.dataset.actuatorArt),['motor','controller']);
  selectActuatorPart(dialog,componentMaker,'motor');
  assert.deepEqual(art.filter(el=>!el.classList['is-muted']).map(el=>el.dataset.actuatorArt),['motor']);
  assert.equal(supplier.hidden,false);
  selectActuatorPart(dialog,componentMaker,'reducer');
  assert.equal(supplier.hidden,true);
  assert.equal(fields['[data-actuator-empty]'].hidden,false);
  selectActuatorPart(dialog,componentMaker,'invalid');
  assert.equal(dialog.dataset.part,'reducer');
});

test('expanded copy escapes customer and supplier text',()=>{
  const malicious={name:'<script>oops</script>',supplyGroups:[{detail:'actuator',suppliers:[{companyId:'x',name:'<b>X</b>',product:'A&B',evidence:'ir',status:'협의',components:['motor']}]}]};
  const html=renderActuatorDetail(malicious);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;b&gt;X&lt;/b&gt;'));
  assert.ok(html.includes('A&amp;B'));
  assert.ok(html.includes('실제 로봇의 내부 배치'));
});

const makers=JSON.parse(readFileSync(new URL('../data/robot-manufacturers.json',import.meta.url),'utf8')).manufacturers;
test('Samhyun customer scopes follow the IR note without implying additional components',()=>{
  const expected={
    'samsung-electronics':['assembly','motor','reducer'],
    'lg-electronics':['motor','controller'],
    'figure-ai':['motor'],
    'agility-robotics':['motor']
  };
  for(const [id,parts] of Object.entries(expected)){
    const maker=makers.find(m=>m.id===id);
    const sam=actuatorSuppliers(maker).filter(s=>s.companyId==='samhyun');
    assert.deepEqual([...new Set(sam.flatMap(s=>s.components))].sort(),[...parts].sort(),id);
    for(const s of sam.filter(s=>s.evidence==='ir')){
      assert.equal(s.irContact.date,'2026-09-11');
      assert.ok(s.sources.every(key=>maker.sources[key]));
    }
    if(id!=='samsung-electronics')assert.equal(actuatorSuppliers(maker,'assembly').length,0,id);
  }
  const samsung=makers.find(m=>m.id==='samsung-electronics');
  assert.equal(actuatorSuppliers(samsung,'reducer').find(s=>s.companyId==='samhyun').evidence,'reported');
});
test('diagram components provide direct keyboard-accessible controls',()=>{
  const html=renderActuatorDetail(componentMaker);
  for(const id of ['assembly','motor','reducer','controller']){
    assert.ok(html.includes('data-actuator-art="'+id+'" data-actuator-part="'+id+'" role="button" tabindex="0"'));
  }
  assert.ok(!html.includes('aria-hidden="true"><defs>'));
});
