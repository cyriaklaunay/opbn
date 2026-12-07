// Bots of the rankings (Classement): the arena bots of the role also hold
// a power, an adventure stage, a prison floor and an endless record, and
// lead generated guilds, so every ranking has opponents. Their values are
// fixed per bot (seeded), around the player's own progress when they were
// first made; the player can pass them.
const arena = require('./arena');
const fight = require('./fight');

const GUILD_NAMES = ['Les Mugiwara', 'Flotte de Barbe Blanche', 'Équipage du Roux', 'Pirates des Cent Bêtes', 'Big Mom Pirates',
  'Révolutionnaires', 'Marine G-5', 'Pirates du Heart', 'Baroque Works', 'Équipage de Barbe Noire'];
const GUILD_ID = 900001;

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

const powerOf = (r) => { try { return fight.petTeam(r, 1, 2).reduce((n, e) => n + fight.powerOf(e), 0); } catch (e) { return 0; } };

// Stats of each bot, made once per role and kept.
function stats(role) {
  const s = arena.state(role);
  if (!role.rankBots || role.rankBots.n !== s.bots.length || role.rankBots.v !== 2) {
    const ownStage = Math.max(20, (role.curDungeon || 1) - 1);
    const ownPrison = Math.max(10, (role.prison && role.prison.cardId) || 0);
    const ownEndless = Math.max(5, (role.endless && role.endless.maxCard) || 0);
    const list = {};
    for (const b of s.bots) {
      const r = rng(b.seed ^ 0x5bd1e995);
      const f = () => 0.5 + r() * 1.1;
      list[b.roleId] = { stage: Math.max(1, Math.round(ownStage * f())), prison: Math.max(1, Math.round(ownPrison * f())),
        endless: Math.max(1, Math.round(ownEndless * f())), power: 0.5 + r() * 1.1, level: Math.max(1, Math.min(300, Math.round((role.level || 1) * f()))) };
    }
    role.rankBots = { n: s.bots.length, v: 2, list };
  }
  return role.rankBots.list;
}

// Ranking power: a fixed share (50-160 %) of the player's current power,
// so the ranking stays contested; never below the bot team's own power.
function botPower(role, roleId, r) {
  const x = stats(role)[roleId];
  return Math.max(powerOf(r), Math.round((role.fightPower || 0) * ((x && x.power) || 1)));
}

// Rankable entries (same shape as roles) for social.ranking.
function entries(role) {
  const st = stats(role);
  return arena.state(role).bots.map((b) => {
    const found = arena.find(role, b.roleId);
    const x = st[b.roleId];
    return { roleId: b.roleId, roleName: b.name, level: x.level, headIcon: found.r.headIcon, headFrame: 101, vipLevel: 0, isBot: true,
      fightPower: botPower(role, b.roleId, found.r), curDungeon: x.stage + 1, prison: { cardId: x.prison }, arena: { integral: b.integral }, endless: { maxCard: x.endless } };
  });
}

// Generated guilds led by bots.
function guilds(role, bots = entries(role)) {
  const r = rng((role.roleId || 7) ^ 0x2545f491);
  return GUILD_NAMES.map((name, i) => {
    const chair = bots[i % bots.length];
    const members = 8 + Math.floor(r() * 22);
    return { guildId: GUILD_ID + i, guildName: name, guildLv: 1 + Math.floor(r() * 8), chairMan: chair.roleName, chairManId: chair.roleId,
      headId: chair.headIcon, frameId: 101, lv: chair.level, vipLv: 0, memNum: members, power: Math.round(chair.fightPower * members * (0.4 + r() * 0.4)), serverId: 50008 };
  });
}

// Team of any role or bot, for the player card (Pet.ReqRoleTeamInfo).
function find(role, roleId) {
  const found = arena.find(role, roleId);
  if (!found || !found.bot) return found;
  const x = stats(role)[roleId];
  if (x) found.r.level = x.level;
  return found;
}

module.exports = { entries, guilds, find, stats, botPower };
