import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTurnover, fetchTurnover, savedTurnover} from '../src/robot-turnover.mjs';
import {historicalMarket} from '../src/robot-history.mjs';

test('uses integrated value only after NXT launch; pre-launch KRX remains complete',()=>{
 assert.deepEqual(parseTurnover([
  {date:'2026-12-01 00:00:00',accTradePrice:200000000,totalAccTradePrice:250000000},
  {date:'2026-12-02',accTradePrice:0,totalAccTradePrice:null},
  {date:'2026-12-03',accTradePrice:100000000,totalAccTradePrice:null},
  {date:'2026-12-04',accTradePrice:0,totalAccTradePrice:0},
  {date:'2025-02-28',accTradePrice:200000000,totalAccTradePrice:null},
  {date:'2025-03-04',accTradePrice:200000000,totalAccTradePrice:null},
  {date:'not-a-date',accTradePrice:10},
 ]),[
  {date:'2026-12-01',turnover:2.5,turnoverVenue:'integrated'},
  {date:'2026-12-02',turnover:null,turnoverVenue:'unavailable'},
  {date:'2026-12-03',turnover:null,turnoverVenue:'unavailable'},
  {date:'2026-12-04',turnover:0,turnoverVenue:'integrated'},
  {date:'2025-02-28',turnover:2,turnoverVenue:'KRX-pre-NXT'},
  {date:'2025-03-04',turnover:null,turnoverVenue:'unavailable'},
 ]);
});
test('pagination covers history and rejects missing or repeated pages',async()=>{
 let requests=0;
 const request=async()=>({ok:true,json:async()=>({totalPages:2,data:[{date:++requests===1?'2026-12-02':'2026-12-01',accTradePrice:100000000}]})});
 const data=await fetchTurnover('437730',{request});
 assert.equal(data.size,2);assert.equal(requests,2);
 await assert.rejects(fetchTurnover('437730',{request:async()=>({ok:true,json:async()=>({data:[]})})}),/Missing turnover/);
 await assert.rejects(fetchTurnover('437730',{request:async()=>({ok:true,json:async()=>({totalPages:2,data:[{date:'2026-12-01',accTradePrice:1}]})})}),/Repeated turnover/);
});
test('daily aggregation excludes prelisting and never carries turnover across missing days',()=>{
 const stocks=[{id:'A',q:{p:10,capKrw:100}},{id:'B',historyFrom:'2026-12-02',q:{p:10,capKrw:100}}];
 const histories={A:[{date:'2026-12-01',close:10,turnover:4},{date:'2026-12-02',close:11,turnover:0}],B:[{date:'2026-12-01',close:10,turnover:100},{date:'2026-12-02',close:10,turnover:3}]};
 const {bars}=historicalMarket(stocks,histories,['2026-12-01','2026-12-02','2026-12-03']);
 assert.deepEqual(bars.map(b=>[b.turnover,b.turnoverCount]),[[4,1],[3,2],[null,0]]);
 assert.equal(bars[2].cap,210);
});

test('partial trading day and wrong venue are excluded from turnover restore',()=>{
 const bar={turnover:50,turnoverVenue:'integrated'};
 const data={generatedAt:'2026-12-28T01:30:00Z',stocks:{a:{history:[
  {...bar,date:'2026-12-23',turnoverVenue:'KRX-pre-NXT'},
  {...bar,date:'2026-12-24'}, {...bar,date:'2026-12-28'},
 ]}}};
 const amounts=savedTurnover(data,'a');
 assert.deepEqual([...amounts.keys()],['2026-12-24']);
 assert.equal(savedTurnover(data,'a',[{date:'2026-12-28',totalAccTradePrice:4e8}]).get('2026-12-28').turnover,4);
 assert.throws(()=>savedTurnover(data,'b'),/No verified turnover/);
});
