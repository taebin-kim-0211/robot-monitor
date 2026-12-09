import {mergeRobotNews,activeRobotNewsAlerts} from './robot-news.js';
const endpoint='https://54-116-244-40.sslip.io/live.json?robotNews=1';
let backup,pending,lastAttempt=0,current,timer;
const listeners=new Set();
const get=async url=>{const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('News unavailable');return r.json();};
export async function readRobotNews(){
  if(pending)return pending;
  if(current&&Date.now()-lastAttempt<25000)return current;
  lastAttempt=Date.now();
  pending=(async()=>{
    backup ||= get('data/robot-news.json').catch(()=>{backup=null;return null;});
    const [live,stored]=await Promise.all([get(endpoint).catch(()=>null),backup]);
    const source=live?.items?live:current||stored;
    if(!source)return null;
    current={...source,items:mergeRobotNews([...(stored?.items||[]).filter(i=>i.curated),...(source.items||[]),...(stored?.items||[])]),alerts:activeRobotNewsAlerts(source.alerts),connected:Boolean(live?.items)};
    for(const listener of listeners){try{listener(current);}catch(error){console.error('Robot news rendering failed',error);}}
    return current;
  })().finally(()=>{pending=null;});
  return pending;
}
export function watchRobotNews(listener){
  listeners.add(listener);if(current)listener(current);
  if(!timer){
    const update=()=>{if(!document.hidden)void readRobotNews();};
    timer=setInterval(update,30000);document.addEventListener('visibilitychange',update);window.addEventListener('focus',update);
  }
  void readRobotNews();return ()=>listeners.delete(listener);
}
