// Independent robot universe, assembled after the original security site build.
// No original security quotes, scores, forecasts or history are copied into this dataset.
import { readFile, writeFile, mkdir, readdir, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { getJson, fetchRealtime, fetchDaily, fetchFinance, fetchIndexRealtime, mapLimit } from '../src/naver.mjs';
import { returnBases, financeMetrics, normalizeQuote } from '../public/lib/calc.js';
import { krxDate } from '../public/lib/sector-index.js';

const root = new URL('../dist/',import.meta.url), out = new URL('robot/',root);
const members = JSON.parse(await readFile(new URL('../data/robot-members.json',import.meta.url),'utf8'));
const ids = members.stocks.map(s=>s.id);
if (ids.length!==54 || new Set(ids).size!==ids.length) throw new Error('Expected exactly 54 unique requested stocks.');
await mkdir(new URL('data/',out),{recursive:true});
const write = async(path,value)=>writeFile(new URL(path,out),typeof value==='string'?value:JSON.stringify(value));
const source = async path=>readFile(new URL(path,root),'utf8');
const now = new Date();
let date = krxDate(now.toISOString());
const compact = d=>d.toISOString().slice(0,10).replaceAll('-','');
const range = {start:compact(new Date(now.getTime()-410*86400000)),end:compact(new Date(now.getTime()+86400000))};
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
console.log('Verified name/code and market cap for all 54 requested stocks.');
const quotes = await fetchRealtime('KR',ids);
date = Object.values(quotes).map(q=>krxDate(q.at)).filter(Boolean).sort().at(-1) || date;
const details = await mapLimit(members.stocks,4,async stock=>{
  const [history,finance] = await Promise.all([
    fetchDaily('KR',stock.id,range),
    fetchFinance('KR',stock.id).catch(()=>null),
  ]);
  return {history,finance};
});
const stocks = members.stocks.map((member,i)=>{
  const row=raw[member.id], detail=details[i].value;
  if (!detail?.history?.length) throw new Error(`Missing price history: ${member.name}`);
  const exchange=String(row.stockExchangeType?.name||row.stockExchangeType?.code||'');
  const market=/KOSDAQ/i.test(exchange)?'KOSDAQ':/KOSPI/i.test(exchange)?'KOSPI':null;
  if (!market) throw new Error(`Unknown market: ${member.id} ${exchange}`);
  return {...member,kind:'KR',code:member.id,market,country:'KR',cur:'KRW',seg:'robot',desc:'사용자 지정 로봇 관심종목',
    url:`https://m.stock.naver.com/domestic/stock/${member.id}/total`,q:quotes[member.id],
    b:returnBases(detail.history,krxDate(quotes[member.id]?.at)||date),
    f:detail.finance?{...financeMetrics(detail.finance),unit:'억원'}:null};
});
const indexQuotes=await fetchIndexRealtime('KR',['KOSPI','KOSDAQ']);
const benchmarks=await Promise.all(['KOSPI','KOSDAQ'].map(async id=>({id,name:id==='KOSPI'?'코스피':'코스닥',kind:'KR',history:await fetchDaily('KR',id,{...range,type:'index'})})));
const indices=Object.fromEntries(benchmarks.map(b=>[b.id,{name:b.name,kind:'KR',q:indexQuotes[b.id],b:returnBases(b.history,date)}]));
const snapshot={generatedAt:now.toISOString(),source:'네이버 금융',universeAsOf:members.asOf,segments:[{id:'robot',label:'선정 종목'}],countries:[],fx:{KRW:1},indices,stocks,
  coverage:{total:stocks.length,quote:stocks.filter(s=>s.q?.p>0).length,history:stocks.filter(s=>s.b).length},warnings:[]};
await write('data/snapshot.json',snapshot);
await write('data/members.json',members);
await write('data/meta.json',{builtAt:now.toISOString(),stockScores:'data/stock-scores.json',domesticMarket:'data/domestic-market.json',
  live:{url:'data/live.json',interval:75000,relayConfig:'https://taebin-kim-0211.github.io/cybersecurity-monitor/data/relay.json'}});
await write('data/live.json',{asOf:now.toISOString(),source:'로봇 종목 스냅샷',q:Object.fromEntries(stocks.map(s=>[s.id,[s.q.p,s.q.chg,s.q.cap,s.q.capKrw,s.q.tv,s.q.at,s.q.st]])),idx:indexQuotes});
await write('data/stock-scores.json',{});
await write('data/issue-banner.json',[]);
const robotAlerts = await getJson('https://54-116-244-40.sslip.io/live.json?robotAlerts=1',{attempts:1}).catch(()=>null);
for (const [file,key] of [['market-warnings','marketWarnings'],['short-heat','shortHeat']]) {
  const data=robotAlerts?.[key];
  await write(`data/${file}.json`,data?.stocks ? {...data,stocks:Object.fromEntries(ids.filter(id=>data.stocks[id]).map(id=>[id,data.stocks[id]]))}:null);
}
// Financial/monitor datasets require their own robot coverage, not the security subset.
for (const name of ['financials','positions','treasury-shares','short-balance']) await write(`data/${name}.json`,null);
const constituents=Object.fromEntries(stocks.map(s=>[s.id,s.q.capKrw]));
const cap=Object.values(constituents).reduce((a,b)=>a+b,0);
await write('data/domestic-market.json',{members:ids,bars:[{date,cap,constituents,listed:stocks.length,capCount:stocks.length,live:true,time:now.toISOString(),turnover:stocks.reduce((sum,s)=>sum+(s.q.tv||0),0),turnoverCount:stocks.filter(s=>s.q.tv!=null).length}],
  source:'현재 시세. 목록 변경 전의 보안주 이력은 사용하지 않음.'});
const sectorStocks=Object.fromEntries(stocks.map((s,i)=>[s.id,{cap:s.q.cap,p:s.q.p,history:details[i].value.history}]));
await write('data/sectors.json',{generatedAt:now.toISOString(),membershipAsOf:members.asOf,
  groups:[{id:'security',name:'로봇 관심종목',reference:'사용자 지정 54종목',asOf:members.asOf,stocks:stocks.map(s=>({code:s.id,name:s.name}))}],stocks:sectorStocks,benchmarks});

// Reuse the same display components; retain the navigation labels for later review.
for (const entry of await readdir(root,{withFileTypes:true})) {
  if (entry.isFile() && /\.(js|css|html)$/.test(entry.name)) await cp(new URL(entry.name,root),new URL(entry.name,out));
}
await cp(new URL('lib/',root),new URL('lib/',out),{recursive:true});
await cp(new URL('../public/lib/robot-alert-feed.js',import.meta.url),new URL('lib/robot-alert-feed.js',out));
let common=await source('common.js');
if (!common.includes('export async function loadJson(path)')) throw new Error('Review upstream JSON loader before adapting alerts.');
common='import { loadRobotAlertData } from "./lib/robot-alert-feed.js";\n'+common.replace('export async function loadJson(path)','async function loadStaticJson(path)')+
  '\nexport async function loadJson(path) { return loadRobotAlertData(path, loadStaticJson); }\n';
await write('common.js',common);
const rename = text=>text.replaceAll('사이버보안','로봇').replaceAll('보안주','로봇 관심종목');
const directHeat=/fetch\(`\$\{path\}\?minute=\$\{Math\.floor\(Date\.now\(\) \/ 60000\)\}`,[\s\S]*?\.then\(response => response\.ok \? response\.json\(\) : null\)/g;
let app=rename(await source('app.js'));
if (!directHeat.test(app)) throw new Error('Review upstream short-heat fetch before adapting alerts.');
directHeat.lastIndex=0;
app=app.replace(directHeat,'loadJson("data/short-heat.json")');
app=app.replace('stock.kind === "KR" ? filings.get(stock.id) : f','stock.kind === "KR" ? filings.get(stock.id) || f : f');
app=app.replace("'국내 TTM 공시 자료 없음'","'국내 실적: 네이버 최근 확정 분기 / TTM, 연간 컨센서스 별도 연결 예정'");
app=app.replace(/\{ kind: "GL", title: "해외 로봇 관심종목", index: snapshot.indices.IXIC \},/,'');
await write('app.js',app);
let home=rename(await source('index.html')).replace(/<script[^>]+src="security-alerts\.js[^>]*><\/script>/g,'');
home=home.replace('<main>','<main><p class="robot-scope">사용자 지정 국내 54종목 · 전체 기업 시총 기준 · 해외 목록과 세부 분류는 추후 구성</p>');
await write('index.html',home);
await write('sectors.js',rename(await source('sectors.js')).replace('rank ? `${ranked.length}개 섹터 중','ranked.length > 1 && rank ? `${ranked.length}개 섹터 중'));
let activity=rename(await source('market-activity.js'));
activity=activity.replace('current?.date > data.bars.at(-1).date ? [...data.bars, current] : data.bars','current ? [...data.bars.filter(p=>p.date<current.date), current] : data.bars');
activity=activity.replace(/과거 시총은 현재 시총과 현재가로 역산한 주식수[\s\S]*?표시합니다\./,'현재 목록의 시총과 거래대금을 표시합니다. 목록 변경 전 보안주 이력은 포함하지 않으며, 로봇 종목의 과거 시총 이력은 별도 수집 예정입니다.');
activity=activity.replaceAll('3년 시총 구성 보기','현재 시총 구성 보기');
await write('market-activity.js',activity);
let composition=rename(await source('market-composition.js'));
composition=composition.replaceAll('1년 최저','조회 구간 최저').replaceAll('1년 최고','조회 구간 최고');
composition=composition.replace('const trillions =', 'const shareNumber = value => value.toLocaleString("ko-KR", { maximumFractionDigits: value < 1 ? 2 : 1 });\nconst trillions =')
  .replace(/number\((tile\.weight|item\.weight|weight)\)/g,'shareNumber($1)');
composition=composition.replace('current?.constituents && current.date > last.date ? [...history.bars, current] : history.bars','current?.constituents ? [...history.bars.filter(p=>p.date<current.date), current] : history.bars');
await write('market-composition.js',composition);
let compositionHtml=rename(await source('market-composition.html'));
compositionHtml=compositionHtml.replace(/최근 3년간[^<]+/,'사용자 지정 54개 기업의 전체 시가총액과 비중입니다. 로봇 사업부만의 가치가 아닙니다. 과거 시총 이력은 별도 수집 예정입니다.');
compositionHtml=compositionHtml.replace('class="kosdaq-share"','class="kosdaq-share" hidden').replaceAll('1년 최고','조회 구간 최고').replaceAll('1년 최저','조회 구간 최저').replaceAll('1년 추이','조회 구간 추이');
compositionHtml=compositionHtml.replace(/<p class="composition-source">[\s\S]*?<\/p>/,'<p class="composition-source">현재 목록의 54종목만 합산합니다. 전체 기업 시총 기준이며, 로봇 사업부 가치나 지분을 따로 추정하지 않습니다. 원본 보안주의 과거 시총 이력은 사용하지 않습니다.</p>');
await write('market-composition.html',compositionHtml);
const header=home.match(/<header class="top">[\s\S]*?<\/header>/)[0].replace('aria-current="page"','').replace('불러오는 중','자료 구성 예정');
await write('market-alerts.html',rename(await source('market-alerts.html')));
await write('market-alerts.js',rename(await source('market-alerts.js')).replace(directHeat,'loadJson("data/short-heat.json")'));
for (const name of ['quantum','news','events','positions','incidents']) {
  await write(`${name}.html`,`<!doctype html><html lang="ko" data-default-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>로봇 모니터</title><link rel="stylesheet" href="styles.css"><script src="theme.js"></script></head><body class="app">${header}<main><p class="empty">현재는 종목과 시총 구성을 먼저 반영했습니다. 이 메뉴의 로봇 자료는 다음 단계에서 구성합니다.</p><a href="index.html">로봇 종목으로 돌아가기</a></main></body></html>`);
}
let score=await readFile(new URL('lib/stock-scores.js',out),'utf8');
await write('lib/stock-scores.js',score.replace('csm.stock-score.','robot.stock-score.'));
await write('styles.css',(await source('styles.css'))+'\n.robot-scope{margin:12px 0;color:var(--muted);font-size:12px}.kpis{grid-template-columns:minmax(0,1fr)}\n');
// Refresh every JS import and HTML asset reference after the robot-specific changes.
const entries=async dir=>(await readdir(dir,{withFileTypes:true})).flatMap(e=>e.isDirectory()?[]:[new URL(e.name,dir)]);
const js=[...(await entries(out)),...(await entries(new URL('lib/',out)))].filter(p=>p.pathname.endsWith('.js'));
const hash=createHash('sha256');for(const file of js) hash.update(await readFile(file));
const revision=hash.digest('hex').slice(0,12);
for(const file of [...js,...(await entries(out)).filter(p=>/\.html$/.test(p.pathname))]) {
  let text=await readFile(file,'utf8');
  if(file.pathname.endsWith('.html')) {
    const current=file.pathname.split('/').at(-1);
    const navigation=[['index','종목'],['quantum','양자보안'],['market-alerts','시장경보'],['news','뉴스'],
      ['market-composition','시총 구성'],['events','주요 이벤트'],['positions','밸류체인']];
    text=text.replace(/<nav aria-label="페이지">[\s\S]*?<\/nav>/,
      '<nav aria-label="페이지">'+navigation.map(([name,label])=>`<a href="${name}.html"${current===name+'.html'?' aria-current="page"':''}>${label}</a>`).join('')+'</nav>');
  }
  text=text.replace(/(\.\.?\/[^"'\s]+\.js)(?:\?[^"'\s]*)?/g,`$1?v=${revision}`)
    .replace(/((?:src|href)="[^"?]+\.(?:js|css))(?:\?[^" ]*)?"/g,`$1?v=${revision}"`);
  await writeFile(file,text);
}
await write('robots.txt','User-agent: *\nDisallow: /\n');
console.log(JSON.stringify({robotStocks:stocks.length,capEok:cap,history:details.filter(x=>x.value?.history?.length).length,financials:stocks.filter(s=>s.f?.rev!=null).length,revision}));
