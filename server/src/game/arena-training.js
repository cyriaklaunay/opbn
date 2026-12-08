// Training-only arena foundation. No live multiplayer, no prizes, bets or
// paid attempts. Not exposed to the client until the FuncEnum ID and fight
// type have been confirmed from the matching APK.
const fight=require('./fight');
const IDS=[[112,110,109,113,111],[105,120,125,147,198],[118,121,135,136,148]];
function bots(role) {
 const own=fight.petTeam(role);
 if(!own.length) return [];
 const avg=Math.max(1,Math.floor(own.reduce((n,e)=>n+e.level,0)/own.length));
 return IDS.map((ids,i)=>{
  const pets=ids.filter(id=>fight.T.pet[id]).map((id,j)=>({
   instanceId:j+1,petId:id,star:fight.T.pet[id].t_ini_star,
   level:Math.min(280,Math.max(1,Math.floor(avg*(0.8+i*0.2)))),quality:Math.max(3,...(role.pets||[]).map(p=>p.quality||0)),equipList:[0,0,0,0],skinId:0
  }));
  const bot={roleId:900000001+i,roleName:'Entrainement '+(i+1),level:role.level,headIcon:11201,headFrame:101,showModel:11211,vipLevel:0,pets,stations:[{stationType:1,station:1,gridList:pets.map(p=>p.instanceId)}]};
  bot.fightPower=fight.petTeam(bot,1,2).reduce((n,e)=>n+fight.powerOf(e),0);
  return bot;
 });
}
function prepare(role,botId) {
 const bot=bots(role).find(b=>b.roleId===botId);
 if(!bot)return {error:'unknown training opponent'};
 const friends=fight.petTeam(role,1,1),enemies=fight.petTeam(bot,1,2);
 if(!friends.length||!enemies.length)return {error:'missing team'};
 return {bot,friends,enemies};
}
module.exports={bots,prepare};
