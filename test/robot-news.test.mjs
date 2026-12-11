import test from 'node:test';
import assert from 'node:assert/strict';
import {collectRobotNews} from '../src/robot-news.mjs';
import {activeRobotNewsAlerts,robotPublishedAt,mergeRobotNews} from '../public/lib/robot-news.js';
import {createQuoteRelay} from '../src/public-relay.mjs';
const start=Date.parse('2026-12-09T12:00:00Z');
const entry=(title,date=new Date(start).toISOString(),link='https://example.com/'+encodeURIComponent(title))=>({title,date,link,source:'공식 발표'});
test('the 800-item limit retains curated stories within the normal age window',()=>{
 const curated={id:'curated',title:'로봇 주요 뉴스',date:'2026-12-03',url:'https://example.com/curated',curated:true};
 const wire=Array.from({length:810},(_,i)=>({id:String(i),title:'로봇 뉴스 '+i,date:'2026-12-09',url:'https://example.com/'+i}));
 const merged=mergeRobotNews([...wire,curated],start);
 assert.equal(merged.length,800);assert.equal(merged.filter(i=>i.curated).length,1);
 assert.equal(merged.at(-1).id,'curated');
 assert.equal(mergeRobotNews([curated],start+181*86400000).length,0);
});
test('first source scan establishes a baseline; new titles alert once even after URL changes or restarts',async()=>{
 let rows=[entry('로봇 첫 기사')];const fetchFeed=async()=>rows;
 const first=await collectRobotNews(null,{now:start,fetchFeed});assert.equal(first.items.length,1);assert.equal(first.alerts.length,0);
 rows=[...rows,entry('로봇 신제품 양산')];const second=await collectRobotNews(first,{now:start+60000,fetchFeed});
 assert.equal(second.items.length,2);assert.equal(second.alerts.length,1);assert.equal(second.alerts[0].title,'로봇 신제품 양산');
 rows=rows.map(x=>({...x,link:x.link+'?source=changed'}));
 const third=await collectRobotNews(JSON.parse(JSON.stringify(second)),{now:start+120000,fetchFeed});
 assert.equal(third.alerts.length,1);assert.equal(third.alerts[0].detectedAt,second.alerts[0].detectedAt);
});
test('old/future/day-only/non-robot stories do not become breaking alerts; failure retains real timestamps',async()=>{
 const first=await collectRobotNews(null,{now:start,fetchFeed:async()=>[entry('로봇 기준') ]});
 const rows=[entry('로봇 오래된 기사',new Date(start-7*3600000).toISOString()),entry('로봇 미래 기사',new Date(start+3600000).toISOString()),entry('보안 해킹'),{...entry('로봇 날짜만','2026-12-09'),dayOnly:true},entry('로봇 신제품')];
 const second=await collectRobotNews(first,{now:start+60000,fetchFeed:async()=>rows});
 assert.deepEqual(second.alerts.map(x=>x.title),['로봇 신제품']);assert.equal(second.items.some(i=>i.title==='보안 해킹'),false);
 const failed=await collectRobotNews(second,{now:start+2*60000,fetchFeed:async()=>{throw Error('offline');}});
 assert.equal(failed.updatedAt,second.updatedAt);assert.equal(failed.alerts[0].detectedAt,second.alerts[0].detectedAt);assert.ok(failed.feeds.every(f=>!f.ok));
 assert.equal(activeRobotNewsAlerts(failed.alerts,start+47*60000).length,0);
 assert.equal(robotPublishedAt({date:'2026-12-09'}),Date.parse('2026-12-09T00:00:00+09:00'));
 assert.equal(mergeRobotNews([{title:'로봇',date:'2026-12-09',url:'javascript:alert(1)'}],start).length,0);
});
test('a recovered source establishes its own baseline instead of sending an old backlog',async()=>{
 const first=await collectRobotNews(null,{now:start,fetchFeed:async f=>{if(f.region==='KR')throw Error('offline');return [entry('robot baseline')];}});
 const second=await collectRobotNews(first,{now:start+60000,fetchFeed:async f=>f.region==='KR'?[entry('로봇 첫 국내 수집')]:[entry('robot baseline')]});
 assert.equal(second.alerts.length,0);assert.equal(second.items.length,2);
});
test('robot news endpoint is independent from quotes and accepts GET only',()=>{
 const payload={items:[],alerts:[],checkedAt:new Date(start).toISOString()};
 const server=createQuoteRelay({getPayload:()=>{throw Error('quote state should not be accessed');},ids:[],getRobotNews:()=>payload});
 const request=server.listeners('request')[0];let status,body;
 const response={writeHead(s){status=s;return this;},end(b){body=b;}};
 request({url:'/live.json?robotNews=1',method:'GET'},response);assert.equal(status,200);assert.deepEqual(JSON.parse(body),payload);
 request({url:'/live.json?robotNews=1',method:'POST'},response);assert.equal(status,404);server.close();
});
