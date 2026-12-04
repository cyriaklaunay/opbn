const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/gamedata/tables.json');
const { canonicalHeroId, HERO_ALIASES } = require('../src/game/hero-aliases');
const fight = require('../src/game/fight');
test('aliases have matching normal model and skills; UR templates stay unchanged', () => {
  for (const [from,to] of Object.entries(HERO_ALIASES)) {
    assert.equal(T.pet[from].t_prefab, T.pet[to].t_prefab);
    assert.equal(T.pet[from].t_skill, T.pet[to].t_skill);
    assert.equal(canonicalHeroId(Number(from)), to);
  }
  for (const [id,p] of Object.entries(T.pet)) if (p.t_ur) assert.equal(canonicalHeroId(Number(id)), Number(id));
});
test('early Zoro qualities use only unlocked skills', () => {
  const role = { pets:[{instanceId:1,petId:105,star:5,level:40,quality:0,equipList:[]}],stations:[{stationType:1,station:1,gridList:[1]}] };
  let e = fight.petTeam(role)[0];
  assert.deepEqual(e.skills.active.map(s=>s.id), [105101]);
  assert.deepEqual(e.skills.passive, []);
  role.pets[0].quality=1;
  e=fight.petTeam(role)[0];
  assert.deepEqual(e.skills.active.map(s=>s.id), [105101]);
  assert.deepEqual(e.skills.passive,[105201]);
  assert.equal(e.base.atk,106);
  assert.equal(e.base.hp,973);
});
