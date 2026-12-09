export const EVIDENCE_TYPES=Object.freeze({
  official:{label:'공식 발표',description:'기업 공시·공식 보도자료·공식 발표'},
  reported:{label:'언론 보도',description:'언론 보도·증권사 리서치에서 확인한 내용'},
  ir:{label:'IR 소통',description:'기업 IR과 직접 소통한 내용 · 소통일과 전달 출처를 함께 기록'},
  outlook:{label:'참여 전망',description:'공급 참여 가능성·추정 · 확정 공급과 구분'}
});
export function renderEvidenceBadge(kind){
  const item=EVIDENCE_TYPES[kind];
  if(!item)throw new Error('Unknown supplier evidence: '+kind);
  return `<span class="oem-evidence-badge ${kind}" data-evidence="${kind}" title="${item.description}">${item.label}</span>`;
}
export function renderEvidenceLegend(){
  return '<div class="oem-supply-legend" aria-label="공급 근거 분류">'+Object.entries(EVIDENCE_TYPES).map(([kind,item])=>`<span class="${kind}" title="${item.description}">${item.label}</span>`).join('')+'</div>';
}
