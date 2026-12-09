// Match the price and day-change actually shown in the stock table.
export function visibleQuote(stock, premarket) {
  const pre = stock.kind === 'KR' && premarket?.[stock.id];
  if (pre) return { price: pre.p, change: pre.chg };
  const q = stock.q || {};
  const ext = stock.kind === 'GL' && q.ext;
  return { price: ext?.p ?? q.p, change: ext ? (q.p > 0 ? (ext.p / q.p - 1) * 100 : null) : q.chg };
}

export function quoteDirection(previous, next, digits) {
  if (!Number.isFinite(previous) || !Number.isFinite(next)) return '';
  const before = digits == null ? previous : Number(previous.toFixed(digits));
  const after = digits == null ? next : Number(next.toFixed(digits));
  return after === before ? '' : after > before ? 'up' : 'down';
}
