const test=require('node:test');
const assert=require('node:assert/strict');
const runes=require('../src/game/runes');
const fight=require('../src/game/fight');
test('basic rune moves without duplicating and adds its extracted HP property',()=>{
 const role={pets:[{instanceId:1,star:8},{instanceId:2,star:10}]};
 const [r]=runes.createBasic(role,1);
 assert.equal(runes.equip(role,1,0,r.instanceId,0).error,undefined);
 assert.equal(fight.gearOf(role.pets[0],role).hp,1476);
 assert.equal(runes.equip(role,1,0,r.instanceId,1).error,'rune slot locked');
 assert.equal(runes.equip(role,2,1,r.instanceId,1).error,undefined);
 assert.equal(role.pets[0].runeList[0],0);
 assert.equal(role.pets[1].runeList[1],r.instanceId);
 assert.equal(runes.equip(role,2,0,0,1).error,undefined);
 assert.equal(r.equipedPetId,0);
 assert.equal(role.runes.length,1);
});
