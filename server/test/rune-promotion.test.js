const test=require('node:test');
const assert=require('node:assert/strict');
const runes=require('../src/game/runes');
const promotion=require('../src/game/promotion');
test('five green runes guarantee blue rune at 100000 berries',()=>{
  const role={pets:[]};
  const green=runes.createBasic(role,5);
  const plan=runes.composePlan(role,green.map(r=>r.instanceId));
  assert.equal(plan.target,401002);
  assert.deepEqual(plan.costs,[{id:-1,num:100000}]);
  assert.ok(runes.composePlan(role,[1,1,2,3,4]).error);
  const [blue]=runes.createRune(role,1,plan.target);
  assert.deepEqual(blue.propertyList,[102]);
});
test('UR five to six stars needs one same five star and one six star',()=>{
  const pet={petId:204,star:5};
  assert.equal(promotion.validateUR(pet,[{petId:204,star:5},{petId:206,star:6}]),null);
  assert.ok(promotion.validateUR(pet,[{petId:206,star:5},{petId:204,star:6}]));
  assert.ok(promotion.validateUR(pet,[]));
});
