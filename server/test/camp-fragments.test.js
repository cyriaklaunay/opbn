const test=require('node:test');
const assert=require('node:assert/strict');
const eco=require('../src/game/economy');
test('faction pools use original fragment quantities, not card lookup',()=>{
 for(let camp=1;camp<=4;camp++){
  const id=eco.campDrawId(camp);
  assert.equal(id,500+camp);
  const rows=eco.T.draw[id].t_star_power.split(';').flatMap(s=>eco.T.cardStar[s.split('+')[0]].split(';')).map(s=>s.split('+').slice(0,2).map(Number));
  for(let i=0;i<100;i++){
   const r=eco.campReward(id);
   assert.ok(rows.some(([item,num])=>item===r.id&&num===r.num));
  }
 }
 assert.equal(eco.campDrawId(0),null);
});
