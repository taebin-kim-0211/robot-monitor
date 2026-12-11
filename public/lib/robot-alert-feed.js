import { mergeReleaseDetails } from './warning-release.js';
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
    return key === 'marketWarnings' ? mergeReleaseDetails(current, backup, clock()) : current;
  };
}
export const loadRobotAlertData = createRobotAlertLoader();
