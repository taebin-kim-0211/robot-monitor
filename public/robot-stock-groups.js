import {esc,fmtEok} from './common.js';

export function compareRobotRows(a,b,state,snapshot,compare){
  if(state.robotLayout==='grouped'){
    const rank=id=>snapshot.segments.findIndex(s=>s.id===id);
    const order=rank(a.stock.seg)-rank(b.stock.seg);
    if(order)return order;
  }
  return compare(a,b);
}

export function robotGroupHeading(stock,previous,rows,snapshot,state,colspan){
  if(state.robotLayout!=='grouped'||stock.seg===previous?.seg)return '';
  const segment=snapshot.segments.find(s=>s.id===stock.seg);
  const group=rows.filter(r=>r.stock.seg===stock.seg);
  const dates=group.map(r=>r.stock.q?.at?.slice(0,10)).filter(Boolean);
  const date=dates.sort().at(-1);
  const amounts=group.filter(r=>r.stock.q?.at?.slice(0,10)===date&&Number.isFinite(r.stock.q?.tv)).map(r=>r.stock.q.tv);
  const amount=amounts.length?fmtEok(amounts.reduce((a,b)=>a+b,0))+'원':'—';
  const caps=group.map(r=>r.stock.q?.capKrw).filter(Number.isFinite);
  const cap=caps.length===group.length?fmtEok(caps.reduce((a,b)=>a+b,0))+'원':'—';
  return `<tr class="robot-group-row" style="--sector-color:${esc(segment?.color||'#a3acba')}"><th colspan="${colspan}" scope="rowgroup"><div class="robot-group-band"><span class="robot-group-title"><i></i>${esc(segment?.label||'해외 로봇주')}<b>${group.length}종목</b></span><span class="robot-group-rule" aria-hidden="true"></span><small>시총 ${cap}<span>거래대금 ${amount} · ${amounts.length}/${group.length}집계</span></small>${segment?.indexed?`<a href="subsectors.html?focus=${encodeURIComponent(segment.id)}">지수·거래대금 ↗</a>`:''}</div></th></tr>`;
}

export function bindRobotSubsectorControls(snapshot,state,{render,selectView}){
  const chips=document.querySelector('#seg-chips');
  const layout=document.querySelector('#robot-layout-switch');
  const allowed=new Set(snapshot.segments.map(s=>s.id));
  state.segs=new Set([...state.segs].filter(id=>allowed.has(id)));
  state.robotLayout=state.robotLayout==='grouped'?'grouped':'all';
  const requested=new URLSearchParams(location.search).get('subsector');
  if(allowed.has(requested)){state.robotLayout='grouped';state.segs=new Set([requested]);selectView('KR');}
  const paint=()=>{
    layout.querySelectorAll('[data-robot-layout]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.robotLayout===state.robotLayout)));
    chips.hidden=state.robotLayout!=='grouped';
    chips.innerHTML=`<button type="button" data-robot-group="all" aria-pressed="${!state.segs.size}">전체 소섹터</button>`+
      snapshot.segments.filter(s=>s.id!=='overseas').map(s=>`<button type="button" data-robot-group="${s.id}" aria-pressed="${state.segs.has(s.id)}">${esc(s.label)} <small>${snapshot.stocks.filter(stock=>stock.seg===s.id).length}</small></button>`).join('');
  };
  layout.addEventListener('click',e=>{
    const next=e.target.closest('[data-robot-layout]')?.dataset.robotLayout;if(!next)return;
    state.robotLayout=next;state.segs.clear();paint();render();
  });
  chips.addEventListener('click',e=>{
    const id=e.target.closest('[data-robot-group]')?.dataset.robotGroup;if(!id)return;
    state.segs=id==='all'?new Set():new Set([id]);
    if(state.view==='GL')selectView('KR');paint();render();
  });
  // Changing region must not leave an invisible domestic-only filter active.
  document.querySelector('#view-switch')?.addEventListener('click',()=>{state.segs.clear();paint();render();});
  paint();
}
