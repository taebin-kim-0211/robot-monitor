import { readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fetchNewsFeed } from '../src/news-feeds.mjs';
import { splitPublisher } from '../src/news.mjs';
import { getJson } from '../src/naver.mjs';

export async function buildRobotNews(out) {
  const {news:seed}=JSON.parse(await readFile(new URL('../data/robot-content.json',import.meta.url),'utf8'));
  const feeds=[
    {name:'국내 로봇 뉴스',region:'KR',url:'https://news.google.com/rss/search?q='+encodeURIComponent('(로봇 OR 휴머노이드 OR 액추에이터) when:14d')+'&hl=ko&gl=KR&ceid=KR:ko'},
    {name:'해외 로봇 뉴스',region:'GL',url:'https://news.google.com/rss/search?q='+encodeURIComponent('(humanoid OR robotics OR "Tesla Optimus" OR "Agility Robotics") when:14d')+'&hl=en-US&gl=US&ceid=US:en'},
    {name:'The Robot Report',region:'GL',url:'https://www.therobotreport.com/feed/'}
  ];
  const previous=await getJson('https://taebin-kim-0211.github.io/cybersecurity-monitor/robot/data/robot-news.json',{attempts:1}).catch(()=>null);
  const incoming=[],report=[];
  for(const feed of feeds) {
    try {
      const entries=await fetchNewsFeed(feed);
      for(const entry of entries) {
        if(!entry.date||!entry.link||!/(로봇|휴머노이드|액추에이터|robot|humanoid|optimus|physical ai)/i.test(entry.title))continue;
        const split=splitPublisher(entry.title,entry.source);
        const title=split.title;
        const category=/휴머노이드|humanoid|optimus|digit/i.test(title)?'휴머노이드':/감속기|액추에이터|gripper|actuator|부품/i.test(title)?'부품':/자율주행|autonomous|robotaxi/i.test(title)?'자율주행':'산업용·자동화';
        incoming.push({date:entry.date,title,source:entry.source||split.publisher||feed.name,url:entry.link,region:feed.region,category,summary:''});
      }
      report.push({name:feed.name,ok:true,count:entries.length});
    }catch {report.push({name:feed.name,ok:false});}
  }
  const cutoff=Date.now()-180*86400000, seen=new Set();
  const items=[...incoming,...seed,...previous?.items||[]].filter(item=>{
    if(!/^https?:\/\//.test(item.url)||!Number.isFinite(Date.parse(item.date))||Date.parse(item.date)>Date.now()+86400000||Date.parse(item.date)<cutoff)return false;
    const key=item.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    if(seen.has(key))return false;seen.add(key);return true;
  }).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,800).map(item=>({...item,id:createHash('sha256').update(item.url).digest('hex').slice(0,12)}));
  const result={checkedAt:new Date().toISOString(),updatedAt:report.some(r=>r.ok)?new Date().toISOString():previous?.updatedAt||null,feeds:report,items};
  await writeFile(new URL('data/robot-news.json',out),JSON.stringify(result));
  console.log(`Robot news: ${items.length} articles, ${report.filter(r=>r.ok).length}/${feeds.length} feeds`);
}
