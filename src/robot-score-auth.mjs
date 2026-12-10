import {readFile, mkdir, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {ScoreError, atomicJson} from './robot-scores.mjs';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
export const passwordPath = join(homedir(), '.config/cybersecurity-monitor/credentials/score-owner.json');
export async function readOwnerPassword(path = passwordPath) {
  const info = await stat(path);
  if (!info.isFile() || info.size > 4096 || (process.platform !== 'win32' && (info.mode & 0o077))) throw Error('Invalid password configuration');
  const value = JSON.parse(await readFile(path, 'utf8'));
  if (value.version !== 1 || value.algorithm !== 'scrypt' || value.N !== 32768 || value.r !== 8 || value.p !== 1
    || !/^[a-f0-9]{32}$/.test(value.salt) || !/^[a-f0-9]{64}$/.test(value.hash)) throw Error('Invalid password configuration');
  return value;
}

export class RobotScoreAuth {
  constructor({directory, loadPassword = readOwnerPassword, clock = Date.now}) {
    this.directory = directory; this.path = join(directory, 'login-rate.json');
    this.loadPassword = loadPassword; this.clock = clock; this.sessions = new Map(); this.busy = false; this.identity = null;
  }
  async init() {
    await mkdir(this.directory, {recursive: true, mode: 0o700});
    try { this.rate = JSON.parse(await readFile(this.path, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; this.rate = {next: 0, failures: 0}; }
    if (!Number.isFinite(this.rate.next) || !Number.isSafeInteger(this.rate.failures) || this.rate.failures < 0) throw Error('Invalid login rate state');
    return this;
  }
  prune() {for (const [key, value] of this.sessions) if (value.expiresAt <= this.clock()) this.sessions.delete(key);}
  async verify(body) {
    this.prune(); const now = this.clock();
    if (this.busy || now < this.rate.next) throw new ScoreError(429, 'login_rate_limit');
    if (!body || typeof body.password !== 'string' || body.password.length < 12 || Buffer.byteLength(body.password) > 256) throw new ScoreError(401, 'invalid_password');
    this.busy = true;
    try {
      let config;
      try { config = await this.loadPassword(); } catch { throw new ScoreError(503, 'owner_auth_unavailable'); }
      const identity = digest(config.salt + config.hash);
      if (this.identity !== identity) {this.sessions.clear(); this.identity = identity;}
      const actual = await derive(body.password, Buffer.from(config.salt, 'hex'), 32, {N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024});
      if (!timingSafeEqual(actual, Buffer.from(config.hash, 'hex'))) {
        const failures = this.rate.failures + 1;
        this.rate = {failures, next: now + (failures % 5 === 0 ? 60000 : 1000)};
        await atomicJson(this.path, this.rate);
        throw new ScoreError(401, 'invalid_password');
      }
      this.rate = {failures: 0, next: 0}; await atomicJson(this.path, this.rate);
      const token = randomBytes(32).toString('base64url'), expiresAt = now + 12 * 3600000;
      if (this.sessions.size >= 20) this.sessions.delete(this.sessions.keys().next().value);
      this.sessions.set(digest(token), {expiresAt, identity});
      return {token, expiresAt};
    } finally { this.busy = false; }
  }
  async authorized(token) {
    this.prune();
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
    const session = this.sessions.get(digest(token));
    if (!session) return false;
    try {
      const config = await this.loadPassword();
      if (digest(config.salt + config.hash) !== session.identity) {this.sessions.delete(digest(token)); return false;}
    } catch {return false;}
    return session.expiresAt > this.clock();
  }
  logout(token) {if (typeof token === 'string') this.sessions.delete(digest(token));}
}
