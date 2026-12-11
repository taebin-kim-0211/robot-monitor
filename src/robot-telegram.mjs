import {readFile,writeFile,rename,mkdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {activeRobotNewsAlerts} from '../public/lib/robot-news.js';
import {needsKoreanHeadline,validKoreanHeadline,translateRobotHeadline,koreanNewsHeadline} from './robot-headline-translations.mjs';

const expectedBot='taebin_robot_space_bot';
const articleLinkLabel='기사 보기';
export function validTelegramConfig(value){
  return Boolean(value&&/^\d+:[A-Za-z0-9_-]{20,}$/.test(value.token)&&/^\d+$/.test(String(value.chatId))&&value.botUsername?.toLowerCase()===expectedBot&&Number.isFinite(Date.parse(value.enabledSince)));
}
export function telegramDestinations(config){
  if(!validTelegramConfig(config))return [];
  const channels=Array.isArray(config.channels)?config.channels:[];
  const seen=new Set([String(config.chatId)]);
  return [{...config,type:'private'},...channels.filter(channel=>{
    const id=String(channel?.chatId);
    if(channel?.type!=='channel'||!/^\-100[1-9]\d*$/.test(id)||!Number.isFinite(Date.parse(channel.enabledSince))||seen.has(id))return false;
    seen.add(id);return true;
  }).slice(0,10).map(channel=>({...config,chatId:String(channel.chatId),enabledSince:channel.enabledSince,type:'channel'}))];
}
export async function readTelegramConfig(path=join(homedir(),'.config/cybersecurity-monitor/credentials/telegram.json')){
  try{
    const info=await stat(path);
    if(!info.isFile()||info.size>16000||(process.platform!=='win32'&&(info.mode&0o077)))return null;
    const value=JSON.parse(await readFile(path,'utf8'));return validTelegramConfig(value)?value:null;
  }catch{return null;}
}
export function telegramNewsText(alert){
  const time=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(alert.date));
  return `🤖 로봇 뉴스 | ${alert.region==='KR'?'국내':'해외'} · ${String(alert.category||'로봇').slice(0,40)}\n\n${String(alert.titleKo?koreanNewsHeadline(alert.titleKo):alert.title).slice(0,1400)}\n\n${String(alert.source||'').slice(0,80)} · ${time} KST${alert.dateKind==='naver-provided'?' · 네이버 제공 시각':''}\n${articleLinkLabel}`.slice(0,4096);
}
export async function sendTelegramNews(config,alert,{request=fetch}={}){
  if(needsKoreanHeadline(alert.title)&&!validKoreanHeadline(alert.titleKo))return {status:'retry',after:300};
  try{
    const response=await request(`https://api.telegram.org/bot${config.token}/sendMessage`,{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
      body:JSON.stringify({chat_id:String(config.chatId),...telegramNewsMessage(alert),link_preview_options:{is_disabled:true}})
    });
    const body=await response.json();
    if(response.ok&&body.ok===true&&Number.isInteger(body.result?.message_id))return {status:'sent'};
    if(body.error_code===429)return {status:'retry',after:Math.min(3600,Math.max(1,Number(body.parameters?.retry_after)||60))};
    // Explicit rejection is safe to retry later; never log Telegram's raw response or request URL.
    if(body.ok===false)return {status:'retry',after:body.error_code===401||body.error_code===403?3600:60};
    return {status:'uncertain'};
  }catch{return {status:'uncertain'};}
}

export function telegramNewsMessage(alert){
  const url=new URL(alert.url);
  if(!['https:','http:'].includes(url.protocol))throw Error('Invalid article link');
  const text=telegramNewsText(alert);
  // Telegram offsets use UTF-16 code units, as does JavaScript String.length.
  return {text,entities:[{type:'text_link',offset:text.length-articleLinkLabel.length,length:articleLinkLabel.length,url:alert.url}]};
}

export class RobotTelegramNotifier {
  constructor({directory,loadConfig=readTelegramConfig,request=fetch,translate=translateRobotHeadline,clock=Date.now,wait=sleep,log=()=>{}}){
    this.directory=directory;this.path=join(directory,'telegram-delivery.json');this.loadConfig=loadConfig;this.request=request;this.translate=translate;this.clock=clock;this.wait=wait;this.log=log;this.state=null;this.running=false;
  }
  async save(){await writeFile(this.path+'.tmp',JSON.stringify(this.state),{mode:0o600});await rename(this.path+'.tmp',this.path);}
  async update(news){
    if(this.running)return;this.running=true;
    try{
      const config=await this.loadConfig();if(!validTelegramConfig(config))return;
      const identity=createHash('sha256').update(config.botUsername+':'+config.chatId).digest('hex');
      const now=this.clock();
      if(!this.state){
        await mkdir(this.directory,{recursive:true});
        try{this.state=JSON.parse(await readFile(this.path,'utf8'));}catch(error){if(error.code!=='ENOENT'){this.log('Telegram delivery state needs review; sends paused.');return;}}
      }
      if(!this.state||this.state.identity!==identity)this.state={identity,sent:{},pending:{}};
      this.state.channels??={};
      const translations=new Map();
      for(const destination of telegramDestinations(config)){
        const key=createHash('sha256').update(config.botUsername+':'+destination.chatId).digest('hex');
        const state=destination.type==='private'?this.state:(this.state.channels[key]??={identity:key,sent:{},pending:{}});
        await this.deliver(destination,state,news,now,translations);
      }
    }catch{this.log('Telegram news delivery unavailable; private configuration was not printed.');}
    finally{this.running=false;}
  }
  async deliver(config,state,news,now,translations){
      state.sent=Object.fromEntries(Object.entries(state.sent).filter(([,at])=>at>now-7*86400000));
      for(const [id,item] of Object.entries(state.pending))if(Date.parse(item.alert.detectedAt)<now-6*3600000){state.sent[id]=now;delete state.pending[id];}
      for(const alert of activeRobotNewsAlerts(news?.alerts,now)){
        if(Date.parse(alert.detectedAt)<Date.parse(config.enabledSince)||state.sent[alert.id]||state.pending[alert.id])continue;
        state.pending[alert.id]={alert,state:'ready',next:now};
      }
      await this.save();
      if(state.nextAllowed>now)return;
      let delivered=0,attempted=0;
      for(const [id,item] of Object.entries(state.pending).sort((a,b)=>Date.parse(a[1].alert.detectedAt)-Date.parse(b[1].alert.detectedAt))){
        if(attempted>=5)break;
        // A restart after an ambiguous send must not duplicate a possibly delivered message.
        if(item.state!=='ready'||item.next>this.clock())continue;
        attempted++;
        if(needsKoreanHeadline(item.alert.title)&&!validKoreanHeadline(item.alert.titleKo)){
          let korean=null;
          const translationKey=item.alert.id+':'+item.alert.title;
          if(translations.has(translationKey))korean=translations.get(translationKey);
          else{try{korean=await this.translate(item.alert.title);}catch{}translations.set(translationKey,korean);}
          if(!validKoreanHeadline(korean)){
            item.next=this.clock()+300000;
            await this.save();
            this.log('Robot Telegram: Korean headline unavailable; article queued for retry.');
            continue;
          }
          item.alert={...item.alert,titleKo:korean.trim()};
        }
        item.state='sending';await this.save();
        const result=await sendTelegramNews(config,item.alert,{request:this.request});
        if(result.status==='sent'){state.sent[id]=this.clock();delete state.pending[id];delivered++;}
        else if(result.status==='retry'){item.state='ready';item.next=this.clock()+result.after*1000;state.nextAllowed=item.next;}
        else {item.state='uncertain';this.log('Telegram delivery unconfirmed; held to avoid a duplicate.');}
        await this.save();
        if(result.status==='retry')break;
        await this.wait(1100);
      }
      if(delivered)this.log(`Robot Telegram ${config.type}: ${delivered} new article(s) delivered.`);
  }
}
