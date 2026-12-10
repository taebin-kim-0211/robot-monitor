import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {fetchNewsFeed} from './news-feeds.mjs';
import {splitPublisher} from './news.mjs';
import {NaverNewsClient,naverNewsFeeds,loadNaverNewsCredentials} from './naver-news.mjs';
import {mergeRobotNews,robotTitleKey,robotArticleKey,robotNewsCategory,robotPublishedAt,activeRobotNewsAlerts} from '../public/lib/robot-news.js';

export const robotNewsFeeds=[
 {name:'국내 로봇 뉴스',region:'KR',url:'https://news.google.com/rss/search?q='+encodeURIComponent('(로봇 OR 휴머노이드 OR 액추에이터) when:14d')+'&hl=ko&gl=KR&ceid=KR:ko'},
 {name:'해외 로봇 뉴스',region:'GL',url:'https://news.google.com/rss/search?q='+encodeURIComponent('(humanoid OR robotics OR "Tesla Optimus" OR "Agility Robotics") when:14d')+'&hl=en-US&gl=US&ceid=US:en'},
 {name:'The Robot Report',region:'GL',url:'https://www.therobotreport.com/feed/'}
];

export async function collectRobotNews(previous,{now=Date.now(),fetchFeed=fetchNewsFeed,additionalFeeds=[]}={}){
  const stamp=new Date(now).toISOString(),old=new Map(),oldUrls=new Map();
  const remember=item=>{for(const key of [robotTitleKey(item.title),...item.titleKeys||[]])old.set(key,item);const url=robotArticleKey(item.url);if(url)oldUrls.set(url,item);};
  for(const item of previous?.items||[])remember(item);
  const sources=[...additionalFeeds,...robotNewsFeeds];
  const results=await Promise.allSettled(sources.map(feed=>fetchFeed(feed)));
  const incoming=[],feeds=[],alerts=[...previous?.alerts||[]];
  for(let i=0;i<results.length;i++){
    const result=results[i],feed=sources[i],prior=previous?.feeds?.find(f=>f.name===feed.name);
    if(result.status!=='fulfilled'){feeds.push({name:feed.name,ok:false,lastSuccessAt:prior?.lastSuccessAt||null});continue;}
    feeds.push({name:feed.name,ok:true,count:result.value.length,lastSuccessAt:stamp});
    const primed=Boolean(prior?.lastSuccessAt);
    for(const entry of result.value){
      const split=splitPublisher(entry.title,entry.source),title=split.title,key=robotTitleKey(title),known=old.get(key)||oldUrls.get(robotArticleKey(entry.link));
      const item={id:known?.id||createHash('sha256').update(key).digest('hex').slice(0,16),date:entry.date,title,source:entry.source||split.publisher||feed.name,url:entry.link,region:feed.region,category:robotNewsCategory(title),summary:'',dayOnly:Boolean(entry.dayOnly),firstSeenAt:known?.firstSeenAt||stamp,
        titleKeys:[...new Set([key,...known?.titleKeys||[],...(known?[robotTitleKey(known.title)]:[])])].slice(0,12),
        ...(entry.dateKind?{dateKind:entry.dateKind}:{}),...(entry.discoveredVia?{discoveredVia:entry.discoveredVia}:{})};
      if(!mergeRobotNews([item],now).length)continue;
      const existing=incoming.find(row=>row.id===item.id);
      if(existing){existing.titleKeys=[...new Set([...existing.titleKeys,...item.titleKeys])].slice(0,12);remember(existing);}
      else{incoming.push(item);remember(item);}
      const age=now-robotPublishedAt(item);
      // Baseline each source once; older indexed articles never become breaking alerts.
      if(primed&&!known&&!item.dayOnly&&age>=-60000&&age<=6*3600000)alerts.push({...item,detectedAt:stamp});
    }
  }
  return {checkedAt:stamp,updatedAt:feeds.some(f=>f.ok)?stamp:previous?.updatedAt||null,feeds,
    items:mergeRobotNews([...incoming,...previous?.items||[]],now),alerts:activeRobotNewsAlerts(alerts,now)};
}

export class RobotNewsCollector {
  constructor({directory,log=()=>{},onUpdate=async()=>{},loadNaverCredentials=loadNaverNewsCredentials}){this.directory=directory;this.log=log;this.onUpdate=onUpdate;this.data=null;this.running=false;this.stopped=false;this.loadNaverCredentials=loadNaverCredentials;this.naver=new NaverNewsClient({directory});}
  async start(){
    await mkdir(this.directory,{recursive:true});this.path=join(this.directory,'robot-news.json');
    this.data=await readFile(this.path,'utf8').then(JSON.parse).catch(()=>null);
    await this.update();
    if(!this.stopped)this.timer=setInterval(()=>void this.update(),60000).unref();
  }
  async update(){
    if(this.running||this.stopped)return;this.running=true;
    try{
      let credentials=null,invalidCredentials=false;
      try{credentials=await this.loadNaverCredentials();}catch{invalidCredentials=true;}
      this.data=await collectRobotNews(this.data,{additionalFeeds:credentials||invalidCredentials?naverNewsFeeds:[],
        fetchFeed:feed=>feed.provider==='naver'?this.naver.fetch(feed.query,credentials):fetchNewsFeed(feed)});
      await writeFile(this.path+'.tmp',JSON.stringify(this.data));await rename(this.path+'.tmp',this.path);
      this.log(`Robot news: ${this.data.items.length} articles, ${this.data.feeds.filter(f=>f.ok).length}/${this.data.feeds.length} sources`);
      await this.onUpdate(this.data);
    }catch{this.log('Robot news update unavailable; retaining last successful collection.');}
    finally{this.running=false;}
  }
  snapshot(){return this.data?{...this.data,alerts:activeRobotNewsAlerts(this.data.alerts)}:null;}
  stop(){this.stopped=true;clearInterval(this.timer);}
}
