import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyScores, missingScores, ScoreClient} from '../public/lib/robot-score-client.js';

test('migration preserves zero and decimal scores without reviving deleted remote scores', () => {
  const data = {'robot.stock-score.a': '0', 'robot.stock-score.b': '8.5', 'robot.stock-score.c': '', 'robot.stock-score.d': 'broken', 'robot.stock-score.e': '5', 'csm.stock-score.f': '10'};
  const local = legacyScores({getItem: key => data[key] ?? null}, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(local, {a: 0, b: 8.5, e: 5});
  assert.deepEqual(missingScores(local, {b: null, e: 9}), {a: 0});
});
test('client does not claim success on rejected or lost writes, and clears expired authentication', async () => {
  const client = new ScoreClient({request: async () => new Response('{"error":"owner_login_required"}', {status: 401})});
  client.token = 'example';
  await assert.rejects(client.save(0, {TSLA: 8}), error => error.code === 'owner_login_required');
  assert.equal(client.token, null);
  client.request = async () => {throw Error('connection lost');};
  await assert.rejects(client.save(0, {TSLA: 8}), error => error.code === 'network_error');
});
test('client sends expected revision and bearer token only in headers', async () => {
  const client = new ScoreClient({request: async (url, init) => {
    assert.equal(url, 'https://54-116-244-40.sslip.io/robot-scores');
    assert.equal(init.headers.Authorization, 'Bearer example');
    assert.deepEqual(JSON.parse(init.body), {revision: 4, changes: {TSLA: null}});
    return new Response('{"revision":5,"scores":{"TSLA":null}}');
  }});
  client.token = 'example'; assert.equal((await client.save(4, {TSLA: null})).revision, 5);
});
test('browser fetch is called without a class receiver', async () => {
  const client = new ScoreClient({request: async function () {
    assert.equal(this, undefined, 'Window.fetch must not receive ScoreClient as this');
    return new Response('{"revision":0,"scores":{}}');
  }});
  assert.equal((await client.read()).revision, 0);
});
