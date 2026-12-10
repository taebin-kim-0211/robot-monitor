import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {RobotScoreStore, createScoreHandler} from './robot-scores.mjs';
import {RobotScoreAuth} from './robot-score-auth.mjs';

export async function createRobotScoreService(alertDirectory) {
  if (!alertDirectory) return null;
  const domestic = JSON.parse(await readFile(new URL('../data/robot-members.json', import.meta.url), 'utf8'));
  const overseas = JSON.parse(await readFile(new URL('../data/robot-overseas.json', import.meta.url), 'utf8'));
  const directory = join(alertDirectory, 'scores');
  const store = await new RobotScoreStore({directory, ids: [...domestic.stocks, ...overseas].map(s => s.id)}).init();
  const auth = await new RobotScoreAuth({directory}).init();
  return createScoreHandler({store, auth, origin: 'https://taebin-kim-0211.github.io'});
}
