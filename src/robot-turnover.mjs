// Actual traded value, not closing price × volume. Amounts are returned in KRW 100m.
export function parseTurnover(rows) {
  return rows.flatMap(row => {
    const date = row.date?.slice(0, 10);
    const integrated = Number.isFinite(row.totalAccTradePrice) && row.totalAccTradePrice >= 0;
    const amount = integrated ? row.totalAccTradePrice : row.accTradePrice;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount) || amount < 0) return [];
    return [{date, turnover: amount / 1e8, turnoverVenue: integrated ? 'integrated' : 'KRX'}];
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
