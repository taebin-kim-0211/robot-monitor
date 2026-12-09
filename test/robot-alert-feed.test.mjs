import test from 'node:test';
import assert from 'node:assert/strict';
import { createRobotAlertLoader } from '../public/lib/robot-alert-feed.js';
import { officialForStock } from '../src/market-warnings.mjs';
import { publicQuotes, createQuoteRelay } from '../src/public-relay.mjs';

test('robot warnings and short heat share a request, prefer newer data, and retain timestamps during outages', async () => {
  let now = Date.parse('2026-12-09T11:00:00Z'), calls = 0, fail = false;
  const warning = { checkedAt: new Date(now).toISOString(), stocks: { '396300': {} } };
  const heat = { checkedAt: warning.checkedAt, stocks: { '396300': { closed: null, live: null } } };
  const loader = createRobotAlertLoader({ clock: () => now, fetchImpl: async () => {
    calls++; if (fail) throw new Error('offline');
    return { ok: true, json: async () => ({ marketWarnings: warning, shortHeat: heat }) };
  } });
  const backup = async () => null;
  assert.deepEqual(await Promise.all([loader('data/market-warnings.json', backup), loader('data/short-heat.json', backup)]), [warning, heat]);
  assert.equal(calls, 1);
  now += 60000; fail = true;
  assert.deepEqual(await loader('data/market-warnings.json', backup), warning);
  assert.equal(calls, 2);
  const newer = { ...warning, checkedAt: new Date(now).toISOString() };
  assert.deepEqual(await loader('data/market-warnings.json', async () => newer), newer);
  assert.equal(await loader('data/positions.json', async () => 'unrelated'), 'unrelated');
});

test('five-character KIND identities accept explicit robot aliases but not unrelated companies', () => {
  const stock = { code: '396300', name: 'HT로보틱스', aliases: ['세아메카닉스'] };
  const notice = { code: '39630', name: '세아메카닉스', level: 'warning', effective: '2026-12-08', announced: '2026-12-07', released: null };
  const results = { attention: { rows: [] }, warning: { rows: [notice] }, danger: { rows: [] } };
  assert.equal(officialForStock(stock, results, '2026-12-09', []).active.length, 1);
  assert.equal(officialForStock({ ...stock, code: '396301', aliases: [] }, results, '2026-12-09', []).active.length, 0);
});

test('robot alert endpoint works without a current quote packet and does not expose other collector state', () => {
  const payload = { marketWarnings: { stocks: {} }, shortHeat: null };
  const server = createQuoteRelay({ getPayload: () => null, ids: [], getRobotAlerts: () => payload });
  const request = server.listeners('request')[0];
  let code, body;
  const response = { writeHead(status) { code = status; return this; }, end(value) { body = value; } };
  request({ url: '/live.json?robotAlerts=1', method: 'GET' }, response);
  assert.equal(code, 200); assert.deepEqual(JSON.parse(body), payload);
  request({ url: '/live.json?robotAlerts=1', method: 'POST' }, response);
  assert.equal(code, 404);
  server.close();
});

test('the public quote stream includes KOSPI for robot price comparisons', () => {
  const now = Date.parse('2026-12-09T05:00:00Z'), at = new Date(now).toISOString();
  const payload = publicQuotes({ asOf: at, naver: { at }, q: {}, idx: { KOSPI: { p: 3000, chg: 1, at, st: 'OPEN' } } }, [], now);
  assert.equal(payload.idx.KOSPI.p, 3000);
});
