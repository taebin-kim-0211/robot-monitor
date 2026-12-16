import {esc,fmtEok,fmtPct,signClass,fmtKst,loadJson,initTheme} from './common.js';
import {R,ELIGIBLE,PRICED,TURNOVER,TV_COUNT,LISTED,periodStart,chainedSeries,turnoverValue,turnoverRelative} from './lib/robot-subsector-index.js';
import {rankOverviewSeries,isBarSeries} from './lib/robot-overview.js';
initTheme();
const root=document.querySelector('#robot-subsectors');
const periods={'1D':'1일','1W':'1주','1M':'1개월','3M':'3개월','6M':'6개월','YTD':'연초 이후','1Y':'1년','3Y':'3년','5Y':'5년','ALL':'전체'};
let data,period='3M',start,end,selected=new Set(),turnoverMode='amount',focus='finished',emphasis=true,leadersOnly=false;
const charts=new Map();
const money=n=>n==null?'—':fmtEok(n)+'원';
const compact=n=>n==null?'—':n.toLocaleString('ko-KR',{maximumFractionDigits:1});
const ratio=n=>n==null?'—':n.toFixed(2)+'배';
const performance=(g,p)=>chainedSeries(g.bars,periodStart(data.dates,end,p),end).return;
const onOrBefore=date=>{let i=data.dates.length-1;while(i>0&&data.dates[i]>date)i--;return i;};
const groupUrl=g=>'index.html'+(g.id==='all'?'':'?subsector='+encodeURIComponent(g.id));
const dot=color=>`<i style="--series:${color}"></i>`;
const finiteExtent=(values,base=0)=>values.reduce(([lo,hi],v)=>Number.isFinite(v)?[Math.min(lo,v),Math.max(hi,v)]:[lo,hi],[base,base]);
function extent(series,kind){
  let [lo,hi]=finiteExtent(series.flatMap(s=>s.values),kind==='returns'?100:0);
  const pad=Math.max(kind==='returns'?1:.1,(hi-lo)*.08);
  return [kind==='returns'?lo-pad:0,hi+pad];
}

function chart(series,{id,kind='returns',wide=false,range,label,overview=false}){
  const dates=data.dates.slice(start,end+1),W=wide?1120:600,H=overview?340:kind==='returns'?230:165,L=48,T=16,B=27,Rt=kind==='market'?57:16;
  const left=series.filter(s=>!s.right),right=series.filter(s=>s.right);
  const [lo,hi]=range||extent(left,kind),[rlo,rhi]=extent(right,'amount');
  const x=i=>L+i/Math.max(1,dates.length-1)*(W-L-Rt);
  const y=(v,s)=>T+((s.right?rhi:hi)-v)/((s.right?rhi:hi)-(s.right?rlo:lo))*(H-T-B);
  const grid=Array.from({length:4},(_,i)=>i/3).map(t=>{
    const yy=T+(1-t)*(H-T-B);
    return `<line x1="${L}" x2="${W-Rt}" y1="${yy}" y2="${yy}"/><text x="${L-8}" y="${yy+4}" text-anchor="end">${overview?fmtPct(lo+(hi-lo)*t-100):compact(lo+(hi-lo)*t)}</text>${right.length?`<text x="${W-Rt+8}" y="${yy+4}">${compact(rlo+(rhi-rlo)*t)}</text>`:''}`;
  }).join('');
  const barWidth=Math.max(.6,Math.min(8,(W-L-Rt)/Math.max(1,dates.length)*.72));
  const paths=[...series].sort((a,b)=>Number(isBarSeries(b))-Number(isBarSeries(a))||Number(!!a.highlight)-Number(!!b.highlight)).map(s=>{
    if(isBarSeries(s))return `<path class="sub-bars" d="${s.values.map((v,i)=>Number.isFinite(v)?`M${x(i).toFixed(2)},${(H-B).toFixed(2)}V${y(v,s).toFixed(2)}`:'').join(' ')}" stroke="${s.color}" style="stroke-width:${barWidth}px"/>`;
    let connected=false;
    const d=s.values.map((v,i)=>{if(!Number.isFinite(v)){connected=false;return '';}const part=`${connected?'L':'M'}${x(i).toFixed(2)},${y(v,s).toFixed(2)}`;connected=true;return part;}).join(' ');
    const last=s.values.findLastIndex(Number.isFinite);
    return `<path d="${d}" stroke="${s.color}" style="stroke-width:${s.highlight?3:2}px;opacity:${s.muted?.45:1}" ${s.benchmark?'stroke-dasharray="5 4"':''}><title>${esc(s.label)}</title></path>${last>=0?`<circle cx="${x(last)}" cy="${y(s.values[last],s)}" r="${s.highlight?4:2.5}" fill="${s.color}" opacity="${s.muted?.45:1}"/>`:''}`;
  }).join('');
  const ticks=[0,Math.floor((dates.length-1)/2),dates.length-1].filter((v,i,a)=>a.indexOf(v)===i).map(i=>`<text x="${x(i)}" y="${H-4}" text-anchor="${i===0?'start':i===dates.length-1?'end':'middle'}">${dates[i]}</text>`).join('');
  const hasValues=series.some(s=>s.values.some(Number.isFinite));
  charts.set(id,{series,W,L,Rt,overview});
  return `<div class="sub-chart-wrap sub-chart-${kind}" data-chart="${id}"><svg class="sub-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><title>${esc(label)} · ${dates[0]} ~ ${dates.at(-1)}</title><g class="sub-grid">${grid}${ticks}</g><g class="sub-lines">${paths}</g></svg><div class="sub-tooltip" hidden></div>${hasValues?'':'<p class="sub-empty">계산 가능한 자료가 없습니다.</p>'}</div>`;
}

function metricRow(g,result){
  const row=g.bars[end];
  return `<dl class="sub-card-metrics"><div><dt>선택 기간 수익률</dt><dd class="${signClass(result.return)}">${fmtPct(result.return)}</dd><small>1일 <b class="${signClass(row[R])}">${fmtPct(row[R])}</b></small></div><div><dt>시가총액 <span>추정</span></dt><dd>${money(g.caps?.[end])}</dd><small>${g.capCounts?.[end]??0}/${row[LISTED]}종목 · 기업 전체</small></div><div><dt>통합 거래대금</dt><dd>${money(turnoverValue(row))}</dd><small>20일 평균 대비 <b>${ratio(turnoverRelative(g.bars,end))}</b></small></div></dl>`;
}
function marketSeries(g){
  return [{label:'시가총액 추정',color:g.color,unit:'cap',values:(g.caps||g.bars.map(()=>null)).slice(start,end+1).map(v=>v==null?null:v/10000)},
    {label:turnoverMode==='amount'?'거래대금':'거래대금 20일 대비',color:'#8697ad',right:true,bars:true,unit:turnoverMode,values:g.bars.slice(start,end+1).map((row,i)=>turnoverMode==='amount'?turnoverValue(row):turnoverRelative(g.bars,start+i))}];
}
function marketChart(g,wide=false){
  return `<div class="sub-market-labels"><span>${dot(g.color)}시총 추정 · 조원 · 왼쪽 축</span><span><i class="sub-bar-key"></i>${turnoverMode==='amount'?'통합 거래대금 · 억원':'20일 평균 대비 · 배'} · 오른쪽 축</span></div>${chart(marketSeries(g),{id:'market-'+g.id,kind:'market',wide,label:g.label+' 시가총액 추정과 거래대금'})}`;
}
function legends(series){
  return `<div class="sub-return-chips">${series.map(g=>{
    const v=g.benchmark?(g.values.at(-1)==null?null:g.values.at(-1)-100):g.return;
    return `<span>${dot(g.color)}${esc(g.label)} <b class="${signClass(v)}">${fmtPct(v)}</b></span>`;
  }).join('')}</div>`;
}
function dataNote(g){
  return `${g.missing?`<p class="sub-data-note">가격 누락 ${g.missing}거래일 · 누락 이후 누적 수익률 미산출</p>`:''}${g.inception>start?`<p class="sub-data-note">첫 유효일 ${data.dates[g.inception]} = 100 · 선택 기간 전체 수익률 미산출</p>`:''}`;
}

function render(){
  charts.clear();
  const results=data.groups.map(g=>({...g,...chainedSeries(g.bars,start,end)}));
  if(leadersOnly)selected=new Set(rankOverviewSeries(results).slice(0,3).map(g=>g.id));
  const benchmarks=data.benchmarks.filter(b=>selected.has(b.id)).map(b=>{
    const base=b.closes[start];return {...b,color:b.id==='KOSDAQ'?'#bec8d7':'#7e8a9c',benchmark:true,values:b.closes.slice(start,end+1).map(v=>base>0&&v>0?v/base*100:null)};
  });
  const primary=results.filter(g=>!g.reference),total=results.find(g=>g.id==='all');
  const sharedRange=extent([...primary,...benchmarks],'returns');
  const compared=[...results.filter(g=>selected.has(g.id)),...benchmarks];
  const ranked=rankOverviewSeries(compared);
  const leaders=new Set(ranked.slice(0,3).map(g=>g.id));
  const overviewSeries=compared.map(g=>({...g,highlight:emphasis&&leaders.has(g.id),muted:emphasis&&!leaders.has(g.id)&&!g.benchmark}));
  const indexedCount=primary.reduce((n,g)=>n+g.ids.length,0),referenceCount=total.ids.length-indexedCount;
  const focused=data.groups.find(g=>g.id===focus)||data.groups[0];
  const openDetails=new Set([...root.querySelectorAll('details[open][id]')].map(el=>el.id));
  root.innerHTML=`
    <header class="sub-heading"><div><p class="sub-eyebrow">ROBOT SUBSECTORS</p><h1>소섹터 지수·시총·거래대금</h1><p>${primary.length}개 소섹터 · ${indexedCount}종목 · 매일 동일가중 평균수익률을 복리 연결</p></div><a href="index.html">전체 종목 보기 ↗</a></header>
    <div class="sub-status"><span><i></i>확정 일봉 ${data.dates.at(-1)}</span><span>분류 기준 ${data.membershipAsOf} · 갱신 ${fmtKst(data.generatedAt)} KST</span></div>
    <section class="sub-panel sub-toolbar sub-overview" aria-labelledby="overview-title"><div class="sub-panel-head"><div><p class="sub-eyebrow">SECTOR OVERVIEW</p><h2 id="overview-title">소섹터 한눈에 비교</h2></div><span>${data.dates[start]} ~ ${data.dates[end]} · 시작일 = 0%</span></div>
      <div class="sub-controls"><div class="seg-switch sub-periods" role="group" aria-label="지수 비교 기간">${Object.entries(periods).map(([id,label])=>`<button type="button" data-period="${id}" aria-pressed="${period===id}">${label}</button>`).join('')}</div><form id="sub-range"><label>시작 <input type="date" name="from" value="${data.dates[start]}" min="${data.dates[0]}" max="${data.dates.at(-1)}" required></label><span>~</span><label>종료 <input type="date" name="to" value="${data.dates[end]}" min="${data.dates[0]}" max="${data.dates.at(-1)}" required></label><button type="submit">적용</button></form></div><p id="sub-range-error" role="alert" hidden></p>
      <div class="sub-overview-tools"><details id="sub-add-series" ${openDetails.has('sub-add-series')?'open':''}><summary>＋ 비교 추가</summary><div class="sub-legend" role="group" aria-label="Overview 비교 지수 선택">${[...data.groups,...data.benchmarks].map(g=>`<button type="button" data-series="${g.id}" aria-pressed="${selected.has(g.id)}">${dot(g.color||'#94a3b8')}${esc(g.label)} ${selected.has(g.id)?'✓':'＋'}</button>`).join('')}</div></details><div class="seg-switch"><button type="button" data-preset="all">소섹터 전체</button><button type="button" data-preset="leaders" aria-pressed="${leadersOnly}">상위 3개만</button><button type="button" data-emphasis="toggle" aria-pressed="${emphasis}">상위 3개 강조</button></div></div>
      <div class="sub-overview-selected" aria-label="표시 중인 지수">${overviewSeries.map(g=>`<button type="button" data-series="${g.id}" aria-label="${esc(g.label)} 비교에서 제외">${dot(g.color)}${esc(g.label)} <b class="${signClass(g.benchmark?g.values.at(-1)==null?null:g.values.at(-1)-100:g.return)}">${fmtPct(g.benchmark?g.values.at(-1)==null?null:g.values.at(-1)-100:g.return)}</b><span aria-hidden="true">×</span></button>`).join('')}</div>
      ${chart(overviewSeries,{id:'overview',wide:true,overview:true,label:'전체 소섹터 선택 기간 수익률 비교'})}
      <div class="sub-overview-ranking" aria-label="선택 기간 소섹터 순위">${ranked.slice(0,3).map((g,i)=>`<span>${i+1}<i style="--series:${g.color}"></i>${esc(g.label)} <b class="${signClass(g.return)}">${fmtPct(g.return)}</b></span>`).join('')}</div>
      <p class="sub-footnote">선택 시작일 0% 기준 · 선택한 소섹터 중 기간 수익률 상위 3개를 강조합니다. 점선은 시장 지수이며 순위에서 제외합니다. 자료가 누락된 기간은 순위를 매기지 않습니다.</p>
      <div class="sub-chart-settings"><div class="sub-legend" role="group" aria-label="시장 지수 비교"><span>비교 지수</span>${data.benchmarks.map(b=>`<button type="button" data-series="${b.id}" aria-pressed="${selected.has(b.id)}">${esc(b.label)}</button>`).join('')}</div><div class="seg-switch" role="group" aria-label="거래대금 표시 방식"><button type="button" data-turnover="amount" aria-pressed="${turnoverMode==='amount'}">거래대금</button><button type="button" data-turnover="relative" aria-pressed="${turnoverMode==='relative'}">20일 평균 대비</button></div></div>
      <p class="sub-footnote">${primary.length}개 지수는 같은 세로축으로 비교합니다. 아래 시총·거래대금은 각 카드의 좌우 축을 사용합니다. 시총은 현재 주식수 기준 과거 추정치입니다. 거래대금은 KRX+NXT 통합 기준이며 미확인 값은 제외합니다.</p>
    </section>
    <div class="sub-card-grid" aria-label="소섹터별 지수 그래프">${primary.map(g=>`<article class="sub-panel sub-sector-card" id="sector-${g.id}" style="--sector-color:${g.color}"><div class="sub-card-head"><h2>${dot(g.color)}${esc(g.label)} <small>${g.ids.length}종목</small></h2><a href="${groupUrl(g)}">종목 보기 ↗</a></div>${metricRow(g,g)}${chart([g,...benchmarks],{id:'index-'+g.id,range:sharedRange,label:g.label+' 지수 추이'})}${legends([g,...benchmarks])}${dataNote(g)}<div class="sub-market-block">${marketChart(g)}</div></article>`).join('')}</div>
    <section class="sub-panel sub-domestic"><div class="sub-panel-head"><h2>국내 전체 시총·거래대금 <small>${total.ids.length}종목</small></h2><a href="index.html">전체 종목 보기 ↗</a></div><p class="sub-footnote">${primary.length}개 소섹터 ${indexedCount}종목 + 별도 관리 ${referenceCount}종목 · ${data.dates[end]} 기준</p>${metricRow(total,total)}${marketChart(total,true)}<p class="sub-footnote">현재 시총 × 과거 수정종가 ÷ 현재가로 환산한 시총 추정치입니다. 당시 증자·감자 등 주식수 변동은 반영하지 않습니다. 거래대금은 실제 일별 금액입니다.</p></section>
    <section class="sub-panel sub-summary" aria-labelledby="sub-summary-title"><div class="sub-panel-head"><h2 id="sub-summary-title">소섹터 한눈에 보기</h2><span>${data.dates[end]} 기준 · 금액 억원</span></div><div class="sub-table-scroll"><table class="sub-table"><thead><tr><th scope="col">소섹터</th><th scope="col">1일</th><th scope="col">1주</th><th scope="col">1개월</th><th scope="col">3개월</th><th scope="col">YTD</th><th scope="col">시총 추정</th><th scope="col">거래대금</th><th scope="col">20일 대비</th><th scope="col">집계</th></tr></thead><tbody>${data.groups.map(g=>{
        const row=g.bars[end],partial=row[TV_COUNT]!==row[LISTED];
        return `<tr class="${g.reference?'sub-reference':''}"><th scope="row"><button type="button" data-focus="${g.id}" aria-pressed="${focus===g.id}">${dot(g.color)}${esc(g.label)} <small>${g.ids.length}</small></button></th>${['1D','1W','1M','3M','YTD'].map(p=>{const v=performance(g,p);return `<td class="${signClass(v)}">${fmtPct(v)}</td>`;}).join('')}<td>${compact(g.caps?.[end])}</td><td title="${row[TV_COUNT]}/${row[LISTED]}종목 집계">${compact(turnoverValue(row))}${partial?' <small>통합 미확인</small>':''}</td><td>${ratio(turnoverRelative(g.bars,end))}</td><td><span>수익 ${row[PRICED]}/${row[ELIGIBLE]}</span><small>대금 ${row[TV_COUNT]}/${row[LISTED]}</small></td></tr>`;
      }).join('')}</tbody></table></div><p class="sub-footnote">전체 국내는 별도 관리 ${referenceCount}종목을 포함한 참고 지수입니다. 20일 대비 = 해당일 거래대금 ÷ 직전 20거래일 평균. 집계가 부족하면 배수와 해당 구간 수익률을 계산하지 않습니다.</p></section>
    <section class="sub-panel"><div class="sub-panel-head"><h2>${esc(focused.label)} 구성종목</h2><a href="${groupUrl(focused)}">종목 표에서 보기 ↗</a></div><p class="sub-footnote">위 표의 소섹터 이름을 누르면 구성종목이 바뀝니다.</p><div class="sub-members">${focused.stocks.map(s=>`<a href="index.html?q=${encodeURIComponent(s.name)}">${esc(s.name)} <small>${esc(s.id)}</small></a>`).join('')}</div></section>
    <details class="sub-method" id="sub-method" ${openDetails.has('sub-method')?'open':''}><summary>분류·과거 데이터·계산 기준</summary><p>현재 확정 분류(${data.membershipAsOf})를 과거 가격에 적용한 비교용 재구성입니다. 당시의 실제 편입 이력이나 투자 가능한 지수 실적이 아닙니다. 현재 목록을 사용하므로 생존편향·사후 분류 효과가 있습니다.</p><p>매 거래일 종목별 수정종가 수익률을 산술평균해 복리 연결합니다. 매일 동일 비중으로 재조정하는 가상 가격지수이며 배당·거래비용은 제외합니다. 시작일에만 동일 금액을 투자해 유지하는 방식과 다릅니다.</p><p>국내 코스피·코스닥의 공통 확정 거래일만 사용합니다. 첫 가격 이전은 제외하고, 첫 가격만 있는 날의 공모가 수익률도 포함하지 않습니다. 전일·당일 가격이 확보된 뒤부터 신규 종목을 반영합니다. 상장 이후 가격 누락은 거래정지와 구분할 수 없어 임의로 보간하지 않습니다.</p><p>시총은 기업 전체 시총을 합산합니다. 과거 시총은 현재 시총과 현재가를 기준으로 수정종가에 비례 환산하며, 당시 주식수 변동을 반영하지 않은 추정치입니다. 가격이 없는 날이나 일부 종목의 시총이 없는 날은 합산 시총을 표시하지 않습니다.</p><p>거래대금은 해당 거래일 실제 금액만 합산하며 0원과 미제공을 구분합니다. KRX+NXT 통합 거래대금만 사용하며, 통합 자료가 없으면 미확인으로 제외합니다. NXT 출범 전(2025-03-04 이전)은 KRX가 전체 거래대금입니다. 종가 × 거래량으로 추정하지 않습니다. 첫 상장일 거래대금은 포함하므로 수익률 집계 종목 수와 다를 수 있습니다. 당일 일봉은 NXT 종료 후 20:10 KST 이후 자료 갱신 시 포함합니다. 통합 자료가 덜 수집되면 거래대금 그래프와 20일 대비 배수는 표시하지 않습니다. 당일 누적 거래대금은 종목 화면에서 확인할 수 있습니다.</p><p>분류는 로봇 납품이나 양산의 확정을 뜻하지 않습니다. 해외 종목과 별도 관리 ${referenceCount}종목은 ${primary.length}개 소섹터 지수에서 제외합니다. 전체 국내 참고 지수에는 국내 ${total.ids.length}종목이 한 번씩 들어갑니다.</p></details>`;
  root.querySelector('#sub-range').addEventListener('submit',e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),from=String(form.get('from')),to=String(form.get('to'));
    const a=onOrBefore(from),b=onOrBefore(to);
    if(from>=to||a>=b){const error=root.querySelector('#sub-range-error');error.hidden=false;error.textContent='최소 두 거래일을 포함하도록 시작일과 종료일을 선택해 주세요.';return;}
    start=a;end=b;period='custom';render();
  });
  for(const [id,{series,W,L,Rt,overview}] of charts){
    const wrap=root.querySelector(`[data-chart="${id}"]`),svg=wrap.querySelector('svg'),tip=wrap.querySelector('.sub-tooltip');
    svg.addEventListener('pointermove',e=>{
      const rect=svg.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*W;
      const i=Math.max(0,Math.min(end-start,Math.round((x-L)/(W-L-Rt)*(end-start))));
      tip.innerHTML=`<b>${data.dates[start+i]}</b>`+series.map(s=>`<span>${dot(s.color)}${esc(s.label)} <strong>${s.unit==='cap'?money(s.values[i]==null?null:s.values[i]*10000):s.unit==='amount'?money(s.values[i]):s.unit==='relative'?ratio(s.values[i]):overview?fmtPct(s.values[i]==null?null:s.values[i]-100):compact(s.values[i])}</strong></span>`).join('');
      tip.hidden=false;tip.style.left=Math.min(Math.max(0,e.clientX-rect.left+14),Math.max(0,rect.width-245))+'px';
    });svg.addEventListener('pointerleave',()=>{tip.hidden=true;});
  }
}

root.addEventListener('click',e=>{
  const button=e.target.closest('button');if(!button)return;
  if(button.dataset.period){period=button.dataset.period;start=periodStart(data.dates,end,period);}
  else if(button.dataset.series){leadersOnly=false;const id=button.dataset.series;selected.has(id)?selected.delete(id):selected.add(id);}
  else if(button.dataset.preset){leadersOnly=button.dataset.preset==='leaders';selected=new Set(button.dataset.preset==='all'?data.groups.filter(g=>!g.reference).map(g=>g.id):rankOverviewSeries(data.groups.map(g=>({...g,...chainedSeries(g.bars,start,end)}))).slice(0,3).map(g=>g.id));}
  else if(button.dataset.emphasis)emphasis=!emphasis;
  else if(button.dataset.turnover)turnoverMode=button.dataset.turnover;
  else if(button.dataset.focus)focus=button.dataset.focus;
  else return;
  const key=['period','series','preset','emphasis','turnover','focus'].find(k=>button.dataset[k]),value=button.dataset[key];
  render();root.querySelector(`[data-${key}="${value}"]`)?.focus({preventScroll:true});
});

try{
  data=await loadJson('data/subsectors.json');
  if(data.version!==1||!data.dates?.length)throw Error('Unsupported index data');
  end=data.dates.length-1;start=periodStart(data.dates,end,period);
  selected=new Set([...data.groups.filter(g=>!g.reference).map(g=>g.id)]);
  const requested=new URLSearchParams(location.search).get('focus');
  if(data.groups.some(g=>g.id===requested))focus=requested;
  render();
  // Deep links from the stock table and the autonomy page should open the selected card.
  if(requested && requested===focus)document.getElementById('sector-'+focus)?.scrollIntoView({block:'start'});
}catch(error){root.innerHTML='<h1>소섹터 지수·시총·거래대금</h1><p role="alert">자료를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>';console.error(error);}
