import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {R,ELIGIBLE,PRICED,TURNOVER,TV_COUNT,LISTED,aggregateDaily,chainedSeries,turnoverValue,turnoverRelative,periodStart,completedDates,validateClassification,createSubsectorData,capitalizationSeries} from '../public/lib/robot-subsector-index.js';
import {adaptRobotSubsectorTable} from '../scripts/lib/robot-subsector-ui.mjs';
import {compareRobotRows,robotGroupHeading} from '../public/robot-stock-groups.js';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const config=JSON.parse(read('data/robot-subsectors.json'));
const members=JSON.parse(read('data/robot-members.json')).stocks;
const dates=['2026-12-07','2026-12-08','2026-12-09','2026-12-10'];
const hist=(prices,turnovers=prices.map(()=>1))=>prices.map((close,i)=>({date:dates[i],close,turnover:turnovers[i],turnoverVenue:'integrated'}));
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('user classification partitions all 70 stocks: seven indices 54, references 16; Zeus and requested moves',()=>{
  const byId=validateClassification(config,members.map(s=>s.id));
  assert.deepEqual(config.groups.map(g=>g.ids.length),[8,5,6,11,10,7,7]);
  assert.equal(config.referenceGroups.flatMap(g=>g.ids).length,16);
  for(const [id,sector] of Object.entries({'079370':'finished','018260':'service','064400':'service','307950':'service','290550':'sensing','090460':'sensing','212560':'drive','058610':'drive','061090':'review','087600':'sensing','307180':'sensing','097520':'sensing','101170':'drive','264850':'drive','373220':'expansion','006400':'expansion','005930':'related','126640':'structure'}))assert.equal(byId[id].id,sector);
  const bad=structuredClone(config);bad.groups[0].ids.push(bad.groups[1].ids[0]);
  assert.throws(()=>validateClassification(bad,members.map(s=>s.id)),/exactly once/);
});

test('autonomy reproduces the seven-stock return example and counts each integrated trade value once',()=>{
  const expected=['424960','370090','475040','118990','054450','298830','464080'];
  const group=config.groups.find(g=>g.id==='autonomy');
  assert.equal(group.label,'자율주행');
  assert.deepEqual(group.ids,expected);
  assert.deepEqual(expected.map(id=>members.find(s=>s.id===id).name),
    ['스마트레이더시스템','퓨런티어','스트라드비젼','모트렉스','텔레칩스','슈어소프트테크','에스오에스랩']);
  const closes=[1300,1300,1217,1174,1142,1066,1065];
  const histories=Object.fromEntries(expected.map((id,i)=>[id,hist([1000,closes[i],closes[i]*1.1],[0,i+1,1])]));
  const bars=aggregateDaily(group.ids,histories,dates.slice(0,3));
  approx(bars[1][R],126.4/7);
  assert.deepEqual(bars[1].slice(1),[7,7,28,7,7,7]);
  approx(chainedSeries(bars,0,2).return,((1+126.4/700)*1.1-1)*100);
  histories['475040']=histories['475040'].slice(1);
  const listing=aggregateDaily(group.ids,histories,dates.slice(0,3));
  assert.equal(listing[1][ELIGIBLE],6);
  assert.equal(listing[1][TV_COUNT],7);
  assert.equal(listing[2][ELIGIBLE],7);
});

test('chains DAILY equal returns, not initially equal buy-and-hold or arithmetic sum across days',()=>{
  const bars=aggregateDaily(['A','B'],{A:hist([100,110,99]),B:hist([100,90,99])},dates.slice(0,3));
  const result=chainedSeries(bars,0,2);
  approx(result.return,0);approx(result.values.at(-1),100); // buy and hold would be 99
  const single=aggregateDaily(['A'],{A:hist([100,110,121])},dates.slice(0,3));
  approx(chainedSeries(single,0,2).return,21);
});

test('new listing uses its first close as a base; day-one cash turnover counts without an IPO return',()=>{
  const bars=aggregateDaily(['A','B'],{A:hist([100,110,121]),B:hist([null,50,55],[null,20,30])},dates.slice(0,3));
  assert.equal(bars[0][LISTED],1);
  assert.equal(bars[1][ELIGIBLE],1);assert.equal(bars[1][PRICED],1);
  assert.equal(bars[1][TV_COUNT],2);assert.equal(bars[1][TURNOVER],21);
  assert.equal(bars[2][ELIGIBLE],2);approx(chainedSeries(bars,0,2).return,21);
});

test('missing prices never drop a member from the daily denominator or turn into 0% returns',()=>{
  const bars=aggregateDaily(['A','B'],{A:hist([100,110,121,133.1]),B:hist([100,null,121,133.1])},dates);
  assert.equal(bars[1][R],null);assert.equal(bars[1][ELIGIBLE],2);assert.equal(bars[1][PRICED],1);
  assert.equal(bars[2][R],null);approx(bars[3][R],10);
  assert.equal(chainedSeries(bars,0,3).return,null);
  assert.deepEqual(chainedSeries(bars,0,3).values,[100,null,null,null]);
  approx(chainedSeries(bars,2,3).return,10); // a later complete comparison is valid
});

test('history boundary is respected and no historical return is claimed before group inception',()=>{
  const bars=aggregateDaily(['B'],{B:{history:hist([10,20,22,24.2]),historyFrom:dates[1]}},dates);
  assert.equal(bars[0][LISTED],0);assert.equal(bars[1][ELIGIBLE],0);
  const result=chainedSeries(bars,0,3);assert.equal(result.inception,1);assert.equal(result.return,null);
  approx(result.values.at(-1),121);
});

test('actual cash turnover distinguishes zero from missing, excludes stale data, and requires full coverage',()=>{
  const bars=aggregateDaily(['A','B'],{A:hist([100,100,100],[0,4,5]),B:hist([100,100,100],[0,null,7])},dates.slice(0,3));
  assert.equal(turnoverValue(bars[0]),0);
  assert.equal(bars[1][TURNOVER],4);assert.equal(bars[1][TV_COUNT],1);assert.equal(turnoverValue(bars[1]),null);
  assert.equal(turnoverValue(bars[2]),12);
});

test('20-day turnover ratio excludes today and fails closed on partial prior coverage',()=>{
  const bars=Array.from({length:21},(_,i)=>[0,2,2,i===20?40:10,2,2,2]);
  assert.equal(turnoverRelative(bars,20),4);
  assert.equal(turnoverRelative(bars,19),null);
  bars[5][TV_COUNT]=1;assert.equal(turnoverRelative(bars,20),null);
});

test('subsector capital sums current-cap adjusted-price estimates without pre-listing values or stale price fills',()=>{
  const a={cap:1000,p:100,history:hist([100,110,null,120])};
  const b={cap:200,p:50,history:hist([null,50,60,70])};
  const result=capitalizationSeries(['A','B'],{A:a,B:b},dates);
  assert.deepEqual(result.caps,[1000,1300,null,1480]);
  assert.deepEqual(result.capCounts,[1,2,1,2]);
  b.cap=null;
  assert.deepEqual(capitalizationSeries(['A','B'],{A:a,B:b},dates).caps,[1000,null,null,null]);
});

test('capital history excludes pre-boundary prices and does not change equal-weight index returns',()=>{
  const h={A:{cap:1000,p:100,history:hist([100,110,121,133.1]),historyFrom:dates[1]}};
  const cap=capitalizationSeries(['A'],h,dates);
  assert.deepEqual(cap.caps.slice(0,2),[null,1100]);
  const before=aggregateDaily(['A'],h,dates);
  h.A.cap=9000;
  assert.deepEqual(aggregateDaily(['A'],h,dates),before);
  approx(capitalizationSeries(['A'],h,dates).caps.at(-1),11979);
});

test('calendar waits for NXT close and a publication buffer before including today',()=>{
  const benchmarks=['KOSPI','KOSDAQ'].map(id=>({id,history:hist([100,100,100,100])}));
  assert.deepEqual(completedDates(benchmarks,'2026-12-10T06:20:00Z'),dates.slice(0,3));
  assert.deepEqual(completedDates(benchmarks,'2026-12-10T06:45:00Z'),dates.slice(0,3));
  assert.deepEqual(completedDates(benchmarks,'2026-12-10T11:09:59Z'),dates.slice(0,3));
  assert.deepEqual(completedDates(benchmarks,'2026-12-10T11:10:00Z'),dates);
  benchmarks[1].history.pop();assert.deepEqual(completedDates(benchmarks,'2026-12-10T11:10:00Z'),dates.slice(0,3));
});

test('period anchors avoid month-end overflow and YTD includes prior year closing base',()=>{
  const ds=['2025-12-30','2026-01-30','2026-02-27','2026-03-02','2026-03-31'];
  assert.equal(periodStart(ds,4,'1M'),2);assert.equal(periodStart(ds,4,'YTD'),0);
  assert.equal(periodStart(ds,4,'1D'),3);assert.equal(periodStart(ds,4,'ALL'),0);
});

test('build data includes all domestic reference names once and keeps overseas out',()=>{
  const stocks=[...members.map(s=>({...s,kind:'KR'})),{id:'TSLA',kind:'GL'}];
  const histories=Object.fromEntries(members.map(s=>[s.id,{history:hist([100,110,121,133.1])}]));
  const benchmarks=['KOSPI','KOSDAQ'].map(id=>({id,name:id,history:hist([100,100,100,100])}));
  const data=createSubsectorData(config,stocks,histories,benchmarks,'2026-12-10T07:00:00Z');
  assert.equal(data.groups.length,8);assert.equal(data.groups.at(-1).stocks.length,members.length);
  assert.equal(data.groups.at(-1).bars.at(-1)[TURNOVER],members.length);
  assert.ok(data.groups.every(g=>!g.ids.includes('TSLA')));
});

test('table grouping sorts within each primary group and retains ordinary global sorting in all mode',()=>{
  const snapshot={segments:[{id:'finished',label:'완성로봇',indexed:true},{id:'drive',label:'구동류',indexed:true}]};
  const rows=[{stock:{seg:'drive',q:{tv:8,at:'2026-12-10'}}},{stock:{seg:'finished',q:{tv:3,at:'2026-12-10'}}}];
  const compare=(a,b)=>b.stock.q.tv-a.stock.q.tv;
  assert.equal([...rows].sort((a,b)=>compareRobotRows(a,b,{robotLayout:'all'},snapshot,compare))[0].stock.seg,'drive');
  const sorted=[...rows].sort((a,b)=>compareRobotRows(a,b,{robotLayout:'grouped'},snapshot,compare));
  assert.equal(sorted[0].stock.seg,'finished');
  assert.match(robotGroupHeading(sorted[0].stock,null,rows,snapshot,{robotLayout:'grouped'},12),/완성로봇/);
  assert.equal(robotGroupHeading(rows[0].stock,rows[0].stock,rows,snapshot,{robotLayout:'grouped'},12),'');
});

test('robot-only UI adapter retains table actions and fails visibly on upstream changes',()=>{
  const {app,home}=adaptRobotSubsectorTable(read('public/app.js'),read('public/index.html'));
  assert.match(app,/bindRobotSubsectorControls\(snapshot,state/);assert.match(app,/data-short-balance/);
  assert.match(home,/전체 종목/);assert.match(home,/소섹터별 분류/);assert.match(home,/subsectors.html/);
  assert.throws(()=>adaptRobotSubsectorTable('changed upstream',read('public/index.html')),/Review upstream/);
});
