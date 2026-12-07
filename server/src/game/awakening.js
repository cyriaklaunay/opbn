// Awakening: explicit per-hero state. First four ranks award SP selections;
// subsequent ranks award common upgrade points. Costs and gates from
// t_awaken_starBean. The alternate material substitution UI is not supported.
const rules=require('../gamedata/combat-rules.json');
const aliases={205:148,206:192,207:134,208:150,209:147,210:145,211:118,212:121,213:138};
const recipes={
  1:[8,5,1,5,1],2:[8,0,0,5,2],3:[9,5,1,5,3],
  4:[10,5,1,5,4],5:[10,5,1,6,1],6:[10,0,0,6,3],
  7:[11,0,0,6,3],8:[11,6,1,6,4],9:[11,6,1,8,1],
  10:[11,0,0,8,1],11:[11,6,2,9,1]
};
// t_awaken_starBean.t_star_all_consume per rank (in addition to t_star_consume).
const ALL_CONSUME={1:[5,2],2:[5,3],3:[5,3],4:[6,1],5:[6,2],6:[7,1],7:[7,2],8:[8,1],9:[8,2],10:[8,3],11:[9,2]};
// Material check: every required star is met by a distinct hero of at
// least that star (exact stars first). Returns an error text otherwise.
function starsMatch(required,mats){
  const req=required.slice().sort((a,b)=>b-a),pool=mats.map(m=>m.star||0).sort((a,b)=>b-a);
  if(req.length===pool.length&&req.every((st,i)=>pool[i]>=st))return null;
  const fmt=list=>{const c={};list.forEach(x=>c[x]=(c[x]||0)+1);return Object.entries(c).map(([st,n])=>`${n}x${st}★`).join(', ')||'aucun';};
  return `incorrect awakening material stars: demandé ${fmt(required)}, reçu ${fmt(mats.map(m=>m.star||0))}`;
}
function skillGroups(petId){
  return (rules.awaken[petId]||rules.awaken[aliases[petId]]||'').split(';').filter(Boolean).map(s=>s.split('+').map(Number));
}
function activate(pet){
  if(pet.star<8||!skillGroups(pet.petId).length)return {error:'awakening requires eight stars and a supported hero'};
  return {equip:{petInsId:pet.instanceId,enable:true,star:0,level:0,skillPoint:0,commonSkillPoint:0,skillLevel:[0,0,0,0],v:2}};
}
// t_awaken_starBean.t_awaken_effect: ranks 1-4 "1+n" unlock skill n
// (SP I), ranks 5-11 "2+1" give one skill point.
function starPlan(pet,equip,mats){
  const next=equip.star+1,row=recipes[next];
  if(!equip.enable||!row||pet.star<row[0])return {error:'awakening star gate'};
  const [,sameStar,sameCount,anyStar,anyCount]=row;
  const pool=mats.slice();
  for(let i=0;i<sameCount;i++){
    const idx=pool.findIndex(m=>m.petId===pet.petId&&m.star===sameStar);
    if(idx<0)return {error:'awakening requires same hero material'};
    pool.splice(idx,1);
  }
  // t_star_consume and t_star_all_consume are both required (the client
  // shows three material slots: same hero, star heroes, any heroes).
  const [allStar,allCount]=ALL_CONSUME[next]||[0,0];
  const err=starsMatch([...Array(anyCount).fill(anyStar),...Array(allCount).fill(allStar)],pool);
  if(err)return {error:err};
  return {next,skillPoint:next>4?1:0,commonSkillPoint:0};
}
// SP level up (client SkillUpWnd): cost = t_awaken_skillBean
// [1 + 4*index + level].t_skill_consume (SP I free, SP II-IV 1 point).
// Paid with skillPoint, else with awakening crystals (item -34); crystal
// upgrades are counted in commonSkillPoint, limited by t_awakenBean 3080002.
const SKILL_COST=[0,1,1,1];
const CRYSTAL=-34;
const CRYSTAL_LIMIT=7;
function pick(pet,equip,index,crystals=0){
  const groups=skillGroups(pet.petId);
  if(!equip.enable||!Number.isInteger(index)||index<0||index>3||!groups[index])return {error:'skill locked'};
  if(!Array.isArray(equip.skillLevel))equip.skillLevel=[0,0,0,0];
  const lv=equip.skillLevel[index]||0;
  if(lv>=groups[index].length||lv>=SKILL_COST.length||!rules.skills[groups[index][lv]])return {error:'max SP skill'};
  if(lv===0&&(equip.star||0)<index+1)return {error:'skill locked'};
  const cost=SKILL_COST[lv];
  let crystalCost=0;
  if((equip.skillPoint||0)>=cost)equip.skillPoint-=cost;
  else if(crystals>=cost&&(equip.commonSkillPoint||0)+cost<=CRYSTAL_LIMIT){equip.commonSkillPoint=(equip.commonSkillPoint||0)+cost;crystalCost=cost;}
  else return {error:'not enough awakening points'};
  equip.skillLevel[index]=lv+1;
  return {crystals:crystalCost};
}
// Ranks 1-4 unlock SP I of the matching skill for free. Older saves (v1)
// spent skillPoint on unlocks and commonSkillPoint on upgrades: recount.
function syncRankSkills(pet,equip){
  if(!equip?.enable)return false;
  const groups=skillGroups(pet.petId);
  let changed=false;
  if(!Array.isArray(equip.skillLevel)){equip.skillLevel=[0,0,0,0];changed=true;}
  if(equip.v!==2){
    const upgrades=equip.skillLevel.reduce((n,l)=>n+Math.max(0,(l||0)-1),0);
    equip.skillPoint=Math.max(0,Math.max(0,(equip.star||0)-4)-upgrades);
    equip.commonSkillPoint=0;equip.v=2;changed=true;
  }
  for(let i=0;i<Math.min(4,equip.star||0);i++){
    if(!equip.skillLevel[i]&&groups[i]?.[0]){equip.skillLevel[i]=1;changed=true;}
  }
  return changed;
}
function selectedSkill(petId,equip,index){
  if(!equip?.enable)return undefined;
  const lv=equip.skillLevel?.[index]||0;
  return lv>0?skillGroups(petId)[index]?.[lv-1]:undefined;
}
// Awakening level ("Améliorer", ReqAwakeLevelUp): each level from L to
// L+1 consumes t_awaken_lvBean[L+1].t_lv_consume heroes ("star+count;...")
// and t_lv_item items.
function levelPlan(equip,levelUp,mats,T){
  const n=Number(levelUp);
  if(!equip.enable||!Number.isSafeInteger(n)||n<1||n>1000)return {error:'invalid awakening level'};
  const need={},items=[];
  for(let l=(equip.level||0)+1;l<=(equip.level||0)+n;l++){
    const row=T.awakeLv[String(l)];
    if(!row)return {error:'max awakening level'};
    for(const part of row[1].split(';').filter(Boolean)){const [star,count]=part.split('+').map(Number);need[star]=(need[star]||0)+count;}
    for(const part of row[2].split(';').filter(Boolean)){const [id,num]=part.split('+').map(Number);items.push({id,num});}
  }
  const required=Object.entries(need).flatMap(([st,c])=>Array(c).fill(Number(st)));
  const err=starsMatch(required,mats);
  if(err)return {error:err};
  return {next:(equip.level||0)+n,items};
}
module.exports={levelPlan,recipes,activate,starPlan,pick,selectedSkill,skillGroups,syncRankSkills,CRYSTAL};
