import {renderManufacturerMap} from './robot-manufacturers.js';
import {esc,initTheme,loadJson,fmtEok,fmtPct,signClass,fmtKst} from './common.js';
initTheme();
const root=document.querySelector('#robot-page'),page=root.dataset.page;
const money=n=>n==null?'—':fmtEok(n)+'원';
const safeLink=url=>/^https?:\/\//.test(url)?esc(url):'#';
const [snapshot,content]=await Promise.all([loadJson('data/snapshot.json'),loadJson('data/robot-content.json')]);
const byId=new Map(snapshot.stocks.map(s=>[s.id,s]));
function stockCards(groups){return groups.map(group=>`<section class="robot-block"><h2>${esc(group.title)}</h2><div class="robot-stock-grid">${group.ids.map(id=>{
  const s=byId.get(id);if(!s)return'';
  return `<a class="robot-stock" href="${safeLink(s.url)}" target="_blank" rel="noopener"><span>${esc(s.name)} <small>${esc(s.id)}${content.componentLabels?.[id]?' · '+esc(content.componentLabels[id]):''}</small></span><b>${money(s.q?.capKrw)}</b><small class="${signClass(s.q?.chg)}">${fmtPct(s.q?.chg)} · ${esc(s.q?.at?.slice(0,10)||'')}</small></a>`;
}).join('')}</div></section>`).join('');}
if(page==='positions'){
  let theme='subsectors';
  const draw=()=>{root.innerHTML=`<h1>로봇 밸류체인</h1><p class="robot-intro">국내 ${snapshot.stocks.filter(s=>s.kind==='KR').length}종목은 소섹터와 별도 관리 그룹에 한 번씩만 표시합니다. 산업용·휴머노이드는 중복 가능한 별도 관찰 태그입니다. 분류는 특정 고객사 납품 확정을 뜻하지 않습니다. <a href="subsectors.html">소섹터 지수·거래대금 ↗</a></p><div class="seg-switch robot-switch" role="group" aria-label="밸류체인 분류"><button data-chain="subsectors" aria-pressed="${theme==='subsectors'}">소섹터</button><button data-chain="industrial" aria-pressed="${theme==='industrial'}">산업용</button><button data-chain="humanoid" aria-pressed="${theme==='humanoid'}">휴머노이드</button></div>${stockCards(content.valueChains[theme])}`;};
  root.addEventListener('click',e=>{const b=e.target.closest('[data-chain]');if(b){theme=b.dataset.chain;draw();}});draw();
} else if(page==='autonomy') {
  const basket=snapshot.stocks.filter(s=>s.kind==='KR'&&s.seg==='autonomy');
  const included=new Set(basket.map(s=>s.id));
  const related=content.autonomy.map(g=>({...g,ids:g.ids.filter(id=>!included.has(id))})).filter(g=>g.ids.length);
  root.innerHTML=`<h1>자율주행</h1>
    <p class="robot-intro">국내 ${basket.length}종목의 일간 수익률을 동일가중으로 평균해 누적합니다. 시세 갱신 ${esc(fmtKst(snapshot.generatedAt))} KST</p>
    <p class="robot-intro"><a href="subsectors.html?focus=autonomy">자율주행 지수·시총·거래대금 ↗</a>　<a href="index.html?subsector=autonomy">구성종목 비교 ↗</a></p>
    ${stockCards([{title:'지수 구성종목 · '+basket.length+'개사',ids:[...included]}])}
    <h2>관련 기업</h2><p class="robot-intro">아래 기업은 자율주행 지수에서 제외합니다. 분류만으로 공급 관계가 확정되지는 않습니다.</p>
    ${stockCards(related)}`;
} else if(page==='manufacturers') {
  renderManufacturerMap(root,snapshot,await loadJson('data/robot-manufacturers.json'));
}
