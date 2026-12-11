import test from 'node:test';
import assert from 'node:assert/strict';
import { KiwoomLive, normalizeTick, tradeTime } from '../src/kiwoom-live.mjs';
import { publicQuotes } from '../src/public-relay.mjs';
import { quoteRegistration } from '../src/kiwoom-client.mjs';
import { loadTrackedUniverse } from '../src/universe.mjs';

test('the full tracked universe, including alphanumeric KRX code 0015S0, can subscribe',()=>{
  const live=new KiwoomLive({client:{},universe:loadTrackedUniverse()});
  const packet=quoteRegistration(live.selection);
  assert.ok(packet.data[0].item.includes('0015S0'));
  assert.ok(packet.data.flatMap(x=>x.item).length<=200);
});

test('exchange times retain KST and New York DST; stale/future/missing time is rejected',()=>{
  const make=(date,time,receivedAt)=>({type:'FE',receivedAt,values:{22:date,20:time,10:'150',290:'2'}});
  assert.equal(tradeTime(make('20261209','093000','2026-12-09T14:30:01Z')),'2026-12-09T14:30:00.000Z');
  assert.equal(tradeTime(make('20260709','093000','2026-07-09T13:30:01Z')),'2026-07-09T13:30:00.000Z');
  assert.equal(tradeTime(make('20261209','093000','2026-12-09T15:00:01Z')),null);
  assert.equal(tradeTime(make('20261209','093000','2026-12-09T14:29:01Z')),null);
  assert.equal(tradeTime(make('20261209','','2026-12-09T14:30:01Z')),null);
  const kr={type:'0B',receivedAt:'2026-12-09T01:00:01Z',values:{20:'100000',10:'-10000',12:'-1.3',311:'1234',14:'500',9081:'KRX'}};
  assert.deepEqual(normalizeTick(kr),{p:10000,chg:-1.3,at:'2026-12-09T01:00:00.000Z',cap:1234,tv:5});
  assert.equal(normalizeTick({...kr,values:{...kr.values,9081:'NXT'}}),null);
});

test('US premarket stays separate from regular close; public response excludes credentials',()=>{
  const now=Date.now();
  const live=new KiwoomLive({client:{},universe:{stocks:[{id:'AAPL',code:'AAPL.O',kind:'GL',market:'NASDAQ'}]}});
  live.feed={status:'connected',lastAt:new Date(now).toISOString(),count:1};
  live.base.AAPL={p:100,chg:1,cap:1000,capKrw:14000000,tv:20,at:new Date(now-3600000).toISOString(),st:'CLOSE'};
  live.usTicks.AAPL={p:105,chg:5,at:new Date(now-1000).toISOString(),session:'pre'};
  live.naver.at=new Date(now).toISOString();
  const payload=live.snapshot();
  payload.credentials='SHOULD_NEVER_LEAK';
  assert.equal(payload.q.AAPL[0],100);
  assert.equal(payload.usExt.AAPL.p,105);
  assert.equal(payload.feed.stocks,1);
  assert.doesNotMatch(JSON.stringify(publicQuotes(payload,['AAPL'])),/SHOULD_NEVER_LEAK/);
  live.usTicks.AAPL={...live.usTicks.AAPL,session:'regular'};
  const regular=live.snapshot();
  assert.equal(regular.q.AAPL[0],105);
  assert.equal(regular.q.AAPL[2],1050);
  assert.equal(regular.q.AAPL[3],14700000);
  assert.equal(regular.usExt.AAPL,undefined);
});

test('KRX price ticks never replace integrated turnover, including missing and zero totals',()=>{
  const now=Date.parse('2026-12-11T01:00:02Z');
  const live=new KiwoomLive({client:{},universe:{stocks:[{id:'058610',code:'058610',kind:'KR'}]}});
  live.feed={status:'connected',lastAt:new Date(now).toISOString(),count:1};
  live.ticks['058610']={p:110000,chg:2,tv:50,cap:20000,at:'2026-12-11T01:00:01Z'};
  for(const total of [125,null,0]){
    live.base['058610']={p:109000,chg:1,cap:19000,capKrw:19000,tv:total,at:'2026-12-11T01:00:00Z',st:'OPEN'};
    const quote=live.domesticQuote('058610',now);
    assert.equal(quote.src,'kiwoom');assert.equal(quote.p,110000);assert.equal(quote.chg,2);
    assert.equal(quote.tv,total);
  }
  live.feed.status='disconnected';
  assert.equal(live.domesticQuote('058610',now).tv,0);
});

test('disconnect schedules reconnect, and shutdown closes stream and clears timers',async()=>{
  let callbacks,closed=0;
  const client={expiresAt:new Date(Date.now()+86400000).toISOString(),connectQuotes:async(s,c)=>{callbacks=c;return{close:()=>closed++}}};
  const live=new KiwoomLive({client,universe:{stocks:[]}});
  await live.connectFeed();
  assert.equal(live.feed.status,'connected');
  callbacks.onState({state:'disconnected'});
  assert.equal(live.feed.status,'disconnected');
  assert.ok(live.retryTimer);
  assert.equal(closed,1);
  live.stop();
  assert.equal(live.controller.signal.aborted,true);
  assert.equal(live.retryTimer._destroyed,true);
  assert.equal(live.watchdog._destroyed,true);
});
