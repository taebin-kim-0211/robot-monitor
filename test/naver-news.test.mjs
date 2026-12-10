import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,chmod,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {NaverNewsClient,NaverNewsBudget,loadNaverNewsCredentials,parseNaverNews,kstDay,naverNewsFeeds,NAVER_NEWS_ENDPOINT} from '../src/naver-news.mjs';
import {collectRobotNews} from '../src/robot-news.mjs';
import {mergeRobotNews} from '../public/lib/robot-news.js';

const credentials={clientId:'test-client-id',clientSecret:'test-client-secret'};
const now=Date.parse('2026-12-10T10:00:00Z');
const row=(overrides={})=>({title:'<b>로봇</b>손 &quot;양산&quot; 추진',originallink:'https://www.hankyung.com/article/123',link:'https://n.news.naver.com/article/001/123',pubDate:'Thu, 10 Dec 2026 19:00:00 +0900',...overrides});
async function temporary(t){const dir=await mkdtemp(join(tmpdir(),'naver-news-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
const success=()=>({ok:true,json:async()=>({items:[row()]})});

test('API HUB parser strips search markup, keeps original links and labels Naver timestamps',()=>{
  const parsed=parseNaverNews({items:[row(),row({originallink:'javascript:bad',link:'https://newsis.com/view/2'}),row({pubDate:'bad'}),row({originallink:'file:///private',link:'javascript:bad'}),row({title:'&#99999999;'})]});
  assert.equal(parsed.length,2);assert.equal(parsed[0].title,'로봇손 "양산" 추진');
  assert.equal(parsed[0].link,'https://www.hankyung.com/article/123');assert.equal(parsed[0].source,'한국경제');
  assert.equal(parsed[0].date,'2026-12-10T10:00:00.000Z');assert.equal(parsed[0].dateKind,'naver-provided');
  assert.equal(parsed[1].source,'뉴시스');assert.throws(()=>parseNaverNews({error:'denied'}),/response/);
});
test('private credentials are optional, validated, and never echoed in failures',async t=>{
  const directory=await temporary(t),path=join(directory,'credentials.json');assert.equal(await loadNaverNewsCredentials(path),null);
  await writeFile(path,JSON.stringify(credentials),{mode:0o600});assert.deepEqual(await loadNaverNewsCredentials(path),credentials);
  await writeFile(path,'{"clientId":"private-value","clientSecret":"bad value"}');
  await assert.rejects(loadNaverNewsCredentials(path),error=>error.code==='credentials'&&!error.message.includes('private-value'));
  if(process.platform!=='win32'){
    await writeFile(path,JSON.stringify(credentials));await chmod(path,0o644);await assert.rejects(loadNaverNewsCredentials(path),/credentials/);
    const alias=join(directory,'alias.json');await symlink(path,alias);await assert.rejects(loadNaverNewsCredentials(alias),/credentials/);
  }
});
test('budget counts concurrent requests durably, survives restarts and resets only at KST midnight',async t=>{
  const directory=await temporary(t),path=join(directory,'usage.json');let clock=Date.parse('2026-12-10T14:59:59Z');
  const budget=new NaverNewsBudget({path,now:()=>clock,limit:2});
  const results=await Promise.allSettled([budget.reserve(),budget.reserve(),budget.reserve()]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,2);assert.equal(JSON.parse(await readFile(path)).calls,2);
  await assert.rejects(new NaverNewsBudget({path,now:()=>clock,limit:2}).reserve(),/daily-limit/);
  clock+=1000;assert.equal(kstDay(clock),'2026-12-11');assert.equal(await budget.reserve(),1);
  clock-=86400000;await assert.rejects(budget.reserve(),/budget-clock/);
});
test('corrupt quota state fails closed without making a request',async t=>{
  const directory=await temporary(t);await writeFile(join(directory,'naver-news-usage.json'),'invalid');let calls=0;
  const client=new NaverNewsClient({directory,fetchImpl:async()=>{calls++;return success();}});
  await assert.rejects(client.fetch('로봇',credentials),/budget-state/);assert.equal(calls,0);
});
test('API HUB endpoint and headers are correct, retries consume quota, credentials never enter URL or state',async t=>{
  const directory=await temporary(t);const calls=[];
  const client=new NaverNewsClient({directory,now:()=>now,sleep:async()=>{},fetchImpl:async(url,options)=>{
    calls.push({url,options});return calls.length===1?{ok:false,status:503}:success();
  }});
  assert.equal((await client.fetch('휴머노이드',credentials)).length,1);assert.equal(calls.length,2);
  assert.equal(calls[0].url.origin+calls[0].url.pathname,NAVER_NEWS_ENDPOINT);
  assert.equal(calls[0].url.searchParams.get('sort'),'date');assert.equal(calls[0].url.searchParams.get('display'),'100');
  assert.deepEqual(calls[0].options.headers,{'X-NCP-APIGW-API-KEY-ID':credentials.clientId,'X-NCP-APIGW-API-KEY':credentials.clientSecret});
  assert.equal(calls[0].options.redirect,'error');assert.ok(!calls[0].url.href.includes(credentials.clientSecret));
  const state=await readFile(join(directory,'naver-news-usage.json'),'utf8');assert.equal(JSON.parse(state).calls,2);assert.ok(!state.includes(credentials.clientSecret));
});
test('remote 429 pauses all queries until KST midnight, including after a restart',async t=>{
  const directory=await temporary(t);let clock=now,calls=0;
  const fetchImpl=async()=>{calls++;return {ok:false,status:429};};
  const client=new NaverNewsClient({directory,now:()=>clock,fetchImpl});
  await Promise.allSettled(naverNewsFeeds.map(feed=>client.fetch(feed.query,credentials)));assert.equal(calls,1);
  const restarted=new NaverNewsClient({directory,now:()=>clock,fetchImpl});await assert.rejects(restarted.fetch('로봇',credentials),/paused/);assert.equal(calls,1);
  clock=Date.parse('2026-12-10T15:00:00Z');await assert.rejects(restarted.fetch('로봇',credentials),/remote-limit/);assert.equal(calls,2);
});
test('auth failures back off and arbitrary network errors cannot leak credentials',async t=>{
  const directory=await temporary(t);let clock=now,calls=0;
  const client=new NaverNewsClient({directory,now:()=>clock,fetchImpl:async()=>{calls++;return {ok:false,status:401};}});
  await assert.rejects(client.fetch('로봇',credentials),/authentication/);await assert.rejects(client.fetch('휴머노이드',credentials),/paused/);assert.equal(calls,1);
  clock+=16*60000;client.fetchImpl=async()=>{throw Error(credentials.clientSecret);};
  await assert.rejects(client.fetch('로봇',credentials),error=>error.code==='network'&&!error.message.includes(credentials.clientSecret));
});
test('Naver first scan baselines backlog, cross-feed duplicates alert once, RSS survives Naver failure',async()=>{
  let rows=[];const fetchFeed=async feed=>feed.provider==='naver'?rows:[];
  const previous=await collectRobotNews(null,{now,fetchFeed});
  rows=parseNaverNews({items:[row()]});
  const baseline=await collectRobotNews(previous,{now,additionalFeeds:naverNewsFeeds,fetchFeed});
  assert.equal(baseline.feeds.length,6);assert.equal(baseline.items.length,1);assert.equal(baseline.alerts.length,0);
  const newRow=parseNaverNews({items:[row({title:'로봇 신제품 공개',originallink:'https://newsis.com/robot/2'})]})[0];
  rows.push(newRow);
  const next=await collectRobotNews(baseline,{now:now+60000,additionalFeeds:naverNewsFeeds,fetchFeed:async feed=>feed.provider==='naver'?rows:[{...newRow,link:'https://news.google.com/rss/article/2'}]});
  assert.equal(next.items.length,2);assert.equal(next.alerts.length,1);assert.equal(next.alerts[0].url,newRow.link);
  const after=await collectRobotNews(JSON.parse(JSON.stringify(next)),{now:now+120000,additionalFeeds:naverNewsFeeds,fetchFeed:async feed=>{
    if(feed.provider==='naver')throw Error('offline');return [{...newRow,title:'로봇 신제품 공개 수정',link:newRow.link+'?utm_source=naver'}];
  }});
  assert.equal(after.items.length,2);assert.equal(after.alerts.length,1);assert.equal(after.alerts[0].detectedAt,next.alerts[0].detectedAt);
  assert.equal(after.feeds.filter(f=>f.ok).length,3);assert.equal(after.feeds[0].lastSuccessAt,next.feeds[0].lastSuccessAt);
});
test('canonical URL dedup strips tracking but preserves different article identifiers',()=>{
  const item={title:'로봇 기사',date:new Date(now).toISOString(),url:'http://www.example.com/story?id=1&utm_source=naver'};
  const items=mergeRobotNews([item,{...item,title:'로봇 기사 수정',url:'https://example.com/story?id=1'},{...item,title:'로봇 다른 기사',url:'https://example.com/story?id=2'}],now);
  assert.equal(items.length,2);
});
