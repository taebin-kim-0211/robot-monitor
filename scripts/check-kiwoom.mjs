// Run on the PC/server whose public IP you registered with Kiwoom.
import { KiwoomClient, loadKiwoomCredentials } from '../src/kiwoom-client.mjs';
import { toNum } from '../public/lib/calc.js';

async function main() {
  const client = new KiwoomClient({ ...await loadKiwoomCredentials(), mode: process.env.KIWOOM_MODE || 'real' });
  await client.authenticate();
  console.log(JSON.stringify({ check: 'authentication', ok: true, expiresAt: client.expiresAt }));
  for (const stock of [{ code: '005930', market: 'KRX' }, { code: 'AAPL', market: 'NASDAQ' }]) {
    const quote = await client.stockInfo(stock);
    const price = Math.abs(toNum(quote.cur_prc) || 0);
    if (!(price > 0)) throw new Error(`${stock.market} quote did not contain a valid price.`);
    console.log(JSON.stringify({ check: 'quote', ...stock, price, changePercent: toNum(quote.flu_rt), ok: true }));
  }
  if (process.argv.includes('--stream')) {
    const counts = { domestic: 0, overseas: 0 };
    const stream = await client.connectQuotes({ domestic: ['005930'], overseas: [{ symbol: 'AAPL', market: 'NASDAQ' }] }, {
      onTick: tick => { counts[tick.type === '0B' ? 'domestic' : 'overseas']++; },
      onState: status => console.log(JSON.stringify({ check: 'stream', ...status })),
    });
    console.log('Listening for 30 seconds. Zero ticks outside trading hours is possible.');
    await new Promise(resolve => setTimeout(resolve, 30000));
    stream.close();
    console.log(JSON.stringify({ check: 'tick-count', ...counts }));
  }
}

main().catch(error => {
  // Only our sanitised errors and static validation messages reach the console.
  console.error(error.message);
  process.exitCode = 1;
});
