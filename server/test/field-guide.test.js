const test = require('node:test');
const assert = require('node:assert/strict');
const guide = require('../src/game/field-guide');
test('owned heroes unlock once, aliases share a discovery, claimed rewards persist', () => {
  let role = {pets:[{petId:105},{petId:105},{petId:80004},{petId:147}]};
  assert.deepEqual(guide.sync(role),[105,147]);
  assert.deepEqual(guide.cards(role),[{petID:105,isUnlock:true,isGetGift:false},{petID:147,isUnlock:true,isGetGift:false}]);
  assert.deepEqual(guide.claim(role,105).reward,[{id:-2,num:50}]);
  assert.ok(guide.claim(role,105).error);
  assert.ok(guide.claim(role,200).error);
  role = JSON.parse(JSON.stringify(role));
  role.pets=[];
  assert.equal(guide.cards(role)[0].isGetGift,true);
  assert.ok(guide.claim(role,105).error);
  assert.deepEqual(guide.claim(role,147).reward,[{id:-2,num:50}]);
  role.pets.push({petId:200});
  assert.deepEqual(guide.sync(role),[200]);
});
