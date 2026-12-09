import {esc,initTheme,loadJson,fmtEok,fmtPct,signClass,fmtKst} from './common.js';
import {startQuoteFeed} from './lib/quote-feed.js';
initTheme();
const root=document.querySelector('#robot-page'),page=root.dataset.page;
const money=n=>n==null?'—':fmtEok(n)+'원';
const safeLink=url=>/^https?:\/\//.test(url)?esc(url):'#';
const [snapshot,content]=await Promise.all([loadJson('data/snapshot.json'),loadJson('data/robot-content.json')]);
const byId=new Map(snapshot.stocks.map(s=>[s.id,s]));
function stockCards(groups){return groups.map(group=>`<section class="robot-block"><h2>${esc(group.title)}</h2><div class="robot-stock-grid">${group.ids.map(id=>{
  const s=byId.get(id);if(!s)return'';
  return `<a class="robot-stock" href="${safeLink(s.url)}" target="_blank" rel="noopener"><span>${esc(s.name)} <small>${esc(s.id)}</small></span><b>${money(s.q?.capKrw)}</b><small class="${signClass(s.q?.chg)}">${fmtPct(s.q?.chg)} · ${esc(s.q?.at?.slice(0,10)||'')}</small></a>`;
}).join('')}</div></section>`).join('');}
if(page==='positions'){
  let theme='industrial';
  const draw=()=>{root.innerHTML=`<h1>로봇 밸류체인</h1><p class="robot-intro">산업용과 휴머노이드 관점으로 보는 현재 종목 목록. 공통 부품·기술은 양쪽에 중복 표시합니다. 관찰 분류는 특정 고객사 납품 확정을 뜻하지 않습니다.</p><div class="seg-switch robot-switch" role="group" aria-label="밸류체인 분류"><button data-chain="industrial" aria-pressed="${theme==='industrial'}">산업용</button><button data-chain="humanoid" aria-pressed="${theme==='humanoid'}">휴머노이드</button></div>${stockCards(content.valueChains[theme])}`;};
  root.addEventListener('click',e=>{const b=e.target.closest('[data-chain]');if(b){theme=b.dataset.chain;draw();}});draw();
} else if(page==='autonomy') {
  root.innerHTML=`<h1>자율주행</h1><p class="robot-intro">로봇주 목록에서 자율주행과 함께 살펴볼 기업을 모았습니다. 아래 부품군은 연구 관점의 분류이며 세부 고객사·공급 관계는 추가 확인 대상입니다.</p>${stockCards(content.autonomy)}`;
} else if(page==='manufacturers') {
  root.innerHTML='<h1>완성로봇사별</h1><p class="robot-intro">완성로봇사별 부품·소프트웨어 공급망을 정리할 공간입니다.</p><section class="robot-block robot-empty"><h2>세부 내용 준비 중</h2><p>완성로봇사와 연결 종목은 추후 지정합니다.</p></section>';
} else if(page==='events') {
  let filter='upcoming';
  function draw(){const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
    const events=content.events.filter(e=>filter==='all'||e.end>=today).sort((a,b)=>a.start.localeCompare(b.start));
    root.innerHTML=`<h1>로봇 주요 이벤트</h1><p class="robot-intro">행사 일자는 개최지 현지 기준. 범위 일정은 회사 목표이며 확정 날짜와 구분합니다. 확인 기준 ${esc(content.asOf)}.</p><div class="seg-switch robot-switch" role="group" aria-label="이벤트 기간"><button data-events="upcoming" aria-pressed="${filter==='upcoming'}">예정</button><button data-events="all" aria-pressed="${filter==='all'}">전체</button></div><div class="robot-events">${events.map(e=>`<article class="robot-event"><div class="robot-event-date">${esc(e.when)}<small>${esc(e.status)}</small></div><div><h2>${esc(e.title)}</h2><p>${esc(e.detail)}</p><div class="robot-tags">${e.stocks.map(s=>`<span>${esc(s)}</span>`).join('')}</div><a href="${safeLink(e.url)}" target="_blank" rel="noopener">${esc(e.source)} ↗</a></div></article>`).join('')||'<p>등록된 예정 일정이 없습니다.</p>'}</div>`;
  }root.addEventListener('click',e=>{const b=e.target.closest('[data-events]');if(b){filter=b.dataset.events;draw();}});draw();
} else if(page==='news') {
  const news=await loadJson('data/robot-news.json');let region='ALL',category='전체',query='',limit=60;
  root.innerHTML=`<h1>로봇 뉴스</h1><p class="robot-intro">산업용 로봇·휴머노이드·핵심부품 뉴스. 기사 제목을 누르면 원문을 엽니다. 자동 수집 확인 ${fmtKst(news.checkedAt,false)} KST${news.feeds.some(f=>!f.ok)?' · 일부 소스 수집 지연':''}.</p><div class="robot-news-tools"><div class="seg-switch" role="group" aria-label="뉴스 지역">${[['ALL','전체'],['KR','국내'],['GL','해외']].map(([id,name])=>`<button data-region="${id}" aria-pressed="${region===id}">${name}</button>`).join('')}</div><label>분류 <select id="news-category">${['전체','휴머노이드','산업용·자동화','부품','자율주행'].map(t=>`<option>${t}</option>`).join('')}</select></label><input type="search" id="news-search" aria-label="로봇 뉴스 검색" placeholder="기업·키워드 검색"></div><p id="news-count" role="status"></p><div id="robot-news-list"></div><button id="news-more" class="robot-more">더 보기</button>`;
  function draw(){const items=news.items.filter(i=>(region==='ALL'||i.region===region)&&(category==='전체'||i.category===category)&&[i.title,i.summary,i.source].join(' ').toLowerCase().includes(query.toLowerCase()));
    root.querySelector('#news-count').textContent=`${items.length}건 · 발행일 최신순`;
    root.querySelector('#robot-news-list').innerHTML=items.slice(0,limit).map(i=>`<article class="robot-news-item"><div class="robot-news-meta">${esc(i.date.slice(0,10))} · ${esc(i.source)} · ${i.region==='KR'?'국내':'해외'} <span>${esc(i.category)}</span></div><h2><a href="${safeLink(i.url)}" target="_blank" rel="noopener">${esc(i.title)} ↗</a></h2>${i.summary?`<p>${esc(i.summary)}</p>`:''}</article>`).join('')||'<p class="empty">조건에 맞는 로봇 뉴스가 없습니다.</p>';
    root.querySelector('#news-more').hidden=items.length<=limit;
    root.querySelectorAll('[data-region]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.region===region)));
  }
  root.addEventListener('click',e=>{const b=e.target.closest('[data-region]');if(b){region=b.dataset.region;limit=60;draw();}if(e.target.id==='news-more'){limit+=60;draw();}});
  root.querySelector('#news-category').addEventListener('change',e=>{category=e.target.value;limit=60;draw();});
  root.querySelector('#news-search').addEventListener('input',e=>{query=e.target.value;limit=60;draw();});draw();
}
