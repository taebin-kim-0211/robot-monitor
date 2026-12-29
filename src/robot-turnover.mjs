// Actual traded value, not closing price × volume. Amounts are returned in KRW 100m.
// NXT launched on 2025-03-04: https://www.fsc.go.kr/no010101/83953
const nxtLaunch = '2025-03-04';
export function parseTurnover(rows) {
  return rows.flatMap(row => {
    const date = row.date?.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    const integrated = Number.isFinite(row.totalAccTradePrice) && row.totalAccTradePrice >= 0;
    const beforeNxt = date < nxtLaunch && Number.isFinite(row.accTradePrice) && row.accTradePrice >= 0;
    const amount = integrated ? row.totalAccTradePrice : beforeNxt ? row.accTradePrice : null;
    // Keep missing dates for pagination/coverage, but never mix a KRX-only
    // amount into a post-launch integrated series or silently turn it into zero.
    return [{date, turnover: amount == null ? null : amount / 1e8,
      turnoverVenue: integrated ? 'integrated' : beforeNxt ? 'KRX-pre-NXT' : 'unavailable'}];
  });
}

export async function fetchTurnover(code, {request = fetch} = {}) {
  const values = new Map();
  for (let page = 1; page <= 20; page++) {
    let data, error;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await request(`https://finance.daum.net/api/quote/A${code}/days?symbolCode=A${code}&page=${page}&perPage=10000`, {
          headers: {'User-Agent': 'Mozilla/5.0', Referer: `https://finance.daum.net/quotes/A${code}`},
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw Error(`Turnover HTTP ${response.status}`);
        data = await response.json();
        if (!Array.isArray(data.data)) throw Error('Invalid turnover response');
        break;
      } catch (e) { error = e; }
    }
    if (!Array.isArray(data?.data)) throw error;
    const before = values.size;
    for (const bar of parseTurnover(data.data)) values.set(bar.date, bar);
    if (data.data.length && values.size === before) throw Error(`Repeated turnover page: ${code}`);
    if (!data.data.length || page >= data.totalPages || (data.totalPages == null && data.data.length < 10000)) {
      if (!values.size) throw Error(`Missing turnover history: ${code}`);
      return values;
    }
  }
  throw Error(`Incomplete turnover pagination: ${code}`);
}

// Only reuse dated final amounts, never a same-day intraday total or a ratio.
// A fresh short series can patch a failed full-history request.
export function savedTurnover(snapshot, code, recent = []) {
  const end = new Date(Date.parse(snapshot.generatedAt) + 9*3600000).toISOString();
  const day = end.slice(0,10);
  const saved = snapshot.stocks?.[code]?.history || [];
  const amounts = new Map();
  for (const { date, turnover, turnoverVenue } of saved) {
    if (date > day || (date === day && end.slice(11,16) < '20:10')) continue;
    if (!Number.isFinite(turnover) || turnover < 0) continue;
    if (turnoverVenue === 'integrated' || (date < nxtLaunch && turnoverVenue === 'KRX-pre-NXT')) {
      amounts.set(date, {date,turnover,turnoverVenue});
    }
  }
  for (const bar of parseTurnover(recent)) if (bar.turnover != null) amounts.set(bar.date,bar);
  if (!amounts.size) throw Error('No verified turnover for '+code);
  return amounts;
}

export function robotTurnoverLoader(request=fetch) {
  let cached, failures = 0, smallFailures = 0;
  const backupCodes = new Set();
  const url = 'https://taebin-kim-0211.github.io/robot-monitor/robot/data/sectors.json';
  const archive = async () => {
    const response = await request(url, {cache:'no-store',signal:AbortSignal.timeout(45000)});
    if (!response.ok) throw Error('Published turnover HTTP '+response.status);
    const data = await response.json();
    if (!data.stocks || !Number.isFinite(Date.parse(data.generatedAt))) throw Error('Invalid published robot history');
    console.log('Reusing same-date verified turnover from',data.generatedAt);
    return data;
  };
  async function load(code) {
    if (failures < 4) {
      try { return await fetchTurnover(code, {request}); }
      catch (error) {
        failures++;
        console.warn('Full turnover lookup failed', code, error.cause?.code || error.message);
      }
    }
    cached ??= archive();
    const recent = async () => {
      if (smallFailures >= 4) return [];
      try {
        const r = await request('https://finance.daum.net/api/quote/A'+code+'/days?symbolCode=A'+code+'&page=1&perPage=60',
          {headers:{'User-Agent':'Mozilla/5.0',Referer:'https://finance.daum.net/quotes/A'+code},signal:AbortSignal.timeout(6000)});
        const rows = r.ok && (await r.json()).data;
        if (!Array.isArray(rows)) throw Error('Recent turnover unavailable');
        return rows;
      } catch { smallFailures++; return []; }
    };
    const [previous,rows]=await Promise.all([cached,recent()]);
    backupCodes.add(code);
    return savedTurnover(previous,code,rows);
  }
  return {load,backupCodes};
}
