import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMainlandStock,tradingCurrencyFinance,isQuarterlyFinance} from '../src/robot-global.mjs';
import {fmtPrice,fmtLocalMillion} from '../public/lib/robot-currency.js';
import {historicalMarket,filterStockHistory} from '../src/robot-history.mjs';

test('mainland quote keeps market cap in local millions and KRW eok, with adjusted close history',()=>{
  const stock={id:'688836',code:'688836.SS',cur:'CNY'};
  const raw={data:{f57:'688836',f43:10000,f59:2,f60:12500,f116:40000000000,f48:1000000000,f86:1796799600}};
  const chart={chart:{result:[{meta:{symbol:'688836.SS',currency:'CNY'},timestamp:[1787103000],indicators:{quote:[{close:[102]}],adjclose:[{adjclose:[100]}]}}]}};
  const fx={chart:{result:[{meta:{regularMarketPrice:200}}]}};
  const out=parseMainlandStock(stock,raw,chart,fx);
  assert.equal(out.quote.cap,40000);assert.equal(out.quote.capKrw,80000);assert.equal(out.quote.tv,2000);
  assert.equal(out.quote.chg,-20);assert.equal(out.quote.at,'2026-12-09T15:00:00+08:00');
  assert.equal(out.history[0].date,'2026-08-19');assert.equal(out.history[0].close,100);
  assert.throws(()=>parseMainlandStock({...stock,code:'WRONG'},raw,chart,fx),/identity/);
  assert.throws(()=>parseMainlandStock(stock,{data:{...raw.data,f116:0}},chart,fx),/cap/);
});

test('CNY statements convert to HKD before comparison with HKD market cap',()=>{
  const f={unit:'CNY',periods:[{ym:'2026-03'},{ym:'2026-06'}],rev:[100,null],op:[10,-5],ni:[8,2]};
  const result=tradingCurrencyFinance(f,'HKD',{CNY:200,HKD:160});
  assert.deepEqual(result.rev,[125,null]);assert.deepEqual(result.op,[12.5,-6.25]);
  assert.equal(result.unit,'HKD');assert.equal(result.reportingCurrency,'CNY');
  assert.deepEqual(f.rev,[100,null]);
  assert.equal(tradingCurrencyFinance(f,'HKD',{CNY:200}),null);
  assert.ok(isQuarterlyFinance(f));
  assert.equal(isQuarterlyFinance({...f,periods:[{ym:'2025-12'},{ym:'2026-06'}]}),false);
});

test('currency labels distinguish Japan, China, Hong Kong and US',()=>{
  assert.equal(fmtPrice(100,'JPY'),'JP¥100.00');
  assert.equal(fmtPrice(100,'CNY'),'CN¥100.00');
  assert.equal(fmtPrice(100,'HKD'),'HK$100.00');
  assert.equal(fmtPrice(100,'USD'),'$100.00');
  assert.ok(fmtLocalMillion(3000,'HKD').startsWith('HK$3.00'));
});

test('mixed-market history carries holiday prices forward but never before listing',()=>{
  const stocks=[{id:'JP',q:{p:100,capKrw:1000}},{id:'CN',historyFrom:'2026-08-19',q:{p:200,capKrw:2000}}];
  const histories={JP:[{date:'2026-08-18',close:90},{date:'2026-08-20',close:100}],CN:filterStockHistory(stocks[1],[{date:'2026-08-18',close:500},{date:'2026-08-19',close:200}])};
  const bars=historicalMarket(stocks,histories,['2026-08-18','2026-08-19','2026-08-20']).bars;
  assert.equal(bars[0].constituents.CN,undefined);
  assert.equal(bars[1].cap,2900);assert.equal(bars[2].cap,3000);
});

import {quoteMarket} from '../public/lib/quote-status.js';
test('Asian exchanges do not use US market status',()=>{assert.equal(quoteMarket({kind:'GL',market:'HKEX',country:'CN'}),'HK');assert.equal(quoteMarket({kind:'GL',market:'SSE STAR',country:'CN'}),'CN');assert.equal(quoteMarket({kind:'GL',market:'TSE'}),'JP');});

test('provider outage uses current quote and explicitly marks share-based estimated cap',()=>{
const stock={id:'688836',code:'688836.SS',cur:'CNY',sharesOutstanding:1000000,sharesAsOf:'2026-12-09'};
const chart={chart:{result:[{meta:{symbol:stock.code,currency:'CNY',regularMarketPrice:100,previousClose:125,regularMarketTime:1796799600,priceHint:2},timestamp:[1796799600],indicators:{quote:[{close:[100]}]}}]}};
const fx={chart:{result:[{meta:{currency:'KRW',regularMarketPrice:200}}]}};
const r=parseMainlandStock(stock,null,chart,fx);
assert.equal(r.quote.cap,100);assert.equal(r.quote.capKrw,200);assert.equal(r.quote.capEstimated,true);assert.equal(r.quote.tv,null);
assert.throws(()=>parseMainlandStock({...stock,sharesOutstanding:undefined},null,chart,fx),/mismatch/);
});

import {financeIssue} from '../src/robot-global.mjs';
test('identical consecutive source revenue and operating income do not become valuation inputs',()=>{const f={periods:[{ym:'2026-03'},{ym:'2026-06'}],rev:[100,100],op:[10,10],ni:[8,8]};assert.match(financeIssue(f),/중복/);assert.equal(financeIssue({...f,rev:[99,100]}),'');});
