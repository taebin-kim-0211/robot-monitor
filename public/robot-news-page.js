import {esc,initTheme,fmtKst,loadJson} from './common.js';
import {watchRobotNews} from './lib/robot-news-feed.js';
import {robotPublishedAt,ROBOT_NEWS_DAY} from './lib/robot-news.js';
initTheme();
const root=document.querySelector('#robot-page');
let news,region='KR',category='전체',period=7,query='',limit=15,dayLimit=10;
const link=item=>`<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ↗</a>`;
function clock(item){return item.dayOnly||item.date.length===10?esc(item.date.slice(0,10))+' · 시각 미공개':fmtKst(item.date)+' KST'+(item.dateKind==='naver-provided'?' · 네이버 제공 시각':'');}
const row=item=>`<article class="robot-headline"><time>${clock(item)}</time><div><h3>${link(item)}</h3><p>${item.region==='KR'?'국내':'해외'} · ${esc(item.source)} <span>${esc(item.category)}</span></p>${item.summary?`<p class="robot-story-note">${esc(item.summary)}</p>`:''}</div></article>`;
root.innerHTML=`<header class="robot-news-mast"><h1>국내외 로봇 브리핑</h1><nav aria-label="브리핑 바로가기"><a href="#day-wire-title">24시간 뉴스</a><a href="#robot-key-title">주요 보도</a><a href="#robot-library">기사 검색 ↓</a></nav></header>
<p id="robot-news-status" class="robot-intro" role="status">뉴스를 불러오는 중입니다.</p>
<div class="robot-briefing-grid"><section aria-labelledby="day-wire-title"><h2 id="day-wire-title">최근 24시간 뉴스</h2><div id="robot-day-wire"></div><button id="day-more" class="robot-more" hidden>24시간 뉴스 더 보기</button></section>
<aside><section aria-labelledby="robot-key-title"><h2 id="robot-key-title">주요 로봇 보도</h2><p class="robot-intro">확인한 보도와 회사 발표 · 발행일 표시</p><div id="robot-key-stories"></div></section><section class="robot-upcoming"><h2>다가오는 주요 이벤트</h2><div id="robot-news-events"></div><a href="events.html">일정 전체 보기 →</a></section></aside></div>
<section id="robot-library" aria-labelledby="robot-library-title"><header class="robot-library-head"><h2 id="robot-library-title">지역별 기사 검색</h2><div class="seg-switch" role="group" aria-label="뉴스 지역"><button data-region="KR" aria-pressed="true">국내</button><button data-region="GL" aria-pressed="false">해외</button><button data-region="ALL" aria-pressed="false">전체</button></div></header>
<div class="robot-news-tools"><label>분류 <select id="news-category">${['전체','휴머노이드','산업용·자동화','부품','자율주행'].map(c=>`<option>${c}</option>`).join('')}</select></label><input type="search" id="news-search" aria-label="로봇 뉴스 검색" placeholder="기업·키워드 검색"><select id="news-period" aria-label="기사 기간"><option value="7">최근 7일</option><option value="30">최근 30일</option><option value="0">전체 수집 기간</option></select></div><p id="news-count" role="status"></p><div id="robot-news-list"></div><button id="news-more" class="robot-more" hidden>기사 더 보기</button></section>
<details class="robot-news-method"><summary>수집·알림 기준</summary><p>네이버 뉴스 검색과 국내·해외 Google 뉴스 RSS, The Robot Report에서 로봇 관련 제목을 선별합니다. 제목 또는 원문 주소가 같은 기사는 합치지만 표현과 주소가 다른 후속 기사는 남을 수 있으므로 기사 수는 사건 수와 다릅니다.</p><p>서버는 약 1분 간격으로 수집하고 이 화면은 30초마다 확인합니다. 각 소스의 최초 수집은 기준 목록으로 저장하며 이후 처음 발견한 최근 6시간 이내 기사만 새 알림 대상입니다. 최근 45분 감지 목록을 표시하고 읽은 알림은 이 브라우저에서 다시 띄우지 않습니다. 페이지를 닫으면 팝업도 중단됩니다.</p><p>네이버 검색 기사는 네이버에 제공된 시각을 표시하며 원문 최초 발행 시각과 다를 수 있습니다. 시각이 없는 보도는 날짜만 표시합니다. 수집 실패 때는 마지막 자료와 그 시각을 유지합니다. 주요 보도와 이벤트 해설은 선별 등록 자료입니다.</p></details>`;
function draw(){
  if(!news)return;
  const now=Date.now(),items=news.items;
  const fresh=Date.parse(news.updatedAt)>now-5*60000;
  document.querySelector('#robot-news-status').textContent=`마지막 수집 ${news.updatedAt?fmtKst(news.updatedAt)+' KST':'확인 대기'} · ${items.length}건 보관${news.connected&&fresh?' · 자동 갱신 연결':' · 마지막 저장 자료'}${news.feeds?.some(f=>!f.ok)?' · 일부 소스 수집 지연':''}`;
  const day=items.filter(i=>!i.dayOnly&&i.date.length>10&&robotPublishedAt(i)>=now-ROBOT_NEWS_DAY&&robotPublishedAt(i)<=now);
  document.querySelector('#robot-day-wire').innerHTML=day.slice(0,dayLimit).map(row).join('')||'<p class="empty">최근 24시간 안에 수집된 기사가 없습니다.</p>';
  document.querySelector('#day-more').hidden=day.length<=dayLimit;
  document.querySelector('#robot-key-stories').innerHTML=items.filter(i=>i.curated).slice(0,4).map(row).join('')||'<p class="empty">등록된 주요 보도가 없습니다.</p>';
  const filtered=items.filter(i=>(region==='ALL'||i.region===region)&&(category==='전체'||i.category===category)&&(!period||robotPublishedAt(i)>=now-period*ROBOT_NEWS_DAY)&&[i.title,i.summary,i.source].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  document.querySelector('#news-count').textContent=`${filtered.length}건 · 기사 시각 최신순`;
  document.querySelector('#robot-news-list').innerHTML=filtered.slice(0,limit).map(row).join('')||'<p class="empty">조건에 맞는 기사가 없습니다.</p>';
  document.querySelector('#news-more').hidden=filtered.length<=limit;
  root.querySelectorAll('[data-region]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.region===region)));
}
root.addEventListener('click',e=>{const b=e.target.closest('[data-region]');if(b){region=b.dataset.region;limit=15;draw();}if(e.target.id==='news-more'){limit+=15;draw();}if(e.target.id==='day-more'){dayLimit+=10;draw();}});
document.querySelector('#news-category').addEventListener('change',e=>{category=e.target.value;limit=15;draw();});
document.querySelector('#news-period').addEventListener('change',e=>{period=Number(e.target.value);limit=15;draw();});
document.querySelector('#news-search').addEventListener('input',e=>{query=e.target.value;limit=15;draw();});
watchRobotNews(data=>{news=data;draw();});
setTimeout(()=>{if(!news)document.querySelector('#robot-news-status').textContent='뉴스를 불러오지 못했습니다. 자동으로 다시 확인합니다.';},16000);
const content=await loadJson('data/robot-content.json');
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
document.querySelector('#robot-news-events').innerHTML=content.events.filter(e=>e.end>=today).sort((a,b)=>Number(a.flexible)-Number(b.flexible)||a.start.localeCompare(b.start)).slice(0,4).map(e=>`<p><small>${esc(e.when)} · ${esc(e.status)}</small><a href="events.html#event-${esc(e.id)}">${esc(e.title)}</a></p>`).join('');
