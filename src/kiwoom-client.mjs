// Read-only Kiwoom REST / WebSocket client. Node.js 22 or newer.
// Contract: https://openapi.kiwoom.com/guide/apiGuideContents/14/0B
// Stock-info / FE fields: Kiwoom-Securities/Kiwoom-REST-API, 9234fda16a6631588e210a608cabf66186dc40ef.
import { readFile } from 'node:fs/promises';

const REST = { real: 'https://api.kiwoom.com', mock: 'https://mockapi.kiwoom.com' };
const WS = { real: 'wss://api.kiwoom.com:10000/api/websocket', mock: 'wss://mockapi.kiwoom.com:10000/api/websocket' };
const EXCHANGE = { NASDAQ: 'ND', NYSE: 'NY', AMEX: 'NA' };
const QUOTE_FIELDS = new Set(['10', '11', '12', '13', '14', '20', '22', '25', '290', '311', '51020', '9081']);

export class KiwoomError extends Error {
  constructor(operation, code) {
    // Never include provider messages, request headers, credentials or raw bodies.
    const safeCode = /^-?\d{1,8}$/.test(String(code)) ? String(code) : 'unavailable';
    super(`Kiwoom ${operation} failed (${safeCode}). Check the registered IP, key mode and service status.`);
    this.name = 'KiwoomError';
    this.code = safeCode;
  }
}

export async function loadKiwoomCredentials(env = process.env) {
  async function secret(name) {
    let value = env[name];
    if (!value && env[`${name}_FILE`]) {
      try { value = await readFile(env[`${name}_FILE`], 'utf8'); }
      catch { throw new Error(`Cannot read ${name}_FILE. No credential contents were printed.`); }
    }
    value = String(value || '').replace(/^\uFEFF/, '').trim();
    if (!value || value.length > 4096 || /[\r\n]/.test(value)) throw new Error(`Set ${name} or ${name}_FILE to your downloaded credential.`);
    return value;
  }
  return { appKey: await secret('KIWOOM_APP_KEY'), appSecret: await secret('KIWOOM_APP_SECRET') };
}

export function expiryMillis(value) {
  if (!/^\d{14}$/.test(String(value))) return NaN;
  const v = String(value);
  return Date.parse(`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}T${v.slice(8, 10)}:${v.slice(10, 12)}:${v.slice(12, 14)}+09:00`);
}

export function quoteRegistration({ domestic = [], overseas = [] }) {
  const kr = [...new Set(domestic)];
  if (kr.some(code => !/^[0-9A-Z]{6}$/.test(code))) throw new Error('Domestic symbols must be six-character KRX codes.');
  const us = [...new Map(overseas.map(stock => {
    if (!/^[A-Z][A-Z0-9.-]{0,11}$/.test(stock.symbol) || !EXCHANGE[stock.market]) throw new Error('Unsupported US symbol or exchange.');
    return [`${stock.market}:${stock.symbol}`, { jmcode: stock.symbol, stex_tp: EXCHANGE[stock.market] }];
  })).values()];
  if (!kr.length && !us.length) throw new Error('Select at least one stock.');
  if (kr.length + us.length > 200) throw new Error('Kiwoom supports at most 200 simultaneous stock subscriptions.');
  return { trnm: 'REG', grp_no: '1', refresh: '0', data: [
    ...(kr.length ? [{ item: kr, type: ['0B'] }] : []),
    ...(us.length ? [{ item: us, type: ['FE'] }] : []),
  ] };
}

export function publicTick(row, selection, receivedAt = new Date().toISOString()) {
  if (!row || !['0B', 'FE'].includes(row.type) || !row.values || typeof row.values !== 'object') return null;
  const id = typeof row.item === 'string' ? row.item : '';
  const permitted = row.type === '0B' ? selection.domestic?.includes(id)
    : selection.overseas?.some(stock => stock.symbol === id && EXCHANGE[stock.market] === row.stexTp);
  if (!permitted) return null;
  const values = {};
  for (const [key, value] of Object.entries(row.values)) {
    if (QUOTE_FIELDS.has(key) && ['string', 'number'].includes(typeof value)) values[key] = value;
  }
  // receivedAt is explicitly receipt time. It is NOT substituted for the exchange's trade time.
  return { type: row.type, id, exchange: row.type === '0B' ? 'KRX' : row.stexTp, receivedAt, values };
}

export class KiwoomClient {
  #appKey; #appSecret; #token; #expiresAt = 0; #authPending;
  #fetch; #WebSocket; #clock; #mode; #quoteQueue = Promise.resolve(); #nextRequestAt = 0;

  constructor({ appKey, appSecret, mode = 'real', fetchImpl = fetch, WebSocketImpl = globalThis.WebSocket, clock = Date.now }) {
    if (!REST[mode]) throw new Error('KIWOOM_MODE must be real or mock.');
    if (!appKey || !appSecret) throw new Error('Kiwoom credentials are required.');
    this.#appKey = appKey; this.#appSecret = appSecret; this.#mode = mode;
    this.#fetch = fetchImpl; this.#WebSocket = WebSocketImpl; this.#clock = clock;
  }

  async #json(path, body, apiId, token) {
    let response;
    try {
      response = await this.#fetch(REST[this.#mode] + path, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json;charset=UTF-8', 'api-id': apiId,
          ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    } catch { throw new KiwoomError(apiId, 'network'); }
    if (!response.ok) throw new KiwoomError(apiId, response.status);
    let data;
    try { data = await response.json(); } catch { throw new KiwoomError(apiId, 'json'); }
    if (data?.return_code == null || Number(data.return_code) !== 0) throw new KiwoomError(apiId, data?.return_code);
    return data;
  }

  async authenticate() {
    if (this.#token && this.#expiresAt - this.#clock() > 60000) return this.#token;
    if (!this.#authPending) {
      this.#authPending = (async () => {
        const data = await this.#json('/oauth2/token', { grant_type: 'client_credentials', appkey: this.#appKey, secretkey: this.#appSecret }, 'au10001');
        const expiresAt = expiryMillis(data.expires_dt);
        if (typeof data.token !== 'string' || !data.token || !(expiresAt > this.#clock() + 60000)) throw new KiwoomError('token response', 'invalid');
        this.#token = data.token; this.#expiresAt = expiresAt;
        return this.#token;
      })().finally(() => { this.#authPending = undefined; });
    }
    return this.#authPending;
  }

  get expiresAt() { return this.#expiresAt ? new Date(this.#expiresAt).toISOString() : null; }

  // Same regular-session daily chart used by the original market-warning collector.
  dailyBars({ code, date, adjusted = false, integrated = false }) {
    if (!/^[0-9A-Z]{6}$/.test(code) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(Date.parse(date)).toISOString().slice(0, 10) !== date) return Promise.reject(new Error('Invalid daily-chart request.'));
    const run = this.#quoteQueue.then(async () => {
      const token = await this.authenticate();
      const delay = this.#nextRequestAt - this.#clock();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      this.#nextRequestAt = this.#clock() + (this.#mode === 'mock' ? 1100 : 400);
      const data = await this.#json('/api/dostk/chart', {
        stk_cd: code + (integrated ? '_AL' : ''), base_dt: date.replaceAll('-', ''), upd_stkpc_tp: adjusted ? '1' : '0',
      }, 'ka11081', token);
      if (!Array.isArray(data.result_list)) throw new KiwoomError('daily-chart response', 'invalid');
      return data.result_list;
    });
    this.#quoteQueue = run.catch(() => {});
    return run;
  }

  // There is intentionally no general-purpose API request method or order/account endpoint.
  stockInfo({ code, market = 'KRX' }) {
    const domestic = market === 'KRX' || market === 'KOSDAQ' || market === 'KOSPI';
    if (domestic ? !/^[0-9A-Z]{6}$/.test(code) : !EXCHANGE[market] || !/^[A-Z][A-Z0-9.-]{0,11}$/.test(code)) return Promise.reject(new Error('Unsupported quote symbol or market.'));
    const run = this.#quoteQueue.then(async () => {
      const token = await this.authenticate();
      const delay = this.#nextRequestAt - this.#clock();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      // Below the peak-time US limit (3/s), and the mock limit (1/s).
      this.#nextRequestAt = this.#clock() + (this.#mode === 'mock' ? 1100 : 400);
      return this.#json(domestic ? '/api/dostk/stkinfo' : '/api/us/mrkcond',
        domestic ? { stk_cd: code } : { stk_cd: code, stex_tp: EXCHANGE[market] },
        domestic ? 'ka10001' : 'usa20100', token);
    });
    this.#quoteQueue = run.catch(() => {});
    return run;
  }

  async connectQuotes(selection, { onTick = () => {}, onState = () => {}, onActivity = () => {}, signal, handshakeMs = 20000 } = {}) {
    const registration = quoteRegistration(selection);
    const token = await this.authenticate();
    if (signal?.aborted) throw new Error('Quote connection cancelled.');
    return new Promise((resolve, reject) => {
      let socket, ready = false, settled = false, closing = false;
      const close = () => { closing = true; clearTimeout(timeout); signal?.removeEventListener('abort', abort); try { socket?.close(); } catch {} };
      const fail = code => {
        close();
        if (!settled) { settled = true; reject(new KiwoomError('WebSocket', code)); }
        else onState({ state: 'disconnected', code: /^-?\d+$/.test(String(code)) ? String(code) : 'unavailable' });
      };
      const abort = () => { if (!settled) fail('cancelled'); else close(); };
      const timeout = setTimeout(() => fail('timeout'), handshakeMs);
      signal?.addEventListener('abort', abort, { once: true });
      try { socket = new this.#WebSocket(WS[this.#mode]); }
      catch { fail('connect'); return; }
      socket.onopen = () => socket.send(JSON.stringify({ trnm: 'LOGIN', token }));
      socket.onmessage = event => {
        let data;
        try { data = JSON.parse(event.data); } catch { return; }
        onActivity();
        if (data.trnm === 'PING') { socket.send(JSON.stringify(data)); return; }
        if (data.trnm === 'LOGIN') {
          if (Number(data.return_code) !== 0) { fail(data.return_code); return; }
          socket.send(JSON.stringify(registration)); return;
        }
        if (data.trnm === 'REG') {
          if (Number(data.return_code) !== 0) { fail(data.return_code); return; }
          if (!ready) {
            ready = true; settled = true; clearTimeout(timeout);
            onState({ state: 'subscribed' }); resolve({ close });
          }
          return;
        }
        if (data.trnm === 'REAL' && ready && Array.isArray(data.data)) {
          for (const row of data.data) {
            const tick = publicTick(row, selection, new Date(this.#clock()).toISOString());
            if (tick) onTick(tick);
          }
        }
      };
      socket.onerror = () => { if (!closing) fail('network'); };
      socket.onclose = () => { if (!closing) fail('closed'); };
    });
  }
}
