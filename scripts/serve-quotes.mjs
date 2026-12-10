import { KiwoomClient, loadKiwoomCredentials } from '../src/kiwoom-client.mjs';
import { KiwoomLive } from '../src/kiwoom-live.mjs';
import { loadServiceUniverse, comparisonSectorCodes } from '../src/universe.mjs';
import { createQuoteRelay } from '../src/public-relay.mjs';
import { RobotAlerts } from '../src/robot-alerts.mjs';
import { RobotNewsCollector } from '../src/robot-news.mjs';
import { RobotTelegramNotifier } from '../src/robot-telegram.mjs';
import { createRobotScoreService } from '../src/robot-score-service.mjs';

try {
  const universe = loadServiceUniverse(), sectorCodes = comparisonSectorCodes();
  const client = new KiwoomClient({ ...await loadKiwoomCredentials(), mode: process.env.KIWOOM_MODE || 'real' });
  const live = new KiwoomLive({ client, universe, sectorCodes, log: message=>console.log(message) });
  const alerts = process.env.ROBOT_ALERTS_DIR ? new RobotAlerts({ client, directory: process.env.ROBOT_ALERTS_DIR,
    log: message=>console.log(message) }) : null;
  const telegram = process.env.ROBOT_ALERTS_DIR ? new RobotTelegramNotifier({directory:process.env.ROBOT_ALERTS_DIR,log:message=>console.log(message)}) : null;
  const news = process.env.ROBOT_ALERTS_DIR ? new RobotNewsCollector({directory:process.env.ROBOT_ALERTS_DIR,log:message=>console.log(message),onUpdate:data=>telegram.update(data)}) : null;
  const scoreHandler = await createRobotScoreService(process.env.ROBOT_ALERTS_DIR).catch(() => {
    console.error('Robot score store unavailable; quote and news services remain active.'); return null;
  });
  const server = createQuoteRelay({ getPayload:()=>live.snapshot(), ids:universe.stocks.map(s=>s.id),
    scoreHandler,
    getSector:()=>live.sectorSnapshot(), getRobotAlerts:()=>alerts?.snapshot(), getRobotNews:()=>news?.snapshot(), sectorCodes:[...new Set([...sectorCodes,...live.domesticCodes])], origin:'https://taebin-kim-0211.github.io' });
  server.on('error',()=>{ console.error('Quote listener failed'); live.stop(); process.exitCode=1; });
  server.listen(8790,'127.0.0.1',()=>console.log('Public quote relay listening on loopback'));
  live.start();
  const startAlerts = () => void alerts.start().catch(()=>{
    console.error('Robot alert initialization unavailable; retrying.');
    if (!alerts.stopped) setTimeout(startAlerts,60000).unref();
  });
  if (alerts) startAlerts();
  const startNews=()=>void news.start().catch(()=>{console.error('Robot news initialization unavailable; retrying.');if(!news.stopped)setTimeout(startNews,60000).unref();});
  if(news)startNews();
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>{live.stop();alerts?.stop();news?.stop();server.close();});
} catch { console.error('Quote service startup failed; check private credential files and configuration.'); process.exitCode=1; }
