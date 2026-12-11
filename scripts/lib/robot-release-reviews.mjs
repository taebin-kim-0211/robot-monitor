import { execFileSync } from 'node:child_process';
import { addReleaseReviews } from '../../src/kind-release-notices.mjs';
import { fetchKrxDailyCloses } from '../../src/krx-daily-closes.mjs';
import { addDays, marketDay } from '../../src/market-warnings.mjs';
import { mapLimit } from '../../src/naver.mjs';
import { mergeReleaseDetails } from '../../public/lib/warning-release.js';

export async function enrichRobotReleaseReviews(feed, stocks, now = Date.now(), request = fetch) {
  if (!feed?.stocks) return feed;
  const today = marketDay(now), checkedAt = new Date(now).toISOString();
  const result = structuredClone(feed), notices = { warning: { rows: [] }, danger: { rows: [] } };
  const selected = stocks.filter(s => ['active', 'upcoming'].some(key =>
    result.stocks[s.id]?.official?.[key]?.some(n => n.level in notices && !n.released)));
  if (!selected.length) return result;
  for (const stock of selected) for (const key of ['active', 'upcoming']) {
    for (const n of result.stocks[stock.id].official[key] || []) if (n.level in notices && !n.released) {
      notices[n.level].rows.push({ ...n, releaseReview: null });
    }
  }
  await addReleaseReviews(notices, selected, today, request);
  const script = "import exchange_calendars as x,json,sys\nprint(json.dumps(x.get_calendar('XKRX').sessions_in_range(sys.argv[1],sys.argv[2]).strftime('%Y-%m-%d').tolist()))";
  const sessions = JSON.parse(execFileSync(process.env.ROBOT_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
    ['-c', script, addDays(today, -120), addDays(today, 60)], { encoding: 'utf8' }));
  const localClock = new Date(now + 9 * 3600000).toISOString().slice(11, 16);
  const cutoff = sessions.filter(d => d < today || d === today && localClock >= '15:40').at(-1);
  const results = await mapLimit(selected, 3, async stock => {
    const row = result.stocks[stock.id];
    const matches = [...notices.danger.rows, ...notices.warning.rows].filter(n =>
      n.code.slice(0, 5) === stock.code.slice(0, 5) && n.releaseReview);
    if (!matches.length) return;
    const history = await fetchKrxDailyCloses(stock.code, request);
    row.releaseDetails = matches.map(notice => ({ notice: { level: notice.level, effective: notice.effective, announced: notice.announced },
      review: notice.releaseReview, history: history.filter(r => r.date <= cutoff), sessions, cutoff, checkedAt }));
  });
  console.log('Robot release details: ' + selected.filter(s => result.stocks[s.id].releaseDetails).length + '/' + selected.length);
  if (results.some(r => r.error)) console.warn('Some release price histories unavailable; no estimated prices substituted.');
  return mergeReleaseDetails(result, null, now);
}
