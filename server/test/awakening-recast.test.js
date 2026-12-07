const test=require('node:test');
const assert=require('node:assert/strict');
const runes=require('../src/game/runes');
const awaken=require('../src/game/awakening');
const fight=require('../src/game/fight');

test('recast preview does not modify equipped property until saved',()=>{
 const role={pets:[]};
 const [r]=runes.createBasic(role,1);
 assert.deepEqual(r.propertyList,[101]);
 assert.ok(runes.saveRecast(role,r.instanceId).error);
 assert.equal(runes.previewRecast(role,r.instanceId).error,undefined);
 assert.deepEqual(r.propertyList,[101]);
 assert.deepEqual(r.propertyList2,[201]);
 assert.equal(runes.saveRecast(role,r.instanceId).error,undefined);
 assert.deepEqual(r.propertyList,[201]);
 assert.deepEqual(r.propertyList2,[]);
});
test('awakening ranks 1-4 unlock SP I, ranks 5+ give points for SP II-IV',()=>{
 const pet={petId:204,instanceId:1,star:11};
 assert.ok(awaken.activate({...pet,star:7}).error);
 const {equip}=awaken.activate(pet);
 assert.equal(awaken.selectedSkill(pet.petId,equip,0),undefined);
 assert.ok(awaken.pick(pet,equip,0).error);
 const plan=awaken.starPlan(pet,equip,[{petId:204,star:5},{petId:200,star:5},{petId:201,star:5},{petId:202,star:5}]);
 assert.ok(awaken.starPlan(pet,equip,[{petId:204,star:5},{petId:200,star:5}]).error); // also needs t_star_all_consume (2x5★)
 assert.equal(plan.next,1);
 assert.equal(plan.skillPoint,0);
 equip.star=plan.next;
 assert.equal(awaken.pick(pet,equip,0).error,undefined);
 assert.equal(awaken.selectedSkill(204,equip,0),204104);
 assert.equal(fight.skillsOf(fight.T.pet[204].t_skill,8,3,204,equip).active[0].id,204104);
 assert.ok(awaken.pick(pet,equip,0).error); // SP II needs a point
 assert.ok(awaken.pick(pet,equip,1).error); // skill 2 unlocks at rank 2
 equip.skillPoint=1;
 assert.equal(awaken.pick(pet,equip,0).error,undefined);
 assert.equal(equip.skillPoint,0);
 assert.equal(awaken.selectedSkill(204,equip,0),204105);
 assert.equal(awaken.pick(pet,equip,0,5).crystals,1); // crystals replace a missing point
 assert.equal(equip.skillLevel[0],3);
});

test('higher grade runes receive configured skills and old empty runes migrate',()=>{
 const role={pets:[]};
 const [gold]=runes.createRune(role,1,401004);
 assert.equal(gold.skillList.length,2);
 assert.deepEqual(gold.skillList.map(id=>(id-20001)%3+1),[3,2]);
 gold.skillList=[];
 runes.normalize(role);
 assert.equal(gold.skillList.length,2);
 const before=gold.skillList.slice();
 runes.previewRecast(role,gold.instanceId,true,false);
 assert.equal(gold.skillList2[0],before[0]);
 assert.notEqual(gold.skillList2[1],before[1]);
 assert.deepEqual(gold.skillList,before);
 runes.saveRecast(role,gold.instanceId);
 assert.equal(gold.skillList[0],before[0]);
});
test('awakening rank one activates SP I for free and old saves are recounted',()=>{
 const pet={petId:204,instanceId:1,star:11,quality:6};
 const {equip}=awaken.activate(pet);
 delete equip.v;
 equip.star=6;equip.skillPoint=1;equip.commonSkillPoint=2;equip.skillLevel=[2,0,0,0];
 assert.equal(awaken.syncRankSkills(pet,equip),true);
 assert.equal(equip.skillPoint,1); // 2 points from ranks 5-6, 1 spent on SP II
 assert.equal(equip.commonSkillPoint,0);
 assert.deepEqual(equip.skillLevel,[2,1,1,1]);
 assert.equal(awaken.syncRankSkills(pet,equip),false);
 assert.equal(awaken.pick(pet,equip,1).error,undefined);
 assert.equal(awaken.selectedSkill(204,equip,1),204205);
});
