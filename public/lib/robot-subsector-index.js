// Daily equal-weight arithmetic returns, chain-linked. Never use cap weights.
// Compact daily row: [return %, eligible, priced, turnover (KRW 100m),
//                    turnover count, listed count, integrated-venue count].
export const R=0, ELIGIBLE=1, PRICED=2, TURNOVER=3, TV_COUNT=4, LISTED=5, INTEGRATED=6;
const valid = n => Number.isFinite(n) && n > 0;

export function validateClassification(config, ids) {
  const groups=[...config.groups,...config.referenceGroups];
  const assigned=groups.flatMap(g=>g.ids);
  if(new Set(groups.map(g=>g.id)).size!==groups.length ||
     assigned.length!==ids.length || new Set(assigned).size!==assigned.length ||
     assigned.some(id=>!ids.includes(id))) throw Error('Robot classification must partition the domestic universe exactly once');
  return Object.fromEntries(groups.flatMap(g=>g.ids.map(id=>[id,{id:g.id,label:g.label}])));
}

export function completedDates(benchmarks, now) {
  const kr=new Date(new Date(now).getTime()+9*3600000).toISOString();
  // KRX closing prices alone do not finish KRX+NXT daily turnover.
  // Include today's bar only after NXT's 20:00 close plus a publication buffer.
  const today=kr.slice(0,10), closed=kr.slice(11,16)>='20:10';
  const indices=benchmarks.filter(b=>['KOSPI','KOSDAQ'].includes(b.id));
  if(indices.length!==2) throw Error('Both domestic benchmark calendars are required');
  const available=indices.map(b=>new Set(b.history.filter(p=>valid(p.close)).map(p=>p.date)));
  return [...available[0]].filter(d=>available[1].has(d)&&(d<today||(closed&&d===today))).sort();
}

export function aggregateDaily(ids, histories, dates) {
  const members=ids.map(id=>{
    const rows=(histories[id]?.history||histories[id]||[]).filter(p=>valid(p.close)).slice().sort((a,b)=>a.date.localeCompare(b.date));
    const start=histories[id]?.historyFrom;
    const usable=rows.filter(p=>!start||p.date>=start);
    if(!usable.length) throw Error('Missing price history for '+id);
    return {id,first:usable[0].date,prices:new Map(usable.map(p=>[p.date,p]))};
  });
  return dates.map((date,i)=>{
    const previous=dates[i-1];
    let eligible=0,priced=0,sum=0,listed=0,tvCount=0,turnover=0,integrated=0;
    for(const m of members){
      if(m.first>date)continue;
      listed++;
      const bar=m.prices.get(date);
      if(Number.isFinite(bar?.turnover)&&bar.turnover>=0){turnover+=bar.turnover;tvCount++;if(bar.turnoverVenue==='integrated')integrated++;}
      // The first observed close is a base, never an IPO offer-price return.
      if(!previous||m.first>previous)continue;
      eligible++;
      const prior=m.prices.get(previous);
      if(!bar||!prior)continue; // No silent stale-price fill or denominator change.
      priced++;
      sum+=(bar.close/prior.close-1)*100;
    }
    return [eligible>0&&priced===eligible?sum/eligible:null,eligible,priced,tvCount?turnover:null,tvCount,listed,integrated];
  });
}

export function createSubsectorData(config, stocks, histories, benchmarks, now) {
  const domestic=stocks.filter(s=>s.kind==='KR');
  validateClassification(config,domestic.map(s=>s.id));
  const dates=completedDates(benchmarks,now);
  if(dates.length<2)throw Error('Not enough completed trading days');
  const byId=new Map(domestic.map(s=>[s.id,s]));
  const groups=[...config.groups,{id:'all',label:`전체 국내 ${domestic.length}종목`,color:'#a3acba',reference:true,ids:domestic.map(s=>s.id)}]
    .map(g=>({...g,stocks:g.ids.map(id=>({id,name:byId.get(id).name})),bars:aggregateDaily(g.ids,histories,dates),...capitalizationSeries(g.ids,histories,dates)}));
  return {version:1,generatedAt:new Date(now).toISOString(),membershipAsOf:config.asOf,dates,groups,
    capitalizationMethod:'현재 시총 × 과거 수정종가 ÷ 현재가 추정. 당시 주식수 변동 미반영. 상장 전 및 가격 누락 제외.',
    method:'daily-equal-chain-price',benchmarks:benchmarks.filter(b=>['KOSPI','KOSDAQ'].includes(b.id)).map(b=>{
      const map=new Map(b.history.map(p=>[p.date,p.close]));
      return {id:b.id,label:b.name,closes:dates.map(d=>map.get(d))};
    })};
}

// Historical cap follows the existing monitor's basis; missing trading-day
// prices and incomplete member coverage are never silently forward-filled.
export function capitalizationSeries(ids, histories, dates) {
  const members=ids.map(id=>{
    const h=histories[id]||{};
    const rows=(h.history||[]).filter(p=>valid(p.close)&&(!h.historyFrom||p.date>=h.historyFrom));
    return {first:rows.map(p=>p.date).sort()[0],prices:new Map(rows.map(p=>[p.date,p.close])),scale:valid(h.cap)&&valid(h.p)?h.cap/h.p:null};
  });
  const capCounts=[],caps=dates.map(date=>{
    let listed=0,count=0,total=0;
    for(const m of members){
      if(!m.first||m.first>date)continue;
      listed++;
      const close=m.prices.get(date);
      if(m.scale==null||!valid(close))continue;
      total+=m.scale*close;count++;
    }
    capCounts.push(count);
    return listed>0&&count===listed?total:null;
  });
  return {caps,capCounts};
}

export function periodStart(dates, endIndex, period) {
  if(period==='ALL')return 0;
  if(period==='1D')return Math.max(0,endIndex-1);
  const end=new Date(dates[endIndex]+'T00:00:00Z');
  if(period==='1W')end.setUTCDate(end.getUTCDate()-7);
  else if(period==='YTD')end.setUTCFullYear(end.getUTCFullYear()-1,11,31);
  else {
    const months={'1M':1,'3M':3,'6M':6,'1Y':12,'3Y':36,'5Y':60}[period];
    if(!months)throw Error('Unknown index period');
    const day=end.getUTCDate();end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()-months);
    const lastDay=new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate();
    end.setUTCDate(Math.min(day,lastDay));
  }
  const from=end.toISOString().slice(0,10);
  let at=endIndex;while(at>0&&dates[at]>from)at--;
  return at;
}

export function chainedSeries(bars, start, end) {
  let value=null,started=false,broken=false,inception=null,missing=0;
  const values=[];
  for(let i=start;i<=end;i++){
    const b=bars[i];
    if(!started && b[LISTED]>0 && (i===start || b[R]!=null || b[ELIGIBLE]===0)){
      value=100;started=true;inception=i;
    }else if(started){
      if(b[R]==null){broken=true;missing++;}
      if(!broken)value*=1+b[R]/100;
    }
    values.push(started&&!broken?value:null);
  }
  return {values,inception,missing,return:inception===start&&!broken&&end>start?value-100:null};
}

export function turnoverValue(row) {
  return row?.[LISTED]>0&&row[TV_COUNT]===row[LISTED]?row[TURNOVER]:null;
}
export function turnoverRelative(bars,index,days=20) {
  const today=turnoverValue(bars[index]);
  if(today==null||index<days)return null;
  const previous=bars.slice(index-days,index).map(turnoverValue);
  if(previous.some(v=>v==null))return null;
  const mean=previous.reduce((a,b)=>a+b,0)/days;
  return mean>0?today/mean:null;
}
