const test = require('node:test');
const assert = require('node:assert/strict');
const {nextHeroInstance,returnedGear}=require('../src/game/hero-inventory');
const time=require('../src/util/time');
const signin=require('../src/game/signin');
test('hero IDs remain unique after consumption and JSON reload',()=>{
 let role={pets:[{instanceId:3},{instanceId:9}]};
 assert.equal(nextHeroInstance(role),10);
 role.pets=[];
 role=JSON.parse(JSON.stringify(role));
 assert.equal(nextHeroInstance(role),11);
});
test('recover equipped items once per consumed hero',()=>{
 assert.deepEqual(returnedGear([{equipList:[201007,0,201041]},{equipList:[201007,0]}]),[{id:201007,num:2},{id:201041,num:1}]);
});
test('invalid login gift dates do not consume claims',()=>{
 const role={eightSign:{days:2,claimed:[]}};
 assert.ok(signin.signEight(role,-1).error);
 assert.ok(signin.signEight(role,3).error);
 assert.deepEqual(role.eightSign.claimed,[]);
 assert.ok(signin.signEight(role,1).reward.length);
 assert.ok(signin.signEight(role,1).error);
});
test('next midnight is correct across Paris DST',()=>{
 if ((process.env.GAME_TZ||'Europe/Paris')!=='Europe/Paris') return;
 assert.equal(new Date(time.nextMidnight(Date.parse('2026-03-29T00:30:00Z'))).toISOString(),'2026-03-29T22:00:00.000Z');
 assert.equal(new Date(time.nextMidnight(Date.parse('2026-10-25T00:30:00Z'))).toISOString(),'2026-10-25T23:00:00.000Z');
 assert.equal(time.dayKey(Date.parse('2026-12-04T23:30:00Z')),'2026-12-05');
});
