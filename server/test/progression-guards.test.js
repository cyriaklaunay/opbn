const test = require('node:test');
const assert = require('node:assert/strict');
const voyage = require('../src/game/voyage');
const fight = require('../src/game/fight');

test('duplicate heroes cannot start an expedition; existing task is unchanged', () => {
  const role = {level:12,items:[{id:-7,num:15700}],pets:[{instanceId:1}],voyage:{nextId:2,tasks:[{id:1,beanId:101,endMs:0,petList:[]}],day:'',refreshUsed:0}};
  const result = voyage.start(role,1,[1,1]);
  assert.equal(result.error,'bad heroes');
  assert.equal(role.voyage.tasks[0].endMs,0);
  assert.deepEqual(role.voyage.tasks[0].petList,[]);
  assert.ok(voyage.start(role,1,[1]).task.endMs > Date.now());
  assert.equal(voyage.start(role,1,[1]).error,'already started');
});

test('legacy duplicate formation entries cannot count a hero twice', () => {
  const role = {pets:[{instanceId:1,petId:105,level:40,star:5,quality:1,equipList:[]}],stations:[{stationType:1,station:1,gridList:[1,1,0,0,0]}]};
  assert.equal(fight.petTeam(role).length,1);
  assert.equal(fight.petTeam({...role,stations:[]}).length,0);
  assert.equal(fight.petTeam(role)[0].base.atk,106);
});
