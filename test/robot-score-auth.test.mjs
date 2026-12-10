import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {RobotScoreAuth} from '../src/robot-score-auth.mjs';

const password = 'test-password-only-456';
const config = {version: 1, algorithm: 'scrypt', N: 32768, r: 8, p: 1, salt: '01'.repeat(16)};
config.hash = scryptSync(password, Buffer.from(config.salt, 'hex'), 32, {N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024}).toString('hex');
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'robot-score-auth-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  let now = 1000000, current = config;
  const options = {directory, clock: () => now, loadPassword: async () => current};
  return {auth: await new RobotScoreAuth(options).init(), options, advance: value => now += value, rotate: () => {current = {...config, salt: '02'.repeat(16)};}};
}
test('correct password issues a scoped expiring session; wrong passwords never grant access', async t => {
  const {auth, advance} = await fixture(t);
  await assert.rejects(auth.verify({password: 'wrong-password-here'}), e => e.code === 'invalid_password');
  advance(1001);
  const session = await auth.verify({password});
  assert.equal(session.token.length, 43); assert.equal(await auth.authorized(session.token), true);
  assert.equal(await auth.authorized('x'.repeat(43)), false);
  advance(12 * 3600000);
  assert.equal(await auth.authorized(session.token), false);
});
test('replay protection after logout, password rotation and service restart', async t => {
  const {auth, options, rotate} = await fixture(t);
  const one = await auth.verify({password}); auth.logout(one.token);
  assert.equal(await auth.authorized(one.token), false);
  const two = await auth.verify({password});
  const restarted = await new RobotScoreAuth(options).init();
  assert.equal(await restarted.authorized(two.token), false);
  rotate(); assert.equal(await auth.authorized(two.token), false);
  const disk = await readFile(join(options.directory, 'login-rate.json'), 'utf8');
  assert.ok(!disk.includes(password)); assert.ok(!disk.includes(two.token));
});
test('five failed passwords cause a persistent cooldown, even after restart', async t => {
  const {auth, options, advance} = await fixture(t);
  for (let i = 0; i < 5; i++) {await assert.rejects(auth.verify({password: 'wrong-password-here'})); advance(1001);}
  await assert.rejects(auth.verify({password}), e => e.status === 429);
  const restarted = await new RobotScoreAuth(options).init();
  await assert.rejects(restarted.verify({password}), e => e.status === 429);
  advance(60000); assert.ok((await restarted.verify({password})).token);
});
test('missing password configuration fails closed', async t => {
  const {auth} = await fixture(t); auth.loadPassword = async () => {throw Error('missing');};
  await assert.rejects(auth.verify({password}), e => e.status === 503);
});
test('Python secure setup hashes are accepted by the Node verifier', async t => {
  const {auth} = await fixture(t);
  const script = "import runpy,json; m=runpy.run_path('scripts/setup-score-password.py'); print(json.dumps(m['password_record']('test-password-only-456')))";
  const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', script], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  const record = JSON.parse(result.stdout); assert.ok(!result.stdout.includes(password));
  auth.loadPassword = async () => record;
  assert.equal(await auth.authorized((await auth.verify({password})).token), true);
});
test('four-character passwords work in setup and login; shorter values are rejected', async t => {
  const {auth} = await fixture(t);
  const script = "import runpy,json; m=runpy.run_path('scripts/setup-score-password.py'); print(json.dumps(m['password_record']('7492')))";
  const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', script], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  auth.loadPassword = async () => JSON.parse(result.stdout);
  assert.equal(await auth.authorized((await auth.verify({password: '7492'})).token), true);
  await assert.rejects(auth.verify({password: '749'}), e => e.code === 'invalid_password');
  const short = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', "import runpy; runpy.run_path('scripts/setup-score-password.py')['password_record']('749')"], {encoding: 'utf8'});
  assert.notEqual(short.status, 0);
});
