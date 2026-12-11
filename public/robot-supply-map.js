import {esc} from './common.js';
import {actuatorGroups,renderActuatorDetail,selectActuatorPart} from './robot-actuator-detail.js';

import {renderEvidenceBadge,renderEvidenceLegend} from './lib/robot-evidence.js';
const safeUrl=url=>/^https:\/\//.test(url||'')?esc(url):'#';
const groupColor=group=>/^#[0-9a-f]{6}$/i.test(group.color)?group.color:'#6ad6ff';

export function renderSupplyMap(root,maker,manufacturers,onMakerSelect,focusSelector=false){
  const componentGroups=new Map(actuatorGroups(maker).map(g=>[g.id,g]));
  maker={...maker,supplyGroups:maker.supplyGroups.map(g=>componentGroups.get(g.id)||g)};
  const groups=maker.supplyGroups.map((g,index)=>({...g,number:String(index+1).padStart(2,'0')}));
  const companyCount=new Set(groups.flatMap(g=>g.suppliers.map(s=>s.companyId))).size;
  const card=group=>{
    const sourceIds=[...new Set([...(group.sources||[]),...group.suppliers.flatMap(s=>s.sources)])];
    return `<article class="oem-supply-card" id="oem-supply-${esc(group.id)}" data-supply-card="${esc(group.id)}" style="--oem-accent:${groupColor(group)}">
      <h3><button type="button" data-supply-select="${esc(group.id)}" aria-pressed="false"><span>${group.number}</span>${esc(group.part)}<small>↗</small></button></h3>
      ${group.suppliers.length?`<ul>${group.suppliers.map(s=>`<li><div class="oem-supply-company"><strong>${s.stockId?`<a href="index.html?q=${encodeURIComponent(s.name)}">${esc(s.name)} ↗</a>`:esc(s.name)}</strong>${renderEvidenceBadge(s.evidence)}</div><p>${esc(s.product)} <span class="oem-supply-stage">${esc(s.status)}</span></p>${s.parentStockId?`<a class="oem-supply-relationship" href="index.html?q=${encodeURIComponent(s.parentStockId)}">상장 모회사 종목 보기 ↗</a>`:''}${s.listingNote?`<small class="oem-supply-relationship">${esc(s.listingNote)}</small>`:''}${s.relationship?`<small class="oem-supply-relationship">${esc(s.relationship)}</small>`:''}</li>`).join('')}</ul>`:`<p class="oem-supply-unconfirmed">${esc(group.emptyLabel||'협력업체 미정')}</p>`}
      ${group.detail==='actuator'?`<button type="button" class="oem-structure-button" data-actuator-open="${esc(group.id)}" aria-haspopup="dialog">구조 확대 <span aria-hidden="true">↗</span></button>`:''}
      <details data-supply-details="${esc(group.id)}"><summary>근거 · 확인 범위</summary><p>${esc(group.note)}</p><nav aria-label="${esc(group.part)} 근거 자료">${sourceIds.map(id=>{const s=maker.sources[id];return s.url?`<a href="${safeUrl(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)} <time>${esc(s.date)}</time> ↗</a>`:`<span class="oem-source-note">${esc(s.label)} <time>${esc(s.date)}</time></span>`;}).join('')}</nav></details>
    </article>`;
  };
  root.classList.add('oem-page');
  root.innerHTML=`
    <header class="oem-heading"><div><p class="oem-eyebrow">HUMANOID SUPPLY MAP</p><h1>완성로봇사별</h1></div><p>로봇의 부위에서 기업과 제품으로</p></header>
    <div class="oem-maker-switch" role="group" aria-label="완성로봇사 선택">${manufacturers.map(m=>`<button type="button" data-maker-select="${esc(m.id)}" aria-pressed="${m.id===maker.id}"><span>${esc(m.name)}</span><small>${esc(m.model)}</small></button>`).join('')}</div>
    <section class="oem-model" aria-labelledby="oem-model-title">
      <header class="oem-model-bar"><div class="oem-model-name"><span class="oem-maker">${esc(maker.name)}</span><h2 id="oem-model-title">${esc(maker.model)} <span>${esc(maker.modelKo)}</span></h2></div><div class="oem-map-tools"><span>연결 기업 <b>${companyCount}</b> · 부품 분야 <b>${groups.length}</b></span><button type="button" data-supply-reset aria-pressed="true">전체 연결</button></div></header>
      ${maker.announcement?`<div class="oem-supply-summary"><p>${esc(maker.summary)}</p><div>${renderEvidenceBadge(maker.announcement.evidence)}<span>${esc(maker.status)}</span><a href="${safeUrl(maker.announcement.source.url)}" target="_blank" rel="noopener noreferrer">${esc(maker.announcement.source.label)} · ${esc(maker.announcement.source.date)} ↗</a></div></div>`:''}
      ${maker.supplyContext?`<p class="oem-supply-context">${esc(maker.supplyContext)}</p>`:''}
      <div class="oem-supply-toolbar"><span>${groups.some(g=>g.detail==='actuator')?'구동 부위를 클릭하면 부품 구조를 확대해 볼 수 있어요':'부위 번호를 클릭하면 공급 근거를 볼 수 있어요'}</span>${renderEvidenceLegend()}<time>확인 ${esc(maker.reviewedAt)}</time></div>
      <div class="oem-supply-map" data-supply-selected="all">
        <div class="oem-supply-column oem-supply-left">${groups.filter(g=>g.side==='left').map(card).join('')}</div>
        <div class="oem-supply-figure"><div class="oem-supply-art"><img src="${esc(maker.image)}" width="1024" height="1536" alt="${esc(maker.name)} ${esc(maker.model)} ${maker.imageKind==='placeholder'?'임시 콘셉트 · 실제 외형 아님':'부품 공급 지도'}" fetchpriority="high">
          ${groups.filter(g=>g.anchor).map(g=>`<button type="button" class="oem-hotspot oem-supply-pin" data-supply-select="${esc(g.id)}" aria-pressed="false" aria-controls="oem-supply-${esc(g.id)}" aria-label="${esc(g.part)} 공급사와 근거 보기" style="left:${g.anchor.x}%;top:${g.anchor.y}%;--oem-accent:${groupColor(g)}"><span>${g.number}</span></button>`).join('')}
        </div><p class="oem-supply-model-label${maker.imageKind==='placeholder'?' oem-concept-label':''}">${maker.imageKind==='placeholder'?'임시 콘셉트 · 실제 외형 아님':esc(maker.model.toUpperCase())}</p>${groups.filter(g=>!g.anchor).map(g=>`<button type="button" class="oem-supply-external" data-supply-select="${esc(g.id)}" aria-pressed="false" aria-controls="oem-supply-${esc(g.id)}" style="--oem-accent:${groupColor(g)}"><span>${g.number}</span> ${esc(g.part)} · ${esc(g.suppliers.map(s=>s.name).join(' · '))} ↗</button>`).join('')}</div>
        <div class="oem-supply-column oem-supply-right">${groups.filter(g=>g.side==='right').map(card).join('')}</div>
      </div>
      <footer class="oem-map-footnote"><p>${esc(maker.note)}</p><a href="${safeUrl(maker.modelUrl)}" target="_blank" rel="noopener noreferrer">${esc(maker.name)} 모델 정보 ↗</a></footer>
      <p class="oem-art-note">${maker.imageKind==='placeholder'?'여러 휴머노이드의 디자인 요소를 조합한 임시 콘셉트 · 실제 제품 외형 아님':'사용자 제공 사진을 참고한 설명용 라인아트 · 실제 설계도 아님'} · 연결 기업 ${companyCount}개는 공식 발표·언론 보도·IR 소통·참여 전망으로 구분합니다.</p>
      <p class="oem-screen-reader" data-supply-announcement aria-live="polite"></p>
    </section>${groups.some(g=>g.detail==='actuator')?'<dialog class="actuator-detail" aria-labelledby="actuator-detail-title"></dialog>':''}`;
  const select=(id,scroll=false)=>{
    root.querySelector('.oem-supply-map').dataset.supplySelected=id;
    root.querySelectorAll('[data-supply-card]').forEach(el=>el.classList.toggle('is-selected',el.dataset.supplyCard===id));
    root.querySelectorAll('[data-supply-select]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.supplySelect===id)));
    root.querySelectorAll('[data-supply-details]').forEach(el=>{el.open=el.dataset.supplyDetails===id;});
    root.querySelector('[data-supply-reset]').setAttribute('aria-pressed',String(id==='all'));
    const group=groups.find(g=>g.id===id);
    root.querySelector('[data-supply-announcement]').textContent=group?`${group.part}: ${group.suppliers.length?group.suppliers.map(s=>s.name).join(', ')+' 공급 근거 표시':group.emptyLabel||'협력업체 미정'}`:'전체 연결 표시';
    if(scroll&&group&&matchMedia('(max-width:1000px)').matches){
      root.querySelector(`[data-supply-card="${id}"]`).scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});
    }
  };
  const dialog=root.querySelector('.actuator-detail');
  let detailOpener=null;
  const closeDetail=()=>{if(!dialog?.open)return;dialog.close();if(detailOpener?.isConnected)detailOpener.focus({preventScroll:true});};
  const openDetail=(id,trigger)=>{
    if(!dialog||!groups.some(g=>g.id===id&&g.detail==='actuator'))return;
    detailOpener=trigger;dialog.innerHTML=renderActuatorDetail(maker);
    selectActuatorPart(dialog,maker,id==='reducers'?'reducer':'all');
    dialog.showModal();
  };
  if(dialog)dialog.addEventListener('cancel',event=>{event.preventDefault();closeDetail();});
  root.onclick=event=>{
    if(event.target===dialog||event.target.closest('[data-actuator-close]')){closeDetail();return;}
    const component=event.target.closest('[data-actuator-part]');
    if(component){selectActuatorPart(dialog,maker,component.dataset.actuatorPart);return;}
    const detailTrigger=event.target.closest('[data-actuator-open]');
    if(detailTrigger){select(detailTrigger.dataset.actuatorOpen);openDetail(detailTrigger.dataset.actuatorOpen,detailTrigger);return;}
    const makerButton=event.target.closest('[data-maker-select]');
    if(makerButton){const id=makerButton.dataset.makerSelect;history.replaceState(null,'','#'+encodeURIComponent(id));onMakerSelect(id,true);return;}
    const selected=event.target.closest('[data-supply-select]');
    if(selected){const id=selected.dataset.supplySelect;const detail=groups.find(g=>g.id===id)?.detail==='actuator';select(id,!detail&&(selected.classList.contains('oem-supply-pin')||selected.classList.contains('oem-supply-external')));if(detail)openDetail(id,selected);return;}
    if(event.target.closest('[data-supply-reset]'))select('all');
  };
  root.onkeydown=event=>{const component=event.target.closest?.('[data-actuator-part][role="button"]');if(component&&(event.key==='Enter'||event.key===' ')){event.preventDefault();selectActuatorPart(dialog,maker,component.dataset.actuatorPart);return;}if(event.key==='Escape'){event.preventDefault();if(dialog?.open)closeDetail();else select('all');}};
  if(focusSelector)root.querySelector(`[data-maker-select="${maker.id}"]`)?.focus({preventScroll:true});
}
