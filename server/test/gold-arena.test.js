const test=require('node:test');
const assert=require('node:assert/strict');
const gold=require('../src/game/touch-gold');
const arena=require('../src/game/arena-training');
test('one free gold claim daily; invalid tiers cannot spend anything',()=>{
 const role={curDungeon:11};
 const now=Date.parse('2026-12-04T12:00:00Z');
 assert.equal(gold.info(role,now).free,1);
 assert.ok(gold.claim(role,2,now).error);
 assert.deepEqual(gold.claim(role,1,now).reward,[{id:-1,num:13800}]);
 assert.equal(gold.info(role,now).free,0);
 assert.ok(gold.claim(role,0,now).error);
 assert.equal(gold.info(JSON.parse(JSON.stringify(role)),now+86400000).free,1);
});
test('training bots use valid heroes and distinct opposing entities',()=>{
 const role={level:12,pets:[{instanceId:1,petId:105,level:40,star:5,quality:1,equipList:[]}],stations:[{stationType:1,station:1,gridList:[1]}]};
 const bots=arena.bots(role);
 assert.equal(bots.length,3);
 const p=arena.prepare(role,bots[0].roleId);
 assert.ok(p.friends.length&&p.enemies.length);
 assert.ok(p.friends.every(e=>e.camp===1)&&p.enemies.every(e=>e.camp===2));
 assert.equal(new Set([...p.friends,...p.enemies].map(e=>e.entityId)).size,p.friends.length+p.enemies.length);
 assert.ok(arena.prepare(role,1).error);
});
