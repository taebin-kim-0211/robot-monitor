import {getJson} from './naver.mjs';
import {round} from '../public/lib/calc.js';

// Eastmoney supplies current total market cap; Yahoo supplies adjusted daily prices and CNY/KRW.
export function parseMainlandStock(stock,quote,chart,fxChart){
  const result=chart?.chart?.result?.[0], meta=result?.meta;
  let row=quote?.data;
  const estimated=!row;
  if(estimated&&stock.sharesOutstanding>0&&meta?.regularMarketPrice>0){
    const scale=10**(meta.priceHint||2);
    row={f57:stock.id,f43:Math.round(meta.regularMarketPrice*scale),f59:meta.priceHint||2,f60:Math.round((meta.previousClose||meta.regularMarketPrice-meta.fulldayChange)*scale),f116:meta.regularMarketPrice*stock.sharesOutstanding,f86:meta.regularMarketTime};
  }
  const fxMeta=fxChart?.chart?.result?.[0]?.meta;
  const fx=fxMeta?.regularMarketPrice;
  if(fxMeta?.currency&&fxMeta.currency!=='KRW')throw new Error('FX quote currency mismatch');
  if(row?.f57!==stock.id||meta?.symbol!==stock.code||meta.currency!==stock.cur||!(fx>0))throw new Error('Mainland quote identity/currency mismatch');
  const scale=10**row.f59, p=row.f43/scale, previous=row.f60/scale;
  if(!(p>0&&previous>0&&row.f116>0&&row.f86>0))throw new Error('Missing mainland quote/cap');
  const dates=result.timestamp||[], close=result.indicators?.adjclose?.[0]?.adjclose||result.indicators?.quote?.[0]?.close||[];
  const history=dates.map((time,i)=>({date:new Date((time+28800)*1000).toISOString().slice(0,10),close:close[i]})).filter(x=>x.close>0).sort((a,b)=>a.date.localeCompare(b.date));
  if(!history.length)throw new Error('Missing mainland price history');
  const at=new Date((row.f86+28800)*1000).toISOString().slice(0,19)+'+08:00';
  const hour=Number(at.slice(11,13)),minute=Number(at.slice(14,16)),hm=hour*60+minute;
  const day=new Date(row.f86*1000).getUTCDay();
  const open=day>0&&day<6&&((hm>=570&&hm<690)||(hm>=780&&hm<900));
  return {history,finance:null,fx,quote:{capEstimated:estimated,sharesAsOf:estimated?stock.sharesAsOf:null,p,previousClose:previous,chg:round((p/previous-1)*100,2),cap:round(row.f116/1e6,1),capKrw:round(row.f116*fx/1e8,1),tv:Number.isFinite(row.f48)?round(row.f48*fx/1e8,1):null,at,st:open?'OPEN':'CLOSE',source:estimated?'Yahoo Finance · 확인된 주식수로 시총 추정':'Eastmoney · Yahoo Finance',sourceUrl:'https://quote.eastmoney.com/sh'+stock.id+'.html'}};
}

export async function fetchMainlandStock(stock,{get=getJson}={}){
  const [quote,chart,fx]=await Promise.all([
    get('https://push2.eastmoney.com/api/qt/stock/get?secid=1.'+stock.id+'&fields=f43,f44,f45,f46,f47,f48,f57,f58,f59,f60,f86,f116,f117,f170').catch(()=>null),
    get('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(stock.code)+'?range=max&interval=1d'),
    get('https://query1.finance.yahoo.com/v8/finance/chart/CNYKRW=X?range=5d&interval=1d')
  ]);
  return parseMainlandStock(stock,quote,chart,fx);
}

// Financial statements may be in a different currency from the stock quote (e.g. HKD/CNY).
export function tradingCurrencyFinance(finance,currency,fx){
  if(!finance)return null;
  const from=finance.unit;
  if(!from||!(fx[from]>0&&fx[currency]>0))return null;
  const factor=fx[from]/fx[currency];
  return {...finance,reportingCurrency:from,unit:currency,...Object.fromEntries(['rev','op','ni'].map(key=>[key,finance[key].map(v=>v==null?null:v*factor)]))};
}

// Do not present half-year statements as quarterly results.
export function isQuarterlyFinance(finance){
  const periods=finance?.periods?.filter(p=>!p.consensus)||[];
  if(periods.length<2)return false;
  return periods.slice(1).every((p,i)=>{
    const month=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7));
    return month(p.ym)-month(periods[i].ym)===3;
  });
}

let cachedFx=null;
// The live collector needs only the latest chart bar; full history is fetched by the site builder.
export async function fetchMainlandRealtime(stock,{get=url=>getJson(url,{attempts:1}),now=Date.now()}={}){
  const fxPromise=cachedFx&&now-cachedFx.at<3600000?Promise.resolve(cachedFx.value):get('https://query1.finance.yahoo.com/v8/finance/chart/CNYKRW=X?range=5d&interval=1d').then(value=>{cachedFx={value,at:now};return value;});
  const [quote,chart,fx]=await Promise.all([
    get('https://push2.eastmoney.com/api/qt/stock/get?secid=1.'+stock.id+'&fields=f43,f44,f45,f46,f47,f48,f57,f58,f59,f60,f86,f116,f117,f170').catch(()=>null),
    get('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(stock.code)+'?range=5d&interval=1d'),fxPromise
  ]);
  return parseMainlandStock(stock,quote,chart,fx).quote;
}

export function financeIssue(finance){
  if(!finance)return '재무 자료 미확인';
  if(!isQuarterlyFinance(finance))return '반기 등 비분기 공시: 분기 표에서는 제외';
  const indices=finance.periods.flatMap((p,i)=>!p.consensus&&finance.rev[i]!=null?[i]:[]);
  const [a,b]=indices.slice(-2);
  if(a!=null&&b!=null&&finance.rev[b]>0&&finance.op[b]!=null&&finance.rev[a]===finance.rev[b]&&finance.op[a]===finance.op[b])return '원천 분기 실적 중복: 확인 전 미표시';
  return '';
}
