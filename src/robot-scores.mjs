import {mkdir, readFile, open, rename, copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';

export class ScoreError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export const validScore = value => value === null || (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1000000);
const object = value => value && typeof value === 'object' && !Array.isArray(value);

// One process owns the store. fsync + atomic rename protects the previous snapshot;
// a separate backup retains the last successfully replaced version.
export async function atomicJson(path, value) {
  const temp = path + '.' + randomBytes(8).toString('hex') + '.tmp';
  const file = await open(temp, 'wx', 0o600);
  try { await file.writeFile(JSON.stringify(value)); await file.sync(); } finally { await file.close(); }
  await rename(temp, path);
}

export class RobotScoreStore {
  constructor({directory, ids, clock = Date.now, filename = 'scores.json', field = 'scores', validate = validScore}) {
    this.directory = directory; this.path = join(directory, filename);
    this.field = field; this.validate = validate;
    this.ids = new Set(ids); this.clock = clock; this.queue = Promise.resolve();
  }
  async init() {
    await mkdir(this.directory, {recursive: true, mode: 0o700});
    try { this.state = JSON.parse(await readFile(this.path, 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error; // Never replace a corrupt store with an empty one.
      this.state = {version: 1, revision: 0, updatedAt: null, [this.field]: {}};
      await atomicJson(this.path, this.state);
    }
    if (this.state.version !== 1 || !Number.isSafeInteger(this.state.revision) || this.state.revision < 0 || !object(this.state[this.field])
      || Object.values(this.state[this.field]).some(value => !this.validate(value))) throw Error('Invalid score store');
    return this;
  }
  snapshot() {
    return {revision: this.state.revision, updatedAt: this.state.updatedAt,
      [this.field]: Object.fromEntries(Object.entries(this.state[this.field]).filter(([id]) => this.ids.has(id)))};
  }
  update(body) {
    const operation = this.queue.then(async () => {
      if (!object(body) || !Number.isSafeInteger(body.revision) || !object(body.changes)) throw new ScoreError(400, 'invalid_input');
      const entries = Object.entries(body.changes);
      if (!entries.length || entries.length > this.ids.size || entries.some(([id, value]) => !this.ids.has(id) || !this.validate(value))) throw new ScoreError(400, 'invalid_score');
      if (body.revision !== this.state.revision) throw new ScoreError(409, 'score_conflict');
      const next = {version: 1, revision: this.state.revision + 1, updatedAt: new Date(this.clock()).toISOString(), [this.field]: {...this.state[this.field], ...body.changes}};
      await copyFile(this.path, this.path + '.bak');
      await atomicJson(this.path, next);
      this.state = next;
      return this.snapshot();
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
}

async function readBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new ScoreError(415, 'json_required');
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw new ScoreError(413, 'body_too_large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ScoreError(400, 'invalid_json'); }
}

export function createScoreHandler({store, ratings, auth, origin}) {
  return async (req, res) => {
    const headers = {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin'};
    if (req.headers.origin === origin) headers['Access-Control-Allow-Origin'] = origin;
    const reply = (status, data) => res.writeHead(status, headers).end(JSON.stringify(data));
    try {
      const url = new URL(req.url, 'http://localhost'), path = url.pathname;
      const scope = url.searchParams.get('scope');
      if (scope && scope !== 'events') return reply(400, {error: 'invalid_scope'});
      const selected = scope === 'events' ? ratings : store;
      if (!['/robot-scores', '/robot-scores/verify', '/robot-scores/session'].includes(path)) return reply(404, {error: 'not_found'});
      if (req.headers.origin && req.headers.origin !== origin) return reply(403, {error: 'origin_denied'});
      if (req.method === 'OPTIONS') {
        if (req.headers.origin !== origin) return reply(403, {error: 'origin_denied'});
        headers['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
        headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
        headers['Access-Control-Max-Age'] = '600';
        res.writeHead(204, headers).end(); return;
      }
      if (path === '/robot-scores' && !selected) return reply(503, {error: 'ratings_unavailable'});
      if (path === '/robot-scores' && req.method === 'GET') return reply(200, selected.snapshot());
      // All browser mutations require the exact site origin as well as authentication.
      if (req.headers.origin !== origin) return reply(403, {error: 'origin_denied'});
      if (path === '/robot-scores/verify' && req.method === 'POST') return reply(200, await auth.verify(await readBody(req)));
      const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1];
      if (!await auth.authorized(token)) return reply(401, {error: 'owner_login_required'});
      if (path === '/robot-scores/session' && req.method === 'GET') return reply(200, {owner: true});
      if (path === '/robot-scores/session' && req.method === 'DELETE') { auth.logout(token); return reply(200, {owner: false}); }
      if (path === '/robot-scores' && req.method === 'PATCH') return reply(200, await selected.update(await readBody(req)));
      return reply(405, {error: 'method_not_allowed'});
    } catch (error) {
      return reply(error instanceof ScoreError ? error.status : 503, {error: error instanceof ScoreError ? error.code : 'score_service_unavailable'});
    }
  };
}
