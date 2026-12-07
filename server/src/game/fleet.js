// Flotte (Warship, func 61): the 5 highest-level heroes are the fleet
// captains; heroes placed in cabins ("tranchées") take the level of the
// weakest captain. Once every captain is level 280 (t_opening_lv), the
// fleet level (bought with t_fleet_LvBean costs) adds to the captains and
// to the cabins. Fleet level cap: +3 per distinct 11-star hero, max 60.
// Leaving a cabin locks it for 24 hours (skip: 200 diamonds). Cabins 3+
// cost Tickets de flotte (101046), or diamonds when tickets are missing.
// Client logic: Logic.Fleet.FleetData (GetGongMingLevel, GetFleetIsOpen).
const F = require('../gamedata/fleet-rules.json');
const { canonicalHeroId } = require('./hero-aliases');

const G = F.global['1'];
const LEADERS = 5;
const MAX_STAR = 11;
const DAY_MS = G.t_time * 1000;
const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });

function state(role) {
  if (!role.fleet) role.fleet = { warshipLv: 0, tips: 0, trenches: Array.from({ length: G.t_efault_on }, () => ({ petInsId: 0, cdMs: 0 })) };
  const s = role.fleet;
  // A hero consumed (promotion material) leaves its cabin without cooldown.
  const ids = new Set((role.pets || []).map((p) => p.instanceId));
  for (const t of s.trenches) if (t.petInsId && !ids.has(t.petInsId)) t.petInsId = 0;
  return s;
}

const inTrench = (role, insId) => state(role).trenches.some((t) => t.petInsId && t.petInsId === insId);

function leaders(role) {
  return (role.pets || []).filter((p) => !inTrench(role, p.instanceId))
    .sort((a, b) => b.level - a.level || b.star - a.star || a.instanceId - b.instanceId)
    .slice(0, LEADERS);
}

const isOpen = (role) => { const l = leaders(role); return l.length === LEADERS && l.every((p) => p.level >= G.t_opening_lv); };

function levelCap(role) {
  const kinds = new Set((role.pets || []).filter((p) => p.star >= MAX_STAR).map((p) => canonicalHeroId(p.petId)));
  return Math.min(G.t_lv_limit, kinds.size * 3);
}

// Level used in fights and shown by the client for a hero.
function level(role, pet, T) {
  if (!role || !role.fleet || !pet) return pet && pet.level;
  const l = leaders(role);
  if (l.length !== LEADERS) return pet.level;
  const bonus = isOpen(role) ? state(role).warshipLv : 0;
  if (l.includes(pet)) return pet.level + bonus;
  if (!inTrench(role, pet.instanceId)) return pet.level;
  const target = Math.min(...l.map((p) => p.level)) + bonus;
  const cfg = T && T.pet[String(pet.petId)];
  const limStar = (cfg && cfg.t_lim_star) || MAX_STAR;
  if (limStar > 10) return target;
  const cap = (T && T.starGrow[String(limStar)]) || target;
  return Math.min(target, cap);
}

function clientData(role, now = Date.now(), toTicks = (x) => x) {
  const s = state(role);
  return {
    leaderList: leaders(role).map((p) => p.instanceId),
    trenchList: s.trenches.map((t) => ({ type: t.petInsId ? 1 : 0, cdTick: t.cdMs > now ? toTicks(t.cdMs) : 0, petInsId: t.petInsId || 0 })),
    warshipInfo: { levelCap: levelCap(role), warshipLv: s.warshipLv },
    tips: s.tips || 0,
  };
}

// Next cabin: cost in tickets, or diamonds when tickets are missing.
function unlockPlan(role, count) {
  const s = state(role);
  const id = s.trenches.length + 1;
  const row = F.trench[String(id)];
  if (!row || id > G.t_roove_limit) return { error: 'all cabins unlocked' };
  const tickets = parse(row.t_unlock1);
  const diamonds = parse(row.t_unlock2);
  const cost = tickets.every((c) => count(c.id) >= c.num) ? tickets : diamonds;
  return { cost, apply: () => s.trenches.push({ petInsId: 0, cdMs: 0 }) };
}

function up(role, idx, petInsId, now = Date.now()) {
  const s = state(role);
  const t = s.trenches[idx];
  if (!t) return { error: 'unknown cabin' };
  if (t.petInsId) return { error: 'cabin occupied' };
  if (t.cdMs > now) return { error: 'cabin cooling down' };
  const pet = (role.pets || []).find((p) => p.instanceId === petInsId);
  if (!pet) return { error: 'unknown hero' };
  if (inTrench(role, petInsId)) return { error: 'hero already in cabin' };
  const busy = new Set([...leaders(role), ...s.trenches.filter((x) => x.petInsId).map((x) => role.pets.find((p) => p.instanceId === x.petInsId))]
    .filter(Boolean).map((p) => canonicalHeroId(p.petId)));
  if (busy.has(canonicalHeroId(pet.petId))) return { error: 'same hero in fleet' };
  t.petInsId = petInsId;
  return { pet };
}

function down(role, idx, now = Date.now()) {
  const s = state(role);
  const t = s.trenches[idx];
  if (!t || !t.petInsId) return { error: 'cabin empty' };
  const petInsId = t.petInsId;
  t.petInsId = 0;
  t.cdMs = now + DAY_MS;
  return { petInsId };
}

function cdPlan(role, idx, now = Date.now()) {
  const t = state(role).trenches[idx];
  if (!t || t.cdMs <= now) return { error: 'no cooldown' };
  return { cost: parse(G.t_cooling_out), apply: () => { t.cdMs = 0; } };
}

function lvUpPlan(role) {
  const s = state(role);
  if (!isOpen(role)) return { error: 'fleet locked' };
  if (s.warshipLv >= levelCap(role)) return { error: 'fleet level cap' };
  const row = F.lv[String(s.warshipLv + 1)];
  if (!row) return { error: 'fleet level cap' };
  return { cost: parse(row.t_consume), apply: () => { s.warshipLv++; } };
}

module.exports = { state, leaders, isOpen, levelCap, level, inTrench, clientData, unlockPlan, up, down, cdPlan, lvUpPlan, G };
