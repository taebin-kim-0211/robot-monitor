import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { applyRobotQuoteMotion } from '../scripts/lib/robot-quote-motion.mjs';
import { visibleQuote, quoteDirection } from '../public/lib/quote-motion.js';
import { selectNxtPremarket } from '../public/lib/quote-status.js';
import { acceptUsQuote, latestUsExtended } from '../public/lib/us-session.js';

const source = applyRobotQuoteMotion(await readFile(new URL('../public/app.js',import.meta.url),'utf8'));
const liveFunction = source.slice(source.indexOf('function applyLive('),source.indexOf('\nfunction refreshStatus('));
const now = Date.parse('2026-12-09T23:10:00Z'); // Thursday, 08:10 KST
const oldAt = '2026-12-09T06:30:00Z', newAt = '2026-12-09T23:10:00Z';
const regular = (p=100,chg=0,at=newAt,st='OPEN') => [p,chg,1e8,1e8,1000,at,st];
function harness(stock, {pre=null,premarket=false}={}) {
  const state={livePayload:pre?{nxtPre:pre}:null,liveRev:null,liveSource:null};
  const flash=new Map(), changeFlash=new Map(), renders=[];
  const context={state,snapshot:{stocks:[structuredClone(stock)],indices:{}},flash,changeFlash,
    visibleQuote,quoteDirection,acceptUsQuote,
    selectNxtPremarket:(q,ids)=>selectNxtPremarket(q,ids,now),
    latestUsExtended:(q,candidates)=>latestUsExtended(q,candidates,now),
    currentPremarket:()=>premarket?state.livePayload?.nxtPre:null,
    renderAll:()=>renders.push({price:flash.get(stock.id),change:changeFlash.get(stock.id)}),
    renderStatus:()=>{},refreshOpenWarning:()=>{}};
  return {context,renders,update:vm.runInNewContext(liveFunction+'\napplyLive',context)};
}
const kr={id:'005380',kind:'KR',q:{p:100,chg:0,at:oldAt,st:'CLOSE'}};

test('KR day-change moves up, down, and stays quiet on an unchanged value',()=>{
  const h=harness(kr);
  h.update({q:{[kr.id]:regular(101,1)}});
  h.update({q:{[kr.id]:regular(100.5,.5)}});
  h.update({q:{[kr.id]:regular(100.5,.5)}});
  assert.deepEqual(h.renders,[{price:'up',change:'up'},{price:'down',change:'down'},{price:undefined,change:undefined}]);
  assert.equal(h.context.flash.size,0); assert.equal(h.context.changeFlash.size,0);
});
test('NXT compares to the prior displayed premarket quote, not the regular close',()=>{
  const pre={[kr.id]:{p:110,chg:10,at:'2026-12-09T23:09:00Z'}};
  const h=harness(kr,{pre,premarket:true});
  h.update({q:{[kr.id]:regular(100,0,oldAt,'CLOSE')},nxtPre:{[kr.id]:{p:108,chg:8,at:newAt}}});
  assert.deepEqual(h.renders,[{price:'down',change:'down'}]);
});
test('NXT-only changes are animated even if regular-session revision is unchanged',()=>{
  const h=harness(kr,{premarket:true});h.context.state.liveRev='same';
  h.update({rev:'same',q:{[kr.id]:regular(100,0,oldAt,'CLOSE')},nxtPre:{[kr.id]:{p:102,chg:2,at:newAt}}});
  assert.equal(h.renders[0].change,'up');
});
test('change-only corrections animate and sub-display precision does not',()=>{
  const h=harness(kr);h.update({q:{[kr.id]:regular(100,.2)}});
  assert.deepEqual(h.renders[0],{price:undefined,change:'up'});
  assert.equal(quoteDirection(.201,.204,2),'');
  assert.equal(quoteDirection(-2,-1,2),'up');
  assert.equal(quoteDirection(null,1,2),'');
  assert.equal(quoteDirection(1,NaN,2),'');
});
test('US extended session still compares the displayed extended price and rate',()=>{
  const stock={id:'TSLA.O',kind:'GL',market:'NASDAQ',q:{p:100,chg:1,at:oldAt,st:'CLOSE',ext:{p:110,at:'2026-12-09T23:09:00Z',session:'post'}}};
  const h=harness(stock);h.update({q:{[stock.id]:regular(100,1,oldAt,'CLOSE')},usExt:{[stock.id]:{p:108,at:newAt,session:'post'}}});
  assert.deepEqual(h.renders[0],{price:'down',change:'down'});
});
test('stale regular quotes cannot trigger a false flash',()=>{
  const h=harness({...kr,q:{...kr.q,at:newAt}});
  h.update({q:{[kr.id]:regular(999,99,oldAt)}});
  assert.equal(h.renders[0].change,undefined); assert.equal(h.context.snapshot.stocks[0].q.p,100);
});
test('missing values are not animated; template and motion CSS cover both markets',async()=>{
  assert.deepEqual(visibleQuote({kind:'KR'}),{price:undefined,change:undefined});
  assert.match(source,/class="quote-change"/);assert.match(source,/changeFlash\.has\(s\.id\)/);
  const css=await readFile(new URL('../public/robot-quote-motion.css',import.meta.url),'utf8');
  assert.match(css,/prefers-reduced-motion/);assert.doesNotMatch(css,/foreign-stocks/);
});
test('upstream shape changes fail the build instead of silently disabling effects',()=>{
  assert.throws(()=>applyRobotQuoteMotion('unrecognized upstream app'),/Review upstream/);
});
