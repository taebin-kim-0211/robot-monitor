import {esc} from '../common.js';
import {ScoreClient, scoreEndpoint} from './robot-score-client.js';
import {ownerLogin} from './robot-score-login.js';

const sessionKey = 'robot.score-session.v1';
const valid = n => n === null || (Number.isInteger(n) && n >= 1 && n <= 3);
export function eventRatings(root, events, render) {
  const auth = new ScoreClient(), client = new ScoreClient({endpoint: scoreEndpoint + '?scope=events'});
  const byId = new Map(events.map(e => [e.id, e]));
  let snapshot = null, status = '서버 중요도 불러오는 중…', failed = false, busy = false, editing = false;
  try {const session = JSON.parse(sessionStorage.getItem(sessionKey)); if(session?.expiresAt > Date.now()) auth.token = session.token;} catch {}
  const say = (text, error = false) => {status = text; failed = error; render();};
  const value = e => snapshot?.ratings[e.id] ?? e.importance;
  function clearSession() {auth.token = client.token = null; try {sessionStorage.removeItem(sessionKey);} catch {}}
  async function refresh() {
    try {
      const data = await client.read();
      if (!Number.isSafeInteger(data?.revision) || !data.ratings || Array.isArray(data.ratings) ||
          Object.values(data.ratings).some(n => !valid(n))) throw Error('ratings_unavailable');
      if (!snapshot || data.revision >= snapshot.revision) snapshot = data;
      say('공개 중요도 · ' + (auth.token ? '별을 눌러 수정' : '관리자만 수정 가능'));
      return true;
    } catch {
      say(snapshot ? '서버 연결 끊김 · 마지막 확인 중요도 표시' : '기본 중요도 표시 · 서버 중요도를 불러오지 못했습니다', true);
      return false;
    }
  }
  async function authenticate() {
    const session = await ownerLogin(auth);
    if (!session) return false;
    auth.token = session.token;
    try {sessionStorage.setItem(sessionKey, JSON.stringify(session));} catch {}
    return true;
  }
  async function openEditor(id) {
    if (busy || editing || !byId.has(id)) return;
    busy = true;
    try {
      if (!auth.token && !await authenticate()) return;
      if (!await refresh()) return;
      editing = true;
      const e = byId.get(id), dialog = document.createElement('dialog');
      let revision = snapshot.revision, saving = false;
      dialog.className = 'event-rating-dialog';
      dialog.innerHTML = `<form><h2>${esc(e.title)}</h2><p>중요도를 선택하세요. 서버에 저장되며 모든 방문자에게 공개됩니다.</p><fieldset><legend>모니터링 중요도</legend>${[1,2,3].map(n=>`<label><input type="radio" name="importance" value="${n}" ${value(e)===n?'checked':''}>${'★'.repeat(n)} <span>${n}점</span></label>`).join('')}</fieldset><p role="alert"></p><div class="score-owner-actions"><button type="button" data-close>취소</button><button type="submit">서버에 저장</button></div></form>`;
      document.body.append(dialog);
      const form = dialog.querySelector('form'), error = dialog.querySelector('[role=alert]'), submit = dialog.querySelector('[type=submit]');
      dialog.querySelector('[data-close]').onclick = () => {if(!saving) dialog.close();};
      dialog.oncancel = event => {if(saving) event.preventDefault();};
      dialog.onclose = () => {editing = false; dialog.remove(); root.querySelector(`[data-event-rating="${CSS.escape(id)}"]`)?.focus({preventScroll:true});};
      form.onsubmit = async event => {
        event.preventDefault(); if(saving) return;
        const rating = Number(form.elements.importance.value);
        if(!valid(rating)) return;
        saving = true; submit.disabled = true; submit.textContent = '저장 중…'; error.textContent = '';
        client.token = auth.token;
        try {
          const saved = await client.save(revision, {[id]:rating});
          if (!saved.ratings || saved.ratings[id] !== rating) throw Error('invalid_response');
          snapshot = saved; say('서버 저장 완료 · 모든 기기에 반영됩니다'); dialog.close();
        } catch (e) {
          say('서버 저장을 확인하지 못했습니다', true);
          if (e.status === 409) {
            await refresh(); revision = snapshot.revision;
            error.textContent = `다른 기기에서 변경됐습니다. 현재 서버 중요도는 ${value(byId.get(id))}점입니다. 선택한 값으로 저장하려면 다시 눌러 주세요.`;
          } else if(e.status === 401) {clearSession(); dialog.close(); say('로그인이 만료됐습니다. 별을 눌러 다시 로그인해 주세요.', true);}
          else error.textContent = '저장 응답을 확인하지 못했습니다. 취소 후 다시 열어 현재 값을 확인해 주세요.';
        } finally {saving = false; submit.disabled = false; submit.textContent = '서버에 저장';}
      };
      dialog.showModal(); form.querySelector('input:checked')?.focus();
    } finally {busy = false;}
  }
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-event-rating],[data-rating-login],[data-rating-refresh]');
    if(!button) return;
    event.preventDefault();
    if(button.dataset.eventRating) {void openEditor(button.dataset.eventRating); return;}
    if(busy || editing) return;
    busy = true;
    try {
      if(button.hasAttribute('data-rating-login')) {
        if(auth.token) {await auth.call('/session',{method:'DELETE'}); clearSession();}
        else await authenticate();
      }
      await refresh();
    } catch {say('서버 연결을 확인해 주세요.', true);} finally {busy = false;}
  });
  queueMicrotask(async()=>{
    if(auth.token) {try {await auth.call('/session');} catch(e) {if(e.status===401) clearSession();}}
    await refresh();
  });
  setInterval(()=>{if(!document.hidden && !busy && !editing) void refresh();},60000);
  return {
    button: e => `<button type="button" class="event-rating event-rating-edit" data-event-rating="${esc(e.id)}" title="중요도 수정" aria-label="${esc(e.title)} 중요도 ${value(e)}점, 클릭하여 수정">${'★'.repeat(value(e))}<span class="event-rating-off">${'☆'.repeat(3-value(e))}</span></button>`,
    toolbar: () => `<div class="score-sync-bar"><span role="status" aria-live="polite" data-error="${failed}">${esc(status)}</span><button type="button" data-rating-refresh>다시 불러오기</button><button type="button" data-rating-login>${auth.token?'관리자 로그아웃':'관리자 로그인'}</button></div>`,
  };
}
