import { getJson, mapLimit } from '../../src/naver.mjs';
import { fetchKrxDailyCloses } from '../../src/krx-daily-closes.mjs';
import { resolveMarketWarningNotices } from '../../src/market-warning-notices.mjs';
import { officialForStock, lastClosedDate, KIND_WARNINGS, marketDay, intradayPriceBases, priceChecks } from '../../src/market-warnings.mjs';
import { marketTransitionNotices } from '../../src/warning-transitions.mjs';
import { collectWarningLimits } from '../../src/warning-limits.mjs';
import { krxSessions, enrichRobotReleaseReviews } from './robot-release-reviews.mjs';

const labels = { attention: '투자주의', warning: '투자경고', danger: '투자위험' };

// Build a backup for the full domestic list, including names not on the realtime relay.
// Use only actual KIND rows for the current status and only regular-market closes
// for the release and halt prices. The existing price checks use adjusted history.
export function decisionRow({ official, regular, history, benchmark, today, cutoff, sessions, fallback }) {
  const rows = regular.filter(bar => bar.date <= cutoff);
  const [last, previous] = rows;
  const close = last ? { ...last, previousClose: previous?.close, previousDate: previous?.date } : fallback?.officialClose;
  const warning = official.active?.find(n => n.level === 'warning');
  const transitions = official.transitions;
  if (warning && transitions) {
    const dayBefore = sessions[sessions.indexOf(warning.effective) - 1];
    transitions.designationClose = rows.find(r => r.date === dayBefore)?.close;
    const preview = transitions.haltPreview;
    if (preview && preview.date === last?.date) {
      const i = sessions.indexOf(last.date);
      if (i >= 2 && sessions[i - 1] === previous?.date && sessions[i - 2] === preview.baseDate &&
          sessions[i + 1] === preview.possibleHaltDate) {
        preview.settledBase = rows.find(r => r.date === preview.baseDate)?.close;
      }
    }
  }
  function session(date) {
    const i = sessions.indexOf(date);
    if (i < 2 || sessions[i - 1] > cutoff) return null;
    const prior = sessions[i - 1];
    const bases = intradayPriceBases(history, benchmark, date, prior, prior);
    if (!bases) return null;
    const warningDay = warning && date >= warning.effective ?
      1 + rows.filter(r => r.date >= warning.effective && r.date < date && r.volume !== 0).length : null;
    return { ...bases, tradingSession: true, followingDate: sessions[i + 1],
      twoSessionsAgo: sessions[i - 2], warningDay };
  }
  const next = sessions.find(d => d > today);
  return { official, officialClose: close || null, prices: priceChecks(history, benchmark, cutoff) || fallback?.prices,
    intraday: session(today), nextSession: next ? session(next) : null };
}

function fromRelay(relay) {
  const out = { attention: { rows: [] }, warning: { rows: [] }, danger: { rows: [] } };
  for (const { official } of Object.values(relay.stocks)) {
    for (const n of [...official?.active || [], ...official?.upcoming || [], ...official?.attentionHistory || []]) {
      if (n?.code && out[n.level]) out[n.level].rows.push(n);
    }
  }
  return out;
}

export function regularNaverRows(data) {
  if (!Array.isArray(data)) return [];
  const numeric = value => value == null || value === '' ? null : Number(String(value).replaceAll(',', ''));
  return data.flatMap(r => {
    const date = r.localTradedAt?.slice(0,10), close = numeric(r.closePriceRaw ?? r.closePrice);
    const volume = numeric(r.accumulatedTradingVolumeRaw ?? r.accumulatedTradingVolume);
    const change = numeric(r.fluctuationsRatioRaw ?? r.fluctuationsRatio);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(close > 0) || !Number.isSafeInteger(volume) || volume < 0) return [];
    return [{ date, close, volume, dayChange: Number.isFinite(change) ? change : null }];
  }).sort((a,b) => b.date.localeCompare(a.date));
}

export async function buildRobotWarningBoard({ stocks, relay, histories, benchmarks, indices, now = Date.now() }) {
  const today = marketDay(now), sessions = krxSessions(today);
  const byMarket = Object.fromEntries(benchmarks.filter(b => b.kind === 'KR').map(b => [b.id, b.history.slice(-300)]));
  const cutoffs = Object.fromEntries(Object.keys(byMarket).map(market => [market,
    sessions.filter(d => d <= lastClosedDate(now, indices[market])).at(-1)]));
  const current = relay?.officialDate === today ? relay : null;
  let daumFailures = 0;
  async function regularBars(stock) {
    if (daumFailures < 6) {
      try {
        const rows = await fetchKrxDailyCloses(stock.code);
        if (rows.length) return rows;
      } catch { daumFailures++; }
    }
    const fallback = await getJson('https://m.stock.naver.com/api/stock/' + stock.code + '/price?pageSize=60&page=1', { attempts: 1 });
    return regularNaverRows(fallback);
  }
  const [notices, prices, checks] = await Promise.all([
    resolveMarketWarningNotices(today, now),
    mapLimit(stocks, 6, regularBars),
    mapLimit(stocks, 5, async stock => {
      const basic = await getJson('https://m.stock.naver.com/api/stock/' + stock.code + '/basic', { attempts: 1 });
      if (basic?.itemCode !== stock.code || !basic.stockName) throw new Error('종목 정보 확인 대기');
      return basic.marketAlertType?.text || '';
    }),
  ]);
  const direct = !Object.keys(notices.errors).length;
  if (!direct && !current) return relay;
  const official = direct ? notices.official : fromRelay(current);
  const result = direct ? { checkedAt: new Date(now).toISOString(), officialCheckedAt: notices.officialCheckedAt,
    officialDate: today, source: KIND_WARNINGS, errors: notices.errors, fallbackLevels: notices.fallbackLevels, stocks: {} }
    : { ...current, stocks: {} };
  const [transitions, limits] = await Promise.all([
    marketTransitionNotices(official, stocks, today), collectWarningLimits(official, stocks, today)
  ]);
  // Only a dated KRX daily limit is eligible. A theoretical 30% move is
  // not interchangeable with the exchange's adjusted reference price.
  await mapLimit(stocks.filter(s => !limits[s.id] && s.q?.at && Number.isFinite(Date.parse(s.q.at)) &&
      marketDay(Date.parse(s.q.at)) === today && (transitions[s.id] ||
        officialForStock(s, official, today, []).active.length)), 4, async stock => {
    const data = await getJson('https://m.stock.naver.com/api/stock/' + stock.code + '/integration', {attempts:1});
    if (data.itemCode !== stock.code || !Array.isArray(data.totalInfos)) return;
    const entry = data.totalInfos.find(info => info.key === '상한가' && info.code === 'upperLimitPrice');
    const price = Number(String(entry?.value || '').replaceAll(',', ''));
    if (Number.isSafeInteger(price) && price >= stock.q.p && price > 0 && stock.q.previousClose > 0 &&
        price > stock.q.previousClose) limits[stock.id] = { date: today, price };
  });
  const closes = {};
  for (const [i, stock] of stocks.entries()) {
    const { id, market } = stock;
    const benchmark = byMarket[market], cutoff = cutoffs[market];
    const fallback = current?.stocks?.[id];
    if (!direct && !fallback?.official) continue;
    const status = direct ? officialForStock(stock, official, today, benchmark.filter(b => b.date <= today).map(b => b.date))
      : { ...fallback.official };
    delete status.warningPreviewCandidate;
    if (direct) {
      const cross = checks[i];
      const active = status.active.map(n => labels[n.level]);
      if (cross.error && !active.length) status.complete = false;
      if (cross.value && !active.includes(cross.value)) {
        status.complete = false;
        status.recheck = Object.values(labels).includes(cross.value) ? cross.value : '';
      }
    }
    if (limits[id]) status.upperLimit = limits[id];
    if (transitions[id]) status.transitions = transitions[id];
    const regular = prices[i].value || [];
    if (regular.length) closes[id] = regular;
    result.stocks[id] = decisionRow({ official: status, regular, history: histories[id].slice(-300),
      benchmark, today, cutoff, sessions, fallback });
  }
  console.log('Regular prices collected', Object.keys(closes).length, 'Daum errors', daumFailures);
  console.log('Robot KRX warnings', direct ? 'KIND' : 'relay', Object.keys(result.stocks).length,
    'complete', Object.values(result.stocks).filter(r => r.official.complete).length,
    'transitions', Object.keys(transitions).length, 'limits', Object.keys(limits).length);
  return enrichRobotReleaseReviews(result, stocks, now, fetch, { sessions, closes, cutoffs });
}
