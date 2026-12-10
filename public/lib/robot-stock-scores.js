import {ScoreClient, legacyScores, missingScores, validScore} from './robot-score-client.js';
import {ownerLogin} from './robot-score-login.js';

const scores = new Map();
export const stockScore = id => scores.get(id);
const messages = {
  network_error: '서버 응답을 확인하지 못했습니다. 다시 불러와 저장 결과를 확인해 주세요.',
  owner_login_required: '로그인이 만료되었습니다. 관리자 로그인을 다시 해 주세요.',
  score_conflict: '다른 기기에서 점수가 변경됐습니다. 최신 점수를 확인한 뒤 다시 저장해 주세요.',
  invalid_score: '올바른 숫자를 입력해 주세요.',
};
const message = error => messages[error.code] || '점수 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.';

export function bindScores(stocks, _defaults, render) {
  const ids = stocks.map(s => s.id), names = new Map(stocks.map(s => [s.id, s.name]));
  for (const id of ids) scores.set(id, undefined);
  const client = new ScoreClient();
  const table = document.querySelector('#table-wrap'), dialog = document.querySelector('#score-dialog');
  const form = dialog.querySelector('form'), input = form.elements.score;
  const error = dialog.querySelector('[role=alert]'), submit = form.querySelector('[type=submit]');
  const help = dialog.querySelector('#score-help');
  help.textContent = '서버에 저장되며 모든 방문자에게 공개됩니다. 빈 칸으로 저장하면 점수가 삭제됩니다.';
  input.min = '-1000000'; input.max = '1000000';
  const bar = document.createElement('div'); bar.className = 'score-sync-bar';
  bar.innerHTML = '<span data-score-status role="status" aria-live="polite">서버 점수 불러오는 중…</span><button type="button" data-score-refresh>다시 불러오기</button><button type="button" data-score-login>관리자 로그인</button><button type="button" data-score-import hidden></button>';
  table.before(bar);
  const status = bar.querySelector('[data-score-status]'), login = bar.querySelector('[data-score-login]');
  const migrate = bar.querySelector('[data-score-import]');
  let snapshot = null, editing = null, editRevision = null, busy = false, refreshing = null, loggingIn = false;
  const sessionKey = 'robot.score-session.v1';
  try { const saved = JSON.parse(sessionStorage.getItem(sessionKey)); if (saved?.expiresAt > Date.now()) client.token = saved.token; } catch {}
  function sessionChanged() {
    login.textContent = client.token ? '관리자 로그아웃' : '관리자 로그인';
    if (!client.token) { try { sessionStorage.removeItem(sessionKey); } catch {} }
    const candidates = importCandidates();
    migrate.hidden = !client.token || !snapshot || !Object.keys(candidates).length;
    migrate.textContent = `기존 브라우저 점수 ${Object.keys(candidates).length}개 옮기기`;
  }
  function importCandidates() {
    try { return missingScores(legacyScores(localStorage, ids), snapshot?.scores || {}); } catch { return {}; }
  }
  function say(text, failed = false) { status.textContent = text; status.dataset.error = String(failed); }
  function apply(data) {
    if (!Number.isSafeInteger(data?.revision) || !data.scores || typeof data.scores !== 'object') throw Error('Invalid scores');
    if (snapshot && data.revision < snapshot.revision) return;
    snapshot = data;
    for (const id of ids) scores.set(id, validScore(data.scores[id]) && data.scores[id] !== null ? data.scores[id] : undefined);
    render(); sessionChanged();
  }
  async function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try { apply(await client.read()); say(client.token ? '공개 점수 · 관리자 수정 가능' : '공개 점수 · 관리자만 수정 가능'); return true; }
      catch (e) { say(snapshot ? '서버 연결 끊김 · 마지막 확인 점수 표시' : '서버 점수를 불러오지 못했습니다', true); return false; }
      finally { refreshing = null; }
    })();
    return refreshing;
  }
  async function authenticate() {
    if (loggingIn) return false;
    loggingIn = true;
    try {
      const session = await ownerLogin(client);
      if (!session) return false;
      client.token = session.token;
      try { sessionStorage.setItem(sessionKey, JSON.stringify(session)); } catch {}
      sessionChanged(); await refresh(); return true;
    } finally { loggingIn = false; }
  }
  async function openEditor(id) {
    if (busy || !ids.includes(id)) return;
    if (!client.token && !await authenticate()) return;
    if (!await refresh()) return;
    editing = id; editRevision = snapshot.revision;
    dialog.querySelector('h2').textContent = `${names.get(id)} 점수`;
    input.value = stockScore(id) ?? ''; error.textContent = '';
    dialog.showModal(); input.focus(); input.select();
  }
  table.addEventListener('click', event => {
    const button = event.target.closest('[data-edit-score]');
    if (button) void openEditor(button.dataset.editScore);
  });
  dialog.querySelector('[data-cancel]').addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (editing) table.querySelector(`[data-edit-score="${CSS.escape(editing)}"]`)?.focus({preventScroll: true});
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    const value = input.value === '' ? null : input.valueAsNumber;
    if (!validScore(value)) { error.textContent = messages.invalid_score; return; }
    busy = true; submit.disabled = true; submit.textContent = '서버에 저장 중…'; error.textContent = '';
    try {
      apply(await client.save(editRevision, {[editing]: value}));
      say('서버 저장 완료 · 모든 기기에 반영됩니다'); dialog.close();
    } catch (e) {
      error.textContent = message(e); say('서버 저장 확인 필요', true);
      if (e.status === 409) {
        if (await refresh()) {
          editRevision = snapshot.revision;
          error.textContent = `${messages.score_conflict} 현재 서버 점수: ${stockScore(editing) ?? '없음'}`;
        }
      }
      if (e.status === 401) {dialog.close(); say(messages.owner_login_required, true);}
      sessionChanged();
    } finally { busy = false; submit.disabled = false; submit.textContent = '저장'; }
  });
  login.addEventListener('click', async () => {
    if (client.token) {
      try { await client.call('/session', {method: 'DELETE'}); }
      catch (e) { if (e.status !== 401) { say('로그아웃을 확인하지 못했습니다. 다시 시도해 주세요.', true); return; } }
      client.token = null; sessionChanged(); say('공개 점수 · 관리자만 수정 가능');
    } else await authenticate();
  });
  bar.querySelector('[data-score-refresh]').addEventListener('click', () => void refresh());
  migrate.addEventListener('click', async () => {
    if (busy || !client.token || !await refresh()) return;
    const candidates = importCandidates(), count = Object.keys(candidates).length;
    if (!count) return;
    const migrationRevision = snapshot.revision;
    const modal = document.createElement('dialog'); modal.id = 'score-owner-dialog';
    modal.innerHTML = '<h2>기존 점수 서버로 옮기기</h2><p>아래 점수가 공개됩니다. 서버에 이미 저장되었거나 삭제된 종목 점수는 덮어쓰지 않습니다.</p><div class="score-import-preview"></div><p role="alert"></p><div class="score-owner-actions"><button data-close type="button">취소</button><button data-import type="button">서버에 저장</button></div>';
    modal.querySelector('.score-import-preview').textContent = Object.entries(candidates).map(([id, value]) => `${names.get(id)}: ${value}`).join('\n');
    document.body.append(modal); modal.showModal();
    modal.querySelector('[data-close]').onclick = () => { if (!busy) modal.close(); };
    modal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    modal.addEventListener('close', () => modal.remove());
    modal.querySelector('[data-import]').onclick = async event => {
      if (busy) return; busy = true; event.target.disabled = true;
      try { apply(await client.save(migrationRevision, candidates)); say(`${count}개 점수 서버 저장 완료`); modal.close(); }
      catch (e) { modal.querySelector('[role=alert]').textContent = message(e); sessionChanged(); }
      finally { busy = false; event.target.disabled = false; }
    };
  });
  sessionChanged();
  if (client.token) void client.call('/session').catch(e => {if (e.status === 401) sessionChanged();});
  void refresh();
  setInterval(() => { if (!document.hidden && !busy) void refresh(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy) void refresh(); });
}
