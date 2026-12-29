import { mergeReleaseDetails } from './warning-release.js';
import { validOfficial } from './market-warnings.js';

// The live relay can have a more recent status but a smaller universe and
// fewer decision fields. Never combine different notices or trading dates.
function noticeKey(official) {
  const key = n => [n.level, n.effective, n.announced, n.released, n.reason].join('/');
  return ['active','upcoming'].map(k => (official?.[k] || []).map(key).sort().join(',')).join('|');
}

export function combineRobotWarnings(current, backup, now) {
  if (!current || current === backup || !validOfficial(backup, now)) return mergeReleaseDetails(current, null, now);
  if (!validOfficial(current, now)) return mergeReleaseDetails(backup, null, now);
  const stocks = { ...current.stocks };
  let supplemental = false;
  for (const [id, saved] of Object.entries(backup.stocks)) {
    const live = stocks[id];
    if (!live) {
      stocks[id] = saved;
      supplemental = true;
      continue;
    }
    if (!live.official || !saved.official || noticeKey(live.official) !== noticeKey(saved.official)) continue;
    const row = { ...live, official: { ...live.official } };
    const sameClose = live.officialClose && live.officialClose.date === saved.officialClose?.date &&
      live.officialClose.close === saved.officialClose.close;
    if (sameClose || !live.officialClose || saved.officialClose?.date > live.officialClose.date) {
      if (saved.officialClose) row.officialClose = { ...live.officialClose, ...saved.officialClose };
      if (saved.prices?.date >= (live.prices?.date || "")) row.prices = saved.prices;
      for (const key of ['intraday','nextSession']) {
        const session = saved[key];
        if (session?.previousDate === row.officialClose?.date && session) row[key] = session;
      }
    }
    if (saved.official.complete && live.official.complete) {
      for (const key of ['transitions', 'upperLimit']) {
        if (saved.official[key] && !row.official[key]) row.official[key] = saved.official[key];
      }
    }
    stocks[id] = row;
  }
  const supplementCheckedAt = backup.officialCheckedAt || backup.checkedAt;
  return mergeReleaseDetails({ ...current, stocks, ...(supplemental ? { supplementCheckedAt } : {}) }, backup, now);
}

const endpoint = 'https://54-116-244-40.sslip.io/live.json?robotAlerts=1';
export function createRobotAlertLoader({ fetchImpl = fetch, clock = Date.now } = {}) {
  let cached, pending, nextAttempt = 0;
  async function relay() {
    if (!pending && clock() >= nextAttempt) {
      nextAttempt = clock() + 50000;
      pending = fetchImpl(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(7000) })
        .then(r => r.ok ? r.json() : null).then(data => { if (data) cached = data; })
        .catch(() => {}).finally(() => { pending = null; });
    }
    if (pending) await pending;
    return cached;
  }
  return async function loadRobotAlertData(path, loadStatic) {
    const key = { 'data/market-warnings.json': 'marketWarnings', 'data/short-heat.json': 'shortHeat' }[path];
    if (!key) return loadStatic(path);
    const [live, backup] = await Promise.all([relay(), loadStatic(path).catch(() => null)]);
    const newer = [live?.[key], backup].filter(data => data?.stocks && Number.isFinite(Date.parse(data.checkedAt)))
      .sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
    const current = newer[0] || null;
    return key === 'marketWarnings' ? combineRobotWarnings(current, backup, clock()) : current;
  };
}
export const loadRobotAlertData = createRobotAlertLoader();
