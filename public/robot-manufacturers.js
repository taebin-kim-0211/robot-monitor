import {esc} from './common.js';
import {renderSupplyMap} from './robot-supply-map.js';
import {renderEvidenceBadge,renderEvidenceLegend} from './lib/robot-evidence.js';

const safeLink=url=>/^https?:\/\//.test(url||'')?esc(url):'#';
const field=value=>value?esc(value):'<span class="oem-unfilled">입력 예정</span>';

function renderHandDetail(maker){
  const fingers=[{x:126,y:100,h:157},{x:177,y:61,h:190},{x:228,y:80,h:174},{x:279,y:124,h:142}];
  return `<section class="oem-detail" id="oem-hand-detail" aria-labelledby="oem-detail-title" hidden data-component="hand">
    <header class="oem-detail-header"><div><p class="oem-eyebrow">COMPONENT CLOSE-UP</p><h3 id="oem-detail-title" tabindex="-1">손 · 손목 확대 <small>구조 개념도</small></h3></div><div class="oem-detail-actions"><button type="button" data-detail-close aria-label="손 확대 닫기">닫기 <span aria-hidden="true">×</span></button></div></header>
    <div class="oem-detail-body">
      <div class="oem-hand-visual">
        <div class="oem-hand-crop" aria-hidden="true"><svg viewBox="585 705 125 190"><image href="${esc(maker.image)}" width="1024" height="1536"/></svg><span>손 확대</span></div>
        <svg class="oem-hand-diagram" viewBox="0 0 460 540" role="img" aria-labelledby="oem-diagram-hand-title oem-diagram-hand-desc">
          <title id="oem-diagram-hand-title">손의 센서 회로와 관절 완충재 개념도</title><desc id="oem-diagram-hand-desc">금색은 디케이티의 센서용 FPCA 적용 예시, 초록색은 아이씨에이치의 PU 폼 완충층 적용 예시입니다. 실제 옵티머스 내부 설계나 부품 개수를 나타내지 않습니다.</desc>
          <defs><pattern id="oem-detail-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#152b3d" stroke-width=".5"/></pattern><linearGradient id="oem-hand-fill" x2="1" y2="1"><stop stop-color="#17334b" stop-opacity=".65"/><stop offset="1" stop-color="#07131f" stop-opacity=".25"/></linearGradient></defs>
          <rect width="460" height="540" fill="url(#oem-detail-grid)"/>
          <g class="oem-hand-shell" fill="url(#oem-hand-fill)" stroke="#65bfe9" stroke-width="1.6">
            <path d="M122 250Q109 260 111 300L124 350 170 421H283L319 353 326 267Q320 251 305 250Z"/>
            <path d="M169 421L161 494Q219 514 292 494L283 421Z"/>
            ${fingers.map(f=>`<rect x="${f.x}" y="${f.y}" width="38" height="${f.h}" rx="18"/><path d="M${f.x+3} ${f.y+f.h*.38}h32M${f.x+3} ${f.y+f.h*.72}h32"/>`).join('')}
            <path d="M127 359L82 321 58 273Q51 252 66 245 80 240 91 255L117 295 151 310Z"/>
            <path d="M147 285L178 307H269L300 280M170 421L186 388H266L283 421M173 453H284" fill="none" opacity=".5"/>
          </g>
          <g class="oem-foam-layer" fill="#76d5b4" fill-opacity=".28" stroke="#76d5b4" stroke-width="2">
            ${fingers.map(f=>`<rect x="${f.x-2}" y="${Math.round(f.y+f.h*.72-6)}" width="42" height="12" rx="5"/>`).join('')}
            <path d="M174 429H279V444H174Z"/><path d="M90 289L110 313 101 321 80 298Z"/>
          </g>
          <g class="oem-fpca-layer" fill="none" stroke="#efb866" stroke-width="3" stroke-linejoin="round">
            <path d="M217 487V377M226 487V377M235 487V377"/>
            ${fingers.map((f,i)=>`<path d="M${199+i*17} 333V300L${f.x+19} 280V${f.y+24}"/><rect x="${f.x+10}" y="${f.y+13}" width="18" height="24" rx="4" fill="#493b23" stroke-width="1.5"/><path d="M${f.x+15} ${f.y+20}h8m-8 5h8" stroke-width="1"/>`).join('')}
            <path d="M199 352H164L113 317 75 267"/>
            <rect x="190" y="333" width="64" height="46" rx="6" fill="#423722" stroke-width="1.5"/>
            <rect x="204" y="344" width="35" height="22" rx="3" fill="#d9aa59" fill-opacity=".25" stroke-width="1"/>
          </g>
          <g class="oem-diagram-label" font-family="inherit" font-size="12"><path d="M319 186H365V163" fill="none" stroke="#efb866"/><circle cx="319" cy="186" r="3" fill="#efb866"/><text x="348" y="145" fill="#efb866">센서·회로</text><path d="M319 220H365V270" fill="none" stroke="#76d5b4"/><circle cx="319" cy="220" r="3" fill="#76d5b4"/><text x="348" y="290" fill="#76d5b4">관절 완충</text><text x="335" y="482" fill="#7796ab" font-size="10">손목</text><path d="M293 477H323" stroke="#51738b"/></g>
        </svg>
        <div class="oem-component-switch" role="group" aria-label="확대도에서 강조할 부품"><button type="button" data-component-select="hand" aria-pressed="true"><i class="oem-legend-fpca"></i>센서 회로</button><button type="button" data-component-select="hand-foam" aria-pressed="false"><i class="oem-legend-foam"></i>완충 소재</button><button type="button" data-component-select="all" aria-pressed="false">모두</button></div>
      </div>
      <div class="oem-detail-copy">
        <article class="oem-part-explainer oem-hand" data-component-card="hand"><p class="oem-detail-company">02 · 디케이티 <span>센서 기판 샘플 평가</span></p><h4>센서용 FPCA</h4><p class="oem-detail-lead">손의 전자부품을 연결하는 유연 회로 모듈</p><dl><div><dt>어디에</dt><dd>손가락 센서와 손 내부 회로를 잇는 부위의 적용 예시</dd></div><div><dt>무슨 역할</dt><dd>휘어지는 기판에 센서·IC 등을 실장해 신호와 전원이 오가도록 연결</dd></div><div><dt>제조 역할</dt><dd>비에이치의 FPCB 기판 → 디케이티의 부품 실장·모듈 조립</dd></div></dl><p class="oem-detail-status">공개 자료는 휴머노이드 센서·컨트롤러 기판의 샘플 평가 단계. 옵티머스 손 내부의 구체적 위치·채택 범위는 미공개.</p><a href="https://file.hanaw.com/download/research/FileServer/WEB/info/small_cap/2026/11/16/261117_DKT_F.pdf#page=3" target="_blank" rel="noopener noreferrer">회사 제품 자료 · 하나증권 11/17 ↗</a></article>
        <article class="oem-part-explainer oem-hand-foam" data-component-card="hand-foam"><p class="oem-detail-company">03 · 아이씨에이치 <span>양산 공급 중</span></p><h4>폴리우레탄(PU) 폼</h4><p class="oem-detail-lead">관절 사이에서 충격을 흡수하는 완충 소재</p><dl><div><dt>어디에</dt><dd>손가락·손목 관절 사이의 완충층 적용 예시</dd></div><div><dt>무슨 역할</dt><dd>반복 움직임에서 충격·진동을 줄이고 주변 부품을 보호</dd></div></dl><a href="https://www.newspim.com/news/view/20261208000512" target="_blank" rel="noopener noreferrer">공급 현황 · 회사 발표 12/08 ↗</a></article>
      </div>
    </div>
    <footer class="oem-detail-note">제품의 역할을 설명하기 위한 개념도입니다. 선·패드의 위치와 개수는 실제 옵티머스 설계·납품 수량을 나타내지 않습니다.</footer>
  </section>`;
}

export function renderManufacturerMap(root,snapshot,data){
  const manufacturers=data.manufacturers;
  const initial=location.hash.slice(1);
  const draw=(id,focusSelector=false)=>{
  const maker=manufacturers.find(m=>m.id===id)||manufacturers[0];
  if(maker.supplyGroups?.length){renderSupplyMap(root,maker,manufacturers,draw,focusSelector);return;}
  const stocks=new Map(snapshot.stocks.map(stock=>[stock.id,stock]));
  const suppliers=maker.suppliers.map((supplier,index)=>({...supplier,stock:stocks.get(supplier.stockId),number:String(index+1).padStart(2,'0')}));
  // The centered 2:3 artwork occupies 533.33 x 800 in the 1200 x 800 map.
  const connectorStart=id=>{
    const {anchor}=suppliers.find(supplier=>supplier.id===id);
    const artWidth=800*2/3;
    return `${((1200-artWidth)/2+artWidth*anchor.x/100).toFixed(2)} ${(800*anchor.y/100).toFixed(2)}`;
  };
  if(suppliers.some(supplier=>!supplier.stock))throw new Error('Unknown manufacturer-map stock');
  root.classList.add('oem-page');
  root.innerHTML=`
    <header class="oem-heading">
      <div><p class="oem-eyebrow">HUMANOID SUPPLY MAP</p><h1>완성로봇사별</h1></div>
      <p>로봇의 부위에서 기업과 제품으로</p>
    </header>
    <div class="oem-maker-switch" role="group" aria-label="완성로봇사 선택">${manufacturers.map(m=>`<button type="button" data-maker-select="${esc(m.id)}" aria-pressed="${m.id===maker.id}"><span>${esc(m.name)}</span><small>${esc(m.model)}</small></button>`).join('')}</div>
    <section class="oem-model" aria-labelledby="oem-model-title">
      <header class="oem-model-bar">
        <div class="oem-model-name"><span class="oem-maker">${esc(maker.name)} ${maker.ticker?`<small>${esc(maker.ticker)}</small>`:''}</span><h2 id="oem-model-title">${esc(maker.model)} <span>${esc(maker.modelKo)}</span></h2></div>
        <div class="oem-map-tools"><span>연결 기업 <b>${suppliers.length}</b></span><button type="button" data-oem-reset aria-pressed="true">전체 연결</button></div>
      </header>
      <div class="oem-supply-toolbar"><span>공급 근거와 진행 단계를 구분해 표시합니다</span>${renderEvidenceLegend()}</div>
      <div class="oem-map${maker.imageKind==='placeholder'?' oem-placeholder-map':''}" data-selected="all">
        <div class="oem-map-caption"><span class="oem-caption-dot"></span> ${suppliers.length?'손을 클릭하면 부품 구조 확대':maker.imageKind==='placeholder'?'임시 콘셉트 · 실제 모델 외형 아님':'공급 관계 추가 예정'}</div>
        <div class="oem-stage">
          <img class="oem-robot-art" src="${esc(maker.image)}" width="1024" height="1536" alt="${esc(maker.name)} ${esc(maker.model)} ${maker.imageKind==='placeholder'?'임시 콘셉트 · 실제 외형 아님':'설명용 전신 라인아트'}" fetchpriority="high">
          ${suppliers.map(s=>`<button type="button" class="oem-hotspot oem-${esc(s.id)}${s.detail?' oem-detail-hotspot':''}" data-oem-select="${esc(s.id)}" aria-pressed="false" aria-label="${esc(s.part)} ${esc(s.stock.name)}${s.detail?' 확대 구조 보기':' 연결 강조'}" ${s.detail?'data-detail-trigger aria-controls="oem-hand-detail" aria-expanded="false"':''} style="left:${Number(s.anchor.x)}%;top:${Number(s.anchor.y)}%"><span>${s.number}</span></button>`).join('')}
          <span class="oem-figure-label">${maker.imageKind==='placeholder'?'임시 콘셉트 · 실제 외형 아님':esc(maker.model.toUpperCase())}</span>
        </div>
        ${suppliers.length?`<svg class="oem-connectors" viewBox="0 0 1200 800" preserveAspectRatio="none" aria-hidden="true">
          <g class="oem-wire oem-face" data-oem-wire="face"><path d="M${connectorStart('face')} H480 L425 160 H324"/><circle cx="324" cy="160" r="3"/></g>
          <g class="oem-wire oem-hand" data-oem-wire="hand"><path d="M${connectorStart('hand')} H784 L820 498 H876"/><circle cx="876" cy="498" r="3"/></g>
          <g class="oem-wire oem-hand-foam" data-oem-wire="hand-foam"><path d="M${connectorStart('hand-foam')} H427 L380 466 H324"/><circle cx="324" cy="466" r="3"/></g>
          ${suppliers.some(s=>s.id==='structure')?`<g class="oem-wire oem-structure" data-oem-wire="structure"><path d="M${connectorStart('structure')} H790 L830 160 H876"/><circle cx="876" cy="160" r="3"/></g>`:''}
        </svg>`:''}
        ${suppliers.some(s=>s.detail)?renderHandDetail(maker):`<div class="oem-empty"><span class="oem-eyebrow">MODEL OVERVIEW</span><h3>${esc(maker.model)}</h3>${maker.announcement?renderEvidenceBadge(maker.announcement.evidence):''}<p>${esc(maker.summary)}</p><span class="oem-model-status">${esc(maker.status)}</span>${maker.announcement?`<div class="oem-announcement-source"><a href="${safeLink(maker.announcement.source.url)}" target="_blank" rel="noopener noreferrer">${esc(maker.announcement.source.label)} · ${esc(maker.announcement.source.date)} ↗</a><p>${esc(maker.announcement.note)}</p></div>`:''}<hr><strong>공급 관계 추가 예정</strong><p>공식 발표·언론 보도·IR 소통·참여 전망으로 분류합니다.</p></div>`}
        ${suppliers.map(s=>`<article class="oem-supplier oem-${esc(s.id)}" data-oem-card="${esc(s.id)}" aria-labelledby="oem-${esc(s.id)}-title">
          <div class="oem-supplier-part"><span>${s.number}</span>${esc(s.part)}${s.status?`<span class="oem-supply-status">${esc(s.status)}</span>`:''}</div>
          <h3 id="oem-${esc(s.id)}-title"><button type="button" data-oem-select="${esc(s.id)}" aria-pressed="false" ${s.detail?'data-detail-trigger aria-controls="oem-hand-detail" aria-expanded="false"':''}>${esc(s.stock.name)}<small>${esc(s.stockId)}</small></button></h3>
          <dl><div><dt>제품 · 부품</dt><dd>${field(s.product)}${s.productNote?`<small class="oem-field-note">${esc(s.productNote)}</small>`:''}</dd></div><div><dt>${esc(s.supplyLabel||'납품 규모')}</dt><dd>${field(s.supplyScale)}${s.scaleNote?`<small class="oem-field-note">${esc(s.scaleNote)}</small>`:''}</dd></div></dl>
          <footer>${renderEvidenceBadge(s.evidence)}<span>${esc(s.basisLabel||'사용자 지정 관계')}</span>${s.evidenceNote?`<small class="oem-ir-note">${esc(s.evidenceNote)}</small>`:''}<a href="${safeLink(s.stock.url)}" target="_blank" rel="noopener noreferrer">종목 정보 ↗</a>${s.sources?.length?`<nav class="oem-evidence" aria-label="${esc(s.stock.name)} 공급 근거">${s.sources.map(source=>`<a href="${safeLink(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)} ↗</a>`).join('')}</nav>`:''}</footer>
        </article>`).join('')}
      </div>
      <footer class="oem-map-footnote"><p>${esc(maker.note)}</p><a href="${safeLink(maker.modelUrl)}" target="_blank" rel="noopener noreferrer">${esc(maker.name)} 모델 정보 ↗</a></footer>
      <p class="oem-art-note">${maker.imageKind==='placeholder'?'여러 휴머노이드의 디자인 요소를 조합한 임시 콘셉트 · 실제 제품 외형 아님':esc(maker.model)+' 외형을 참고한 설명용 라인아트 · 실제 설계도 아님'}</p>
      <p class="oem-screen-reader" data-oem-announcement aria-live="polite"></p>
    </section>`;
  const map=root.querySelector('.oem-map'),detail=root.querySelector('.oem-detail');
  let opener=null;
  const select=selected=>{
    map.dataset.selected=selected;
    root.querySelectorAll('[data-oem-card],[data-oem-wire]').forEach(element=>element.classList.toggle('is-selected',(element.dataset.oemCard||element.dataset.oemWire)===selected));
    root.querySelectorAll('[data-oem-select]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.oemSelect===selected)));
    root.querySelector('[data-oem-reset]').setAttribute('aria-pressed',String(selected==='all'));
    const supplier=suppliers.find(s=>s.id===selected);
    root.querySelector('[data-oem-announcement]').textContent=supplier?`${supplier.part}: ${supplier.stock.name} 연결 강조`:'전체 연결 표시';
  };
  const setComponent=id=>{
    if(!detail)return;
    detail.dataset.component=id;
    detail.querySelectorAll('[data-component-select]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.componentSelect===id)));
    select(id==='all'?'all':id);
  };
  const closeDetail=(restore=false)=>{
    if(!detail||detail.hidden)return;
    const hasFocus=detail.contains(document.activeElement);
    detail.hidden=true;map.classList.remove('has-detail');
    root.querySelectorAll('[data-detail-trigger]').forEach(button=>button.setAttribute('aria-expanded','false'));
    if(restore&&hasFocus&&opener?.isConnected)opener.focus({preventScroll:true});
  };
  const openDetail=trigger=>{
    if(!detail)return;
    opener=trigger;detail.hidden=false;map.classList.add('has-detail');
    root.querySelectorAll('[data-detail-trigger]').forEach(button=>button.setAttribute('aria-expanded','true'));
    setComponent(trigger.dataset.oemSelect);
    detail.querySelector('#oem-detail-title').focus({preventScroll:true});
    if(matchMedia('(max-width:1000px)').matches)detail.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});
  };
  root.onkeydown=event=>{
    if(event.key==='Escape'&&detail&&!detail.hidden){event.preventDefault();closeDetail(true);}
  };
  root.onclick=event=>{
    const makerButton=event.target.closest('[data-maker-select]');
    if(makerButton){
      const id=makerButton.dataset.makerSelect;
      history.replaceState(null,'','#'+encodeURIComponent(id));
      draw(id,true);return;
    }
    if(event.target.closest('[data-detail-close]')){closeDetail(true);return;}
    const component=event.target.closest('[data-component-select]');
    if(component){setComponent(component.dataset.componentSelect);return;}
    const selection=event.target.closest('[data-oem-select]');
    if(selection){
      select(selection.dataset.oemSelect);
      if(selection.hasAttribute('data-detail-trigger'))openDetail(selection);else closeDetail();
    }else if(event.target.closest('[data-oem-reset]')){closeDetail();select('all');}
  };
  if(focusSelector)root.querySelector(`[data-maker-select="${maker.id}"]`)?.focus({preventScroll:true});
  };
  draw(initial);
}


