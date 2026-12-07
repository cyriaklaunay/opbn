// Reliques ("Équipement Divin", t_imprintBean 411001-411096): four slots
// per hero (t_type 1-4), a main stat, extra lines and set bonuses.
// GodEquipInfo.propertyList holds "extraId+index": index 0-5 selects
// t_imprint_extraBean.t_extra_value1-6 (as the client reads it).
const R = require('../gamedata/relic-rules.json');

const MAX_LEVEL = 15;
const EXTRA_STEP = 3; // levels 3, 6, 9, 12, 15 add or improve an extra line
const isRelic = (id) => Boolean(R.relic[String(id)]);

function pick(list, rnd = Math.random) {
  const pool = String(list || '').split(';').filter(Boolean).map((p) => p.split('+').map(Number));
  const total = pool.reduce((n, [, w]) => n + (w || 1), 0);
  let x = rnd() * total;
  for (const [id, w] of pool) { x -= (w || 1); if (x < 0) return id; }
  return pool.length ? pool[pool.length - 1][0] : 0;
}

function state(role) {
  if (!Array.isArray(role.godEquips)) role.godEquips = [];
  for (const pet of role.pets || []) {
    if (!Array.isArray(pet.godEquipList) || pet.godEquipList.length !== 4) {
      const old = Array.isArray(pet.godEquipList) ? pet.godEquipList : [];
      pet.godEquipList = [0, 0, 0, 0];
      for (const id of old) {
        const g = role.godEquips.find((x) => x.instanceId === id);
        const def = g && R.relic[String(g.itemId)];
        if (def) pet.godEquipList[def.t_type - 1] = id;
      }
    }
  }
  return role.godEquips;
}

// New extra line ids, distinct from the ones the relic already has.
function newExtra(def, taken, rnd) {
  const suit = R.relicSuit[String(def.t_suit)];
  for (let i = 0; i < 20; i++) {
    const id = pick(suit && suit.t_extra_id, rnd);
    if (id && !taken.includes(id)) return id;
  }
  return 0;
}

function rollExtras(def, count, rnd) {
  const ids = [];
  for (let i = 0; i < count; i++) {
    const id = newExtra(def, ids, rnd);
    if (id) ids.push(id);
  }
  return ids.map((id) => `${id}+0`);
}

function create(role, itemId, num = 1, rnd = Math.random) {
  state(role);
  const def = R.relic[String(itemId)];
  if (!def) return [];
  let next = Math.max(role.nextGodEquipId || 1, ...role.godEquips.map((g) => g.instanceId + 1));
  const out = [];
  for (let i = 0; i < num; i++) {
    const g = { instanceId: next++, itemId: Number(itemId), strengthenLv: 0, lockState: false, equipedPetId: 0,
      propertyList: rollExtras(def, def.t_extra_initial, rnd) };
    role.godEquips.push(g);
    out.push(g);
  }
  role.nextGodEquipId = next;
  return out;
}

// Main stat: t_main_value, then t_imprint_levelBean[level].t_main_starN
// (the entry with the same attribute).
function mainStat(g) {
  const def = R.relic[String(g.itemId)];
  if (!def) return '';
  const lv = g.strengthenLv > 0 && R.relicLv[String(g.strengthenLv)];
  if (!lv) return def.t_main_value;
  const attr = def.t_main_value.split('+')[0];
  return (lv[`t_main_star${def.t_star}`] || '').split(';').find((p) => p.split('+')[0] === attr) || def.t_main_value;
}

function extraStats(g) {
  return (g.propertyList || []).map((p) => {
    const [id, idx] = p.split('+').map(Number);
    const ex = R.relicExtra[String(id)];
    return ex ? ex[`t_extra_value${Math.min(5, Math.max(0, idx || 0)) + 1}`] : '';
  }).filter(Boolean);
}

// All attribute strings of a hero's worn relics, with set bonuses
// (2-3 pieces: t_suit_value1, 4 pieces: t_suit_value2).
function attributes(role, pet) {
  if (!role || !pet) return [];
  const worn = (pet.godEquipList || []).map((id) => id && (role.godEquips || []).find((g) => g.instanceId === id)).filter(Boolean);
  const out = [];
  const suits = {};
  for (const g of worn) {
    out.push(mainStat(g), ...extraStats(g));
    const def = R.relic[String(g.itemId)];
    if (def) suits[def.t_suit] = (suits[def.t_suit] || 0) + 1;
  }
  for (const [id, n] of Object.entries(suits)) {
    const s = R.relicSuit[id];
    if (s && n >= 2) out.push(n >= 4 ? s.t_suit_value2 : s.t_suit_value1);
  }
  return out.filter(Boolean);
}

function wear(role, petId, relicId, on) {
  state(role);
  const pet = role.pets.find((p) => p.instanceId === petId);
  const g = role.godEquips.find((x) => x.instanceId === relicId);
  if (!pet || !g) return { error: 'unknown relic' };
  const def = R.relic[String(g.itemId)];
  const slot = def.t_type - 1;
  const changed = [];
  if (!on) {
    if (g.equipedPetId !== pet.instanceId) return { error: 'relic not worn' };
    pet.godEquipList[slot] = 0;
    g.equipedPetId = 0;
    return { pets: [pet], relics: [g] };
  }
  if (g.equipedPetId && g.equipedPetId !== pet.instanceId) {
    const prev = role.pets.find((p) => p.instanceId === g.equipedPetId);
    if (prev) { prev.godEquipList[slot] = 0; changed.push(prev); }
  }
  const old = role.godEquips.find((x) => x.instanceId === pet.godEquipList[slot]);
  const relics = [g];
  if (old && old !== g) { old.equipedPetId = 0; relics.push(old); }
  pet.godEquipList[slot] = g.instanceId;
  g.equipedPetId = pet.instanceId;
  return { pets: [pet, ...changed], relics };
}

function undressAll(role, petId, ids) {
  state(role);
  const pet = role.pets.find((p) => p.instanceId === petId);
  if (!pet) return { error: 'unknown hero' };
  const relics = [];
  pet.godEquipList = pet.godEquipList.map((id) => {
    if (!id || (ids && ids.length && !ids.includes(id))) return id;
    const g = role.godEquips.find((x) => x.instanceId === id);
    if (g) { g.equipedPetId = 0; relics.push(g); }
    return 0;
  });
  return { pets: [pet], relics };
}

const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });

// Strengthen one level: t_imprint_levelBean[level+1].t_consume_starN.
// Every third level adds an extra line (up to t_extra_limit) or improves one.
function strengthenPlan(role, id) {
  const g = state(role).find((x) => x.instanceId === id);
  if (!g) return { error: 'unknown relic' };
  const def = R.relic[String(g.itemId)];
  const next = (g.strengthenLv || 0) + 1;
  const lv = R.relicLv[String(next)];
  if (!lv || next > MAX_LEVEL) return { error: 'max relic level' };
  return { relic: g, def, next, cost: parse(lv[`t_consume_star${def.t_star}`]) };
}

function strengthen(plan, rnd = Math.random) {
  const { relic: g, def, next } = plan;
  g.strengthenLv = next;
  if (next % EXTRA_STEP === 0) {
    const ids = g.propertyList.map((p) => Number(p.split('+')[0]));
    if (ids.length < def.t_extra_limit) {
      const id = newExtra(def, ids, rnd);
      if (id) g.propertyList.push(`${id}+0`);
    } else {
      const up = g.propertyList.map((p, i) => [p, i]).filter(([p]) => Number(p.split('+')[1]) < 5);
      if (up.length) {
        const [p, i] = up[Math.floor(rnd() * up.length)];
        const [eid, idx] = p.split('+').map(Number);
        g.propertyList[i] = `${eid}+${idx + 1}`;
      }
    }
  }
  return g;
}

// Recast: new extra ids, same number of lines and the same improvements.
function recastPreview(role, id, rnd = Math.random) {
  const g = state(role).find((x) => x.instanceId === id);
  if (!g) return { error: 'unknown relic' };
  const def = R.relic[String(g.itemId)];
  const ids = [];
  const propertyList = g.propertyList.map((p) => {
    const idx = Number(p.split('+')[1]) || 0;
    const nid = newExtra(def, ids, rnd);
    ids.push(nid);
    return `${nid}+${idx}`;
  });
  return { relic: g, cost: parse(def.t_reset_consume), preview: { ...g, propertyList } };
}

// Decompose: t_imprint_levelBean[level].t_return_starN, or relic dust by
// star for level 0 (3-star relics also give a Pierre de Relique, -31).
function decomposeReturn(g) {
  const def = R.relic[String(g.itemId)];
  if (!def) return [];
  const lv = g.strengthenLv > 0 && R.relicLv[String(g.strengthenLv)];
  if (lv) return parse(lv[`t_return_star${def.t_star}`]);
  return [{ id: 101042, num: [0, 5, 10, 20][def.t_star] || 5 }, ...(def.t_star >= 3 ? [{ id: -31, num: 1 }] : [])];
}

module.exports = { R, isRelic, state, create, attributes, wear, undressAll, strengthenPlan, strengthen, recastPreview, decomposeReturn, mainStat, pick };
