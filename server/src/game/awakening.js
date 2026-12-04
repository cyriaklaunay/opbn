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
function skillGroups(petId){
  return (rules.awaken[petId]||rules.awaken[aliases[petId]]||'').split(';').filter(Boolean).map(s=>s.split('+').map(Number));
}
function activate(pet){
  if(pet.star<8||!skillGroups(pet.petId).length)return {error:'awakening requires eight stars and a supported hero'};
  return {equip:{petInsId:pet.instanceId,enable:true,star:0,level:0,skillPoint:0,commonSkillPoint:0,skillLevel:[0,0,0,0]}};
}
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
  if(pool.length!==anyCount||pool.some(m=>m.star!==anyStar))return {error:'incorrect awakening material stars'};
  return {next,skillPoint:next<=4?1:0,commonSkillPoint:next>4?1:0};
}
function pick(pet,equip,index,slots){
  const groups=skillGroups(pet.petId);
  if(!equip.enable||!Number.isInteger(index)||index<0||index>=slots||!groups[index])return 'skill locked';
  const lv=equip.skillLevel[index]||0;
  if(lv>=groups[index].length||!rules.skills[groups[index][lv]])return 'max SP skill';
  const key=lv===0?'skillPoint':'commonSkillPoint';
  if(!(equip[key]>0))return 'not enough awakening points';
  equip[key]--;equip.skillLevel[index]=lv+1;
  return null;
}
// Interpret the first four t_awaken_effect entries (1+1 ... 1+4) as
// automatic SP I unlocks for the corresponding skill. Preserve already
// selected skills and spend previously awarded, unspent selection points.
function syncRankSkills(pet,equip){
  if(!equip?.enable)return false;
  const groups=skillGroups(pet.petId);
  let changed=false;
  if(!Array.isArray(equip.skillLevel)){equip.skillLevel=[0,0,0,0];changed=true;}
  const slots=rules.skillSlots[pet.quality||0]||1;
  for(let i=0;i<Math.min(4,equip.star||0,slots);i++){
    if(!equip.skillLevel[i]&&groups[i]?.[0]&&equip.skillPoint>0){
      equip.skillLevel[i]=1;equip.skillPoint--;changed=true;
    }
  }
  return changed;
}
function selectedSkill(petId,equip,index){
  if(!equip?.enable)return undefined;
  const lv=equip.skillLevel?.[index]||0;
  return lv>0?skillGroups(petId)[index]?.[lv-1]:undefined;
}
module.exports={recipes,activate,starPlan,pick,selectedSkill,skillGroups,syncRankSkills};
