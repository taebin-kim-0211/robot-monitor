// Reuse the original KIND builder and shortHeatMetrics with the robot membership.
// The existing Kiwoom client supplies read-only charts; no second stream or token manager.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { getJson, fetchIndexRealtime, mapLimit } from './naver.mjs';
import { marketDay, lastClosedDate } from './market-warnings.mjs';
import { parseRegularBars, shortHeatMetrics } from './short-heat.mjs';
import { ROOT } from './universe.mjs';
const runFile = promisify(execFile);
const read = path => readFile(path, 'utf8').then(JSON.parse).catch(() => null);

export class RobotAlerts {
  constructor({ client, directory, log = () => {} }) {
    this.client = client; this.directory = directory; this.log = log;
    this.warnings = null; this.heat = null; this.stopped = false;
  }
  async save(name, value) {
    const path = join(this.directory, name), pending = path + '.tmp';
    await writeFile(pending, JSON.stringify(value)); await rename(pending, path);
  }
  async start() {
    await mkdir(this.directory, { recursive: true });
    const manifest = await read(join(ROOT, 'data', 'robot-members.json'));
    if (!manifest?.stocks?.length) throw new Error('Robot membership is missing.');
    const ids = manifest.stocks.map(s => s.id), raw = {};
    for (let i = 0; i < ids.length; i += 40) {
      const data = await getJson('https://polling.finance.naver.com/api/realtime/domestic/stock/' + ids.slice(i, i + 40).join(','));
      for (const row of data.datas || []) raw[row.itemCode] = row;
    }
    this.stocks = manifest.stocks.map(s => {
      const market = raw[s.id]?.stockExchangeType?.name;
      if (!['KOSPI', 'KOSDAQ'].includes(market)) throw new Error('Robot exchange metadata missing.');
      return { ...s, code: s.id, kind: 'KR', market };
    });
    await this.save('universe.json', { stocks: this.stocks });
    [this.warnings, this.heat] = await Promise.all(['market-warnings.json', 'short-heat.json'].map(n => read(join(this.directory, n))));
    void this.refreshWarnings(); void this.refreshHeat();
    this.timer = setInterval(() => { void this.refreshWarnings(); void this.refreshHeat(); }, 60000);
  }
  stop() { this.stopped = true; clearInterval(this.timer); }
  snapshot() {
    // Only outputs constructed from public notices, quotes and derived metrics are returned.
    const filter = feed => feed && { ...feed, stocks: Object.fromEntries(this.stocks.filter(s => feed.stocks?.[s.id])
      .map(s => [s.id, feed.stocks[s.id]])) };
    return { marketWarnings: filter(this.warnings), shortHeat: filter(this.heat) };
  }
  async refreshWarnings() {
    const now = Date.now();
    if (this.stopped || this.warningBusy || now < (this.nextWarningAt || 0)) return;
    this.warningBusy = true;
    try {
      await runFile(process.execPath, [join(ROOT, 'scripts', 'build-market-warnings.mjs'), '--snapshot',
        join(this.directory, 'universe.json'), '--out', this.directory], { cwd: ROOT, timeout: 240000, maxBuffer: 256000 });
      const next = await read(join(this.directory, 'market-warnings.json'));
      if (Object.keys(next?.stocks || {}).length !== this.stocks.length) throw new Error('Incomplete warning universe.');
      this.warnings = next;
      this.nextWarningAt = now + (Object.keys(next.errors || {}).length ? 5 : 15) * 60000;
      this.log('Robot official warnings refreshed: ' + this.stocks.length);
    } catch { this.nextWarningAt = now + 5 * 60000; this.log('Robot warning refresh unavailable; retaining timestamped data.'); }
    finally { this.warningBusy = false; }
  }
  async refreshHeat() {
    const now = Date.now(), date = marketDay(now), local = new Date(now + 9 * 3600000).toISOString();
    const clock = local.slice(11, 16), day = new Date(local).getUTCDay();
    const intraday = day > 0 && day < 6 && clock >= '09:00' && clock < '15:30';
    if (this.stopped || this.heatBusy || now < (this.nextHeatAt || 0) && !intraday) return;
    if (intraday && now < (this.lastHeatAt || 0) + 5 * 60000) return;
    this.heatBusy = true; this.lastHeatAt = now;
    try {
      const indices = await fetchIndexRealtime('KR', ['KOSPI', 'KOSDAQ'], { attempts: 1 });
      const cutoffs = Object.fromEntries(['KOSPI', 'KOSDAQ'].map(m => [m, lastClosedDate(now, indices[m])]));
      const results = await mapLimit(this.stocks, 3, async stock => {
        const request = async options => parseRegularBars(await this.client.dailyBars({ code: stock.id, date, ...options }));
        const [krx, adjusted, integrated, shareData] = await Promise.all([
          request({}), request({ adjusted: true }), request({ integrated: true }),
          fetch(`https://finance.daum.net/api/quote/A${stock.id}/days?symbolCode=A${stock.id}&page=1&perPage=60`, {
            headers: { 'User-Agent': 'Mozilla/5.0', Referer: `https://finance.daum.net/quotes/A${stock.id}` },
            signal: AbortSignal.timeout(8000),
          }).then(r => r.ok ? r.json() : null).catch(() => null),
        ]);
        const shares = new Map((shareData?.data || []).filter(r => r.date?.slice(0, 10) <= date)
          .map(r => [r.date.slice(0, 10), r.listedSharesCount]));
        const closed = krx.find(r => r.volume > 0 && r.date <= cutoffs[stock.market]);
        return { closed: closed ? shortHeatMetrics(krx, adjusted, integrated, shares, closed.date) : null,
          live: intraday ? shortHeatMetrics(krx, adjusted, integrated, shares, date, { intraday: true }) : null };
      });
      const stocks = Object.fromEntries(this.stocks.map((stock, i) => [stock.id,
        results[i].value || { closed: this.heat?.stocks?.[stock.id]?.closed || null, live: null }]));
      const next = { schema: 5, date, checkedAt: new Date(now).toISOString(), cutoffs, stocks };
      if (results.every(r => r.error)) throw new Error('Daily-chart collection unavailable.');
      await this.save('short-heat.json', next); this.heat = next;
      this.nextHeatAt = now + (intraday ? 5 : 30) * 60000;
      this.log('Robot daily-chart comparisons refreshed: ' + results.filter(r => r.value).length);
    } catch { this.nextHeatAt = now + 5 * 60000; this.log('Robot daily-chart refresh unavailable; retaining timestamped data.'); }
    finally { this.heatBusy = false; }
  }
}
