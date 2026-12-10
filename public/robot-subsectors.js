import {esc,fmtEok,fmtPct,signClass,fmtKst,loadJson,initTheme} from './common.js';
import {R,ELIGIBLE,PRICED,TURNOVER,TV_COUNT,LISTED,periodStart,chainedSeries,turnoverValue,turnoverRelative} from './lib/robot-subsector-index.js';
initTheme();
const root=document.querySelector('#robot-subsectors');
const periods={'1D':'1일','1W':'1주','1M':'1개월','3M':'3개월','6M':'6개월','YTD':'연초 이후','1Y':'1년','3Y':'3년','5Y':'5년','ALL':'전체'};
let data,period='3M',start,end,selected=new Set(),turnoverMode='amount',focus='finished';
const money=n=>n==null?'—':fmtEok(n)+'원';
const compact=n=>n==null?'—':n.toLocaleString('ko-KR',{maximumFractionDigits:1});
const ratio=n=>n==null?'—':n.toFixed(2)+'배';
const performance=(g,p)=>chainedSeries(g.bars,periodStart(data.dates,end,p),end).return;
const onOrBefore=date=>{let i=data.dates.length-1;while(i>0&&data.dates[i]>date)i--;return i;};

function chart(series,kind){
  const dates=data.dates.slice(start,end+1), W=1080,H=kind==='returns'?270:210,L=64,T=18,B=29,Rt=20;
  const values=series.flatMap(s=>s.values).filter(Number.isFinite);
  let lo=kind==='returns'?Math.min(100,...values):0,hi=Math.max(kind==='returns'?100:1,...values);
  const pad=Math.max(kind==='returns'?1:0.1,(hi-lo)*.08);hi+=pad;if(kind==='returns')lo-=pad;
  const x=i=>L+i/(Math.max(1,dates.length-1))*(W-L-Rt),y=v=>T+(hi-v)/(hi-lo)*(H-T-B);
  const grid=Array.from({length:5},(_,i)=>lo+(hi-lo)*i/4).map(v=>`<line x1="${L}" x2="${W-Rt}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-10}" y="${y(v)+4}" text-anchor="end">${compact(v)}</text>`).join('');
  const paths=series.map(s=>{
    let connected=false;
    const d=s.values.map((v,i)=>{if(!Number.isFinite(v)){connected=false;return '';}const part=`${connected?'L':'M'}${x(i).toFixed(2)},${y(v).toFixed(2)}`;connected=true;return part;}).join(' ');
    const last=s.values.findLastIndex(Number.isFinite);
    return `<path d="${d}" stroke="${s.color}" ${s.benchmark?'stroke-dasharray="6 5"':''}><title>${esc(s.label)}</title></path>${last>=0?`<circle cx="${x(last)}" cy="${y(s.values[last])}" r="2.6" fill="${s.color}"/>`:''}`;
  }).join('');
  const ticks=[0,Math.floor((dates.length-1)/2),dates.length-1].filter((v,i,a)=>a.indexOf(v)===i).map(i=>`<text x="${x(i)}" y="${H-5}" text-anchor="${i===0?'start':i===dates.length-1?'end':'middle'}">${dates[i]}</text>`).join('');
  return `<div class="sub-chart-wrap" data-chart="${kind}"><svg class="sub-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(kind==='returns'?'소섹터 누적 수익률 지수':turnoverMode==='amount'?'소섹터 일별 거래대금, 억원':'소섹터 거래대금 직전 20거래일 평균 대비 배수')}"><title>${dates[0]} ~ ${dates.at(-1)}</title><g class="sub-grid">${grid}${ticks}</g><g class="sub-lines">${paths}</g></svg><div class="sub-tooltip" hidden></div>${values.length?'':'<p class="sub-empty">선택한 구간에 계산 가능한 자료가 없습니다.</p>'}</div>`;
}

function render(){
  const active=data.groups.filter(g=>selected.has(g.id));
  const returns=active.map(g=>({...g,...chainedSeries(g.bars,start,end)}));
  for(const b of data.benchmarks.filter(b=>selected.has(b.id))){
    const base=b.closes[start];returns.push({...b,color:b.id==='KOSDAQ'?'#bec8d7':'#7e8a9c',benchmark:true,values:b.closes.slice(start,end+1).map(v=>base>0&&v>0?v/base*100:null)});
  }
  const volumes=active.map(g=>({...g,values:g.bars.slice(start,end+1).map((row,i)=>turnoverMode==='amount'?turnoverValue(row):turnoverRelative(g.bars,start+i))}));
  const missing=returns.filter(g=>g.missing>0);
  const delayed=returns.filter(g=>g.inception!=null&&g.inception>start);
  const focused=data.groups.find(g=>g.id===focus)||data.groups[0];
  root.innerHTML=`
    <header class="sub-heading"><div><p class="sub-eyebrow">ROBOT SUBSECTORS</p><h1>소섹터 지수·거래대금</h1><p>6개 소섹터 · 41종목 · 매일 동일가중 평균수익률을 복리 연결</p></div><a href="index.html">전체 종목 보기 ↗</a></header>
    <div class="sub-status"><span><i></i>확정 일봉 ${data.dates.at(-1)}</span><span>분류 기준 ${data.membershipAsOf} · 갱신 ${fmtKst(data.generatedAt)} KST</span></div>
    <section class="sub-panel sub-summary" aria-labelledby="sub-summary-title"><div class="sub-panel-head"><h2 id="sub-summary-title">소섹터 한눈에 보기</h2><span>${data.dates[end]} 기준 · 수익률 % / 거래대금 억원</span></div>
      <div class="sub-table-scroll"><table class="sub-table"><thead><tr><th scope="col">소섹터</th><th scope="col">1일</th><th scope="col">1주</th><th scope="col">1개월</th><th scope="col">3개월</th><th scope="col">YTD</th><th scope="col">거래대금</th><th scope="col">20일 대비</th><th scope="col">집계</th></tr></thead><tbody>${data.groups.map(g=>{
        const row=g.bars[end],partial=row[TV_COUNT]!==row[LISTED];
        return `<tr class="${g.reference?'sub-reference':''}"><th scope="row"><button type="button" data-focus="${g.id}" aria-pressed="${focus===g.id}"><i style="--series:${g.color}"></i>${esc(g.label)} <small>${g.ids.length}</small></button></th>${['1D','1W','1M','3M','YTD'].map(p=>{const v=performance(g,p);return `<td class="${signClass(v)}">${fmtPct(v)}</td>`;}).join('')}<td title="${row[TV_COUNT]}/${row[LISTED]}종목 집계">${row[TURNOVER]==null?'—':compact(row[TURNOVER])}${partial?' <small>부분</small>':''}</td><td>${ratio(turnoverRelative(g.bars,end))}</td><td><span title="수익률 계산 ${row[PRICED]}/${row[ELIGIBLE]}종목">수익 ${row[PRICED]}/${row[ELIGIBLE]}</span><small>대금 ${row[TV_COUNT]}/${row[LISTED]}</small></td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="sub-footnote">전체 국내는 별도 관리 13종목까지 포함한 참고 지수입니다. 20일 대비 = 해당일 거래대금 ÷ 직전 20거래일 평균. 집계가 부족하면 배수와 해당 구간 수익률을 계산하지 않습니다.</p>
    </section>
    <section class="sub-panel"><div class="sub-panel-head"><h2>수익률 흐름</h2><span>선택 시작일 = 100 · 배당 제외</span></div>
      <div class="sub-controls"><div class="seg-switch sub-periods" role="group" aria-label="지수 비교 기간">${Object.entries(periods).map(([id,label])=>`<button type="button" data-period="${id}" aria-pressed="${period===id}">${label}</button>`).join('')}</div><form id="sub-range"><label>시작 <input type="date" name="from" value="${data.dates[start]}" min="${data.dates[0]}" max="${data.dates.at(-1)}" required></label><span>~</span><label>종료 <input type="date" name="to" value="${data.dates[end]}" min="${data.dates[0]}" max="${data.dates.at(-1)}" required></label><button type="submit">적용</button></form></div><p id="sub-range-error" role="alert" hidden></p>
      <div class="sub-legend" role="group" aria-label="그래프 표시 소섹터">${[...data.groups,...data.benchmarks.map(b=>({...b,color:b.id==='KOSDAQ'?'#bec8d7':'#7e8a9c'}))].map(g=>`<button type="button" data-series="${g.id}" aria-pressed="${selected.has(g.id)}"><i style="--series:${g.color}"></i>${esc(g.label)}</button>`).join('')}</div>
      ${chart(returns,'returns')}
      <div class="sub-return-chips">${returns.map(g=>{const v=g.benchmark?g.values.at(-1)-100:g.return;return `<span><i style="--series:${g.color}"></i>${esc(g.label)} <b class="${signClass(v)}">${fmtPct(v)}</b></span>`;}).join('')}</div>
      ${missing.length?`<p class="sub-data-note">가격 자료 누락으로 누적선·선택 구간 수익률 미산출: ${missing.map(g=>`${esc(g.label)} ${g.missing}거래일`).join(' · ')}. 누락을 0%로 간주하지 않습니다.</p>`:''}
      ${delayed.length?`<p class="sub-data-note">선택 시작일에 가격 이력이 없는 소섹터는 첫 유효일을 100으로 표시합니다: ${delayed.map(g=>`${esc(g.label)} ${data.dates[g.inception]}`).join(' · ')}. 전체 선택 기간 수익률과 구분합니다.</p>`:''}
    </section>
    <section class="sub-panel"><div class="sub-panel-head"><h2>소섹터별 거래대금</h2><div class="seg-switch" role="group" aria-label="거래대금 표시 방식"><button type="button" data-turnover="amount" aria-pressed="${turnoverMode==='amount'}">거래대금</button><button type="button" data-turnover="relative" aria-pressed="${turnoverMode==='relative'}">20일 평균 대비</button></div></div><p class="sub-footnote">${turnoverMode==='amount'?'구성종목의 실제 일별 거래대금 합계 · 단위 억원':'직전 20거래일 평균 대비 거래대금 · 단위 배'} · 위에서 선택한 소섹터와 기간을 함께 적용합니다.</p>${chart(volumes,'turnover')}<p class="sub-footnote">통합 거래대금 우선, 미제공 시 KRX. 종가 × 거래량으로 추정하지 않습니다. 일부 종목이 누락된 날은 그래프에 빈 구간으로 표시합니다.</p></section>
    <section class="sub-panel"><div class="sub-panel-head"><h2>${esc(focused.label)} 구성종목</h2><a href="index.html${focused.id==='all'?'':'?subsector='+encodeURIComponent(focused.id)}">종목 표에서 보기 ↗</a></div><p class="sub-footnote">상단 소섹터 이름을 누르면 구성종목이 바뀝니다. 선택 구간: ${data.dates[start]} ~ ${data.dates[end]}.</p><div class="sub-members">${focused.stocks.map(s=>`<a href="index.html?q=${encodeURIComponent(s.name)}">${esc(s.name)} <small>${esc(s.id)}</small></a>`).join('')}</div></section>
    <details class="sub-method"><summary>분류·과거 데이터·계산 기준</summary><p>현재 확정 분류(${data.membershipAsOf})를 과거 가격에 적용한 비교용 재구성입니다. 당시의 실제 편입 이력이나 투자 가능한 지수 실적이 아닙니다. 현재 목록을 사용하므로 생존편향·사후 분류 효과가 있습니다.</p><p>매 거래일 종목별 수정종가 수익률을 산술평균해 복리 연결합니다. 매일 동일 비중으로 재조정하는 가상 가격지수이며 배당·거래비용은 제외합니다. 시작일에만 동일 금액을 투자해 유지하는 방식과 다릅니다.</p><p>국내 코스피·코스닥의 공통 확정 거래일만 사용합니다. 첫 가격 이전은 제외하고, 첫 가격만 있는 날의 공모가 수익률도 포함하지 않습니다. 전일·당일 가격이 확보된 뒤부터 신규 종목을 반영합니다. 상장 이후 가격 누락은 거래정지와 구분할 수 없어 임의로 보간하지 않습니다.</p><p>거래대금은 해당 거래일 실제 금액만 합산하며 0원과 미제공을 구분합니다. 첫 상장일의 거래대금은 포함하므로 수익률 집계 종목 수와 다를 수 있습니다. 이 화면은 확정 일봉 기준이며, 당일 장중 거래대금은 종목 화면에서 확인할 수 있습니다.</p><p>분류는 로봇 납품이나 양산의 확정을 뜻하지 않습니다. 해외 종목과 별도 관리 13종목은 6개 소섹터 지수에서 제외합니다. 전체 국내 참고 지수에는 국내 54종목이 한 번씩 들어갑니다.</p></details>`;
  root.querySelector('#sub-range').addEventListener('submit',e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),from=String(form.get('from')),to=String(form.get('to'));
    const a=onOrBefore(from),b=onOrBefore(to);
    if(from>=to||a>=b){const error=root.querySelector('#sub-range-error');error.hidden=false;error.textContent='최소 두 거래일을 포함하도록 시작일과 종료일을 선택해 주세요.';return;}
    start=a;end=b;period='custom';render();
  });
  for(const [kind,series] of [['returns',returns],['turnover',volumes]]){
    const wrap=root.querySelector(`[data-chart="${kind}"]`),svg=wrap.querySelector('svg'),tip=wrap.querySelector('.sub-tooltip');
    svg.addEventListener('pointermove',e=>{
      const rect=svg.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*1080;
      const i=Math.max(0,Math.min(end-start,Math.round((x-64)/(1080-64-20)*(end-start))));
      tip.innerHTML=`<b>${data.dates[start+i]}</b>`+series.map(s=>`<span><i style="--series:${s.color}"></i>${esc(s.label)} <strong>${kind==='returns'?compact(s.values[i]):turnoverMode==='amount'?money(s.values[i]):ratio(s.values[i])}</strong></span>`).join('');
      tip.hidden=false;tip.style.left=Math.min(Math.max(0,e.clientX-rect.left+14),Math.max(0,rect.width-255))+'px';
    });svg.addEventListener('pointerleave',()=>{tip.hidden=true;});
  }
}

root.addEventListener('click',e=>{
  const button=e.target.closest('button');if(!button)return;
  if(button.dataset.period){period=button.dataset.period;start=periodStart(data.dates,end,period);}
  else if(button.dataset.series){const id=button.dataset.series;selected.has(id)?selected.delete(id):selected.add(id);}
  else if(button.dataset.turnover)turnoverMode=button.dataset.turnover;
  else if(button.dataset.focus)focus=button.dataset.focus;
  else return;
  const key=['period','series','turnover','focus'].find(k=>button.dataset[k]);const value=button.dataset[key];
  render();root.querySelector(`[data-${key}="${value}"]`)?.focus({preventScroll:true});
});

try{
  data=await loadJson('data/subsectors.json');
  if(data.version!==1||!data.dates?.length)throw Error('Unsupported index data');
  end=data.dates.length-1;start=periodStart(data.dates,end,period);
  selected=new Set([...data.groups.filter(g=>!g.reference).map(g=>g.id),'KOSDAQ']);
  const requested=new URLSearchParams(location.search).get('focus');
  if(data.groups.some(g=>g.id===requested)){focus=requested;selected=new Set([requested,'KOSDAQ']);}
  render();
}catch(error){root.innerHTML='<h1>소섹터 지수·거래대금</h1><p role="alert">자료를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>';console.error(error);}
