import assert from "node:assert/strict";
import test from "node:test";
import { combineRobotWarnings } from '../public/lib/robot-alert-feed.js';
import { decisionRow, regularNaverRows } from '../scripts/lib/robot-warning-board.mjs';
import { kosdaqPriceBelow } from '../public/lib/market-warnings.js';
import { parseHaltPreview, parseDangerHaltPreview, parseEscalationPreview } from '../src/warning-transitions.mjs';
import { marketWarningBoard, priceProximity, priceDistance } from "../public/lib/warning-board.js";

const today = "2026-12-07";
const now = Date.parse(`${today}T17:00:00+09:00`);
const stock = (id, name = id, kind = "KR") => ({ id, name, kind, market: "KOSDAQ" });
const official = (active = [], complete = true, upcoming = []) => ({ active, complete, upcoming });
const notice = (level, effective = today, extra = {}) => ({ level, effective, ...extra });
const rule = (id, days, threshold, cutoffPrice, close) =>
  ({ id, days, threshold, multiple: 5, cutoffPrice, pricePass: close >= cutoffPrice });
const prices = (close, targets) => ({
  date: today, close,
  checks: [
    rule("quick", 3, 100, targets[0], close),
    rule("short", 5, 60, targets[1], close),
    rule("medium", 15, 100, targets[2], close),
  ].filter(r => Number.isFinite(r.cutoffPrice)),
});
const feed = stocks => ({ officialDate: today, checkedAt: new Date(now).toISOString(), stocks });

test("board keeps actual designations, price checks and incomplete notices separate", () => {
  const rows = {
    danger: { official: official([notice("attention"), notice("danger", today, { released: "2026-12-21" })]) },
    caution: { official: official([notice("attention", today, { reason: "종가급변" }), notice("attention", today, { reason: "종가급변" })]) },
    next: { official: official([], true, [notice("warning", "2026-12-08")]), prices: prices(1000, [1100, 1100, 1100]) },
    hit: { official: official(), prices: prices(1000, [960, 1040, 1100]) },
    near: { official: official(), prices: prices(1000, [1040, 1100, 1200]) },
    below: { official: official(), prices: prices(1000, [1060, 1100, 1200]) },
    missing: { official: official([], false), prices: prices(1000, [960, 1040, 1100]) },
    overseas: { official: official([notice("danger")]) },
  };
  const stocks = Object.keys(rows).map(id => stock(id, id, id === "overseas" ? "GL" : "KR"));
  const board = marketWarningBoard(stocks, feed(rows), {}, null, now);
  assert.equal(board.total, 7);
  assert.deepEqual(board.active.map(row => row.stock.id), ["danger", "caution"]);
  assert.equal(board.active[0].schedule.fields.at(-1).label, "확정 해제일");
  assert.deepEqual(board.active[1].reasons, ["종가급변"]);
  assert.deepEqual(board.watch.map(row => row.stock.id), ["next", "hit", "near", "below"]);
  assert.deepEqual(board.watch.map(row => row.proximity.state), ["below", "hit", "near", "below"]);
  assert.deepEqual(board.waiting.map(row => row.stock.id), ["missing"]);
  const stale = marketWarningBoard(stocks, feed(rows), {}, null, now + 12 * 3600000 + 1);
  assert.equal(stale.active.length + stale.watch.length, 0);
  assert.equal(stale.waiting.length, 7);
});

test("price proximity measures the rise from the comparison price to the tick-rounded cutoff", () => {
  const id = stock("sample");
  const hit = priceProximity({ prices: prices(1000, [995, 1010, 1120]) }, id, null, null, now);
  assert.equal(hit.state, "hit");
  assert.equal(hit.rule.cutoffPrice, 995);
  assert.equal(hit.remaining, 0);
  const near = priceProximity({ prices: prices(10000, [10497, 11000, 12000]) }, id, null, null, now);
  assert.equal(near.rule.cutoffPrice, 10500);
  assert.equal(near.state, "near");
  assert.ok(Math.abs(near.remaining - 5) < 1e-8);
  const partial = priceProximity({ prices: prices(10000, [10497]) }, id, null, null, now);
  assert.equal(partial.state, "partial");
  assert.equal(partial.complete, false);
  assert.equal(priceProximity(null, id, null, null, now).state, "unknown");
});

test('risk view includes near prices and attention escalation without inventing designations',()=>{
 const rows={
  near:{official:official(),prices:prices(1000,[1040,1100,1200])},
  far:{official:official(),prices:prices(1000,[1060,1100,1200])},
  attention:{official:official([notice('attention')]),prices:prices(1000,[990,1100,1200])},
  announced:{official:official([notice('attention',today,{reason:'투자경고종목 지정예고'})]),prices:prices(1000,[1200,1300,1400])},
  warning:{official:official([notice('warning')]),prices:prices(1000,[990,1100,1200])},
  unknown:{official:official([],false),prices:prices(1000,[990,1100,1200])},
 };
 const stocks=Object.keys(rows).map(id=>stock(id));
 const board=marketWarningBoard(stocks,feed(rows),{},null,now);
 assert.deepEqual(board.risk.map(r=>r.stock.id),['announced','attention','near']);
 assert.equal(board.risk.find(r=>r.stock.id==='near').first,undefined);
 assert.equal(board.risk.find(r=>r.stock.id==='attention').first.level,'attention');
 assert.equal(board.total,6);
 assert.equal(marketWarningBoard(stocks,feed(rows),{},null,now+86400000).risk.length,0);
});

const source = 'https://kind.krx.co.kr/external/2026/12/09/000571/20261209001895/70804.htm';
const day = '2026-12-29';
const stamp = Date.parse(day + 'T11:00:00+09:00');
const series = Array.from({length:56}, (_,i) => new Date(Date.UTC(2026,10,i+10)))
  .filter(d => ![0,6].includes(d.getUTCDay())).map(d => d.toISOString().slice(0,10))
  .filter(d => !['2026-12-25','2026-12-31','2027-01-01'].includes(d));
const before = series.filter(d => d < day);
const bars = before.map(date => ({date, close:26800, volume:500}));
function fixture() {
  const first = {level:'warning', effective:'2026-12-10', announced:'2026-12-09', released:null};
  return decisionRow({ today:day, cutoff:before.at(-1), sessions:series, benchmark:bars, history:bars,
    regular:bars.toReversed(), official:{...official([first]), transitions:{haltChecked:true,halted:false},
      upperLimit:{date:day, price:34800}} });
}
const report = stocks => ({checkedAt:new Date(stamp).toISOString(), officialDate:day, stocks});
test('robot market decisions separate release, escalation and halt and use valid price ticks',()=>{
  const row = fixture(), first = row.official.active[0];
  row.releaseDetails = [{ notice:first, checkedAt:new Date(stamp).toISOString(), cutoff:before.at(-1),
    history:bars, sessions:series, review:{date:'2026-12-23', source, nextSession:true, haltPriceRule:true,
      rules:{rate5:60,rate15:100,allMustFail:true,highWindow:15}} }];
  const saved = report({ a:row, b:{official:official()} });
  const live = report({ a:{ official:official([first]), officialClose:{date:before.at(-1),close:26800} } });
  const result = combineRobotWarnings(live,saved,stamp);
  const board = marketWarningBoard([stock('a'),stock('b')],result,{},null,stamp);
  const entry = board.overview[0];
  assert.equal(entry.releaseCheck.date, day);
  assert.equal(entry.releaseCheck.followingDate,'2026-12-30');
  assert.equal(entry.releaseCheck.price,26750);
  assert.equal(entry.escalationStage,'danger');
  assert.equal(entry.escalation.price,38900);
  assert.equal(entry.haltCheck.price,37550);
  assert.equal(entry.upperLimit.price,34800);
  assert.equal(board.watch.length,1);
  assert.equal(board.waiting.length,0);
  assert.ok(priceDistance(entry.releaseCheck.price,entry.comparison.price)<0);
  assert.equal(priceDistance(5,null),null);
  assert.deepEqual([2000,2000.01,5000,20000,50000,200000,500000].map(kosdaqPriceBelow),
    [1999,2000,4995,19990,49950,199900,499500]);
});
test('incomplete barriers, stale prices, superseded notices and old feeds are not decisions',()=>{
  const row=fixture();
  row.official.active[0].releaseReview={date:day,source,reviewDate:day,priceLimit:27300,complete:false};
  const data = report({a:row,b:{official:official()}});
  const q = {p:28100,chg:4.85,st:'OPEN',at:new Date(stamp).toISOString()};
  const get = q => marketWarningBoard([{...stock('a'),q}],data,{},null,stamp).active[0];
  assert.equal(get(q).comparison.price,28100);
  assert.equal(get({...q,nxt:true}).comparison.price,26800);
  assert.equal(get({...q,at:new Date(stamp-181000).toISOString()}).comparison.price,26800);
  assert.equal(get(q).releaseCheck.price,null);
  const cleared=report({a:{official:official()}});
  assert.equal(combineRobotWarnings(cleared,data,stamp).stocks.a.official.transitions,undefined);
  assert.equal(combineRobotWarnings(cleared,{...data,officialDate:'2026-12-28'},stamp).stocks.b,undefined);
  row.official.transitions.halted=true;
  row.official.active[0].releaseReview.haltPriceRule=true;
  assert.equal(get(q).haltCheck,null);
});
test('KIND transition parsers validate the date, document and relevant price rule',()=>{
  const file = source.replace('70804','70835');
  const text = '정지 예고일 2026년 12월 29일 12월 24일(D-2) 종가 대비 40% 이상 높은 경우 12월 30일(1일간)';
  assert.equal(parseHaltPreview(text,file).baseDate,'2026-12-24');
  assert.equal(parseHaltPreview(text, 'https://example.com/70835.htm'),null);
  assert.equal(parseDangerHaltPreview(text,file),null);
  const preview = parseEscalationPreview('3일 전날(T-3)의 종가보다 45% 이상 상승 최근 15일 종가중 최고가 종합주가지수 상승률의 5배 이상 (2027년 1월 8일까지)',
    source.replace('70804','70805'),'danger',day);
  assert.deepEqual(preview.rules,[{days:3,percent:45,multiple:5}]);
  assert.equal(preview.until,'2027-01-08');
});

test('halt preview remains visible when the quote provider omits comparison periods', () => {
  const row = fixture();
  delete row.intraday.checks;
  delete row.prices.checks;
  const preview = { source:source.replace('70804','70835'), date:day,
    baseDate:before.at(-1), possibleHaltDate:'2026-12-30' };
  row.official.active[0].level = 'danger';
  row.official.transitions = { dangerHaltPreview:preview };
  const input = report({ a:row, b:{official:official()} });
  const result = marketWarningBoard([stock('a'),stock('b')],input,{},null,stamp);
  assert.equal(result.active[0].haltCheck.price,26850);
  assert.equal(result.active[0].proximity.state,'unknown');
  assert.equal(result.watch.length,1);
});

test('fallback keeps actual daily regular closes, zero volume and missing values distinct',()=>{
  assert.deepEqual(regularNaverRows([
    {localTradedAt:day,closePrice:'26,800',accumulatedTradingVolume:'1,234',fluctuationsRatio:'-2.30'},
    {localTradedAt:'2026-12-28',closePrice:'27,000',accumulatedTradingVolume:'0'},
    {localTradedAt:'2026-12-24',closePrice:'25,000'},
  ]),[{date:day,close:26800,volume:1234,dayChange:-2.3},{date:'2026-12-28',close:27000,volume:0,dayChange:null}]);
});
