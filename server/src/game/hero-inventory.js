// Account-local, monotonically increasing IDs: a consumed hero's ID
// must never be assigned to a different hero later.
function nextHeroInstance(role) {
  const max = (role.pets || []).reduce((n,p) => Math.max(n,p.instanceId),0);
  const id = Math.max(max + 1, Number.isSafeInteger(role.nextPetInstanceId) ? role.nextPetInstanceId : 1);
  role.nextPetInstanceId = id + 1;
  return id;
}
function returnedGear(pets) {
  const counts = new Map();
  for (const pet of pets) for (const id of pet.equipList || []) {
    if (Number.isSafeInteger(id) && id > 0) counts.set(id,(counts.get(id)||0)+1);
  }
  return [...counts].map(([id,num])=>({id,num}));
}
module.exports = { nextHeroInstance, returnedGear };
