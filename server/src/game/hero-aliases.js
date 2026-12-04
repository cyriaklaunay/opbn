// Special client rows share the ordinary hero's model and skill IDs, but
// several carry placeholder or unusually large stats. Normalize playable
// copies without changing instance IDs, equipment, level or promotion.
const HERO_ALIASES = Object.freeze({"80003":151,"80004":147,"80005":135,"80006":136,"99996":134,"99997":149,"99998":119,"99999":103});
function canonicalHeroId(id) { return HERO_ALIASES[id] || id; }
module.exports = { canonicalHeroId, HERO_ALIASES };
