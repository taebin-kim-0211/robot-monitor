import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {getJson} from '../src/naver.mjs';
import {collectRobotNews} from '../src/robot-news.mjs';
import {mergeRobotNews,robotTitleKey} from '../public/lib/robot-news.js';

export async function buildRobotNews(out){
  const {news}=JSON.parse(await readFile(new URL('../data/robot-content.json',import.meta.url),'utf8'));
  const [previous,live]=await Promise.all([
    getJson('https://taebin-kim-0211.github.io/robot-monitor/robot/data/robot-news.json',{attempts:1}).catch(()=>null),
    getJson('https://54-116-244-40.sslip.io/live.json?robotNews=1',{attempts:1}).catch(()=>null)
  ]);
  const result=await collectRobotNews(previous);
  const seed=news.map(item=>({...item,curated:true,dayOnly:item.date.length===10,id:createHash('sha256').update(robotTitleKey(item.title)).digest('hex').slice(0,16)}));
  result.items=mergeRobotNews([...seed,...live?.items||[],...result.items]);
  result.alerts=[];
  await writeFile(new URL('data/robot-news.json',out),JSON.stringify(result));
  console.log('Robot news: '+result.items.length+' articles, '+result.feeds.filter(r=>r.ok).length+'/'+result.feeds.length+' feeds');
}
