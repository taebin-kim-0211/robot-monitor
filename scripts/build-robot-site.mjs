// Independent robot universe, assembled after the original security site build.
// No original security quotes, scores, forecasts or history are copied into this dataset.
import { readFile, writeFile, mkdir, readdir, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { getJson, fetchRealtime, fetchDaily, fetchFinance, fetchIndexRealtime, mapLimit } from '../src/naver.mjs';
import { returnBases, financeMetrics, normalizeQuote } from '../public/lib/calc.js';
import { krxDate } from '../public/lib/sector-index.js';
import { historicalMarket,filterStockHistory,filterStockFinance } from '../src/robot-history.mjs';
import {robotTurnoverLoader} from '../src/robot-turnover.mjs';
import {fetchMainlandStock,tradingCurrencyFinance,financeIssue} from '../src/robot-global.mjs';
import { buildRobotNews } from './build-robot-news.mjs';
import { applyRobotQuoteMotion } from './lib/robot-quote-motion.mjs';
import {createSubsectorData,validateClassification} from '../public/lib/robot-subsector-index.js';
import {adaptRobotSubsectorTable} from './lib/robot-subsector-ui.mjs';
import { buildRobotWarningBoard } from './lib/robot-warning-board.mjs';
import { enrichRobotReleaseReviews } from './lib/robot-release-reviews.mjs';
import {validateSupplyCoverage} from './lib/robot-supply-coverage.mjs';

const root = new URL('../dist/',import.meta.url), out = new URL('robot/',root);
const members = JSON.parse(await readFile(new URL('../data/robot-members.json',import.meta.url),'utf8'));
const classification=JSON.parse(await readFile(new URL('../data/robot-subsectors.json',import.meta.url),'utf8'));
const classified=validateClassification(classification,members.stocks.map(s=>s.id));
const overseas = JSON.parse(await readFile(new URL('../data/robot-overseas.json',import.meta.url),'utf8'));
const ids = members.stocks.map(s=>s.id);
if (!ids.length || new Set(ids).size!==ids.length) throw new Error('Expected nonempty unique robot stocks.');
const indexedCount=classification.groups.reduce((n,g)=>n+g.ids.length,0);
const referenceCount=ids.length-indexedCount;
await mkdir(new URL('data/',out),{recursive:true});
const write = async(path,value)=>writeFile(new URL(path,out),typeof value==='string'?value:JSON.stringify(value));
const source = async path=>readFile(new URL(path,root),'utf8');
const now = new Date();
let date = krxDate(now.toISOString());
const compact = d=>d.toISOString().slice(0,10).replaceAll('-','');
const range = {start:'19900101',end:compact(new Date(now.getTime()+86400000))};
const raw = {};
for (let i=0;i<ids.length;i+=40) {
  const data = await getJson(`https://polling.finance.naver.com/api/realtime/domestic/stock/${ids.slice(i,i+40).join(',')}`);
  for (const row of data.datas || []) raw[row.itemCode]=row;
}
const norm = text=>String(text||'').replace(/\s/g,'').toLowerCase();
for (const stock of members.stocks) {
  const row = raw[stock.id];
  if (!row || ![stock.name,...stock.aliases||[]].some(name=>norm(name)===norm(row.stockName))) throw new Error(`Name/code mismatch: ${stock.id} ${stock.name} vs ${row?.stockName || 'missing'}`);
  if (!(normalizeQuote('KR',row)?.cap>0)) throw new Error(`Missing market cap: ${stock.id}`);
}
console.log(`Verified name/code and market cap for all ${ids.length} requested stocks.`);
const quotes = await fetchRealtime('KR',ids);
date = Object.values(quotes).map(q=>krxDate(q.at)).filter(Boolean).sort().at(-1) || date;
const turnoverLoader=robotTurnoverLoader();
const details = await mapLimit(members.stocks,4,async stock=>{
  const [history,finance,turnover] = await Promise.all([
    fetchDaily('KR',stock.id,range),
    fetchFinance('KR',stock.id).catch(()=>null),
    turnoverLoader.load(stock.id),
  ]);
  return {history:history.map(bar=>({...bar,...turnover.get(bar.date)})),finance};
});
const stocks = members.stocks.map((member,i)=>{
  const row=raw[member.id], detail=details[i].value;
  if (!detail?.history?.length) throw new Error(`Missing price history: ${member.name} (${member.id}) · ${details[i].error || 'empty series'}`);
  const exchange=String(row.stockExchangeType?.name||row.stockExchangeType?.code||'');
  const market=/KOSDAQ/i.test(exchange)?'KOSDAQ':/KOSPI/i.test(exchange)?'KOSPI':null;
  if (!market) throw new Error(`Unknown market: ${member.id} ${exchange}`);
  return {...member,kind:'KR',code:member.id,market,country:'KR',cur:'KRW',seg:'robot',desc:'국내 로봇주',
    url:`https://m.stock.naver.com/domestic/stock/${member.id}/total`,q:quotes[member.id],
    b:returnBases(detail.history,krxDate(quotes[member.id]?.at)||date),
    f:detail.finance?{...financeMetrics(detail.finance),unit:'억원'}:null};
});
const globalQuotes=await fetchRealtime('GL',overseas.filter(s=>!s.provider).map(s=>s.code));
const globalDetails=await mapLimit(overseas,2,async s=>{
  if(s.provider==='eastmoney-yahoo'){
    const detail=await fetchMainlandStock(s);
    globalQuotes[s.code]=detail.quote;
    return {...detail,history:filterStockHistory(s,detail.history)};
  }
  return {history:filterStockHistory(s,await fetchDaily('GL',s.code,range)),finance:await fetchFinance('GL',s.code).catch(()=>null)};
});
const fx={KRW:1};
for(let i=0;i<overseas.length;i++){
  const member=overseas[i],q=globalQuotes[member.code];
  if(q?.cap>0&&q?.capKrw>0)fx[member.cur]=globalDetails[i].value?.fx||q.capKrw*100/q.cap;
}
for(let i=0;i<overseas.length;i++) {
  const member=overseas[i],q=globalQuotes[member.code],detail=globalDetails[i].value;
  if(!(q?.p>0&&q.cap>0&&q.capKrw>0)||!detail?.history.length)throw new Error('Missing overseas quote/cap/history: '+member.id+' '+(globalDetails[i].error||''));
  const originalFinance=filterStockFinance(member,detail.finance);
  const finance=tradingCurrencyFinance(originalFinance,member.cur,fx);
  const financeNote=financeIssue(finance);
  const metrics=!financeNote?financeMetrics(finance):null;
  stocks.push({...member,q,b:returnBases(detail.history,q.at.slice(0,10)),f:metrics?{...metrics,unit:member.cur,reportingCurrency:finance.reportingCurrency}:null,financeNote});
}
const indexQuotes=await fetchIndexRealtime('KR',['KOSPI','KOSDAQ']);
indexQuotes.IXIC=(await fetchIndexRealtime('GL',['.IXIC']))['.IXIC'];
const benchmarks=await Promise.all([['KOSPI','코스피','KR'],['KOSDAQ','코스닥','KR'],['IXIC','나스닥','GL']].map(async([id,name,kind])=>({id,name,kind,history:await fetchDaily(kind,id==='IXIC'?'.IXIC':id,{...range,type:'index'})})));
const indices=Object.fromEntries(benchmarks.map(b=>[b.id,{name:b.name,kind:b.kind,q:indexQuotes[b.id],b:returnBases(b.history,b.kind==='GL'?indexQuotes[b.id].at.slice(0,10):date)}]));
for(const stock of stocks)stock.seg=stock.kind==='KR'?classified[stock.id].id:'overseas';
const segments=[...classification.groups.map(g=>({id:g.id,label:g.label,color:g.color,indexed:true})),...classification.referenceGroups.map(g=>({id:g.id,label:g.label,color:'#a3acba',indexed:false})),{id:'overseas',label:'해외 로봇주',color:'#a3acba',indexed:false}];
const snapshot={generatedAt:now.toISOString(),source:'네이버 금융 · Eastmoney · Yahoo Finance',universeAsOf:members.asOf,segments,countries:{KR:'한국',US:'미국',JP:'일본',CN:'중국'},fx,indices,stocks,
  coverage:{total:stocks.length,quote:stocks.filter(s=>s.q?.p>0).length,history:stocks.filter(s=>s.b).length},warnings:[]};
await write('data/snapshot.json',snapshot);
await write('data/members.json',members);
await write('data/meta.json',{builtAt:now.toISOString(),stockScores:'data/stock-scores.json',domesticMarket:'data/domestic-market.json',
  live:{url:'data/live.json',interval:75000,relayConfig:'https://taebin-kim-0211.github.io/robot-monitor/data/relay.json'}});
await write('data/live.json',{asOf:now.toISOString(),source:'로봇 종목 스냅샷',capEstimates:Object.fromEntries(stocks.map(s=>[s.id,s.q.capEstimated===true])),q:Object.fromEntries(stocks.map(s=>[s.id,[s.q.p,s.q.chg,s.q.cap,s.q.capKrw,s.q.tv,s.q.at,s.q.st]])),idx:indexQuotes});
await write('data/stock-scores.json',{});
await write('data/issue-banner.json',[]);
const robotAlerts = await getJson('https://54-116-244-40.sslip.io/live.json?robotAlerts=1',{attempts:1}).catch(()=>null);
const histories=Object.fromEntries(stocks.map((s,i)=>[s.id,s.kind==='KR'?details[i].value.history:globalDetails[i-members.stocks.length].value.history]));
const domesticStocks=stocks.filter(s=>s.kind==='KR');
const fullWarnings = await buildRobotWarningBoard({ stocks: domesticStocks, relay: robotAlerts?.marketWarnings,
  histories, benchmarks, indices: indexQuotes }).catch(error => {
    console.warn('Warning supplement unavailable, retaining the live feed:', error.message);
    return enrichRobotReleaseReviews(robotAlerts?.marketWarnings, domesticStocks);
  });
// A new stock can be in the full warning list before the quote relay reloads its roster.
// Keep pending IDs separate from reported rows so the warning UI shows "공시 미확인".
const onboarding=members.stocks.filter(s=>s.awaitingRelay);
const pendingRelay=new Set();
for (const [file,key] of [['market-warnings','marketWarnings'],['short-heat','shortHeat']]) {
  const data=key==='marketWarnings' ? fullWarnings : robotAlerts?.[key];
  const pendingIds=onboarding.filter(s=>!data?.stocks?.[s.id]).map(s=>s.id);
  for(const id of pendingIds) pendingRelay.add(id);
  await write(`data/${file}.json`,data?.stocks ? {...data,pendingIds,stocks:Object.fromEntries(ids.filter(id=>data.stocks[id]).map(id=>[id,data.stocks[id]]))}:null);
}
// Financial/monitor datasets require their own robot coverage, not the security subset.
for (const name of ['financials','positions','treasury-shares','short-balance']) await write(`data/${name}.json`,null);

const constituents=Object.fromEntries(domesticStocks.map(s=>[s.id,s.q.capKrw]));
const cap=Object.values(constituents).reduce((a,b)=>a+b,0);
for(const [kind,file,benchmark] of [['KR','domestic-market','KOSPI'],['GL','overseas-market','IXIC']]) {
  const subset=stocks.filter(s=>s.kind===kind);
  const dates=[...new Set([...benchmarks.find(b=>b.id===benchmark).history.map(p=>p.date),...subset.flatMap(s=>histories[s.id].map(p=>p.date))])].sort();
  const market=historicalMarket(subset,histories,dates);
  const lastDate=subset.map(s=>kind==='KR'?krxDate(s.q.at):s.q.at.slice(0,10)).sort().at(-1);
  if(subset.every(s=>(kind==='KR'?krxDate(s.q.at):s.q.at.slice(0,10))===lastDate)) {
    market.bars=market.bars.filter(p=>p.date<lastDate);
    market.bars.push({date:lastDate,cap:subset.reduce((sum,s)=>sum+s.q.capKrw,0),constituents:Object.fromEntries(subset.map(s=>[s.id,s.q.capKrw])),listed:subset.length,capCount:subset.length,live:true,time:now.toISOString(),turnover:subset.every(s=>Number.isFinite(s.q.tv))?subset.reduce((sum,s)=>sum+s.q.tv,0):null,turnoverCount:subset.filter(s=>s.q.tv!=null).length});
  }
  await write(`data/${file}.json`,market);
  console.log(`${file}: ${market.bars.length} days ${market.bars[0]?.date} ~ ${market.bars.at(-1)?.date}`);
}
const sectorStocks=Object.fromEntries(stocks.map(s=>[s.id,{cap:s.q.capKrw,p:s.q.p,history:histories[s.id]}]));
await write('data/sectors.json',{generatedAt:now.toISOString(),membershipAsOf:members.asOf,
  turnoverBackup:[...turnoverLoader.backupCodes],
  groups:[{id:'security',name:'국내 로봇주',reference:`사용자 지정 국내 ${ids.length}종목`,asOf:members.asOf,stocks:domesticStocks.map(s=>({code:s.id,name:s.name}))},
  {id:'overseas',name:'해외 로봇주',reference:overseas.map(s=>s.name).join('·')+', 현지 통화 수익률. 각 종목 상장 이후만 포함',asOf:members.asOf,stocks:stocks.filter(s=>s.kind==='GL').map(s=>({code:s.id,name:s.name}))}],stocks:sectorStocks,benchmarks});
await write('data/subsectors.json',createSubsectorData(classification,stocks,sectorStocks,benchmarks,now));
await write('data/robot-subsectors.json',classification);
const content=JSON.parse(await readFile(new URL('../data/robot-content.json',import.meta.url),'utf8'));
content.valueChains.subsectors=[...classification.groups,...classification.referenceGroups].map(g=>({title:g.label,ids:g.ids}));
await write('data/robot-content.json',content);
await cp(new URL('../data/robot-manufacturers.json',import.meta.url),new URL('data/robot-manufacturers.json',out));
await mkdir(new URL('assets/',out),{recursive:true});
const manufacturers=JSON.parse(await readFile(new URL('../data/robot-manufacturers.json',import.meta.url),'utf8'));
validateSupplyCoverage(manufacturers.manufacturers,stocks);
for(const maker of manufacturers.manufacturers)await cp(new URL('../public/'+maker.image,import.meta.url),new URL(maker.image,out));
await buildRobotNews(out);

// Reuse the same display components; retain the navigation labels for later review.
for (const entry of await readdir(root,{withFileTypes:true})) {
  if (entry.isFile() && /\.(js|css|html)$/.test(entry.name)) await cp(new URL(entry.name,root),new URL(entry.name,out));
}
await cp(new URL('lib/',root),new URL('lib/',out),{recursive:true});
await cp(new URL('../public/lib/quote-status.js',import.meta.url),new URL('lib/quote-status.js',out));
await cp(new URL('../public/lib/warning-board.js',import.meta.url),new URL('lib/warning-board.js',out));
await cp(new URL('../public/lib/robot-alert-feed.js',import.meta.url),new URL('lib/robot-alert-feed.js',out));
await cp(new URL('../public/lib/warning-release.js',import.meta.url),new URL('lib/warning-release.js',out));
await cp(new URL('../public/lib/market-warnings.js',import.meta.url),new URL('lib/market-warnings.js',out));
await cp(new URL('../public/lib/robot-currency.js',import.meta.url),new URL('lib/robot-currency.js',out));
let common=await source('common.js');
for(const name of ['fmtLocalMillion','fmtPrice']){
  const pattern=new RegExp('export function '+name+'\\([^]*?\\n\\}', 'm');
  if(!pattern.test(common))throw new Error('Review upstream currency formatter '+name);
  common=common.replace(pattern,'');
}
common='export {fmtLocalMillion,fmtPrice} from "./lib/robot-currency.js";\n'+common;
if (!common.includes('export async function loadJson(path)')) throw new Error('Review upstream JSON loader before adapting alerts.');
common='import { loadRobotAlertData } from "./lib/robot-alert-feed.js";\n'+common.replace('export async function loadJson(path)','async function loadStaticJson(path)')+
  '\nexport async function loadJson(path) { return loadRobotAlertData(path, loadStaticJson); }\n';
await write('common.js',common);
const rename = text=>text.replaceAll('사이버보안','로봇').replaceAll('보안주','로봇주');
const directHeat=/fetch\(`\$\{path\}\?minute=\$\{Math\.floor\(Date\.now\(\) \/ 60000\)\}`,[\s\S]*?\.then\(response => response\.ok \? response\.json\(\) : null\)/g;
let app=applyRobotQuoteMotion(rename(await source('app.js')));
if (!directHeat.test(app)) throw new Error('Review upstream short-heat fetch before adapting alerts.');
directHeat.lastIndex=0;
app=app.replace(directHeat,'loadJson("data/short-heat.json")');
app=app.replace('const label = compactMarketWarning(badge);',`const label = compactMarketWarning(badge).replace('주의 후보', '투경 예고').replace('예고후보', '예고 위험');`);
app=app.replaceAll('네이버 금융에서 열기','종목 정보에서 열기').replace('해외 실적은 최근 확정 분기와 TTM','해외 실적은 확정 분기·TTM · 미확인·반기·중복 원천값은 제외');
app=app.replace('stock.kind === "GL" && stock.market !== "TSE"','stock.kind === "GL" && stock.country === "US"');
app=app.replace('stock.q = { p, chg, cap, capKrw, tv, at, st, src,','stock.q = { p, chg, cap, capKrw, tv, at, st, src, capEstimated: live.capEstimates?.[stock.id] ?? stock.q?.capEstimated ?? false,');
app=app.replace('const money = (stock, d, key) =>', 'const moneyValue = (stock, d, key) =>');
app+='\nfunction money(stock,d,key){return moneyValue(stock,d,key)+(key===\"cap\"&&stock.q?.capEstimated?\" <small title=\\\"확인된 주식수와 현재가로 추정한 시총\\\">추정</small>\":\"\");}\n';
app=app.replace('stock.kind === "KR" ? filings.get(stock.id) : f','stock.kind === "KR" ? filings.get(stock.id) || f : f');
app=app.replace("'국내 TTM 공시 자료 없음'","'국내 실적: 네이버 최근 확정 분기 / TTM, 연간 컨센서스 별도 연결 예정'");
app=app.replace('    </article>`;', '      <p class="robot-kpi-note">${kind === "GL" ? "현지 통화 수익률 · 합산 시총은 원화 환산 · 종목별 상장 전 제외" : "현재 __ROBOT_COUNT__종목 · 기업 전체 시총 기준"}</p>\n    </article>`;');
app=app.replaceAll('__ROBOT_COUNT__',String(ids.length));
let home=rename(await source('index.html')).replace(/<script[^>]+src="security-alerts\.js[^>]*><\/script>/g,'');
({app,home}=adaptRobotSubsectorTable(app,home));
await write('app.js',app);
home=home.replace('<main>',`<main><p class="robot-scope">국내 ${ids.length}종목 · ${classification.groups.length}개 소섹터 ${indexedCount}종목 / 별도 관리 ${referenceCount}종목 · 해외 ${overseas.length}종목 · 기업 전체 시총 기준 · 국내 거래대금 KRX+NXT 통합</p>`);
if(pendingRelay.size){
  const byTime=new Map();
  for(const s of onboarding.filter(s=>pendingRelay.has(s.id))){
    const at=Date.parse(quotes[s.id]?.at);
    const stamp=Number.isFinite(at)
      ? new Date(at+9*3600000).toISOString().slice(0,16).replace('T',' ')+' KST'
      : '시각 미확인';
    if(!byTime.has(stamp))byTime.set(stamp,[]);
    byTime.get(stamp).push(s.name);
  }
  const details=[...byTime].map(([time,names])=>time+' · '+names.join(', ')).join(' / ');
  const note='<details class="robot-scope" id="relay-pending"><summary>실시간 연동 대기 '+pendingRelay.size+'종목 · 정기 갱신 시세 적용 · 단기과열 연동 대기</summary>'+
    details.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</details>';
  home=home.replace('<main>',()=>'<main>'+note);
}
await write('index.html',home);
let sectors=rename(await source('sectors.js')).replace('rank ? `${ranked.length}개 섹터 중','ranked.length > 1 && rank ? `${ranked.length}개 섹터 중');
sectors=sectors.replace("const all=data.benchmarks[0].history.map(p=>p.date);", "const lastCommon=data.benchmarks.map(b=>b.history.at(-1).date).sort()[0]; const all=[...new Set(data.benchmarks.flatMap(b=>b.history.map(p=>p.date)))].filter(d=>d<=lastCommon).sort();");
sectors=sectors.replace('b.history.filter(p=>p.date>=dates[0])','b.history.filter(p=>p.date>=dates[0]&&p.date<=dates.at(-1))');
sectors=sectors.replace("['security','semi','bio','robot']","['security','overseas']");
sectors=sectors.replace('시작일 미상장 종목은 제외.', '시작일 미상장 종목과 AGLT 합병 전 구간은 제외. 해외 수익률은 각 종목의 현지 통화 기준이며 국내·해외 비교는 양쪽 종가가 확보된 날짜까지 표시.');
await write('sectors.js',sectors);
let activity=rename(await readFile(new URL('../public/market-activity.js',import.meta.url),'utf8'));
activity=activity.replace('current?.date > data.bars.at(-1).date ? [...data.bars, current] : data.bars','current ? [...data.bars.filter(p=>p.date<current.date), current] : data.bars');
activity=activity.replace(/과거 시총은 현재 시총과 현재가로 역산한 주식수[\s\S]*?표시합니다\./,'과거 시총은 현재 주식수에 네이버 수정종가를 적용한 추정치로, 당시 증자·감자 등 주식수 변동을 재현하지 않습니다. 상장 전 구간은 제외합니다. 과거 거래대금은 다음 금융 일별 KRX+NXT 통합 실거래대금을 합산합니다. 통합값 미제공 시 KRX로 대체하지 않으며, NXT 출범 전(2025-03-04 이전)은 KRX를 전체 금액으로 사용합니다. 당일은 실시간 누적 잠정값입니다. 자료가 없는 종목은 합계에서 제외하고 집계 종목 수를 표시합니다. 시총 구성에서 전체 수집 기간과 해외 로봇주도 볼 수 있습니다.');
activity=activity.replaceAll('3년 시총 구성 보기','전체 시총 구성 보기');
activity=activity.replace('"일별 거래대금"','"일별 통합 거래대금"');
activity=activity.replace('const days = current ? [...data.bars.filter(p=>p.date<current.date), current] : data.bars;', 'const daily = current ? [...data.bars.filter(p=>p.date<current.date), current] : data.bars; const days = daily.map(p=>p.live||p.turnoverCount===p.listed?p:{...p,turnover:null});');
activity=activity.replace('`${point.turnoverCount}/${point.listed}종목 집계, 억원`','`부분합계 · ${point.turnoverCount}/${point.listed}종목, 억원`');
await write('market-activity.js',activity);
let composition=rename(await source('market-composition.js'));
composition=composition.replace('[1, 2, 3, 4, 6].find','[1, 2, 3, 4, 6, 12, 24, 36, 60, 120].find').replace('?? 6;','?? 120;');
composition=composition.replace('(Number(points[index].date.slice(5, 7)) - 1) % every','(Number(points[index].date.slice(0, 4)) * 12 + Number(points[index].date.slice(5, 7)) - 1) % every');
composition=composition.replace('const year = !order ||','const year = every >= 12 ? "" : !order ||').replace('label: monthly ?','label: monthly && every >= 12 ? date.slice(0, 4) : monthly ?');
composition=composition.replace('const trillions =', 'const shareNumber = value => value.toLocaleString("ko-KR", { maximumFractionDigits: value < 1 ? 2 : 1 });\nconst trillions =')
  .replace(/number\((tile\.weight|item\.weight|weight)\)/g,'shareNumber($1)');
composition=composition.replace('current?.constituents && current.date > last.date ? [...history.bars, current] : history.bars','current?.constituents ? [...history.bars.filter(p=>p.date<current.date), current] : history.bars');
composition=composition.replace('const start = shiftMarketMonths(end, -36);','const start = points[0].date;');
composition=composition.replace('const label = value % 12 === 0 ?', 'const label = value === 1200 ? "전체" : value % 12 === 0 ?').replace('value === zoomMonths.at(-1) ? label + " 전체" : label','label');
composition=composition.replace('stocks = snapshot.stocks;',`const market=new URLSearchParams(location.search).get('market')==='GL'?'GL':'KR';
    stocks = snapshot.stocks.filter(s=>s.kind===market).map(s=>({...s,code:s.id}));
    meta.domesticMarket=market==='GL'?'data/overseas-market.json':'data/domestic-market.json';
    document.querySelector('.composition-intro h1').textContent=(market==='GL'?'해외':'국내')+' 로봇주 시총 구성';
    document.querySelectorAll('[data-robot-market]').forEach(a=>a.setAttribute('aria-current',a.dataset.robotMarket===market?'page':'false'));`);
composition=composition.replaceAll('stocks.filter(stock => stock.kind === "KR").map','stocks.map');
composition=composition.replace('currentMarketActivity, marketMonthRanges','currentMarketActivity as originalMarketActivity, marketMonthRanges');
composition+='\nfunction currentMarketActivity(stocks){if(stocks[0]?.kind!=="GL")return originalMarketActivity(stocks); const date=stocks.map(s=>s.q?.at?.slice(0,10)).sort().at(-1);if(!date||stocks.some(s=>s.q?.at?.slice(0,10)!==date||!(s.q.capKrw>0)))return null;return {date,cap:stocks.reduce((n,s)=>n+s.q.capKrw,0),constituents:Object.fromEntries(stocks.map(s=>[s.id,s.q.capKrw])),listed:stocks.length,live:true,time:stocks[0].q.at};}\n';
await write('market-composition.js',composition);
let compositionHtml=rename(await source('market-composition.html'));
compositionHtml=compositionHtml.replace(/최근 3년간[^<]+/,'국내·해외 로봇주의 시총 추이와 기업별 비중을 조회합니다. 전체 버튼으로 수집 가능한 과거 구간을 볼 수 있습니다.');
compositionHtml=compositionHtml.replace('<p id="composition-status"','<div class="robot-region-links"><a data-robot-market="KR" href="market-composition.html">국내 로봇주</a><a data-robot-market="GL" href="market-composition.html?market=GL">해외 로봇주</a></div><p id="composition-status"');
compositionHtml=compositionHtml.replace('class="kosdaq-share"','class="kosdaq-share" hidden');
compositionHtml=compositionHtml.replace(/<p class="composition-source">[\s\S]*?<\/p>/,'<p class="composition-source">기업 전체 시총 기준. 과거 시총은 현재 주식수와 수정종가로 복원한 추정치이며 당시 증자·감자 등 주식수 변동은 미반영합니다. 해외 원화 시총은 현재 환율 고정. 미국·일본·중국·홍콩의 거래일과 마감 시간은 서로 다릅니다. 상장 전과 AGLT 합병 전 구간은 제외하며, 당시 상장된 현재 목록의 종목만 합산합니다. 따라서 종목 편입 효과가 포함되며 투자 수익률은 첫 화면의 수익률 비교를 이용하세요.</p>');
await write('market-composition.html',compositionHtml);
const header=home.match(/<header class="top">[\s\S]*?<\/header>/)[0].replace('aria-current="page"','').replace('불러오는 중','자료 구성 예정');
await write('subsectors.html',`<!doctype html><html lang="ko" data-default-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>소섹터 지수·거래대금 | 로봇 모니터</title><link rel="icon" href="data:,"><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="robot-subsectors.css"><script src="theme.js"></script></head><body class="app">${header.replace('<span id="status-text">자료 구성 예정</span>','')}<main class="robot-subsectors" id="robot-subsectors"><p>소섹터 자료를 불러오는 중입니다.</p></main><script type="module" src="robot-subsectors.js"></script></body></html>`);
await write('market-alerts.html',rename(await readFile(new URL('../public/market-alerts.html',import.meta.url),'utf8')));
await cp(new URL('../public/market-alerts.css',import.meta.url),new URL('market-alerts.css',out));
await write('market-alerts.js',rename(await readFile(new URL('../public/market-alerts.js',import.meta.url),'utf8')));
for (const [name,title] of [['autonomy','자율주행'],['news','로봇 뉴스'],['events','로봇 주요 이벤트'],['positions','로봇 밸류체인'],['manufacturers','완성로봇사별']]) {
  const briefing=['news','events'].includes(name),pageScript=briefing?`robot-${name}-page.js`:'robot-pages.js';
  await write(`${name}.html`,`<!doctype html><html lang="ko" data-default-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title} | 로봇 모니터</title><link rel="icon" href="data:,"><link rel="stylesheet" href="styles.css">${name==='events'?'<link rel="stylesheet" href="events.css">':''}<script src="theme.js"></script></head><body class="app ${name==='events'?'events-page':''}">${header.replace('<span id="status-text">자료 구성 예정</span>','')}<main class="robot-page" id="robot-page" data-page="${name}"><p>자료를 불러오는 중입니다.</p></main><script type="module" src="${pageScript}"></script></body></html>`);
}
await write('quantum.html','<!doctype html><html lang="ko"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=autonomy.html"><title>자율주행 | 로봇 모니터</title><a href="autonomy.html">자율주행으로 이동</a></html>');
for(const file of ['robot-pages.js','robot-pages.css','robot-manufacturers.js','robot-manufacturers.css','robot-supply-map.js','robot-actuator-detail.js','robot-news-page.js','robot-events-page.js','robot-briefing.css','robot-news-alerts.js','robot-news-alerts.css','lib/robot-news.js','lib/robot-news-feed.js','lib/robot-evidence.js','lib/quote-motion.js','robot-quote-motion.css'])await cp(new URL('../public/'+file,import.meta.url),new URL(file,out));
for(const file of ['robot-subsectors.js','robot-subsectors.css','robot-stock-groups.js','lib/robot-subsector-index.js','lib/robot-overview.js'])await cp(new URL('../public/'+file,import.meta.url),new URL(file,out));
let activityLib=await readFile(new URL('lib/market-activity.js',out),'utf8');
activityLib=activityLib.replace('"1Y": "1년"','"1Y": "1년", "3Y":"3년", "5Y":"5년", "ALL":"전체"').replace('"1Y": 12','"1Y": 12, "3Y":36, "5Y":60, "ALL":1200');
await write('lib/market-activity.js',activityLib);
await write('lib/market-composition.js',(await readFile(new URL('lib/market-composition.js',out),'utf8')).replace('[1, 3, 6, 12, 24, 36]','[1, 3, 6, 12, 24, 36, 60, 1200]'));
await write('lib/stock-scores.js',await readFile(new URL('../public/lib/robot-stock-scores.js',import.meta.url),'utf8'));
for(const file of ['lib/robot-score-client.js','lib/robot-score-login.js','lib/robot-event-ratings.js','robot-scores.css'])await cp(new URL('../public/'+file,import.meta.url),new URL(file,out));
await write('styles.css',await source('styles.css'));
// Refresh every JS import and HTML asset reference after the robot-specific changes.
const entries=async dir=>(await readdir(dir,{withFileTypes:true})).flatMap(e=>e.isDirectory()?[]:[new URL(e.name,dir)]);
const js=[...(await entries(out)),...(await entries(new URL('lib/',out)))].filter(p=>p.pathname.endsWith('.js'));
const hash=createHash('sha256');for(const file of [...js,...(await entries(out)).filter(p=>p.pathname.endsWith('.css'))]) hash.update(await readFile(file));
const revision=hash.digest('hex').slice(0,12);
const robotMark=await readFile(new URL('../public/robot-mark.svg',import.meta.url),'utf8');
for(const file of [...js,...(await entries(out)).filter(p=>/\.html$/.test(p.pathname))]) {
  let text=await readFile(file,'utf8');
  if(file.pathname.endsWith('.html')) {
    text=text.replace(/(<a\b[^>]*class="brand"[^>]*>\s*)<svg\b[\s\S]*?<\/svg>/,(_,brand)=>brand+robotMark);
    const current=file.pathname.split('/').at(-1);
    if(current==='manufacturers.html')text=text.replace('</head>','<link rel="stylesheet" href="robot-manufacturers.css"></head>');
    if(current==='events.html')text=text.replace('</head>','<link rel="stylesheet" href="robot-scores.css"></head>');
    if(current==='index.html')text=text.replace('</head>','<link rel="stylesheet" href="robot-quote-motion.css"><link rel="stylesheet" href="robot-scores.css"><link rel="stylesheet" href="robot-subsectors.css"></head>');
    const navigation=[['index','종목'],['subsectors','소섹터 지수'],['autonomy','자율주행'],['market-alerts','시장경보'],['news','뉴스'],
      ['market-composition','시총 구성'],['events','주요 이벤트'],['positions','밸류체인'],['manufacturers','완성로봇사별']];
    text=text.replace(/<nav aria-label="페이지">[\s\S]*?<\/nav>/,
      '<nav aria-label="페이지">'+navigation.map(([name,label])=>`<a href="${name}.html"${current===name+'.html'?' aria-current="page"':''}>${label}</a>`).join('')+'</nav>');
    text=text.replace(/<script[^>]+src="security-alerts\.js[^>]*><\/script>/g,'');
    text=text.replace('</head>','<link rel="stylesheet" href="robot-pages.css"><link rel="stylesheet" href="robot-briefing.css"><link rel="stylesheet" href="robot-news-alerts.css"></head>');
    text=text.replace('</body>','<script type="module" src="robot-news-alerts.js"></script></body>');
  }
  text=text.replace(/(\.\.?\/[^"'\s]+\.js)(?:\?[^"'\s]*)?/g,`$1?v=${revision}`)
    .replace(/((?:src|href)="[^"?]+\.(?:js|css))(?:\?[^" ]*)?"/g,`$1?v=${revision}"`);
  await writeFile(file,text);
}
await write('robots.txt','User-agent: *\nDisallow: /\n');
console.log(JSON.stringify({robotStocks:stocks.length,capEok:cap,history:details.filter(x=>x.value?.history?.length).length,financials:stocks.filter(s=>s.f?.rev!=null).length,revision}));
