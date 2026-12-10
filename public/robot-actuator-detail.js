import {esc} from './common.js';
import {renderEvidenceBadge} from './lib/robot-evidence.js';

export const ACTUATOR_PARTS=Object.freeze({
  assembly:{name:'통합 액추에이터',role:'모터·감속기·제어기를 묶어 관절을 움직이는 구동 모듈'},
  motor:{name:'모터',role:'전기에너지를 회전 운동으로 바꾸는 구동원'},
  reducer:{name:'감속기',role:'모터의 회전 속도를 낮추고 관절에 필요한 토크를 전달'},
  controller:{name:'제어기',role:'목표 움직임에 맞춰 모터의 전류·속도·위치를 제어'}
});

export function actuatorGroups(maker){
  return (maker.supplyGroups||[]).filter(g=>g.detail==='actuator'||['actuation','reducers'].includes(g.id)).map(g=>({
    ...g,detail:'actuator',suppliers:g.suppliers.map(s=>({...s,components:s.components||Object.entries(ACTUATOR_PARTS).filter(([id,p])=>String(s.product||'').includes(id==='assembly'?'액추에이터':p.name)).map(([id])=>id)}))
  }));
}

export function actuatorSuppliers(maker,part='all'){
  return actuatorGroups(maker).flatMap(g=>g.suppliers)
    .filter(s=>s.components?.some(c=>ACTUATOR_PARTS[c])&&(part==='all'||s.components.includes(part)));
}

function diagram(){
  return '<svg class="actuator-diagram" viewBox="0 0 660 380" role="group" aria-label="액추에이터 내부 부품 선택">'+
    '<defs><linearGradient id="act-metal" x2="0" y2="1"><stop stop-color="#214555"/><stop offset=".5" stop-color="#07141f"/><stop offset="1" stop-color="#1a3446"/></linearGradient><pattern id="act-grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="#19303e" stroke-width=".5"/></pattern></defs>'+
    '<rect width="660" height="380" rx="12" fill="#07111a"/><rect width="660" height="380" rx="12" fill="url(#act-grid)"/>'+
    '<g data-actuator-art="assembly" data-actuator-part="assembly" role="button" tabindex="0" aria-label="통합 액추에이터 공급사 보기" aria-pressed="false" fill="none" stroke="#bea2f4"><path d="M42 91V57H618V91" stroke-width="2"/><path d="M42 303V326H618V303" stroke-dasharray="5 7"/><text x="330" y="37" text-anchor="middle" fill="#d6c2fa" stroke="none" font-size="13">통합 액추에이터</text></g>'+
    '<path d="M188 206H244M422 206H467" fill="none" stroke="#52758b" stroke-width="2" stroke-dasharray="4 5"/>'+
    '<g data-actuator-art="controller" data-actuator-part="controller" role="button" tabindex="0" aria-label="제어기 공급사 보기" aria-pressed="false" stroke="#77dcc6" stroke-width="1.5" fill="none">'+
      '<path d="M48 159L142 132L195 164V253L100 280L48 249Z" fill="#102d32"/><path d="M48 159L100 190L195 164M100 190V280"/>'+
      '<path d="M82 169L132 154L161 171L112 186Z" fill="#071419"/><path d="M112 186V223L161 208V171M82 169V206L112 223"/>'+
      '<path d="M64 182L87 196M64 201L87 215M112 242L177 223M112 255L177 236M171 182L186 177M171 195L186 190"/><circle cx="59" cy="244" r="4"/><circle cx="181" cy="246" r="4"/>'+
      '<text x="119" y="111" text-anchor="middle" fill="#b4f0df" stroke="none" font-size="15">제어기</text><text x="119" y="304" text-anchor="middle" fill="#8eb5b7" stroke="none" font-size="11">전류 · 속도 · 위치 제어</text></g>'+
    '<g data-actuator-art="motor" data-actuator-part="motor" role="button" tabindex="0" aria-label="모터 공급사 보기" aria-pressed="false" stroke="#70c8ff" stroke-width="1.6" fill="none">'+
      '<path d="M280 137H359C389 137 411 166 411 203S389 269 359 269H280Z" fill="url(#act-metal)"/><ellipse cx="280" cy="203" rx="38" ry="66" fill="#102331"/><ellipse cx="280" cy="203" rx="26" ry="49"/><ellipse cx="280" cy="203" rx="12" ry="25"/>'+
      '<path d="M299 142V264M316 138V268M334 138V268M351 138V268" stroke="#4c91b2"/><path d="M266 202H226V216H266" fill="#28475b"/><path d="M382 176L415 166V188L392 198"/>'+
      '<path d="M260 164L268 178M259 241L269 226M294 162L288 178M297 238L289 226" stroke="#e5b56e" stroke-width="4"/>'+
      '<text x="326" y="111" text-anchor="middle" fill="#afdfff" stroke="none" font-size="15">모터</text><text x="326" y="304" text-anchor="middle" fill="#8eb5cf" stroke="none" font-size="11">회전력을 만드는 구동원</text></g>'+
    '<g data-actuator-art="reducer" data-actuator-part="reducer" role="button" tabindex="0" aria-label="감속기 공급사 보기" aria-pressed="false" stroke="#efbd78" stroke-width="1.6" fill="none">'+
      '<path d="M505 141H546C572 141 594 169 594 205S572 269 546 269H505Z" fill="url(#act-metal)"/><ellipse cx="505" cy="205" rx="37" ry="64" fill="#1e242a"/><ellipse cx="505" cy="205" rx="25" ry="47" stroke-dasharray="5 3" stroke-width="6"/><ellipse cx="505" cy="205" rx="14" ry="29"/>'+
      '<path d="M510 191H565V218H510" fill="#3a3e40"/><ellipse cx="565" cy="205" rx="7" ry="14" fill="#09121b"/><path d="M559 157L579 164M559 253L579 246"/><circle cx="504" cy="153" r="3"/><circle cx="504" cy="257" r="3"/><circle cx="478" cy="205" r="3"/>'+
      '<path d="M595 205H627M620 198L627 205L620 212"/><text x="609" y="239" text-anchor="middle" fill="#a88f70" stroke="none" font-size="10">관절 출력</text>'+
      '<text x="533" y="111" text-anchor="middle" fill="#f7d8ac" stroke="none" font-size="15">감속기</text><text x="533" y="304" text-anchor="middle" fill="#bfa584" stroke="none" font-size="11">속도 감소 · 토크 전달</text></g>'+
    '<text x="330" y="358" text-anchor="middle" fill="#6e889d" font-size="10">구조 이해를 위한 분해 개념도 · 실제 설계와 다름</text></svg>';
}

export function renderActuatorDetail(maker){
  const entries=actuatorSuppliers(maker);
  return '<section class="actuator-detail-shell"><header class="actuator-detail-header"><div><p>COMPONENT VIEW · '+esc(maker.name)+'</p><h2 id="actuator-detail-title">관절 구동 구조</h2></div><button type="button" data-actuator-close aria-label="구조 확대 닫기">닫기 <span aria-hidden="true">×</span></button></header>'+
    '<div class="actuator-detail-body"><div class="actuator-visual">'+diagram()+'<p class="actuator-visual-note">부품을 클릭하면 공급사와 역할을 볼 수 있어요. 밝은 부분은 등록된 공급 범위입니다.</p><div class="actuator-part-switch" role="group" aria-label="구동 부품 선택"><button type="button" data-actuator-part="all" aria-pressed="true">전체</button>'+Object.entries(ACTUATOR_PARTS).map(([id,p])=>'<button type="button" data-actuator-part="'+id+'" aria-pressed="false">'+p.name+'</button>').join('')+'</div></div>'+
    '<div class="actuator-copy"><h3 data-actuator-part-title>통합 제품과 개별 부품</h3><p class="actuator-role" data-actuator-role>부품을 선택하면 역할과 해당 공급사를 볼 수 있어요.</p><div class="actuator-supplier-list">'+entries.map(s=>'<article class="actuator-supplier" data-actuator-supplier="'+esc(s.components.join(' '))+'"><div><strong>'+esc(s.name)+'</strong>'+renderEvidenceBadge(s.evidence)+'</div><p>'+esc(s.product)+'</p><small>'+esc(s.status)+(s.irContact?' · IR '+esc(s.irContact.date||'날짜 미기재'):'')+'</small>'+(s.relationship?'<p class="oem-supply-relationship">'+esc(s.relationship)+'</p>':'')+'</article>').join('')+'</div><p class="actuator-no-supplier" data-actuator-empty hidden>이 고객사의 해당 품목 공급 관계는 아직 등록되지 않았어요.</p><p class="actuator-scope">통합 액추에이터 공급과 모터·감속기·제어기 개별 공급을 구분해 표시합니다.</p></div></div>'+
    '<footer class="actuator-detail-footnote">기능을 설명하는 개념도입니다. 실제 로봇의 내부 배치·부품 형상·납품 수량을 나타내지 않습니다. IR 소통과 언론 보도는 각 공급사 표시를 따릅니다.</footer></section>';
}

export function selectActuatorPart(dialog,maker,part='all'){
  if(part!=='all'&&!ACTUATOR_PARTS[part])return;
  const selected=actuatorSuppliers(maker,part);
  const active=new Set(selected.flatMap(s=>part==='all'?s.components:[part]));
  dialog.dataset.part=part;
  dialog.querySelectorAll('[data-actuator-part]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.actuatorPart===part)));
  dialog.querySelectorAll('[data-actuator-art]').forEach(el=>el.classList.toggle('is-muted',!active.has(el.dataset.actuatorArt)));
  dialog.querySelectorAll('[data-actuator-supplier]').forEach(el=>{el.hidden=part!=='all'&&!el.dataset.actuatorSupplier.split(' ').includes(part);});
  dialog.querySelector('[data-actuator-empty]').hidden=selected.length>0;
  dialog.querySelector('[data-actuator-part-title]').textContent=ACTUATOR_PARTS[part]?.name||'통합 제품과 개별 부품';
  dialog.querySelector('[data-actuator-role]').textContent=ACTUATOR_PARTS[part]?.role||'부품을 선택하면 역할과 해당 공급사를 볼 수 있어요.';
}
