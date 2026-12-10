const errors = {
  login_rate_limit: '로그인 시도가 잠시 제한됐습니다. 1분 후 다시 시도해 주세요.',
  invalid_password: '관리자 비밀번호가 올바르지 않습니다.',
  owner_auth_unavailable: '서버의 관리자 비밀번호 설정을 먼저 완료해 주세요.',
  network_error: '서버 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
};
export function ownerLogin(client) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog'); dialog.id = 'score-owner-dialog';
    dialog.innerHTML = '<form><h2>관리자 로그인</h2><p>종목 점수와 이벤트 중요도는 공개되며, 수정은 관리자만 가능합니다.</p><label for="score-owner-password">관리자 비밀번호</label><input id="score-owner-password" name="password" type="password" autocomplete="current-password" required minlength="4" maxlength="256"><p role="alert"></p><p>이 탭에서 최대 12시간 동안 수정할 수 있습니다. 비밀번호는 브라우저 저장소에 보관하지 않습니다.</p><div class="score-owner-actions"><button type="button" data-close>닫기</button><button type="submit">로그인</button></div></form>';
    document.body.append(dialog);
    const form = dialog.querySelector('form'), input = form.elements.password, error = dialog.querySelector('[role=alert]');
    const submit = dialog.querySelector('[type=submit]');
    let session = null, busy = false;
    dialog.querySelector('[data-close]').onclick = () => {if (!busy) dialog.close();};
    dialog.addEventListener('cancel', event => {if (busy) event.preventDefault();});
    dialog.addEventListener('close', () => {input.value = ''; dialog.remove(); resolve(session);});
    form.onsubmit = async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      busy = true; submit.disabled = true; error.textContent = ''; submit.textContent = '로그인 중…';
      try { session = await client.call('/verify', {method: 'POST', body: {password: input.value}}); dialog.close(); }
      catch (e) { error.textContent = errors[e.code] || '로그인하지 못했습니다. 다시 시도해 주세요.'; }
      finally { input.value = ''; busy = false; submit.disabled = false; submit.textContent = '로그인'; }
    };
    dialog.showModal(); input.focus();
  });
}
