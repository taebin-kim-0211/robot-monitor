export const scoreEndpoint = 'https://54-116-244-40.sslip.io/robot-scores';
export const legacyScorePrefix = 'robot.stock-score.';
export const validScore = value => value === null || (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1000000);

export function legacyScores(storage, ids) {
  const values = {};
  for (const id of ids) {
    const raw = storage.getItem(legacyScorePrefix + id);
    if (raw === null || !raw.trim()) continue;
    const value = Number(raw);
    if (validScore(value)) values[id] = value;
  }
  return values;
}
export function missingScores(local, remote) {
  // A remote null is an intentional deletion, and must not be re-imported.
  return Object.fromEntries(Object.entries(local).filter(([id]) => !Object.hasOwn(remote, id)));
}
export class ScoreClient {
  constructor({request = fetch, endpoint = scoreEndpoint} = {}) { this.request = request; this.endpoint = endpoint; this.token = null; }
  async call(path = '', {method = 'GET', body} = {}) {
    let response; const requestToken = this.token; const request = this.request;
    try {
      response = await request(this.endpoint + path, {method, cache: 'no-store', credentials: 'omit',
        headers: {...(body !== undefined ? {'Content-Type': 'application/json'} : {}), ...(this.token ? {Authorization: `Bearer ${this.token}`} : {})},
        ...(body !== undefined ? {body: JSON.stringify(body)} : {}), signal: AbortSignal.timeout(15000)});
    } catch { const error = Error('network_error'); error.code = 'network_error'; throw error; }
    const data = await response.json();
    if (!response.ok) {
      const error = Error(data.error || 'score_service_unavailable'); error.code = error.message; error.status = response.status;
      if (response.status === 401 && this.token === requestToken) this.token = null;
      throw error;
    }
    return data;
  }
  async read() { return this.call(); }
  async save(revision, changes) { return this.call('', {method: 'PATCH', body: {revision, changes}}); }
}
