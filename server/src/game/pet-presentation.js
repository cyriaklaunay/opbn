// Stored zero means default costume. For client PetInfo, try the explicit
// base prefab ID instead; combat already resolves zero to this same ID.
// Keep the persistent role untouched and allow disabling the trial.
function presentPet(pet, tables) {
  if (!pet || pet.skinId || !tables.pet[String(pet.petId)]?.t_prefab) return pet;
  return {...pet,skinId:tables.pet[String(pet.petId)].t_prefab};
}
module.exports = { presentPet };
