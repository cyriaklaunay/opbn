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
