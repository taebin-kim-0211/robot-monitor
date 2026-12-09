import {esc} from './common.js';

const safeLink=url=>/^https?:\/\//.test(url||'')?esc(url):'#';
const field=value=>value?esc(value):'<span class="oem-unfilled">입력 예정</span>';

export function renderManufacturerMap(root,snapshot,data){
  const maker=data.manufacturers[0];
  const stocks=new Map(snapshot.stocks.map(stock=>[stock.id,stock]));
  const suppliers=maker.suppliers.map((supplier,index)=>({...supplier,stock:stocks.get(supplier.stockId),number:String(index+1).padStart(2,'0')}));
  if(suppliers.some(supplier=>!supplier.stock))throw new Error('Unknown manufacturer-map stock');
  root.classList.add('oem-page');
  root.innerHTML=`
    <header class="oem-heading">
      <div><p class="oem-eyebrow">HUMANOID SUPPLY MAP</p><h1>완성로봇사별</h1></div>
      <p>로봇의 부위에서 기업과 제품으로</p>
    </header>
    <section class="oem-model" aria-labelledby="oem-model-title">
      <header class="oem-model-bar">
        <div class="oem-model-name"><span class="oem-maker">${esc(maker.name)} <small>${esc(maker.ticker)}</small></span><h2 id="oem-model-title">${esc(maker.model)} <span>${esc(maker.modelKo)}</span></h2></div>
        <div class="oem-map-tools"><span>연결 기업 <b>${suppliers.length}</b></span><button type="button" data-oem-reset aria-pressed="true">전체 연결</button></div>
      </header>
      <div class="oem-map" data-selected="all">
        <div class="oem-map-caption"><span class="oem-caption-dot"></span> 부위를 누르면 연결 기업이 강조됩니다</div>
        <div class="oem-stage">
          <img class="oem-robot-art" src="${esc(maker.image)}" width="1024" height="1536" alt="청색 네온 윤곽선으로 그린 테슬라 옵티머스 전신" fetchpriority="high">
          ${suppliers.map(s=>`<button type="button" class="oem-hotspot oem-${esc(s.id)}" data-oem-select="${esc(s.id)}" aria-pressed="false" aria-label="${esc(s.part)} 연결 기업 ${esc(s.stock.name)} 강조" style="left:${Number(s.anchor.x)}%;top:${Number(s.anchor.y)}%"><span>${s.number}</span></button>`).join('')}
          <span class="oem-figure-label">OPTIMUS</span>
        </div>
        <svg class="oem-connectors" viewBox="0 0 1200 800" preserveAspectRatio="none" aria-hidden="true">
          <g class="oem-wire oem-face" data-oem-wire="face"><path d="M611 100 H480 L425 160 H324"/><circle cx="324" cy="160" r="3"/></g>
          <g class="oem-wire oem-hand" data-oem-wire="hand"><path d="M701 408 H784 L820 422 H876"/><circle cx="876" cy="422" r="3"/></g>
          <g class="oem-wire oem-hand-foam" data-oem-wire="hand-foam"><path d="M488 408 H427 L380 466 H324"/><circle cx="324" cy="466" r="3"/></g>
        </svg>
        ${suppliers.map(s=>`<article class="oem-supplier oem-${esc(s.id)}" data-oem-card="${esc(s.id)}" aria-labelledby="oem-${esc(s.id)}-title">
          <div class="oem-supplier-part"><span>${s.number}</span>${esc(s.part)}${s.status?`<span class="oem-supply-status">${esc(s.status)}</span>`:''}</div>
          <h3 id="oem-${esc(s.id)}-title"><button type="button" data-oem-select="${esc(s.id)}" aria-pressed="false">${esc(s.stock.name)}<small>${esc(s.stockId)}</small></button></h3>
          <dl><div><dt>제품 · 부품</dt><dd>${field(s.product)}${s.productNote?`<small class="oem-field-note">${esc(s.productNote)}</small>`:''}</dd></div><div><dt>납품 규모</dt><dd>${field(s.supplyScale)}${s.scaleNote?`<small class="oem-field-note">${esc(s.scaleNote)}</small>`:''}</dd></div></dl>
          <footer><span>${esc(s.basisLabel||'사용자 지정 관계')}</span><a href="${safeLink(s.stock.url)}" target="_blank" rel="noopener noreferrer">종목 정보 ↗</a>${s.sources?.length?`<nav class="oem-evidence" aria-label="${esc(s.stock.name)} 공급 근거">${s.sources.map(source=>`<a href="${safeLink(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)} ↗</a>`).join('')}</nav>`:''}</footer>
        </article>`).join('')}
      </div>
      <footer class="oem-map-footnote"><p>액트로·디케이티는 사용자 지정, 아이씨에이치는 회사 발표·대표 인터뷰 기준입니다.</p><a href="${safeLink(maker.modelUrl)}" target="_blank" rel="noopener noreferrer">Tesla 모델 정보 ↗</a></footer>
      <p class="oem-art-note">옵티머스 외형을 참고한 설명용 라인아트</p>
      <p class="oem-screen-reader" data-oem-announcement aria-live="polite"></p>
    </section>`;
  root.addEventListener('click',event=>{
    const selection=event.target.closest('[data-oem-select]');
    if(!selection&&!event.target.closest('[data-oem-reset]'))return;
    const selected=selection?.dataset.oemSelect||'all';
    root.querySelector('.oem-map').dataset.selected=selected;
    root.querySelectorAll('[data-oem-card],[data-oem-wire]').forEach(element=>element.classList.toggle('is-selected',(element.dataset.oemCard||element.dataset.oemWire)===selected));
    root.querySelectorAll('[data-oem-select]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.oemSelect===selected)));
    root.querySelector('[data-oem-reset]').setAttribute('aria-pressed',String(selected==='all'));
    const supplier=suppliers.find(s=>s.id===selected);
    root.querySelector('[data-oem-announcement]').textContent=supplier?`${supplier.part}: ${supplier.stock.name} 연결 강조`:'전체 연결 표시';
  });
}
