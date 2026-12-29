import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read=p=>JSON.parse(readFileSync(new URL('../dist/robot/data/'+p,import.meta.url),'utf8'));
const members=read('members.json'), snapshot=read('snapshot.json'), history=read('domestic-market.json'), sectors=read('sectors.json');
const ids=members.stocks.map(s=>s.id);
const classification=read('robot-subsectors.json'),subsectors=read('subsectors.json');
const classifiedIds=[...classification.groups,...classification.referenceGroups].flatMap(g=>g.ids);
assert.deepEqual([...classifiedIds].sort(),[...ids].sort());
assert.equal(new Set(classifiedIds).size,ids.length);
assert.deepEqual(classification.groups.map(g=>g.ids.length),[8,5,6,11,10,7,7]);
assert.ok(classification.groups.find(g=>g.id==='finished').ids.includes('079370'));
assert.equal(subsectors.groups.length,8);
assert.ok(subsectors.dates.length>700);
assert.equal(subsectors.groups.at(-1).ids.length,70);
for(const g of subsectors.groups){
 assert.equal(g.bars.length,subsectors.dates.length);
 assert.equal(g.caps.length,subsectors.dates.length);
 assert.equal(g.capCounts.length,subsectors.dates.length);
 assert.ok(g.caps.at(-1)>0&&g.capCounts.at(-1)===g.ids.length,g.id+' needs complete recent cap coverage');
 for(let i=0;i<g.caps.length;i++)if(g.caps[i]!=null)assert.ok(g.caps[i]>0&&g.capCounts[i]===g.bars[i][5]);
 for(const row of g.bars){
  assert.ok(row[2]<=row[1]&&row[4]<=row[5]);
  if(row[0]!=null)assert.ok(row[1]>0&&row[1]===row[2]&&Number.isFinite(row[0]));
  if(row[4]===0)assert.equal(row[3],null);
 }
 assert.ok(g.bars.slice(-60).some(row=>row[3]>0&&row[4]===row[5]),g.id+' needs recent actual turnover');
}
const autonomy=subsectors.groups.find(g=>g.id==='autonomy');
assert.deepEqual(autonomy.ids,['424960','370090','475040','118990','054450','298830','464080']);
assert.deepEqual(snapshot.stocks.filter(s=>s.seg==='autonomy').map(s=>s.id),autonomy.ids);
assert.ok(!autonomy.reference && autonomy.label==='자율주행');
const recovery=Boolean(sectors.turnoverBackup?.length);
const verifiedIndex=recovery ? subsectors.groups.at(-1).bars.findLastIndex(b=>b[6]===ids.length && b[5]===ids.length) : subsectors.dates.length-1;
assert.ok(verifiedIndex>0 && verifiedIndex>=subsectors.dates.length-10,'Missing recent verified integrated turnover');
const [prevDay,day]=subsectors.dates.slice(verifiedIndex-1,verifiedIndex+1);
if(recovery) {
 console.log('Turnover history fallback stocks',sectors.turnoverBackup.length,'verified through',day);
 for(const group of subsectors.groups) for(let i=verifiedIndex+1;i<subsectors.dates.length;i++) {
   const amounts=group.ids.map(id=>sectors.stocks[id].history.find(p=>p.date===subsectors.dates[i])?.turnover).filter(Number.isFinite);
   const bar=group.bars[i];
   assert.equal(bar[4],amounts.length);
   assert.equal(bar[6],amounts.length);
   assert.equal(bar[3],amounts.length?amounts.reduce((s,n)=>s+n,0):null);
 }
}
// Still verify the latest price index even when today's turnover is unavailable.
if (verifiedIndex !== subsectors.dates.length-1) {
 const [prev,last]=subsectors.dates.slice(-2);
 const changes=autonomy.ids.map(id=>{
   const h=sectors.stocks[id].history;
   return 100*(h.find(p=>p.date===last).close/h.find(p=>p.date===prev).close-1);
 });
 assert.equal(autonomy.bars.at(-1)[1],7);
 assert.ok(Math.abs(autonomy.bars.at(-1)[0]-changes.reduce((s,v)=>s+v,0)/7)<1e-8);
}
const latest=autonomy.bars[verifiedIndex];
const observations=autonomy.ids.map(id=>{
  const series=sectors.stocks[id].history;
  const today=series.find(p=>p.date===day),prior=series.find(p=>p.date===prevDay);
  assert.ok(today?.close>0 && prior?.close>0,id+' needs two closing prices');
  assert.ok(Number.isFinite(today.turnover)&&today.turnoverVenue==='integrated',id+' needs integrated turnover');
  return {ret:100*(today.close/prior.close-1),amount:today.turnover};
});
assert.equal(latest[1],7);
assert.equal(latest[6],7);
assert.ok(Math.abs(latest[0]-observations.reduce((sum,p)=>sum+p.ret,0)/7)<1e-8);
assert.ok(Math.abs(latest[3]-observations.reduce((sum,p)=>sum+p.amount,0))<0.01);
console.log('Autonomy verified',day,latest,'cap',autonomy.caps[verifiedIndex],'first date',subsectors.dates[autonomy.bars.findIndex(row=>row[5]===7)]);
const autonomyScript=readFileSync(new URL('../dist/robot/robot-pages.js',import.meta.url),'utf8');
assert.ok(autonomyScript.includes('subsectors.html?focus=autonomy')&&autonomyScript.includes('index.html?subsector=autonomy'));
const subsectorPage=readFileSync(new URL('../dist/robot/subsectors.html',import.meta.url),'utf8');
assert.ok(subsectorPage.includes('robot-subsectors.js')&&subsectorPage.includes('소섹터 지수'));
const groupedHome=readFileSync(new URL('../dist/robot/index.html',import.meta.url),'utf8');
assert.ok(groupedHome.includes('소섹터별 분류')&&groupedHome.includes('전체 종목'));
assert.ok(readFileSync(new URL('../dist/robot/app.js',import.meta.url),'utf8').includes('bindRobotSubsectorControls'));
const overseas=JSON.parse(readFileSync(new URL('../data/robot-overseas.json',import.meta.url),'utf8'));
const globalIds=overseas.map(s=>s.id);
assert.equal(ids.length,70); assert.equal(new Set(ids).size,ids.length);
assert.deepEqual(snapshot.stocks.filter(s=>s.kind==='KR').map(s=>s.id),ids);
assert.deepEqual(snapshot.stocks.filter(s=>s.kind==='GL').map(s=>s.id),globalIds);
assert.equal(snapshot.stocks.filter(s=>s.name==='한라캐스트').length,1);
assert.ok(snapshot.stocks.every(s=>s.q.p>0&&s.q.capKrw>0));
assert.deepEqual(Object.keys(history.bars.at(-1).constituents).sort(),[...ids].sort());
assert.deepEqual(sectors.groups[0].stocks.map(s=>s.code),ids);
const sum=snapshot.stocks.filter(s=>s.kind==='KR').reduce((total,s)=>total+s.q.capKrw,0);
assert.ok(Math.abs(sum-history.bars.at(-1).cap)<0.01);
assert.ok(history.bars.length>700,'Domestic history must cover more than three years');
const recentTurnover=history.bars.filter(b=>!b.live).slice(-60);
assert.equal(recentTurnover.length,60,'Recent daily turnover must retain its calendar');
const lastComplete=recovery ? recentTurnover.findLast(b=>b.turnoverCount===b.listed) : recentTurnover.at(-1);
assert.ok(lastComplete && lastComplete.turnoverCount===lastComplete.listed && lastComplete.date>=recentTurnover.at(-10).date,'Verified turnover must cover every listed member');
// Missing integrated source data is an explicit gap, never a KRX substitute.
// Check provenance and reconcile every recent aggregate to the source rows.
for(const id of ids)for(const row of sectors.stocks[id].history){
 if(Number.isFinite(row.turnover))assert.equal(row.turnoverVenue,row.date<'2025-03-04'&&row.turnoverVenue==='KRX-pre-NXT'?'KRX-pre-NXT':'integrated',id+' '+row.date+' turnover venue');
 else assert.ok(row.turnover==null,'Missing turnover must not be a non-finite number');
}
for(const bar of recentTurnover){
 const amounts=ids.flatMap(id=>{
  if(bar.constituents[id]==null)return [];
  const row=sectors.stocks[id].history.find(p=>p.date===bar.date);
  return Number.isFinite(row?.turnover)?[row.turnover]:[];
 });
 assert.equal(bar.turnoverCount,amounts.length,bar.date+' turnover coverage');
 assert.ok(amounts.length<=bar.listed);
 if(!amounts.length)assert.equal(bar.turnover,null);
 else assert.ok(Math.abs(bar.turnover-amounts.reduce((sum,v)=>sum+v,0))<0.01,bar.date+' integrated turnover sum');
}
assert.ok(history.bars.filter(b=>Number.isFinite(b.turnover)).length>700,'Turnover history must cover more than three years');
const foreign=read('overseas-market.json');
assert.deepEqual(foreign.members,globalIds);
assert.ok(foreign.bars.length>700);
assert.ok(foreign.bars.filter(b=>b.date<'2026-11-05').every(b=>b.constituents.AGLT==null));
assert.equal(sectors.groups[1].name,'해외 로봇주');
assert.ok(sectors.stocks.AGLT.history[0].date>='2026-11-05');
assert.ok(sectors.stocks.AGLT.history.length>10);
const aglt=snapshot.stocks.find(s=>s.id==='AGLT');
assert.ok(!aglt.f||aglt.f.ym>='2026-11','Do not show predecessor SPAC financials as Agility results');
for(const s of snapshot.stocks.filter(s=>s.kind==='GL')){assert.ok(snapshot.fx[s.cur]>0);assert.ok(!s.f||s.f.unit===s.cur);}
assert.ok(foreign.bars.filter(b=>b.date<'2026-08-19').every(b=>b.constituents['688836']==null));
assert.ok(sectors.stocks['688836'].history[0].date>='2026-08-19');
assert.deepEqual(sectors.groups[1].stocks.map(s=>s.code),globalIds);
const makers=read('robot-manufacturers.json').manufacturers;
assert.deepEqual(makers.map(m=>m.id),['tesla','boston-dynamics','figure-ai','agility-robotics','lg-electronics','samsung-electronics']);
assert.equal(makers[0].suppliers[0].product,'카메라 액추에이터 모듈');
assert.equal(makers[0].suppliers[0].part,'눈');
for(const m of makers)assert.ok(readFileSync(new URL('../dist/robot/'+m.image,import.meta.url)).length>10000);
const makerJs=readFileSync(new URL('../dist/robot/robot-manufacturers.js',import.meta.url),'utf8');
assert.ok(!makerJs.includes('pointerenter')&&!makerJs.includes('data-detail-pin'));
const evidenceKinds=new Set(['official','reported','ir','outlook']);
for(const maker of makers){
  for(const supplier of maker.suppliers){
    assert.ok(evidenceKinds.has(supplier.evidence),'Every supplier needs a shared evidence category');
    if(supplier.evidence==='ir'){
      assert.ok(supplier.irContact?.channel&&supplier.irContact?.reportedBy);
      assert.ok(supplier.irContact.date===null||/^\d{4}-\d{2}-\d{2}$/.test(supplier.irContact.date));
    }else assert.ok(supplier.sources?.some(s=>/^https:\/\//.test(s.url)));
  }
}
for(const id of ['lg-electronics','samsung-electronics']){
  const maker=makers.find(m=>m.id===id);
  assert.equal(maker.imageKind,'placeholder');
  assert.equal(maker.suppliers.length,0);
  assert.ok(evidenceKinds.has(maker.announcement.evidence));
  assert.ok(/^https:\/\//.test(maker.announcement.source.url));
}
assert.equal(makers[0].suppliers[0].evidence,'ir');
assert.notEqual(makers.find(m=>m.id==='lg-electronics').image,makers.find(m=>m.id==='samsung-electronics').image);
const quoteApp=readFileSync(new URL('../dist/robot/app.js',import.meta.url),'utf8');
assert.ok(quoteApp.includes('beforeQuotes')&&quoteApp.includes('changeFlash.has(s.id)'));
assert.ok(readFileSync(new URL('../dist/robot/lib/quote-motion.js',import.meta.url),'utf8').includes('visibleQuote'));
assert.ok(readFileSync(new URL('../dist/robot/index.html',import.meta.url),'utf8').includes('robot-quote-motion.css'));
assert.ok(readFileSync(new URL('../dist/robot/robot-quote-motion.css',import.meta.url),'utf8').includes('prefers-reduced-motion'));
const evidenceJs=readFileSync(new URL('../dist/robot/lib/robot-evidence.js',import.meta.url),'utf8');
assert.ok(evidenceJs.includes('IR 소통')&&evidenceJs.includes('renderEvidenceLegend'));
const atlas=makers.find(m=>m.id==='boston-dynamics');
assert.equal(atlas.supplyGroups.length,9);
assert.equal(new Set(atlas.supplyGroups.flatMap(g=>g.suppliers.map(s=>s.companyId))).size,16);
const hwashin=atlas.supplyGroups.find(g=>g.id==='structure').suppliers.find(s=>s.stockId==='126640');
assert.equal(hwashin.name,'화신정공');
assert.equal(hwashin.evidence,'outlook','A site visit does not confirm a supply contract');
assert.ok(hwashin.status.includes('미확인') && hwashin.sources.length>=2);
assert.ok(snapshot.stocks.some(s=>s.kind==='KR'&&s.id===hwashin.stockId&&s.name===hwashin.name));
const structure=subsectors.groups.find(g=>g.id==='structure');
assert.ok(structure.ids.includes(hwashin.stockId));

const hwashinBar=sectors.stocks[hwashin.stockId].history.find(p=>p.date===lastComplete.date);
if(lastComplete.constituents[hwashin.stockId]!=null){
 assert.ok(Number.isFinite(hwashinBar?.turnover));
 assert.equal(hwashinBar.turnoverVenue,'integrated');
}
console.log('Structure members:',structure.ids.length,'Hwashin quote:',snapshot.stocks.find(s=>s.id===hwashin.stockId).q.at,'turnover:',lastComplete.date,hwashinBar?.turnoverVenue);
const koreapim=atlas.supplyGroups.find(g=>g.id==='shoulder').suppliers.find(s=>s.companyId==='korea-pim');
assert.equal(koreapim.evidence,'outlook');
assert.ok(koreapim.status.includes('IR 미확인'));
const neooto=atlas.supplyGroups.find(g=>g.id==='reducers').suppliers.find(s=>s.companyId==='neooto');
assert.equal(neooto.evidence,'outlook','BD participation must remain an unconfirmed outlook');
assert.deepEqual(neooto.components,['reducer'],'Gear supply must not imply a complete actuator contract');
for(const maker of makers)for(const group of maker.supplyGroups||[]){
  assert.ok(group.suppliers.length>0||group.emptyLabel,'An unassigned component must be labeled');
  if(group.anchor)assert.ok(group.anchor.x>=0&&group.anchor.x<=100&&group.anchor.y>=0&&group.anchor.y<=100);
  for(const supplier of group.suppliers){
    assert.ok(['official','reported','ir','outlook'].includes(supplier.evidence));
    assert.ok(supplier.sources.length>0);
    for(const id of supplier.sources){
      const source=maker.sources[id];assert.ok(source?.label);
      const attributedIr=source.kind==='ir'&&supplier.irContact?.channel&&supplier.irContact?.reportedBy;
      assert.ok(/^https:\/\//.test(source.url)||attributedIr,'A source needs a public URL or an attributed IR contact');
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(source.date)||attributedIr&&source.date===null,'Only explicitly undated IR contacts may omit a date');
      if(attributedIr)assert.ok(supplier.irContact.date===null||/^\d{4}-\d{2}-\d{2}$/.test(supplier.irContact.date));
    }
  }
  for(const id of group.sources||[])assert.ok(/^https:\/\//.test(maker.sources[id]?.url));
}
const samsung=makers.find(m=>m.id==='samsung-electronics');
assert.equal(samsung.supplyGroups.length,5);
assert.equal(new Set(samsung.supplyGroups.flatMap(g=>g.suppliers.map(s=>s.companyId))).size,7);
assert.deepEqual(samsung.supplyGroups.find(g=>g.id==='vision').suppliers,[]);
assert.equal(samsung.supplyGroups.find(g=>g.id==='vision').emptyLabel,'협력업체 미정');
assert.equal(atlas.supplyGroups.find(g=>g.id==='charging').anchor,null,'Charging must not be drawn as a body component');
assert.ok(readFileSync(new URL('../dist/robot/robot-supply-map.js',import.meta.url),'utf8').includes('renderSupplyMap'));
assert.deepEqual(read('stock-scores.json'),{});
assert.equal(read('financials.json'),null);
const warnings=read('market-warnings.json'), heat=read('short-heat.json');
for(const feed of [warnings,heat]) if(feed) {
 const pending=feed.pendingIds||[];
 assert.deepEqual([...Object.keys(feed.stocks),...pending].sort(),[...ids].sort());
 for(const id of pending) {
  assert.ok(id===hwashin.stockId||autonomy.ids.includes(id),'Unexpected missing relay stock '+id);
  const stock=members.stocks.find(s=>s.id===id);
  assert.ok(stock?.awaitingRelay && groupedHome.includes('실시간 연동 대기') && groupedHome.includes(stock.name));
 }
}
console.log('Autonomy relay coverage', [warnings,heat].map(feed=>autonomy.ids.filter(id=>feed?.stocks?.[id]).length));
console.log('화신정공 126640 · 구조 · Atlas outlook · 경보/단기과열', [warnings,heat].map(feed=>feed?.stocks?.[hwashin.stockId]?'available':'pending'));
const alertPage=readFileSync(new URL('../dist/robot/market-alerts.html',import.meta.url),'utf8');
assert.ok(alertPage.includes('id="alerts-board"'));
assert.ok(alertPage.includes('data-alerts-view="risk"'));
assert.ok(readFileSync(new URL('../dist/robot/robot-events-page.js',import.meta.url),'utf8').includes('eventRatings'));
assert.ok(readFileSync(new URL('../dist/robot/events.html',import.meta.url),'utf8').includes('robot-scores.css'));
assert.ok(alertPage.includes('국내 로봇주 시장경보'));
const alertJs=readFileSync(new URL('../dist/robot/market-alerts.js',import.meta.url),'utf8');
for(const term of ['최초 해제 판단일','경보 해제','다음 경보','거래정지','is-above','해제 가능']) assert.ok(alertJs.includes(term));
const {marketWarningBoard}=await import('../public/lib/warning-board.js');
const board=marketWarningBoard(snapshot.stocks,warnings,snapshot.indices,heat);
assert.equal(board.total,ids.length);
assert.equal(new Set(board.overview.map(row=>row.stock.id)).size,board.overview.length);
console.log('Robot alert checks · active/watch/waiting',board.active.length,board.watch.length,board.waiting.length);
for (const row of board.active) {
 console.log('Alert',row.stock.name, row.first.level, row.releaseCheck?.date, row.releaseCheck?.price,
   row.escalation?.price,row.haltCheck?.price,row.upperLimit?.price);
 const review=row.first.releaseReview;
 if(review?.reviewDate && !review.complete) assert.ok(!row.releaseCheck?.price);
 if(row.releaseCheck?.price && review?.priceLimit) assert.ok(row.releaseCheck.price < review.priceLimit);
}
assert.ok(!readFileSync(new URL('../dist/robot/index.html',import.meta.url),'utf8').includes('security-alerts.js'));
const news=read('robot-news.json');assert.ok(news.items.length>=4);
const content=read('robot-content.json');
assert.ok(content.valueChains.humanoid.some(g=>g.title==='손·구조·정밀 가공 관찰'&&g.ids.includes(hwashin.stockId)));
assert.ok(content.componentLabels[hwashin.stockId].includes('후보'));
assert.equal(new Set(content.events.map(e=>e.id)).size,content.events.length);
assert.ok(content.events.every(e=>e.importance>=1&&e.importance<=3&&e.check&&e.impact&&e.sources.every(s=>/^https:\/\//.test(s.url))));
assert.ok(news.items.some(i=>i.curated));
const allowed=new Set(snapshot.stocks.map(s=>s.id));
for(const groups of [...Object.values(content.valueChains),content.autonomy])for(const g of groups)for(const id of g.ids)assert.ok(allowed.has(id),`Unknown classified stock ${id}`);
for(const page of ['index','autonomy','news','events','positions','manufacturers','market-composition']){
 const html=readFileSync(new URL('../dist/robot/'+page+'.html',import.meta.url),'utf8');
 assert.ok(html.includes('완성로봇사별')&&html.includes('자율주행'));
 assert.ok(!html.includes('양자보안'));
 assert.ok(html.includes('robot-news-alerts.js'));
 assert.ok(!html.includes('src="security-alerts.js'));
}
for(const file of ['robot-news-page.js','robot-events-page.js','robot-news-alerts.js','lib/robot-news.js','lib/robot-news-feed.js'])assert.ok(readFileSync(new URL('../dist/robot/'+file,import.meta.url),'utf8').length>100);
console.log(`robot-site verified: ${ids.length} domestic + ${globalIds.length} overseas, historical caps, isolated robot news, events and navigation`);
