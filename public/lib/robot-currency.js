const number=(value,digits=0)=>value.toLocaleString('ko-KR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const symbols={USD:'$',JPY:'JP¥',CNY:'CN¥',HKD:'HK$'};
export function fmtLocalMillion(value,cur){
  if(value==null)return '-';
  const symbol=symbols[cur]||cur+' ',sign=value<0?'-':'',abs=Math.abs(value);
  if(abs>=1e5)return sign+symbol+number(abs/1e3)+'<span class="unit">B</span>';
  if(abs>=1e3)return sign+symbol+number(abs/1e3,abs>=1e4?1:2)+'<span class="unit">B</span>';
  return sign+symbol+number(abs,abs<10?1:0)+'<span class="unit">M</span>';
}
export function fmtPrice(value,cur){
  if(value==null)return '-';
  if(cur==='KRW')return number(value);
  return (symbols[cur]||cur+' ')+number(value,2);
}
