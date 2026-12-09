import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { KiwoomClient, expiryMillis, publicTick, quoteRegistration } from '../src/kiwoom-client.mjs';

const now = Date.parse('2026-12-09T06:00:00Z');
const authResponse = { return_code: 0, token: 'test-token', expires_dt: '20261210150000' };
const credentials = { appKey: 'test-key', appSecret: 'test-secret' };
const response = body => ({ ok: true, json: async () => body });

test('authentication is single-flight and expiry is interpreted as KST', async () => {
  let calls = 0;
  const client = new KiwoomClient({ ...credentials, clock: () => now, fetchImpl: async (url, options) => {
    calls++;
    assert.equal(url, 'https://api.kiwoom.com/oauth2/token');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(options.body), { grant_type: 'client_credentials', appkey: 'test-key', secretkey: 'test-secret' });
    return response(authResponse);
  } });
  assert.deepEqual(await Promise.all([client.authenticate(), client.authenticate()]), ['test-token', 'test-token']);
  await client.authenticate();
  assert.equal(calls, 1);
  assert.equal(client.expiresAt, '2026-12-10T06:00:00.000Z');
  assert.equal(expiryMillis('20261210150000'), now + 86400000);
  assert.ok(Number.isNaN(expiryMillis('invalid')));
  assert.equal(JSON.stringify(client), '{}');
});

test('stock queries use only quote endpoints and validation rejects unsupported markets before network access', async () => {
  const calls = [];
  const client = new KiwoomClient({ ...credentials, clock: () => now, fetchImpl: async (url, options) => {
    calls.push({ url, ...options });
    return response(url.endsWith('/token') ? authResponse : { return_code: 0, cur_prc: '+150.25' });
  } });
  await assert.rejects(client.stockInfo({ code: '4704', market: 'TSE' }), /Unsupported/);
  assert.equal(calls.length, 0);
  await client.stockInfo({ code: 'AAPL', market: 'NASDAQ' });
  assert.equal(calls[1].url, 'https://api.kiwoom.com/api/us/mrkcond');
  assert.equal(calls[1].headers['api-id'], 'usa20100');
  assert.deepEqual(JSON.parse(calls[1].body), { stk_cd: 'AAPL', stex_tp: 'ND' });
  assert.equal(calls[1].headers.authorization, 'Bearer test-token');
});

test('provider errors never echo secret-bearing response text or transport messages', async () => {
  for (const fetchImpl of [
    async () => response({ return_code: 10, return_msg: 'test-key test-secret test-token' }),
    async () => { throw new Error('test-key test-secret test-token'); },
    async () => response({ return_code: 0, token: 'test-token', expires_dt: 'broken' }),
  ]) {
    const client = new KiwoomClient({ ...credentials, fetchImpl, clock: () => now });
    await assert.rejects(client.authenticate(), error => {
      assert.doesNotMatch(String(error), /test-key|test-secret|test-token/);
      return true;
    });
  }
});

test('daily chart queries are read-only, support alphanumeric codes, and validate dates before network access', async () => {
  const calls = [];
  const client = new KiwoomClient({ ...credentials, clock: () => now, fetchImpl: async (url, options) => {
    calls.push({ url, ...options });
    return response(url.endsWith('/token') ? authResponse : { return_code: 0, result_list: [{ dt: '20261209', cur_prc: '100' }] });
  } });
  await assert.rejects(client.dailyBars({ code: '0035S0', date: '2026-13-09' }), /Invalid/);
  await assert.rejects(client.dailyBars({ code: '0035S0_AL', date: '2026-12-09' }), /Invalid/);
  assert.equal(calls.length, 0);
  const rows = await client.dailyBars({ code: '0035S0', date: '2026-12-09', adjusted: true, integrated: true });
  assert.equal(calls[1].url, 'https://api.kiwoom.com/api/dostk/chart');
  assert.equal(calls[1].headers['api-id'], 'ka11081');
  assert.deepEqual(JSON.parse(calls[1].body), { stk_cd: '0035S0_AL', base_dt: '20261209', upd_stkpc_tp: '1' });
  assert.equal(rows[0].dt, '20261209');
});

test('registration combines KR and US stocks, deduplicates and enforces 200-symbol limit', () => {
  const packet = quoteRegistration({ domestic: ['005930', '005930'], overseas: [{ symbol: 'AAPL', market: 'NASDAQ' }] });
  assert.deepEqual(packet.data, [
    { item: ['005930'], type: ['0B'] },
    { item: [{ jmcode: 'AAPL', stex_tp: 'ND' }], type: ['FE'] },
  ]);
  assert.throws(() => quoteRegistration({ domestic: Array.from({ length: 201 }, (_, i) => String(i).padStart(6, '0')) }), /200/);
  assert.throws(() => quoteRegistration({ domestic: ['005930_AL'] }), /KRX/);
});

test('only selected market-data fields cross the streaming boundary', () => {
  const selection = { domestic: ['005930'], overseas: [{ symbol: 'AAPL', market: 'NASDAQ' }] };
  assert.equal(publicTick({ type: '00', item: '005930', values: { account: 'private' } }, selection), null);
  assert.equal(publicTick({ type: 'FE', item: 'AAPL', stexTp: 'NY', values: { '10': '10' } }, selection), null);
  const tick = publicTick({ type: 'FE', item: 'AAPL', stexTp: 'ND', values: { '10': '+150', '22': '20261209', '9201': 'private', token: 'secret' } }, selection, 'receipt-time');
  assert.deepEqual(tick.values, { '10': '+150', '22': '20261209' });
  assert.equal(tick.receivedAt, 'receipt-time');
  assert.equal(tick.at, undefined);
});

test('WebSocket waits for LOGIN and REG, echoes PING and filters account events', async () => {
  let ws;
  class Socket {
    sent = [];
    constructor(url) { assert.equal(url, 'wss://api.kiwoom.com:10000/api/websocket'); ws = this; }
    send(value) { this.sent.push(JSON.parse(value)); }
    close() { this.closed = true; this.onclose?.(); }
    receive(value) { this.onmessage({ data: JSON.stringify(value) }); }
  }
  const client = new KiwoomClient({ ...credentials, WebSocketImpl: Socket, clock: () => now, fetchImpl: async () => response(authResponse) });
  const ticks = [], states = [];
  const pending = client.connectQuotes({ domestic: ['005930'] }, { onTick: tick => ticks.push(tick), onState: state => states.push(state) });
  await setImmediate();
  ws.onopen();
  assert.deepEqual(ws.sent, [{ trnm: 'LOGIN', token: 'test-token' }]);
  ws.receive({ trnm: 'PING' });
  assert.deepEqual(ws.sent.at(-1), { trnm: 'PING' });
  ws.receive({ trnm: 'LOGIN', return_code: 0 });
  assert.equal(ws.sent.at(-1).trnm, 'REG');
  ws.receive({ trnm: 'REG', return_code: 0 });
  const stream = await pending;
  ws.receive({ trnm: 'REAL', data: [
    { type: '00', item: '005930', values: { '9201': 'private' } },
    { type: '0B', item: '005930', values: { '10': '-51000', '12': '-1.2' } },
  ] });
  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].values['10'], '-51000');
  assert.deepEqual(states, [{ state: 'subscribed' }]);
  stream.close();
  assert.equal(ws.closed, true);
});

test('rejected WebSocket login closes the socket without registering symbols', async () => {
  let ws;
  class Socket {
    sent = [];
    constructor() { ws = this; }
    send(value) { this.sent.push(JSON.parse(value)); }
    close() { this.closed = true; }
  }
  const client = new KiwoomClient({ ...credentials, WebSocketImpl: Socket, clock: () => now, fetchImpl: async () => response(authResponse) });
  const pending = client.connectQuotes({ domestic: ['005930'] });
  const rejection = assert.rejects(pending, error => !String(error).includes('test-secret'));
  await setImmediate();
  ws.onopen();
  ws.onmessage({ data: JSON.stringify({ trnm: 'LOGIN', return_code: 10, return_msg: 'test-secret' }) });
  await rejection;
  assert.equal(ws.closed, true);
  assert.equal(ws.sent.length, 1);
});
