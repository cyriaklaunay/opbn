// Field guide discoveries survive the loss or consumption of a hero.
// Only IDs actually owned/discovered are sent: the client supplies the
// locked entries from its own catalogue (which varies by APK version).
const { canonicalHeroId } = require('./hero-aliases');
const REWARD = 50;
function sync(role) {
  const g = role.fieldGuide || (role.fieldGuide = { unlocked: [], claimed: [] });
  const seen = new Set(g.unlocked);
  const added = [];
  for (const pet of role.pets || []) {
    const id = canonicalHeroId(pet.petId);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    g.unlocked.push(id);
    added.push(id);
  }
  return added;
}
function cards(role) {
  sync(role);
  const claimed = new Set(role.fieldGuide.claimed);
  return role.fieldGuide.unlocked.map(petID => ({
    petID, isUnlock: true, isGetGift: claimed.has(petID),
  }));
}
function claim(role, petID) {
  sync(role);
  const g = role.fieldGuide;
  if (!Number.isSafeInteger(petID) || !g.unlocked.includes(petID)) return { error: 'hero not discovered' };
  if (g.claimed.includes(petID)) return { error: 'gallery reward already claimed' };
  g.claimed.push(petID);
  return { reward: [{id: -2, num: REWARD}] };
}
module.exports = { sync, cards, claim, REWARD };
