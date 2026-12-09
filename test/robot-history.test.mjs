import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalMarket,filterStockHistory,filterStockFinance} from '../src/robot-history.mjs';
import {financeMetrics} from '../public/lib/calc.js';
import {basketSeries} from '../public/lib/sector-index.js';
test('historical caps preserve listing boundaries, current share units and subtotal',()=>{
 const stocks=[{id:'A',q:{p:20,capKrw:200}},{id:'B',historyFrom:'2026-11-05',q:{p:10,capKrw:50}}];
 const histories={A:[{date:'2026-11-04',close:10},{date:'2026-11-05',close:20}],B:[{date:'2026-11-04',close:1},{date:'2026-11-05',close:10}]};
 const d=historicalMarket(stocks,histories,['2026-11-03','2026-11-04','2026-11-05']);
 assert.deepEqual(d.bars.map(b=>[b.date,b.cap,b.listed]),[['2026-11-04',100,1],['2026-11-05',250,2]]);
 assert.equal(d.bars[0].constituents.B,undefined);
 assert.equal(d.bars[0].turnover,null);
});
test('AGLT SPAC prices never contribute to returns before its robot listing',()=>{
 const history=filterStockHistory({historyFrom:'2026-11-05'},[{date:'2026-11-04',close:5},{date:'2026-11-05',close:10},{date:'2026-11-06',close:12}]);
 const stocks={AGLT:{p:12,cap:120,history}};
 assert.equal(history.length,2);
 assert.equal(basketSeries([{code:'AGLT'}],stocks,['2026-11-04','2026-11-06'],'cap').included.length,0);
 assert.equal(basketSeries([{code:'AGLT'}],stocks,['2026-11-05','2026-11-06'],'cap').points.at(-1).value,120);
});
test('post-merger revenue and TTM never include predecessor SPAC accounts',()=>{
 const stock={financeFrom:'2026-11'};
 const finance={periods:['2026-03','2026-06','2026-09','2026-12'].map(ym=>({ym,consensus:false})),rev:[0,0,0,25],op:[-1,-2,-3,-4],ni:[10,20,30,-5]};
 const filtered=filterStockFinance(stock,finance);
 assert.deepEqual(filtered.periods.map(p=>p.ym),['2026-12']);
 const result=financeMetrics(filtered);
 assert.equal(result.rev,25);assert.equal(result.niTtm,null);assert.equal(result.revTtm,null);assert.equal(result.yoy,null);
 assert.equal(financeMetrics(filterStockFinance(stock,{...finance,periods:finance.periods.slice(0,3)})),null);
 assert.equal(filterStockFinance({},finance),finance);
});
