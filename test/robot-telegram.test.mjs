import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RobotTelegramNotifier,sendTelegramNews,validTelegramConfig} from '../src/robot-telegram.mjs';
const now=Date.parse('2026-12-09T14:00:00Z');
const config={token:'12345:fake_abcdefghijklmnopqrstuvwxyz',chatId:'1234',botUsername:'taebin_robot_space_bot',enabledSince:new Date(now).toISOString()};
const article=(id,time=now)=>({id,title:'로봇 양산 기사 '+id,source:'공식 발표',url:'https://example.com/'+id,date:new Date(time).toISOString(),detectedAt:new Date(time).toISOString(),region:'KR',category:'휴머노이드'});
test('Telegram sends to the configured private destination only and does not use message parsing',async()=>{
 let body;
 const result=await sendTelegramNews(config,article('a'),{request:async(url,options)=>{assert.ok(url.endsWith('/sendMessage'));body=JSON.parse(options.body);return {ok:true,json:async()=>({ok:true,result:{message_id:10}})};}});
 assert.equal(result.status,'sent');assert.equal(body.chat_id,'1234');assert.equal(body.parse_mode,undefined);assert.ok(body.text.includes('https://example.com/a'));assert.equal(body.link_preview_options.is_disabled,true);
 assert.equal(validTelegramConfig({...config,botUsername:'other_bot'}),false);
 assert.equal(validTelegramConfig({...config,chatId:'-123'}),false);
});
test('enabling starts with new alerts, and successful sends stay deduplicated after restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-test-'));let calls=0;
 const options={directory,loadConfig:async()=>config,clock:()=>now+1000,wait:async()=>{},request:async()=>{calls++;return {ok:true,json:async()=>({ok:true,result:{message_id:calls}})}}};
 const data={alerts:[article('old',now-1000),article('new')]};
 await new RobotTelegramNotifier(options).update(data);await new RobotTelegramNotifier(options).update(data);
 assert.equal(calls,1);const state=await readFile(join(directory,'telegram-delivery.json'),'utf8');assert.ok(!state.includes(config.token));assert.ok(!state.includes(config.chatId));
});
test('rate limits persist a retry; ambiguous network results do not send duplicate messages',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-retry-'));let clock=now,calls=0;
 const options={directory,loadConfig:async()=>config,clock:()=>clock,wait:async()=>{},request:async()=>{calls++;if(calls===1)return {ok:false,json:async()=>({ok:false,error_code:429,parameters:{retry_after:60}})};throw Error('request URL containing a token');}};
 const data={alerts:[article('retry')]};let notifier=new RobotTelegramNotifier(options);
 await notifier.update(data);await notifier.update(data);assert.equal(calls,1);
 clock+=61000;await notifier.update(data);assert.equal(calls,2);
 notifier=new RobotTelegramNotifier(options);await notifier.update(data);assert.equal(calls,2);
 const pending=JSON.parse(await readFile(join(directory,'telegram-delivery.json'),'utf8')).pending.retry;
 assert.equal(pending.state,'uncertain');
});
test('missing private credentials keep Telegram disabled',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-disabled-'));
 await new RobotTelegramNotifier({directory,loadConfig:async()=>null,request:async()=>{throw Error('must not send');}}).update({alerts:[article('a')]});
 await assert.rejects(readFile(join(directory,'telegram-delivery.json')),{code:'ENOENT'});
});
