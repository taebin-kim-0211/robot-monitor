import {esc} from './common.js';

const evidenceLabel={official:'공식 발표',reported:'언론 보도',outlook:'참여 전망'};
const safeUrl=url=>/^https:\/\//.test(url||'')?esc(url):'#';
const groupColor=group=>/^#[0-9a-f]{6}$/i.test(group.color)?group.color:'#6ad6ff';

export function renderSupplyMap(root,maker,manufacturers,onMakerSelect,focusSelector=false){
  const groups=maker.supplyGroups.map((g,index)=>({...g,number:String(index+1).padStart(2,'0')}));
  const companyCount=new Set(groups.flatMap(g=>g.suppliers.map(s=>s.companyId))).size;
  const card=group=>{
    const sourceIds=[...new Set(group.suppliers.flatMap(s=>s.sources))];
    return `<article class="oem-supply-card" id="oem-supply-${esc(group.id)}" data-supply-card="${esc(group.id)}" style="--oem-accent:${groupColor(group)}">
      <h3><button type="button" data-supply-select="${esc(group.id)}" aria-pressed="false"><span>${group.number}</span>${esc(group.part)}<small>↗</small></button></h3>
      <ul>${group.suppliers.map(s=>`<li><div class="oem-supply-company"><strong>${esc(s.name)}</strong><span class="oem-evidence-badge ${esc(s.evidence)}" title="${esc(evidenceLabel[s.evidence])}">${esc(s.status)}</span></div><p>${esc(s.product)}</p>${s.relationship?`<small class="oem-supply-relationship">${esc(s.relationship)}</small>`:''}</li>`).join('')}</ul>
      <details data-supply-details="${esc(group.id)}"><summary>근거 · 확인 범위</summary><p>${esc(group.note)}</p><nav aria-label="${esc(group.part)} 근거 자료">${sourceIds.map(id=>{const s=maker.sources[id];return `<a href="${safeUrl(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)} <time>${esc(s.date)}</time> ↗</a>`;}).join('')}</nav></details>
    </article>`;
  };
  root.classList.add('oem-page');
  root.innerHTML=`
    <header class="oem-heading"><div><p class="oem-eyebrow">HUMANOID SUPPLY MAP</p><h1>완성로봇사별</h1></div><p>로봇의 부위에서 기업과 제품으로</p></header>
    <div class="oem-maker-switch" role="group" aria-label="완성로봇사 선택">${manufacturers.map(m=>`<button type="button" data-maker-select="${esc(m.id)}" aria-pressed="${m.id===maker.id}"><span>${esc(m.name)}</span><small>${esc(m.model)}</small></button>`).join('')}</div>
    <section class="oem-model" aria-labelledby="oem-model-title">
      <header class="oem-model-bar"><div class="oem-model-name"><span class="oem-maker">${esc(maker.name)}</span><h2 id="oem-model-title">${esc(maker.model)} <span>${esc(maker.modelKo)}</span></h2></div><div class="oem-map-tools"><span>연결 기업 <b>${companyCount}</b> · 부품 분야 <b>${groups.length}</b></span><button type="button" data-supply-reset aria-pressed="true">전체 연결</button></div></header>
      <div class="oem-supply-toolbar"><span>부위 번호를 클릭하면 공급 근거를 볼 수 있어요</span><div class="oem-supply-legend"><span class="official">공식 발표</span><span class="reported">언론 보도</span><span class="outlook">참여 전망</span></div><time>확인 ${esc(maker.reviewedAt)}</time></div>
      <div class="oem-supply-map" data-supply-selected="all">
        <div class="oem-supply-column oem-supply-left">${groups.filter(g=>g.side==='left').map(card).join('')}</div>
        <div class="oem-supply-figure"><div class="oem-supply-art"><img src="${esc(maker.image)}" width="1024" height="1536" alt="${esc(maker.name)} ${esc(maker.model)} 부품 공급 지도" fetchpriority="high">
          ${groups.filter(g=>g.anchor).map(g=>`<button type="button" class="oem-hotspot oem-supply-pin" data-supply-select="${esc(g.id)}" aria-pressed="false" aria-controls="oem-supply-${esc(g.id)}" aria-label="${esc(g.part)} 공급사와 근거 보기" style="left:${g.anchor.x}%;top:${g.anchor.y}%;--oem-accent:${groupColor(g)}"><span>${g.number}</span></button>`).join('')}
        </div><p class="oem-supply-model-label">${esc(maker.model.toUpperCase())}</p>${groups.filter(g=>!g.anchor).map(g=>`<button type="button" class="oem-supply-external" data-supply-select="${esc(g.id)}" aria-pressed="false" aria-controls="oem-supply-${esc(g.id)}" style="--oem-accent:${groupColor(g)}"><span>${g.number}</span> ${esc(g.part)} · 비에이치 EVS ↗</button>`).join('')}</div>
        <div class="oem-supply-column oem-supply-right">${groups.filter(g=>g.side==='right').map(card).join('')}</div>
      </div>
      <footer class="oem-map-footnote"><p>${esc(maker.note)}</p><a href="${safeUrl(maker.modelUrl)}" target="_blank" rel="noopener noreferrer">${esc(maker.name)} 모델 정보 ↗</a></footer>
      <p class="oem-art-note">사용자 제공 사진을 참고한 설명용 라인아트 · 10개 기업에는 공급 보도와 참여 전망이 포함됩니다.</p>
      <p class="oem-screen-reader" data-supply-announcement aria-live="polite"></p>
    </section>`;
  const select=(id,scroll=false)=>{
    root.querySelector('.oem-supply-map').dataset.supplySelected=id;
    root.querySelectorAll('[data-supply-card]').forEach(el=>el.classList.toggle('is-selected',el.dataset.supplyCard===id));
    root.querySelectorAll('[data-supply-select]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.supplySelect===id)));
    root.querySelectorAll('[data-supply-details]').forEach(el=>{el.open=el.dataset.supplyDetails===id;});
    root.querySelector('[data-supply-reset]').setAttribute('aria-pressed',String(id==='all'));
    const group=groups.find(g=>g.id===id);
    root.querySelector('[data-supply-announcement]').textContent=group?`${group.part}: ${group.suppliers.map(s=>s.name).join(', ')} 공급 근거 표시`:'전체 연결 표시';
    if(scroll&&group&&matchMedia('(max-width:1000px)').matches){
      root.querySelector(`[data-supply-card="${id}"]`).scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});
    }
  };
  root.onclick=event=>{
    const makerButton=event.target.closest('[data-maker-select]');
    if(makerButton){const id=makerButton.dataset.makerSelect;history.replaceState(null,'','#'+encodeURIComponent(id));onMakerSelect(id,true);return;}
    const selected=event.target.closest('[data-supply-select]');
    if(selected){select(selected.dataset.supplySelect,selected.classList.contains('oem-supply-pin')||selected.classList.contains('oem-supply-external'));return;}
    if(event.target.closest('[data-supply-reset]'))select('all');
  };
  root.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();select('all');}};
  if(focusSelector)root.querySelector(`[data-maker-select="${maker.id}"]`)?.focus({preventScroll:true});
}
