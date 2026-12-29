// Price bounds are strict: all three rise/high conditions must be false.
// Calendar comes from XKRX; observed zero-volume sessions are excluded for suspensions.
const day = now => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const positive = n => Number.isFinite(n) && n > 0;
const sourceOK = url => /^https:\/\/kind\.krx\.co\.kr\/external\//.test(url || '');
export const sameDesignation = (a, b) => a && b && a.level === b.level &&
  a.effective === b.effective && a.announced === b.announced && !a.released && !b.released;

export function rollingReleaseReview(details, now = Date.now(), afterCompletedReview = false) {
  const { review, notice, history = [], sessions = [], cutoff, checkedAt } = details || {};
  if (!review?.date || !sourceOK(review.source)) return null;
  const result = { date: review.date, source: review.source, checkedAt, cutoff,
    archivedNoticeAt: details.archivedNoticeAt || null };
  const today = day(now);
  if (review.haltPriceRule === true) result.haltPriceRule = true;
  if (now - Date.parse(checkedAt) > 36 * 3600000 || !Number.isFinite(Date.parse(checkedAt))) {
    return { ...result, pending: '해제 조건 자료 갱신 대기' };
  }
  const prices = new Map(history.filter(r => r.date <= cutoff && positive(r.close)).map(r => [r.date, r]));
  const calendar = sessions.filter(d => prices.get(d)?.volume !== 0);
  // Ten actual sessions from designation, so a known suspension shifts the first review.
  const afterDesignation = calendar.filter(d => d >= notice.effective);
  const observed = sessions.filter(d => d >= notice.effective && d <= cutoff);
  if (!observed.every(d => prices.has(d) && Number.isFinite(prices.get(d).volume))) {
    return { ...result, pending: '거래일·거래정지 여부 확인 대기' };
  }
  const earliest = [review.date, afterDesignation[9]].filter(Boolean).sort().at(-1);
  const target = calendar.find(d => d >= earliest && (afterCompletedReview ? d > today : d >= today));
  if (!target) return { ...result, pending: '다음 거래일 확인 대기' };
  result.reviewDate = target;
  result.rolled = target > review.date;
  result.possibleRelease = review.nextSession ? calendar.find(d => d > target) || null : null;
  const rules = review.rules;
  if (!rules?.allMustFail || rules.highWindow !== 15) return { ...result, pending: '공시 해제 요건 확인 필요' };
  const prior = calendar.filter(d => d < target);
  for (const count of [5, 15]) {
    const baseDate = prior.at(-count), baseClose = prices.get(baseDate)?.close, rate = rules['rate' + count];
    result['threshold' + count] = { baseDate, rate, baseClose: positive(baseClose) ? baseClose : null,
      price: positive(baseClose) ? baseClose * (100 + rate) / 100 : null };
  }
  const last14 = prior.slice(-14);
  const highReady = last14.length === 14 && last14.every(d => positive(prices.get(d)?.close));
  result.high14 = highReady ? Math.max(...last14.map(d => prices.get(d).close)) : null;
  result.highFrom = last14[0]; result.highTo = last14.at(-1);
  const limits = [result.threshold5.price, result.threshold15.price, result.high14].filter(positive);
  result.complete = limits.length === 3;
  result.priceLimit = limits.length ? Math.min(...limits) : null;
  result.close = prices.get(target)?.close ?? null;
  result.conditionsMet = result.complete && positive(result.close) ? result.close < result.priceLimit : null;
  if (!afterCompletedReview && target === today && result.conditionsMet === false &&
      new Date(now + 9 * 3600000).toISOString().slice(11, 16) >= '15:40') {
    return { ...rollingReleaseReview(details, now, true), previousReview: { date: target, close: result.close, met: false } };
  }
  return result;
}

export function mergeReleaseDetails(current, backup, now = Date.now()) {
  if (!current?.stocks) return current;
  const stocks = Object.fromEntries(Object.entries(current.stocks).map(([id, row]) => {
    if (!row.official) return [id, row];
    const official = { ...row.official };
    for (const key of ['active', 'upcoming']) official[key] = (official[key] || []).map(notice => {
      const candidates = [row.releaseDetails, backup?.stocks?.[id]?.releaseDetails].flat()
        .filter(d => sameDesignation(notice, d?.notice)).sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
      const details = candidates[0];
      return details ? { ...notice, releaseReview: rollingReleaseReview(details, now) } : notice;
    });
    return [id, { ...row, official }];
  }));
  return { ...current, stocks };
}
