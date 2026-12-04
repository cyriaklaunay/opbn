// Deterministic basic rune support for the private test server.
// The original random generation / slot purchase rules are not known.
const rules = require('../gamedata/dock-rune-rules.json');
const BASIC = 401001;
// Deterministic test-server choice among the combinations defined in t_runeBean.
// Last tokens are skill tiers, first token is the weight when present.
function skillTiers(itemId) {
  const row=rules.runes[itemId]?.skills||'';
  if(!row)return [];
  const combos=row.split(';').map(s=>s.split('+').map(Number).slice(1));
  return combos[0].filter(t=>t>=1&&t<=3);
}
function defaultSkills(itemId,seed=0) {
  const tiers=skillTiers(itemId);
  return tiers.map((tier,i)=>20001+(Math.abs(seed+i*7)%39)*3+(tier-1));
}
function runeSkills(role,pet) {
  return (role?.runes||[]).filter(r=>r.equipedPetId===pet.instanceId&&(pet.runeList||[]).includes(r.instanceId))
    .flatMap(r=>r.skillList||[]);
}
function normalize(role) {
  if (!Array.isArray(role.runes)) role.runes = [];
  const pets = new Map((role.pets || []).map(p=>[p.instanceId,p]));
  for(const p of pets.values()) {
    if(!Array.isArray(p.runeList)) p.runeList=[0,0];
    else if(p.runeList.length<2) p.runeList=[p.runeList[0]||0,0];
  }
  for(const rune of role.runes) {
    const owner=pets.get(rune.equipedPetId);
    if(!owner || !owner.runeList.includes(rune.instanceId)) rune.equipedPetId=0;
    // Repair old generated runes that had no skills at all.
    if(!Array.isArray(rune.skillList)||(!rune.skillList.length&&skillTiers(rune.itemId).length)){
      rune.skillList=defaultSkills(rune.itemId,rune.instanceId);
      rune.propertyList2=[];rune.skillList2=[];
    }
  }
}
function createRune(role, quantity, itemId = BASIC) {
  normalize(role);
  if (!Number.isSafeInteger(quantity)||quantity<1||quantity>100) throw Error('invalid rune quantity');
  if(role.runes.length+quantity>1000) throw Error('rune inventory full');
  let next=Math.max(role.nextRuneInstanceId||1,...role.runes.map(r=>r.instanceId+1));
  const cfg=rules.runes[itemId];
  if(!cfg)throw Error('unknown rune');
  const properties=cfg.pool.split('+').map(pool=>Number(rules.attributePools[pool]?.t_desc_id.split('+')[0]));
  if(properties.some(id=>!rules.runePools[id]))throw Error('unknown rune property');
  const result=[];
  // ID 101 is a verified flat HP attribute in the basic rune pool.
  // Fixed property intentionally avoids inventing the original roll algorithm.
  for(let i=0;i<quantity;i++) result.push({
    instanceId:next++,itemId,equipedPetId:0,propertyList:properties.slice(),skillList:defaultSkills(itemId,next-1),propertyList2:[],skillList2:[]
  });
  role.nextRuneInstanceId=next;
  role.runes.push(...result);
  return result;
}
function createBasic(role,quantity){return createRune(role,quantity);}
function equip(role, petId, oldPetId, runeId, idx) {
  normalize(role);
  const pet=role.pets.find(p=>p.instanceId===petId);
  if(!pet || !Number.isSafeInteger(idx)||idx<0||idx>1) return {error:'invalid rune slot'};
  // Provisional private-test gate, until the original rune unlock rules are decoded.
  if(pet.star < (idx===0?6:10)) return {error:'rune slot locked'};
  if(!Number.isSafeInteger(runeId)||runeId<0) return {error:'invalid rune ID'};
  const rune=runeId?role.runes.find(r=>r.instanceId===runeId):null;
  if(runeId && !rune) return {error:'rune not owned'};
  if(rune && rune.equipedPetId && rune.equipedPetId!==petId && rune.equipedPetId!==oldPetId) return {error:'rune owner mismatch'};
  const changedPets=new Set([pet]);
  const changedRunes=new Set();
  if(rune) {
    const prev=role.pets.find(p=>p.instanceId===rune.equipedPetId);
    if(prev) {
      prev.runeList=prev.runeList.map(id=>id===runeId?0:id);
      changedPets.add(prev);
    }
    rune.equipedPetId=petId;
    changedRunes.add(rune);
  }
  const old=role.runes.find(r=>r.instanceId===pet.runeList[idx]);
  if(old && old!==rune) {old.equipedPetId=0;changedRunes.add(old);}
  pet.runeList[idx]=runeId;
  return {pets:[...changedPets],runes:[...changedRunes]};
}
function attributes(role,pet) {
  if(!role||!pet) return [];
  return (role.runes||[]).filter(r=>r.equipedPetId===pet.instanceId&&(pet.runeList||[]).includes(r.instanceId))
    .flatMap(r=>(r.propertyList||[]).map(id=>rules.runePools[id]?.t_arrt_desc).filter(Boolean));
}
// The client confirms five identical unequipped runes guarantee success.
function composePlan(role, ids) {
  normalize(role);
  if(!Array.isArray(ids)||ids.length!==5||new Set(ids).size!==5||ids.some(id=>!Number.isSafeInteger(id)))return {error:'five distinct runes required'};
  const mats=ids.map(id=>role.runes.find(r=>r.instanceId===id));
  if(mats.some(r=>!r||r.equipedPetId)||mats.some(r=>r.itemId!==mats[0].itemId))return {error:'select five identical unequipped runes'};
  const cfg=rules.runes[mats[0].itemId];
  if(!cfg?.target||!cfg.price||!rules.runes[cfg.target])return {error:'maximum rune grade'};
  const costs=cfg.price.split(';').map(x=>{const [id,num]=x.split('+').map(Number);return {id,num:num*5};});
  if(costs.some(x=>!Number.isSafeInteger(x.id)||!Number.isSafeInteger(x.num)||x.num<=0))return {error:'invalid cost'};
  return {ids,target:cfg.target,costs,points:({401001:2,401002:10,401003:50,401004:250})[mats[0].itemId]||0};
}
// Deterministic preview for the test server: cycle through the configured
// attribute choices, never charge for a preview or alter the active rune.
// Existing skills are preserved (original skill reroll costs are unknown).
function previewRecast(role,id,lock1=false,lock2=false) {
  normalize(role);
  const rune=role.runes.find(r=>r.instanceId===id);
  if(!rune)return {error:'rune not owned'};
  const cfg=rules.runes[rune.itemId];
  if(!cfg)return {error:'unknown rune'};
  const pools=cfg.pool.split('+').map(p=>(rules.attributePools[p]?.t_desc_id||'').split('+').map(Number).filter(x=>rules.runePools[x]));
  if(pools.some(p=>!p.length))return {error:'missing rune attribute pool'};
  const previous=rune.propertyList2?.length?rune.propertyList2:rune.propertyList;
  rune.propertyList2=pools.map((pool,i)=>pool[(pool.indexOf(previous?.[i])+1)%pool.length]);
  const before=rune.skillList2?.length?rune.skillList2:rune.skillList;
  rune.skillList2=defaultSkills(rune.itemId,rune.instanceId).map((id,i)=>{
    const original=rune.skillList[i];
    if((i===0&&lock1)||(i===1&&lock2))return original;
    const prev=before?.[i]||id;
    const tier=(id-20001)%3;
    return 20001+((Math.floor((prev-20001)/3)+1)%39)*3+tier;
  });
  return {rune};
}
function saveRecast(role,id){
  normalize(role);
  const rune=role.runes.find(r=>r.instanceId===id);
  if(!rune||!rune.propertyList2?.length)return {error:'no rune preview'};
  rune.propertyList=[...rune.propertyList2];
  rune.skillList=[...(rune.skillList2||[])];
  rune.propertyList2=[];rune.skillList2=[];
  return {rune};
}
module.exports={BASIC,normalize,createBasic,createRune,equip,attributes,composePlan,previewRecast,saveRecast,runeSkills,defaultSkills};
