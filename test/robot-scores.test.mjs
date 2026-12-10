import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {RobotScoreStore, createScoreHandler} from '../src/robot-scores.mjs';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'robot-scores-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const options = {directory, ids: ['005380', 'TSLA']};
  return {options, store: await new RobotScoreStore(options).init()};
}
test('scores persist across restarts, including zero, decimals and deleted values', async t => {
  const {options, store} = await fixture(t);
  await store.update({revision: 0, changes: {'005380': 0, TSLA: 8.5}});
  const restarted = await new RobotScoreStore(options).init();
  assert.deepEqual(restarted.snapshot().scores, {'005380': 0, TSLA: 8.5});
  await restarted.update({revision: 1, changes: {TSLA: null}});
  assert.equal((await new RobotScoreStore(options).init()).snapshot().scores.TSLA, null);
  assert.equal(JSON.parse(await readFile(join(options.directory, 'scores.json.bak'), 'utf8')).scores.TSLA, 8.5);
});
test('invalid scores, IDs and stale simultaneous writes never overwrite valid data', async t => {
  const {store} = await fixture(t);
  for (const changes of [{bad: 5}, {TSLA: '9'}, {TSLA: Infinity}, {TSLA: 1000001}, JSON.parse('{"__proto__":8}')]) {
    await assert.rejects(store.update({revision: 0, changes}), e => e.status === 400);
  }
  const results = await Promise.allSettled([store.update({revision: 0, changes: {TSLA: 7}}), store.update({revision: 0, changes: {TSLA: 8}})]);
  assert.equal(results[0].status, 'fulfilled'); assert.equal(results[1].reason.status, 409);
  assert.equal(store.snapshot().scores.TSLA, 7);
});
test('corrupt data fails closed instead of replacing stored scores', async t => {
  const {options} = await fixture(t);
  await writeFile(join(options.directory, 'scores.json'), '{bad');
  await assert.rejects(new RobotScoreStore(options).init());
  assert.equal(await readFile(join(options.directory, 'scores.json'), 'utf8'), '{bad');
});
test('public reads, owner-only mutations, strict CORS and input handling', async t => {
  const {store} = await fixture(t); const token = 'a'.repeat(43); const origin = 'https://taebin-kim-0211.github.io';
  const auth = {authorized: value => value === token, logout() {this.authorized = () => false;}};
  const server = createServer(createScoreHandler({store, auth, origin}));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => {server.closeAllConnections(); server.close(resolve);}));
  const url = `http://127.0.0.1:${server.address().port}/robot-scores`;
  const body = JSON.stringify({revision: 0, changes: {TSLA: 9}});
  const headers = {Origin: origin, 'Content-Type': 'application/json', Authorization: `Bearer ${token}`};
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(url, {method: 'PATCH', headers: {Origin: origin, 'Content-Type': 'application/json'}, body})).status, 401);
  assert.equal((await fetch(url, {method: 'PATCH', headers: {...headers, Origin: 'https://evil.example'}, body})).status, 403);
  assert.equal((await fetch(url, {method: 'PATCH', headers: {...headers, Origin: ''}, body})).status, 403);
  assert.equal((await fetch(url, {method: 'PATCH', headers: {...headers, 'Content-Type': 'text/plain'}, body})).status, 415);
  assert.equal((await fetch(url, {method: 'PATCH', headers, body: '{bad'})).status, 400);
  assert.equal((await fetch(url, {method: 'PATCH', headers, body: JSON.stringify({text: 'x'.repeat(17000)})})).status, 413);
  const preflight = await fetch(url, {method: 'OPTIONS', headers: {Origin: origin}});
  assert.equal(preflight.status, 204); assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal((await fetch(url, {method: 'PATCH', headers, body})).status, 200);
  assert.deepEqual((await (await fetch(url)).json()).scores, {TSLA: 9});
  assert.equal((await fetch(url, {method: 'PATCH', headers, body})).status, 409);
  assert.equal((await fetch(url + '/session', {method: 'DELETE', headers})).status, 200);
  assert.equal((await fetch(url, {method: 'PATCH', headers, body})).status, 401);
});
