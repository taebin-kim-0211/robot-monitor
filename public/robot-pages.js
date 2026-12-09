import {esc,initTheme,loadJson,fmtEok,fmtPct,signClass,fmtKst} from './common.js';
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
}
