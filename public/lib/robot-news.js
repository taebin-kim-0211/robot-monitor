export const ROBOT_ALERT_AGE=45*60000;
export const ROBOT_NEWS_DAY=86400000;
export const robotTitleKey=title=>String(title||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function robotPublishedAt(item){
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(item.date)?item.date+'T00:00:00+09:00':item.date);
}
export function robotNewsCategory(title){
  return /휴머노이드|humanoid|optimus|\bdigit\b/i.test(title)?'휴머노이드':/감속기|액추에이터|gripper|actuator|부품/i.test(title)?'부품':/자율주행|autonomous|robotaxi/i.test(title)?'자율주행':'산업용·자동화';
}
export function isRobotNews(item){return Boolean(item?.title&&/^https?:\/\//i.test(item.url)&&Number.isFinite(robotPublishedAt(item))&&/(로봇|로보틱스|휴머노이드|액추에이터|자율주행|로보택시|robot|humanoid|optimus|physical ai)/i.test(item.title));}
export function mergeRobotNews(items,now=Date.now()){
  const seen=new Set();
  return items.filter(item=>{
    if(!isRobotNews(item)||robotPublishedAt(item)>now+60000||robotPublishedAt(item)<now-180*ROBOT_NEWS_DAY)return false;
    const key=robotTitleKey(item.title);if(seen.has(key))return false;seen.add(key);return true;
  }).sort((a,b)=>robotPublishedAt(b)-robotPublishedAt(a)).slice(0,800);
}
export function activeRobotNewsAlerts(items,now=Date.now()){
  const seen=new Set();
  return (Array.isArray(items)?items:[]).filter(a=>{
    const age=now-Date.parse(a?.detectedAt);
    if(!a?.id||!isRobotNews(a)||!(age>=-60000&&age<=ROBOT_ALERT_AGE)||seen.has(a.id))return false;
    seen.add(a.id);return true;
  }).sort((a,b)=>Date.parse(b.detectedAt)-Date.parse(a.detectedAt));
}
