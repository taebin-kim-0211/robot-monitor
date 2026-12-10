export function adaptRobotSubsectorTable(app,home){
  const replace=(text,from,to)=>{if(!text.includes(from))throw Error('Review upstream robot grouping anchor: '+from.slice(0,70));return text.replace(from,to);};
  app=`import {compareRobotRows,robotGroupHeading,bindRobotSubsectorControls} from "./robot-stock-groups.js";\n`+app;
  app=replace(app,'.sort(compare);','.sort((a,b)=>compareRobotRows(a,b,state,snapshot,compare));');
  app=replace(app,'const body = rows.map(({ stock, d }) => `<tr>',
    'const body = rows.map(({ stock, d }, i) => `${robotGroupHeading(stock,rows[i-1]?.stock,rows,snapshot,state,COLS.length)}<tr>');
  const start=app.indexOf('  $("#seg-chips").innerHTML =');
  const end=app.indexOf('  $("#table-wrap").addEventListener("click"',start);
  if(start<0||end<0)throw Error('Review upstream sector filter binding');
  app=app.slice(0,start)+'  bindRobotSubsectorControls(snapshot,state,{render:renderTable,selectView});\n'+app.slice(end);
  app=replace(app,'stocks: { view, cur, query, segs: [...segs], sort, horizon }','stocks: { view, cur, query, segs: [...segs], sort, horizon, robotLayout: state.robotLayout }');
  app=replace(app,'horizon = saved.horizon;','horizon = saved.horizon; state.robotLayout = saved.robotLayout;');
  home=replace(home,'<section class="table-section" aria-label="종목 표">',`<section class="table-section" aria-label="종목 표">
    <div class="robot-table-controls"><div class="seg-switch" id="robot-layout-switch" role="group" aria-label="종목 보기 방식"><button type="button" data-robot-layout="all" aria-pressed="true">전체 종목</button><button type="button" data-robot-layout="grouped" aria-pressed="false">소섹터별 분류</button></div><a href="subsectors.html">소섹터 지수·거래대금 ↗</a></div>`);
  return {app,home};
}
