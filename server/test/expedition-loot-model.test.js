const test=require('node:test');
const assert=require('node:assert/strict');
const voyage=require('../src/game/voyage');
const {firstClearGear}=require('../src/game/adventure-loot');
const {presentPet}=require('../src/game/pet-presentation');
const T=require('../src/gamedata/tables.json');
test('voyage cost is checked before starting; no duplicate charge',()=>{
 const role={level:12,items:[{id:-7,num:15700}],pets:[{instanceId:1}],voyage:{nextId:2,tasks:[{id:1,beanId:101,endMs:0,petList:[]}],day:'',refreshUsed:0}};
 const r=voyage.start(role,1,[1]);
 assert.deepEqual(r.cost,{id:-7,num:2000});
 role.items[0].num-=r.cost.num;
 assert.equal(role.items[0].num,13700);
 assert.ok(voyage.start(role,1,[1]).error);
 role.voyage.tasks[0].endMs=0;
 role.items[0].num=1999;
 assert.ok(voyage.start(role,1,[1]).error);
 assert.equal(role.voyage.tasks[0].endMs,0);
});
test('provisional loot is one starter gear piece per newly cleared stage',()=>{
 for(let stage=1;stage<=640;stage++) {
  const loot=firstClearGear(stage);
  assert.equal(loot.length,1);
  const it=loot[0];
  assert.equal(T.equip[it.id].item,'');
  assert.equal(it.num,1);
 }
});
test('explicit default model is reversible and does not overwrite costumes',()=>{
 const pet={petId:105,skinId:0};
 assert.equal(presentPet(pet,T).skinId,T.pet[105].t_prefab);
 assert.equal(pet.skinId,0);
 assert.equal(presentPet({...pet,skinId:10512},T).skinId,10512);
});
