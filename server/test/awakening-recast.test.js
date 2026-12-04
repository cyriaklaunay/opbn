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
test('SP is selected only after awakening and explicit point allocation',()=>{
 const pet={petId:204,instanceId:1,star:8};
 assert.ok(awaken.activate({...pet,star:7}).error);
 const {equip}=awaken.activate(pet);
 assert.equal(awaken.selectedSkill(pet.petId,equip,0),undefined);
 assert.ok(awaken.pick(pet,equip,0,4));
 const plan=awaken.starPlan(pet,equip,[{petId:204,star:5},{petId:200,star:5}]);
 assert.equal(plan.next,1);
 equip.star=plan.next;equip.skillPoint+=plan.skillPoint;
 assert.equal(awaken.pick(pet,equip,0,4),null);
 assert.equal(awaken.selectedSkill(204,equip,0),204104);
 assert.equal(fight.skillsOf(fight.T.pet[204].t_skill,8,3,204,equip).active[0].id,204104);
 assert.equal(equip.skillPoint,0);
 assert.ok(awaken.pick(pet,equip,0,4));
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
test('awakening rank one activates SP I without a second manual selection',()=>{
 const pet={petId:204,instanceId:1,star:11,quality:6};
 const {equip}=awaken.activate(pet);
 equip.star=1;equip.skillPoint=1;
 assert.equal(awaken.syncRankSkills(pet,equip),true);
 assert.equal(equip.skillPoint,0);
 assert.equal(awaken.selectedSkill(204,equip,0),204104);
 assert.equal(awaken.syncRankSkills(pet,equip),false);
 equip.commonSkillPoint=1;
 assert.equal(awaken.pick(pet,equip,0,4),null);
 assert.equal(awaken.selectedSkill(204,equip,0),204105);
});
