import {readFile,writeFile,rename,mkdir,lstat} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {homedir} from 'node:os';
import {decodeEntities} from './news.mjs';

export const NAVER_NEWS_ENDPOINT='https://naverapihub.apigw.ntruss.com/search/v1/news';
export const NAVER_DAILY_LIMIT=20000;
export const naverNewsFeeds=['로봇','휴머노이드','액추에이터'].map(query=>({name:'네이버 · '+query,region:'KR',provider:'naver',query}));
export const naverCredentialsPath=()=>join(homedir(),'.config','cybersecurity-monitor','credentials','naver-search.json');
export const kstDay=now=>new Date(now+9*3600000).toISOString().slice(0,10);
const nextKstDay=now=>Date.parse(kstDay(now)+'T00:00:00+09:00')+86400000;
const failure=code=>Object.assign(new Error('Naver news unavailable: '+code),{code});

export async function loadNaverNewsCredentials(path=naverCredentialsPath()){
  let info;try{info=await lstat(path);}catch(error){if(error.code==='ENOENT')return null;throw failure('credentials');}
  if(!info.isFile()||info.size>16384||(process.platform!=='win32'&&(info.mode&0o077)))throw failure('credentials');
  let data;try{data=JSON.parse(await readFile(path,'utf8'));}catch{throw failure('credentials');}
  if(![data.clientId,data.clientSecret].every(v=>typeof v==='string'&&/^[\x21-\x7e]{8,512}$/.test(v)))throw failure('credentials');
  return {clientId:data.clientId,clientSecret:data.clientSecret};
}

// Reserve every outbound attempt on disk before making it. One ledger is shared by
// all three queries in the single collector process; a restart never resets usage.
export class NaverNewsBudget{
  constructor({path,now=Date.now,limit=NAVER_DAILY_LIMIT}){this.path=path;this.now=now;this.limit=Math.min(limit,NAVER_DAILY_LIMIT);this.tail=Promise.resolve();}
  change(fn){
    const task=this.tail.then(async()=>{
      const now=this.now(),day=kstDay(now);let state;
      try{state=JSON.parse(await readFile(this.path,'utf8'));}
      catch(error){if(error.code!=='ENOENT')throw failure('budget-state');state={day,calls:0,pauseUntil:0};}
      if(!/^\d{4}-\d{2}-\d{2}$/.test(state.day)||!Number.isSafeInteger(state.calls)||state.calls<0)throw failure('budget-state');
      if(state.day>day)throw failure('budget-clock');
      if(state.day<day)state={day,calls:0,pauseUntil:0};
      const result=fn(state,now);
      await mkdir(dirname(this.path),{recursive:true});
      await writeFile(this.path+'.tmp',JSON.stringify(state),{mode:0o600});await rename(this.path+'.tmp',this.path);
      return result;
    });
    this.tail=task.catch(()=>{});return task;
  }
  reserve(){return this.change((state,now)=>{
    if(state.calls>=this.limit)throw failure('daily-limit');
    if(state.pauseUntil>now)throw failure('paused');
    state.calls++;return state.calls;
  });}
  pause(until){return this.change(state=>{state.pauseUntil=Math.max(state.pauseUntil||0,until);});}
}

function httpLink(value){try{const url=new URL(String(value||''));return /^https?:$/.test(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}}
const publishers={'hankyung.com':'한국경제','mk.co.kr':'매일경제','sedaily.com':'서울경제','newsis.com':'뉴시스','yna.co.kr':'연합뉴스','yonhapnewstv.co.kr':'연합뉴스TV','etnews.com':'전자신문','zdnet.co.kr':'ZDNET Korea','robotnews.net':'로봇신문','irobotnews.com':'로봇신문','edaily.co.kr':'이데일리','mt.co.kr':'머니투데이','news1.kr':'뉴스1','chosun.com':'조선일보','biz.chosun.com':'조선비즈','fnnews.com':'파이낸셜뉴스','heraldcorp.com':'헤럴드경제','asiae.co.kr':'아시아경제'};
function publisher(link){const host=new URL(link).hostname.replace(/^www\./,'');return publishers[host]||Object.entries(publishers).find(([domain])=>host.endsWith('.'+domain))?.[1]||host;}
export function parseNaverNews(data){
  if(!Array.isArray(data?.items))throw failure('response');
  return data.items.flatMap(row=>{
    const link=httpLink(row.originallink)||httpLink(row.link),time=Date.parse(row.pubDate);
    let title;try{title=decodeEntities(String(row.title||'').replace(/<[^>]*>/g,'')).replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();}catch{return [];}
    if(!link||!title||!Number.isFinite(time))return [];
    // Naver documents pubDate as time supplied to Naver, not necessarily original publication.
    return [{title,link,date:new Date(time).toISOString(),source:publisher(link),dateKind:'naver-provided',discoveredVia:'naver'}];
  });
}

export class NaverNewsClient{
  constructor({directory,fetchImpl=fetch,now=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),budget}){
    this.fetchImpl=fetchImpl;this.now=now;this.sleep=sleep;
    this.budget=budget||new NaverNewsBudget({path:join(directory,'naver-news-usage.json'),now});
    // Serialize queries to avoid bursts; a pause from one response applies to the next query.
    this.tail=Promise.resolve();
  }
  fetch(query,credentials){
    const task=this.tail.then(()=>this.request(query,credentials));this.tail=task.catch(()=>{});return task;
  }
  async request(query,credentials){
    if(!credentials)throw failure('credentials');
    const url=new URL(NAVER_NEWS_ENDPOINT);
    url.search=new URLSearchParams({query,display:'100',start:'1',sort:'date',format:'json'});
    for(let attempt=0;attempt<2;attempt++){
      await this.budget.reserve();let response;
      try{response=await this.fetchImpl(url,{headers:{'X-NCP-APIGW-API-KEY-ID':credentials.clientId,'X-NCP-APIGW-API-KEY':credentials.clientSecret},redirect:'error',signal:AbortSignal.timeout(12000)});}
      catch{throw failure('network');}
      if(response.ok){try{return parseNaverNews(await response.json());}catch{throw failure('response');}}
      if(response.status===429){await this.budget.pause(nextKstDay(this.now()));throw failure('remote-limit');}
      if(response.status===401||response.status===403){await this.budget.pause(this.now()+15*60000);throw failure('authentication');}
      if(response.status>=500&&attempt===0){await this.sleep(1000);continue;}
      throw failure('http-'+response.status);
    }
  }
}
