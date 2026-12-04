// Deterministic basic rune support for the private test server.
// The original random generation / slot purchase rules are not known.
const rules = require('../gamedata/dock-rune-rules.json');
const BASIC = 401001;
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
  }
}
function createBasic(role, quantity) {
  normalize(role);
  if (!Number.isSafeInteger(quantity)||quantity<1||quantity>100) throw Error('invalid rune quantity');
  if(role.runes.length+quantity>1000) throw Error('rune inventory full');
  let next=Math.max(role.nextRuneInstanceId||1,...role.runes.map(r=>r.instanceId+1));
  const result=[];
  // ID 101 is a verified flat HP attribute in the basic rune pool.
  // Fixed property intentionally avoids inventing the original roll algorithm.
  for(let i=0;i<quantity;i++) result.push({
    instanceId:next++,itemId:BASIC,equipedPetId:0,propertyList:[101],skillList:[],propertyList2:[],skillList2:[]
  });
  role.nextRuneInstanceId=next;
  role.runes.push(...result);
  return result;
}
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
module.exports={BASIC,normalize,createBasic,equip,attributes};
