// Translate public article titles only. Credentials and recipient data never enter this request.
// This is Google's public translation endpoint, not the paid Cloud Translation API.
export function needsKoreanHeadline(title) {
  return typeof title === 'string' && /[A-Za-z]{2}/.test(title) && !/[\uac00-\ud7a3\u3131-\u318e]/.test(title);
}

export function validKoreanHeadline(title) {
  return typeof title === 'string' && title.trim().length > 0 && title.length <= 1400
    && /[\uac00-\ud7a3]/.test(title) && !title.includes('\ufffd');
}

export async function translateRobotHeadline(title, {request = fetch} = {}) {
  if (!needsKoreanHeadline(title)) return title;
  if (title.length > 1400) return null;
  try {
    const query = new URLSearchParams({client: 'gtx', sl: 'auto', tl: 'ko', dt: 't', q: title});
    const response = await request('https://translate.googleapis.com/translate_a/single?' + query, {
      signal: AbortSignal.timeout(8000), headers: {accept: 'application/json'}
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!Array.isArray(data?.[0]) || !data[0].length
      || data[0].some(row => !Array.isArray(row) || typeof row[0] !== 'string')) return null;
    const korean = data[0].map(row => row[0]).join('').trim();
    return validKoreanHeadline(korean) ? korean : null;
  } catch { return null; }
}
