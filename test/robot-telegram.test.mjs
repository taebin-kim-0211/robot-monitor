import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RobotTelegramNotifier,sendTelegramNews,validTelegramConfig,telegramDestinations} from '../src/robot-telegram.mjs';
import {needsKoreanHeadline,translateRobotHeadline,koreanNewsHeadline} from '../src/robot-headline-translations.mjs';
const now=Date.parse('2026-12-09T14:00:00Z');
const config={token:'12345:fake_abcdefghijklmnopqrstuvwxyz',chatId:'1234',botUsername:'taebin_robot_space_bot',enabledSince:new Date(now).toISOString()};
const article=(id,time=now)=>({id,title:'로봇 양산 기사 '+id,source:'공식 발표',url:'https://example.com/'+id,date:new Date(time).toISOString(),detectedAt:new Date(time).toISOString(),region:'KR',category:'휴머노이드'});
const channel={type:'channel',chatId:'-1009876543210',enabledSince:new Date(now).toISOString()};
test('channel targets are validated and deduplicated without changing the private token or recipient',()=>{
 const targets=telegramDestinations({...config,channels:[channel,{...channel},{...channel,chatId:'@wrong'},
   {...channel,chatId:'-1001111111111',token:'must-not-override'}, {...channel,chatId:'-1002222222222',enabledSince:'bad'}]});
 assert.deepEqual(targets.map(t=>t.chatId),['1234','-1009876543210','-1001111111111']);
 assert.ok(targets.every(t=>t.token===config.token));
 assert.equal(telegramDestinations({...config,channels:[{chatId:'bad'}]}).length,1);
});
test('new news goes to private and channel once each, including after restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-fanout-')),sent=[];
 const both={...config,channels:[channel]};
 const options={directory,loadConfig:async()=>both,clock:()=>now+1000,wait:async()=>{},request:async(url,r)=>{
   sent.push(JSON.parse(r.body));return {ok:true,json:async()=>({ok:true,result:{message_id:sent.length}})};
 }};
 await new RobotTelegramNotifier(options).update({alerts:[article('new')]});
 await new RobotTelegramNotifier(options).update({alerts:[article('new')]});
 assert.deepEqual(sent.map(r=>r.chat_id),['1234',channel.chatId]);
 assert.equal(sent[0].text,sent[1].text);
 const saved=await readFile(join(directory,'telegram-delivery.json'),'utf8');
 assert.ok(!saved.includes(config.token)&&!saved.includes(channel.chatId));
});
test('channel activation migrates old private delivery state without replaying previous news',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-migrate-')),sent=[];
 const identity=createHash('sha256').update(config.botUsername+':'+config.chatId).digest('hex');
 await writeFile(join(directory,'telegram-delivery.json'),JSON.stringify({identity,sent:{old:now-1000},pending:{}}));
 const both={...config,enabledSince:new Date(now-60000).toISOString(),channels:[channel]};
 await new RobotTelegramNotifier({directory,loadConfig:async()=>both,clock:()=>now+1000,wait:async()=>{},request:async(url,r)=>{
   sent.push(JSON.parse(r.body));return {ok:true,json:async()=>({ok:true,result:{message_id:sent.length}})};
 }}).update({alerts:[article('old',now-1000),article('new')]});
 assert.equal(sent.length,2);assert.ok(sent.every(r=>r.entities[0].url.endsWith('/new')));
});
test('channel errors and ambiguous sends do not stop private delivery or resend successful copies',async()=>{
 for(const failure of ['rejected','uncertain']){
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-independent-')),sent=[];let time=now;
 const options={directory,loadConfig:async()=>({...config,channels:[channel]}),clock:()=>time,wait:async()=>{},request:async(url,r)=>{
   const body=JSON.parse(r.body);sent.push(body);
   if(body.chat_id===channel.chatId){if(failure==='uncertain')throw Error('network');return {ok:false,json:async()=>({ok:false,error_code:403})};}
   return {ok:true,json:async()=>({ok:true,result:{message_id:sent.length}})};
 }};
 await new RobotTelegramNotifier(options).update({alerts:[article('first')]});
 time+=1000;
 await new RobotTelegramNotifier(options).update({alerts:[article('first'),article('second',time)]});
 assert.deepEqual(sent.filter(r=>r.chat_id==='1234').map(r=>r.entities[0].url),[article('first').url,article('second').url]);
 assert.equal(sent.filter(r=>r.chat_id===channel.chatId&&r.entities[0].url===article('first').url).length,1);
 }
});
test('one Korean translation is shared by simultaneous destinations',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-shared-translation-')),sent=[];let translated=0;
 await new RobotTelegramNotifier({directory,loadConfig:async()=>({...config,channels:[channel]}),clock:()=>now,wait:async()=>{},
 translate:async()=>{translated++;return '로봇 생산 확대';},request:async(url,r)=>{
   sent.push(JSON.parse(r.body));return {ok:true,json:async()=>({ok:true,result:{message_id:sent.length}})};
 }}).update({alerts:[{...article('english'),title:'Robot production expands'}]});
 assert.equal(translated,1);assert.equal(sent.length,2);assert.equal(sent[0].text,sent[1].text);
});
test('Telegram sends to the configured private destination only and does not use message parsing',async()=>{
 let body;
 const item={...article('a'),title:'🤖 로봇 <신제품> & 공급계약',url:'https://example.com/a?x=1&y=2'};
 const result=await sendTelegramNews(config,item,{request:async(url,options)=>{assert.ok(url.endsWith('/sendMessage'));body=JSON.parse(options.body);return {ok:true,json:async()=>({ok:true,result:{message_id:10}})};}});
 assert.equal(result.status,'sent');assert.equal(body.chat_id,'1234');assert.equal(body.parse_mode,undefined);assert.equal(body.link_preview_options.is_disabled,true);
 assert.ok(body.text.includes(item.title));assert.ok(!body.text.includes(item.url));
 assert.equal(body.entities.length,1);
 const link=body.entities[0];assert.equal(link.type,'text_link');assert.equal(link.url,item.url);
 assert.equal(body.text.slice(link.offset,link.offset+link.length),'기사 보기');
 assert.equal(link.offset+link.length,body.text.length);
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

test('public title translation combines sentences and leaves Korean titles untouched',async()=>{
 const original='Tesla expands Optimus production. Orders reach 1,000 units.';
 let calls=0;
 const request=async(url,options)=>{
  calls++;const parsed=new URL(url);
  assert.equal(parsed.origin,'https://translate.googleapis.com');assert.equal(parsed.searchParams.get('q'),original);
  assert.equal(parsed.searchParams.get('tl'),'ko');assert.equal(options.body,undefined);
  return {ok:true,json:async()=>[[['테슬라, 옵티머스 생산 확대. '],['수주 1,000대 달성.']],null,'en']};
 };
 assert.equal(await translateRobotHeadline(original,{request}),'테슬라, 옵티머스 생산 확대… 수주 1,000대 달성');
 assert.equal(await translateRobotHeadline('Tesla 로봇 생산 확대',{request}),'Tesla 로봇 생산 확대');
 assert.equal(calls,1);assert.equal(needsKoreanHeadline(original),true);
 assert.equal(await translateRobotHeadline(original,{request:async()=>({ok:true,json:async()=>[[['Untranslated text']]]})}),null);
 assert.equal(await translateRobotHeadline(original,{request:async()=>{throw Error('unavailable');}}),null);
});

test('English messages require a Korean title before any Telegram request',async()=>{
 let called=false;
 const result=await sendTelegramNews(config,{...article('en'),title:'Robot production expands'},{request:async()=>{called=true;}});
 assert.equal(called,false);assert.equal(result.status,'retry');
});

test('translated headlines use concise news wording while preserving amounts and company names',()=>{
 assert.equal(koreanNewsHeadline('Asylon Robotics, 항공기 점검 로봇 개발을 위한 200만 달러 계약을 발표했습니다.'),
   'Asylon Robotics, 항공기 점검 로봇 개발을 위한 200만 달러 계약 발표');
 assert.equal(koreanNewsHeadline('테슬라, 옵티머스 생산을 확대합니다. 주문 1,000대를 확보했습니다.'),
   '테슬라, 옵티머스 생산 확대… 주문 1,000대를 확보');
 assert.equal(koreanNewsHeadline('Acme Inc., 3.8억 달러 투자와 12.5% 성장을 목표로 합니다.'),
   'Acme Inc., 3.8억 달러 투자와 12.5% 성장 목표');
});

test('headline style retains forecasts, plans, denials, attribution and quotations',()=>{
 for(const [input,expected] of [
   ['내년 로봇 생산이 두 배로 늘어날 것으로 예상됩니다.','내년 로봇 생산이 두 배로 늘어날 것으로 예상'],
   ['2027년 로봇 500대를 공급할 계획입니다.','2027년 로봇 500대를 공급할 계획'],
   ['회사는 공급 계약을 체결하지 않았습니다.','회사는 공급 계약을 체결하지 않아'],
   ['로봇은 향후 생산에 투입될 수 있습니다.','로봇은 향후 생산에 투입될 수 있어'],
   ['업체는 “세계 최초입니다”라고 주장했습니다.','업체는 “세계 최초입니다”라고 주장'],
   ['CEO는 "투자하지 않습니다"라고 밝혔습니다.','CEO는 "투자하지 않습니다"라고 밝혀'],
   ['테슬라의 목표는 현실적입니까?','테슬라의 목표는 현실적입니까?'],
   ['미래 기술을 향한 안전한 첫걸음','미래 기술을 향한 안전한 첫걸음']
 ]) assert.equal(koreanNewsHeadline(input),expected);
});

test('sending applies news style to cached translations without changing native Korean headlines',async()=>{
 const texts=[];
 const request=async(url,options)=>{texts.push(JSON.parse(options.body).text);return {ok:true,json:async()=>({ok:true,result:{message_id:texts.length}})};};
 const titleKo='로봇 기업, 200만 달러 계약을 발표했습니다.';
 await sendTelegramNews(config,{...article('cached'),title:'Robot firm announces a $2 million contract',titleKo},{request});
 await sendTelegramNews(config,{...article('native'),title:titleKo},{request});
 assert.ok(texts[0].includes('로봇 기업, 200만 달러 계약 발표'));
 assert.ok(!texts[0].includes('발표했습니다'));
 assert.ok(texts[1].includes(titleKo));
});

test('translation outages queue English articles without blocking Korean articles, then recover after restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-translation-'));let clock=now,translations=0;const texts=[],links=[];
 const english={...article('en'),title:'Tesla expands Optimus production',region:'GL'};
 const options={directory,loadConfig:async()=>config,clock:()=>clock,wait:async()=>{},
  translate:async()=>{translations++;return translations===1?null:'테슬라, 옵티머스 생산 확대';},
  request:async(url,request)=>{const body=JSON.parse(request.body);texts.push(body.text);links.push(body.entities[0].url);return {ok:true,json:async()=>({ok:true,result:{message_id:texts.length}})};}};
 const data={alerts:[english,article('kr')]};
 let notifier=new RobotTelegramNotifier(options);await notifier.update(data);await notifier.update(data);
 assert.equal(translations,1);assert.equal(texts.length,1);assert.equal(links[0],article('kr').url);
 clock+=301000;notifier=new RobotTelegramNotifier(options);await notifier.update(data);
 assert.equal(texts.length,2);assert.ok(texts[1].includes('테슬라, 옵티머스 생산 확대'));
 assert.ok(!texts[1].includes(english.title));assert.ok(!texts[1].includes(english.url));assert.equal(links[1],english.url);
 await new RobotTelegramNotifier(options).update(data);assert.equal(texts.length,2);
});

test('translated titles persist through Telegram rate limits and restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'robot-telegram-translated-retry-'));let clock=now,translations=0,calls=0;
 const options={directory,loadConfig:async()=>config,clock:()=>clock,wait:async()=>{},
  translate:async()=>{translations++;return '로봇 생산 확대';},
  request:async()=>{calls++;return calls===1?{ok:false,json:async()=>({ok:false,error_code:429,parameters:{retry_after:60}})}:{ok:true,json:async()=>({ok:true,result:{message_id:1}})};}};
 const data={alerts:[{...article('en'),title:'Robot production expands'}]};
 await new RobotTelegramNotifier(options).update(data);
 clock+=61000;await new RobotTelegramNotifier(options).update(data);
 assert.equal(calls,2);assert.equal(translations,1);
});
