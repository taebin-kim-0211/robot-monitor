import { KiwoomClient, loadKiwoomCredentials } from '../src/kiwoom-client.mjs';
import { KiwoomLive } from '../src/kiwoom-live.mjs';
import { loadServiceUniverse, comparisonSectorCodes } from '../src/universe.mjs';
import { createQuoteRelay } from '../src/public-relay.mjs';

try {
  const universe = loadServiceUniverse(), sectorCodes = comparisonSectorCodes();
  const client = new KiwoomClient({ ...await loadKiwoomCredentials(), mode: process.env.KIWOOM_MODE || 'real' });
  const live = new KiwoomLive({ client, universe, sectorCodes, log: message=>console.log(message) });
  const server = createQuoteRelay({ getPayload:()=>live.snapshot(), ids:universe.stocks.map(s=>s.id),
    getSector:()=>live.sectorSnapshot(), sectorCodes:[...new Set([...sectorCodes,...live.domesticCodes])], origin:'https://taebin-kim-0211.github.io' });
  server.on('error',()=>{ console.error('Quote listener failed'); live.stop(); process.exitCode=1; });
  server.listen(8790,'127.0.0.1',()=>console.log('Public quote relay listening on loopback'));
  live.start();
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>{live.stop();server.close();});
} catch { console.error('Quote service startup failed; check private credential files and configuration.'); process.exitCode=1; }
