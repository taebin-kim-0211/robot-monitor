import test from 'node:test';
import assert from 'node:assert/strict';
import { rollingReleaseReview, mergeReleaseDetails } from '../public/lib/warning-release.js';
import { releasePriceSummary, warningSchedule } from '../public/lib/market-warnings.js';
import { parseReleaseReview } from '../src/kind-release-notices.mjs';

const source = 'https://kind.krx.co.kr/external/2026/11/25/000607/20261125001684/70804.htm';
const sessions = Array.from({length: 70}, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)))
  .filter(d => ![0, 6].includes(d.getUTCDay())).map(d => d.toISOString().slice(0, 10));
const clock = d => Date.parse(d + 'T14:00:00+09:00');
const designation = { level: 'warning', effective: sessions[17], announced: sessions[16] };
function fixture(target = 30) {
  return { notice: designation,
    review: { date: sessions[26], source, nextSession: true,
      rules: { rate5: 60, rate15: 100, highWindow: 15, allMustFail: true } },
    sessions, cutoff: sessions[target - 1], checkedAt: new Date(clock(sessions[target])).toISOString(),
    history: sessions.slice(0, target).map(date => ({date, close: 10000, volume: 100})) };
}
test('parses all three release conditions from KIND, without using designation conditions', () => {
  const html = '2. 지정일 2026년 11월 26일 3. 지정사유 5일 60% 5. 해제요건 다음 사항에 모두 해당하지 않을 경우 그 다음 날에 해제됨 ' +
    '판단일(T)의 종가가 5일 전날(T-5)의 종가보다 45% 이상 상승 ' +
    '판단일(T)의 종가가 15일 전날(T-15)의 종가보다 75% 이상 상승 ' +
    '판단일(T)의 종가가 최근 15일 종가중 최고가 ' +
    '투자경고종목 해제여부의 최초 판단일은 12월 09일이며';
  const parsed = parseReleaseReview(html, {level:'warning',effective:'2026-11-26'}, source);
  assert.deepEqual(parsed.rules, {rate5:45,rate15:75,highWindow:15,allMustFail:true});
  assert.equal(parseReleaseReview(html.replace('모두 해당하지 않을 경우','일부 해당하는 경우'),
    {level:'warning',effective:'2026-11-26'}, source).rules, undefined);
});
test('rolls past the initial review, uses trading-day lookbacks, and requires a strict price inequality', () => {
  const details = fixture(), now = clock(sessions[30]);
  let review = rollingReleaseReview(details, now);
  assert.equal(review.reviewDate, sessions[30]);
  assert.equal(review.possibleRelease, sessions[31]);
  assert.equal(review.threshold5.baseDate, sessions[25]);
  assert.equal(review.threshold15.baseDate, sessions[15]);
  assert.equal(review.threshold5.price, 16000);
  assert.equal(review.threshold15.price, 20000);
  assert.equal(review.priceLimit, 10000);
  assert.equal(review.complete, true);
  assert.equal(review.conditionsMet, null);
  details.cutoff = sessions[30]; details.history.push({date:sessions[30], close:10000, volume:100});
  assert.equal(rollingReleaseReview(details, now).conditionsMet, false, 'equal to past high is not a release');
  details.history.at(-1).close = 9990;
  assert.equal(rollingReleaseReview(details, now).conditionsMet, true);
  assert.equal(warningSchedule({...designation,releaseReview:review},null,sessions[30]).fields.find(f=>f.label==='재판단일').date,sessions[30]);
  assert.match(releasePriceSummary(review).label,/10,000원 미만/);
});
test('future reference closes and missing histories never produce a complete release price', () => {
  const details = fixture(20), now = clock(sessions[20]);
  const review = rollingReleaseReview(details, now);
  assert.equal(review.reviewDate, sessions[26]);
  assert.equal(review.threshold5.baseClose, null);
  assert.equal(review.high14, null);
  assert.equal(review.complete, false);
  assert.equal(review.priceLimit, 20000);
  assert.equal(releasePriceSummary(review).partial, true);
  details.history = details.history.filter(r=>r.date!==sessions[19]);
  assert.equal(rollingReleaseReview(details,now).reviewDate,undefined);
});
test('a failed completed review advances to the next session, but a successful review waits for the release notice', () => {
  const details=fixture(), target=sessions[30], now=Date.parse(target+'T16:00:00+09:00');
  details.cutoff=target; details.history.push({date:target,close:10000,volume:100});
  const next=rollingReleaseReview(details,now);
  assert.equal(next.reviewDate,sessions[31]);
  assert.equal(next.previousReview.date,target);
  details.history.at(-1).close=9990;
  assert.equal(rollingReleaseReview(details,now).reviewDate,target);
  assert.equal(rollingReleaseReview(details,now).conditionsMet,true);
});
test('a verified suspension shifts the first review and stale calendar inputs are suppressed', () => {
  const details = fixture(26), now = clock(sessions[26]);
  details.history.find(r=>r.date===sessions[20]).volume=0;
  assert.equal(rollingReleaseReview(details,now).reviewDate,sessions[27]);
  assert.equal(rollingReleaseReview(details,now+48*3600000).priceLimit,undefined);
});
test('fresh live designations retain matching static details but releases and redesignations never inherit them', () => {
  const details=fixture(), now=clock(sessions[30]);
  const row={official:{active:[designation],upcoming:[]}};
  const current={checkedAt:'2026-12-11T04:00:00Z',stocks:{a:row}};
  const backup={stocks:{a:{releaseDetails:details}}};
  const enriched=mergeReleaseDetails(current,backup,now);
  assert.equal(enriched.checkedAt,current.checkedAt);
  assert.equal(enriched.stocks.a.official.active[0].releaseReview.complete,true);
  assert.equal(row.official.active[0].releaseReview,undefined,'input remains unchanged');
  for(const change of [{effective:sessions[28]},{released:sessions[30]},{level:'danger'}]){
    const changed={stocks:{a:{official:{active:[{...designation,...change}]}}}};
    assert.equal(mergeReleaseDetails(changed,backup,now).stocks.a.official.active[0].releaseReview,undefined);
  }
});
