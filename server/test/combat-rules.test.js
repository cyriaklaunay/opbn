const test = require('node:test');
const assert = require('node:assert/strict');
const fight = require('../src/game/fight');
const rules = require('../src/gamedata/combat-rules.json');

test('client skill coefficients replace generic multipliers', () => {
  assert.deepEqual(fight.directEffects(204101).map(e=>e[4]), [12500]);
  assert.deepEqual(fight.directEffects(204102).map(e=>e[4]), [14500]);
  assert.deepEqual(fight.directEffects(204301).map(e=>e[4]), [11500]);
  assert.deepEqual(fight.directEffects(31031).map(e=>e[4]), [10000]);
  assert.equal(fight.calculateDamage({atk:100,critRatio:1.5},{def:0},1.45),145);
});

test('each skill follows its own star level and advancement gate', () => {
  const skill = fight.T.pet[204].t_skill;
  assert.deepEqual(fight.skillsOf(skill,7,2).active.map(x=>x.id),[204103]);
  assert.deepEqual(fight.skillsOf(skill,7,2).passive,[204202]);
  assert.deepEqual(fight.skillsOf(skill,7,3).active.map(x=>x.id),[204103,204302]);
  assert.deepEqual(fight.skillsOf(skill,7,4).passive,[204202]);
  assert.deepEqual(fight.skillsOf(skill,10,5).passive,[204203,204403]);
});

test('alternate URs no longer start with awakening skill IDs', () => {
  const s=fight.skillsOf(fight.heroSkillString(206,fight.T.pet[206]),5,0);
  assert.deepEqual(s.active.map(x=>x.id),[192101]);
  assert.equal(rules.skills[s.active[0].id].sp,0);
  for(const id of [200,201,202,203,204]) assert.equal(fight.heroSkillString(id,fight.T.pet[id]),fight.T.pet[id].t_skill);
});

test('equipment set thresholds add the original configured bonuses', () => {
  const two=fight.gearOf({equipList:[201007,201024]});
  const four=fight.gearOf({equipList:[201007,201024,201041,201058]});
  assert.ok(two.hpPct>=0.02);
  assert.ok(four.atkPct>=0.03);
  assert.ok(four.hpPct>=0.06);
});

test('overkill reports full damage without removing extra HP', () => {
  const attacker={atk:1000,critRatio:1.5};
  const target={def:0,hp:400};
  assert.deepEqual(fight.resolveHit(attacker,target,3),{calculated:3000,applied:400});
  assert.equal(target.hp,400);
  assert.deepEqual(fight.resolveHit(attacker,{def:0,hp:5000},3),{calculated:3000,applied:3000});
});

test('end-of-fight statistics match replay even on overkill', () => {
  const role={roleId:1,roleName:'Test',level:15,pets:[{instanceId:1,petId:204,level:165,star:7,quality:3,equipList:[]}],stations:[{stationType:1,station:1,gridList:[1]}]};
  const attacker=fight.petTeam(role)[0];
  const target=fight.monsterTeam(30)[0];
  attacker.atk=2000;
  attacker.critRate=0;
  attacker.speed=9999;
  target.hp=100;
  target.maxHp=100;
  const {win,replay}=fight.simulate(role,[attacker],[target]);
  assert.equal(win,true);
  const f=replay.fightList[0];
  const hit=f.handList[0].skillInfo.hurtRaw;
  assert.ok(hit>100*16384);
  assert.equal(f.statistics[0].exportHurt,hit);
  assert.equal(f.statistics[1].bearHurt,hit);
  assert.equal(f.statistics[1].hp,0);
  assert.equal(f.statistics[1].maxTurn,1);
});
