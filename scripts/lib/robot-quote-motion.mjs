// Keep the robot-specific quote effects when the upstream site is refreshed.
export function applyRobotQuoteMotion(source) {
  function replace(before, after) {
    if (!source.includes(before)) throw new Error('Review upstream quote motion integration: ' + before.slice(0, 90));
    source = source.replace(before, after);
  }
  replace('const flash = new Map();', 'const flash = new Map();\nconst changeFlash = new Map();');
  replace('if (!live?.q) return;', 'if (!live?.q) return;\n  const beforeQuotes = new Map(snapshot.stocks.map(stock => [stock.id, visibleQuote(stock, currentPremarket())]));');
  replace(`    const previousPrice = stock.q?.ext?.p ?? stock.q?.p;
    const displayedPrice = ext?.p ?? p;
    if (previousPrice != null && displayedPrice !== previousPrice) flash.set(stock.id, displayedPrice > previousPrice ? "up" : "down");`, '');
  replace('  for (const [id, quote] of Object.entries(live.idx || {})) {', `  for (const stock of snapshot.stocks) {
    const before = beforeQuotes.get(stock.id);
    const after = visibleQuote(stock, currentPremarket());
    const priceDirection = quoteDirection(before.price, after.price);
    const changeDirection = quoteDirection(before.change, after.change, 2);
    if (priceDirection) flash.set(stock.id, priceDirection);
    if (changeDirection) changeFlash.set(stock.id, changeDirection);
  }
  for (const [id, quote] of Object.entries(live.idx || {})) {`);
  replace('sameRevision && !flash.size', 'sameRevision && !flash.size && !changeFlash.size');
  replace('  flash.clear();', '  flash.clear();\n  changeFlash.clear();');
  replace('    return { html: basis ? `<span title="${basis}">${fmtPct(d.chg, 2)}</span>` : fmtPct(d.chg, 2), cls: signClass(d.chg) };',
    '    return { html: `<span class="quote-change"${basis ? ` title="${basis}"` : ""}>${fmtPct(d.chg, 2)}</span>`, cls: [signClass(d.chg), changeFlash.has(s.id) ? "flash-" + changeFlash.get(s.id) : ""].filter(Boolean).join(" ") };');
  return 'import { visibleQuote, quoteDirection } from "./lib/quote-motion.js";\n' + source;
}
