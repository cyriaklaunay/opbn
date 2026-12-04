// Temporary free-only TouchGold. The original global/VIP values were not
// extracted. One daily claim, valued at 60 minutes of original stage gold.
// No premium currency deduction, real payment, or VIP change.
const {dayKey,nextMidnight,toTicks}=require('../util/time');
const {T,parseItems}=require('./fight');
function state(role, now=Date.now()) {
  const day=dayKey(now);
  if (!role.touchGold || role.touchGold.day!==day) role.touchGold={day,claimed:false};
  return role.touchGold;
}
function info(role, now=Date.now()) {
  const s=state(role,now);
  return {time:toTicks(now),nextTime:toTicks(nextMidnight(now)),isUp:false,free:s.claimed?0:1,mid:0,adcanced:0};
}
function claim(role,type,now=Date.now()) {
  // Both commonly used first-button indexes are accepted as the SAME free
  // claim during the compatibility trial. No paid tier is implemented.
  if (type!==0 && type!==1) return {error:'paid gold tier not implemented'};
  const s=state(role,now);
  if(s.claimed) return {error:'daily free gold already claimed'};
  const stage=T.checkpoint[String(Math.max(1,(role.curDungeon||1)-1))];
  const gold=parseItems(stage?.t_produce).find(it=>it.id===-1)?.num;
  if(!Number.isSafeInteger(gold)||gold<=0) return {error:'gold data missing'};
  s.claimed=true;
  return {reward:[{id:-1,num:gold*60}],info:info(role,now)};
}
module.exports={state,info,claim};
