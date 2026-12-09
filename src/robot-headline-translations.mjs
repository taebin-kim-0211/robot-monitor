// Translate public article titles only. Credentials and recipient data never enter this request.
// This is Google's public translation endpoint, not the paid Cloud Translation API.
export function needsKoreanHeadline(title) {
  return typeof title === 'string' && /[A-Za-z]{2}/.test(title) && !/[\uac00-\ud7a3\u3131-\u318e]/.test(title);
}

export function validKoreanHeadline(title) {
  return typeof title === 'string' && title.trim().length > 0 && title.length <= 1400
    && /[\uac00-\ud7a3]/.test(title) && !title.includes('\ufffd');
}

// Conservative headline editing: preserve names, quantities, quotations,
// negation, attribution and future/uncertain wording. Only known endings change.
export function koreanNewsHeadline(title) {
  if (typeof title !== 'string') return title;
  const quotes=[];
  const protectedTitle=title.trim().replace(/"[^"\n]+"|“[^”\n]+”|‘[^’\n]+’|「[^」\n]+」|'[^'\n]+'/g,
    quote=>`\uE000${quotes.push(quote)-1}\uE001`);
  const actions='발표|공개|출시|체결|수주|확보|인수|투자|개발|공급|도입|생산|판매|출하|확대|강화|추진|구축|적용|운영|가동|설치|배치|배포|달성|돌파|성공|실패|중단|철회|검토|승인|거부|주장|설명|예상|전망|계획|목표';
  const endings=[
    [/(?:을|를) 목표로 (?:합니다|하고 있습니다|한다|하고 있다)$/, ' 목표'],
    [/(것으로) (예상|전망|관측)됩니다$/, '$1 $2'],
    [/(예정|계획|전망|가능성|중)입니다$/, '$1'],
    [/(할|될|있을) 수 있습니다$/, '$1 수 있어'],
    [/(?:밝혔습니다|밝힌다|밝혔다)$/, '밝혀'],
    [/말했습니다$/, '말해'],
    [/전했습니다$/, '전해'],
    [new RegExp(`(${actions})(?:했습니다|합니다|했다|한다)$`), '$1'],
    [new RegExp(`(${actions})하고 있습니다$`), '$1 중'],
    [/않았습니다$/, '않아'], [/않습니다$/, '않아'],
    [/아닙니다$/, '아니다'], [/없습니다$/, '없어'], [/있습니다$/, '있어'],
    [/됩니다$/, '된다'], [/입니다$/, '']
  ];
  const edited=protectedTitle.split(/(?<=[가-힣][.。])\s+/).map(sentence=>{
    if (/[?？]$/.test(sentence)) return sentence;
    let result=sentence.replace(/(?<=[가-힣])[.。]$/, '');
    for (const [pattern,replacement] of endings) {
      if (pattern.test(result)) {result=result.replace(pattern,replacement);break;}
    }
    // Remove only explicit object particles on common business nouns, and only
    // immediately before a headline action; do not rewrite arbitrary word stems.
    return result.replace(new RegExp(`(계약|계획|투자|제품|로봇|모델|기술|서비스|공장|생산|사업|협력|파트너십|출시|상장|실적)(?:을|를) (?=(?:${actions})(?: 중)?$)`),'$1 ');
  }).join('… ');
  return edited.replace(/\uE000(\d+)\uE001/g,(_,index)=>quotes[Number(index)]);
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
    return validKoreanHeadline(korean) ? koreanNewsHeadline(korean) : null;
  } catch { return null; }
}
