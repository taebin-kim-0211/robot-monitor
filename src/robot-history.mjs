// Historical cap uses the original monitor's current-share / adjusted-close method.
// Never carry a price backwards before listing or across the AGLT SPAC boundary.
export function historicalMarket(stocks, histories, dates) {
  const pointers = new Map(stocks.map(s=>[s.id,-1]));
  const bars=[];
  for(const date of dates) {
    const constituents={}, turnoverValues=[];
    let integratedCount=0;
    for(const s of stocks) {
      const h=histories[s.id]||[];
      let i=pointers.get(s.id);
      while(i+1<h.length && h[i+1].date<=date) i++;
      pointers.set(s.id,i);
      if(i<0 || (s.historyFrom && date<s.historyFrom) || !(s.q.capKrw>0 && s.q.p>0)) continue;
      constituents[s.id]=Math.round(s.q.capKrw*h[i].close/s.q.p*100)/100;
      // Carry cap forward across non-trading days, never traded value.
      if (h[i].date===date && Number.isFinite(h[i].turnover) && h[i].turnover>=0) {
        turnoverValues.push(h[i].turnover);
        if(h[i].turnoverVenue==='integrated') integratedCount++;
      }
    }
    const values=Object.values(constituents);
    if(values.length) bars.push({date,cap:values.reduce((a,b)=>a+b,0),constituents,
      listed:values.length,capCount:values.length,turnover:turnoverValues.length?turnoverValues.reduce((a,b)=>a+b,0):null,
      turnoverCount:turnoverValues.length,turnoverIntegratedCount:integratedCount,estimated:true});
  }
  return {members:stocks.map(s=>s.id),bars,method:'현재 주식수 × 과거 수정종가 추정. 증자·감자 등 당시 주식수 변동 미반영. 해외 원화값은 현재 환율 고정. 상장 전·AGLT 합병 전 제외.'};
}

export function filterStockHistory(stock, history) {
  return history.filter(p=>(!stock.historyFrom||p.date>=stock.historyFrom));
}

// A merged SPAC's earlier accounts are not the operating robot company's results.
export function filterStockFinance(stock, finance) {
  if (!finance || !stock.financeFrom) return finance;
  const indices=finance.periods.flatMap((p,i)=>p.ym>=stock.financeFrom?[i]:[]);
  return {...finance,...Object.fromEntries(['periods','rev','op','ni'].map(key=>[key,indices.map(i=>finance[key][i])]))};
}
