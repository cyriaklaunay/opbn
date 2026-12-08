// Simple turn-based fight simulator producing a ReplayInfo the client can play.
// Stats come from the client tables (t_attBean); the damage formula is ours,
// the original server's formula is unknown.
const T = require('../gamedata/tables.json');
const RULES = require('../gamedata/combat-rules.json');
const relics = require('./relics');
const guild = require('./guild');
const campSkill = require('./camp-skill');
const runeState = require('./runes');
const awakening = require('./awakening');
const talentRules = require('../gamedata/dock-rune-rules.json').talents;
const { XWriter } = require('../protocol/xbuffer');
const { SKIN_BONUS, skinsOfPet } = require('./skins');

const MAX_TURN = 15;
// Replay HP/damage values are raw LNumber (fixed point, 14 fraction bits):
// the client converts them with LNumber.Create_Row.
const FP = 16384;
const HURT = 1;
const NORMAL_ATTACK = 31031; // generic t_type 0 attack, no name tip (t_show 0)
const HURT_CRIT = 3;
const HURT_MISS = 2;

// The alternate URs were configured with awakened base-hero skills.
// Until the separate awakening system is implemented, use unawakened skills.
// The five original UR templates keep their own skill IDs.
const UR_BASE = {205:148,206:192,207:134,208:150,209:147,210:145,211:118,212:121,213:138};
function heroSkillString(id, cfg) {
  return T.pet[String(UR_BASE[id])]?.t_skill || cfg.t_skill;
}
function directEffects(id) {
  return (RULES.skills[id]?.effects || []).map(k => RULES.effects[k])
    .filter(x => x && x[0] === 1 && x[1] === 0 && x[5] === '100' && !x[6] && x[4] > 0);
}
// Client damage formula (Logic.BattleLogic.Skill.hurtTarget). Properties
// are in 1/10000 (client PropertyType):
//   def ratio = min(0.9, DEF * (1 - pen[7]) / (20 * target level + 180))
//   dmg = max(1, ATK * (1 - ratio)) * coefficient
//   crit (chance [20] - target [21]): * DEG CRIT [5]
//   * (1 + [51-54] by target faction) * (1 + [41-43] by target role)
//   * (1 + min([16] * lost HP%, [17]) + [18])          attacker HP lost
//   * (1 - min([55] * target lost HP%, [56] < 9999))    target HP lost
//   * (1 + [28] - min(target [29], 10000))
//   * (1 + [11] - target [10]) * random(-[31], +[30])
//   * (1 + [33] - target [32]) * (1 + [35] - target [34])
const P = (e, id) => ((e.p && e.p[id]) || 0) + (id > 4 ? buffSum(e, id, false) : 0);
const R = (v) => v / 10000;
function rollCrit(attacker, target) {
  const chance = P(attacker, 20) - P(target, 21);
  return chance > 0 && Math.floor(Math.random() * 10000) + 1 <= chance;
}
function rollHit(attacker, target) {
  const chance = P(attacker, 24) - P(target, 25);
  return chance >= 10000 || (chance > 0 && Math.floor(Math.random() * 10000) + 1 <= chance);
}
function calculateDamage(attacker, target, coefficient, critical = false) {
  const def = defOf(target) * (1 - R(P(attacker, 7)));
  const ratio = Math.min(0.9, def / (20 * (target.level || 1) + 180));
  let dmg = Math.max(1, atkOf(attacker) * (1 - ratio)) * coefficient;
  if (critical) dmg *= R(P(attacker, 5) || 15000);
  const race = target.race >= 2 && target.race <= 4 ? 50 + target.race : 51;
  const prof = target.profession === 2 ? 42 : target.profession === 3 ? 43 : 41;
  dmg *= (1 + R(P(attacker, race))) * (1 + R(P(attacker, prof)));
  const lost = (e) => (e.maxHp > 0 ? (e.maxHp - e.hp) / e.maxHp : 0);
  dmg *= 1 + R(Math.min(P(attacker, 16) * lost(attacker), P(attacker, 17)) + P(attacker, 18));
  const capLow = P(target, 56) >= 10000 ? 9999 : P(target, 56);
  dmg *= 1 - R(Math.min(P(target, 55) * lost(target), capLow));
  dmg *= 1 + R(P(attacker, 28) - Math.min(P(target, 29), 10000));
  dmg *= 1 + R(P(attacker, 11) - P(target, 10));
  const up = P(attacker, 30), down = P(attacker, 31);
  if (up + down >= 1) dmg *= 1 + R(Math.floor(Math.random() * (up + down)) - down);
  dmg *= (1 + R(P(attacker, 33) - P(target, 32))) * (1 + R(P(attacker, 35) - P(target, 34)));
  return Math.max(1, Math.floor(dmg));
}

// Keep full damage for replay display and actual HP loss for simulation.
// Overkill is not extra HP removed and does not increase lifesteal.
function resolveHit(attacker, target, coefficient, critical = false) {
  const calculated = calculateDamage(attacker, target, coefficient, critical);
  const applied = Math.min(calculated, Math.max(0,target.hp));
  return {calculated, applied};
}

function slots(formationId) {
  const f = T.formation[String(formationId)] || T.formation['1'];
  const out = [];
  f.t_formation.split('+').forEach((v, i) => { if (Number(v) >= 1) out.push(i); });
  return out;
}

// Skills of a hero ("x101+x102+x103;x201..;x301..;x401..", one group per
// skill, ids by level) or a monster ("a+b+c+d", one id per skill). Each
// skill is classified by t_skillBean.t_type: 1 active, 2 ultimate, -1
// passive. Active skills keep their t_first_turn / t_cold_turn timing.
function skillsOf(skillStr, star = 5, quality = null, petId = null, awake = null) {
  const groups = String(skillStr || '').split(';').map((g) => g.split('+').filter(Boolean).map(Number));
  const levels = RULES.skillLevels[star] || [1,1,1,1];
  const unlocked = quality == null ? groups.length : (RULES.skillSlots[quality] || 1);
  const ids = groups.length > 1
    ? groups.slice(0, unlocked).map((g,i)=>awakening.selectedSkill(petId,awake,i) || g[Math.min(g.length-1, (levels[i] || 1)-1)]).filter(Boolean)
    : groups[0];
  const out = { active: [], passive: [] };
  for (const id of ids) {
    const rule = RULES.skills[id];
    const info = (T.skill || {})[String(id)];
    if (!rule && !info) continue;
    const [type, first, cold] = rule ? [rule.type,rule.first,rule.cold] : info;
    if (type === -1) out.passive.push(id);
    else out.active.push({ id, type, first: Math.max(1, first || 1), cold: Math.max(1, cold || 1), last: -99 });
  }
  return out;
}

// Permanent self buffs of the passives (t_buffBean effect type 1, 999
// turns): [property, ratio?, value]; ratios are per 10000, speed is flat.
function passiveMods(skills) {
  const m = { hp: 0, atk: 0, def: 0, speed: 0, crit: 0, critDmg: 0, dmg: 0, reduce: 0 };
  for (const id of skills.passive) {
    for (const [prop, mode, amount] of (T.skillStat || {})[String(id)] || []) {
      if (mode !== 1 && mode !== -1) continue;
      const v = amount * mode;
      const r = v / 10000;
      if (prop === 0 || prop === 1) m.hp += r;
      else if (prop === 2) m.atk += r;
      else if (prop === 3) m.def += r;
      else if (prop === 4) m.speed += v;
      else if (prop === 20) m.crit += r;
      else if (prop === 5) m.critDmg += r;
      else if (prop === 28) m.dmg += r;
      else if (prop === 29) m.reduce += r;
    }
  }
  return m;
}

// Action of the turn: the ultimate when ready, else the active skill when
// ready, else the normal attack (NORMAL_ATTACK, generic t_type 0). The client plays
// the animation matching the skill's t_type.
function pickSkill(e, turn) {
  const ready = (s) => turn >= s.first && turn - s.last >= s.cold;
  const ult = e.skills.active.find((s) => s.type === 2 && ready(s));
  const act = ult || e.skills.active.find((s) => s.type === 1 && ready(s));
  if (!act) return { id: NORMAL_ATTACK, kind: 'normal' };
  act.last = turn;
  return { id: act.id, kind: act.type === 2 ? 'ult' : 'skill' };
}

// Targets of a skill from its range (t_skillBean.t_condition_effects
// "cond+range+...", t_rangeBean [camp, kind, count, condition]). Kinds: 1
// front unit, 2 column in front, 9 most crowded column, 8 random (count 5 =
// whole team; condition 1 = lowest HP first), 4/6 back units, 3/5 several
// units. Ally-side skills (buffs) and unknown ranges hit the front enemy,
// so every action shows a hit.
// Client Logic.BattleLogic.RangeMgr.GetTargets. Grid 0-8: line = grid / 3
// (0 front, 2 back), row = grid % 3. Kinds: 1 RowSingle (front-most unit,
// same row as the attacker or the nearest one), 2 RowAll (every unit of the
// attacker's row, else the nearest row), 3 FrontLine, 4 BackLine, 5 front
// and middle lines, 6 middle and back lines, 7 self, 8 alive, 9 most
// crowded row, 10 most crowded line, 96 all, 98/99/100 targets of the
// skill. More units than t_count: condition 1 sorts by HP, else random.
const lineOf = (e) => Math.floor(e.grid / 3);
const rowOf = (e) => e.grid % 3;
function nearestRow(list, row) {
  for (let d = 0; d <= 2; d++) for (const r of [row - d, row + d]) {
    const got = list.filter((f) => rowOf(f) === r);
    if (got.length) return got;
  }
  return [];
}
function pickTargetsByRange(rangeId, foes, self = null, allies = [], skillTargets = []) {
  const range = (T.range || {})[String(rangeId)];
  if (!range) return [];
  const [camp, kind, count, cond] = range;
  const pool = camp === 1 ? allies : foes;
  const row = self ? rowOf(self) : 1;
  let list;
  switch (kind) {
    case 1: {
      list = [];
      for (let l = 0; l <= 2 && !list.length; l++) {
        const line = pool.filter((f) => lineOf(f) === l);
        if (line.length) list = [line.slice().sort((a, b) => Math.abs(rowOf(a) - row) - Math.abs(rowOf(b) - row))[0]];
      }
      break;
    }
    case 2: list = nearestRow(pool, row); break;
    case 3: case 4: {
      const order = kind === 3 ? [0, 1, 2] : [2, 1, 0];
      list = [];
      for (const l of order) { list = pool.filter((f) => lineOf(f) === l); if (list.length) break; }
      break;
    }
    case 5: case 6: {
      const lines = kind === 5 ? [0, 1] : [1, 2];
      list = pool.filter((f) => lines.includes(lineOf(f)));
      if (!list.length) list = pool.slice();
      break;
    }
    case 7: list = self ? [self] : []; break;
    case 9: case 10: {
      const key = kind === 9 ? rowOf : lineOf;
      const groups = {};
      for (const f of pool) (groups[key(f)] = groups[key(f)] || []).push(f);
      list = Object.values(groups).sort((a, b) => b.length - a.length)[0] || [];
      break;
    }
    case 98: case 99: case 100: {
      const ids = new Set(skillTargets.map((t) => t.entityId));
      list = pool.filter((f) => ids.has(f.entityId));
      if (kind === 100) list = list.slice(0, 1);
      if (!list.length && kind !== 98) list = skillTargets.filter((t) => t.hp > 0);
      break;
    }
    default: list = pool.slice();
  }
  const n = Math.max(1, count || 1);
  if (list.length > n) {
    if (cond === 1) list = list.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, n);
    else list = list.slice().sort(() => Math.random() - 0.5).slice(0, n);
  }
  return list;
}

// Timed buffs (t_buffBean t_type 1: property t_int1 changed by t_str1 for
// t_turn actions of the holder; t_overlay 1 stacks up to t_add_max).
// Rules array: [type, effectType, debuff, disperse, turn, int1, int2,
// str1, str2, str3, overlay, addMax, ...]. Property 1-4 ("x+prop+kind+v",
// kind 2 = per 10000 of the base value) change HP/ATK/DEF/VIT.
function buffDef(id) {
  const b = RULES.buffs[String(id)];
  if (!b || b[0] !== 1 || b[1] === 12 || (b[6] !== 1 && b[6] !== -1)) return null;
  const sign = b[6] === -1 ? -1 : 1;
  const parts = String(b[7]).split('+').map(Number);
  if (parts.length === 1 && Number.isFinite(parts[0])) return { prop: b[5], pct: false, v: sign * parts[0], turns: b[4], stack: b[10] === 1, max: b[11] || 1 };
  if (parts.length === 4 && parts.every(Number.isFinite)) return { prop: parts[1] || b[5], pct: parts[2] === 2, v: sign * parts[3], turns: b[4], stack: b[10] === 1, max: b[11] || 1 };
  return null;
}
function addBuff(target, id) {
  const d = buffDef(id);
  if (!d || target.hp <= 0) return false;
  target.buffs = target.buffs || [];
  const same = target.buffs.filter((x) => x.id === id);
  if (same.length && (!d.stack || same.length >= d.max)) { same[0].left = d.turns; return true; }
  target.buffs.push({ id, ...d, left: d.turns });
  return true;
}
function buffSum(e, prop, pct) {
  let n = 0;
  for (const b of e.buffs || []) if (b.prop === prop && b.pct === pct) n += b.v;
  return n;
}
const atkOf = (e) => Math.max(1, e.atk * (1 + buffSum(e, 2, true) / 10000) + buffSum(e, 2, false));
const defOf = (e) => Math.max(0, e.def * (1 + buffSum(e, 3, true) / 10000) + buffSum(e, 3, false));

// Same layout as EntityMgr.GetEntityID: the client reads the camp
// (1 friend, 2 enemy) and the template id back from the entity id.
function entityIdOf(grid, camp, type, templateId) {
  return (grid + 1) * 1e12 + camp * 1e11 + type * 1e10 + templateId;
}

// LifeAction (polymorphic BaseAction, list tag 7): BaseAction block
// {entityId} followed by the LifeAction block {type, attackerId, opt hp}.
// type 3 = death.
function lifeAction(entityId, type, attackerId) {
  const w = new XWriter();
  w.byte(7);
  w.nested(1, (o) => o.long(entityId));
  w.nested(3, (o) => { o.short(type); o.long(attackerId); o.byte(0); });
  return w.toBuffer();
}

// PropertyAction (list tag 6): adds `delta` (raw LNumber) to a property of
// the entity. The view resets its displayed HP to the real HP at the end of
// every skill, so each hit must also lower the real HP (PropertyType.HP = 1).
const PROP_HP = 1;
function propertyAction(entityId, propertyId, delta) {
  const w = new XWriter();
  w.byte(6);
  w.nested(1, (o) => o.long(entityId));
  w.nested(2, (o) => { o.short(propertyId); o.long(delta); });
  return w.toBuffer();
}

// Level growth (t_lv_growBean.t_attr_up_<rarity>[level]): "1+2+v" HP and
// "2+2+v" ATK scale the base by (1 + v/10000), "3+2+v" DEF by (1 + v/10000)
// plus a flat "3+3+v", "4+1+v" adds speed. Reproduces the client's hero
// stats within a few percent.
function rarityOf(petCfg) {
  if (petCfg.t_ur) return 'ur';
  return { 1: 'c', 2: 'a', 3: 'r', 4: 'sr' }[petCfg.t_ini_star] || 'ssr';
}

function growth(level, rarity) {
  const row = (T.lvAttr && T.lvAttr[String(level)]) || {};
  const out = {};
  for (const part of String(row[rarity] || '').split(';')) {
    if (!part) continue;
    const [attr, kind, v] = part.split('+').map(Number);
    out[`${attr}+${kind}`] = v;
  }
  return out;
}

// t_star_growBean[star]: t_attr_lv_up "attr+11+v" multiplies hp/atk by
// (1 + v/10000), t_attr adds flat speed. Checked against the hero screen
// (Magellan lv 30, 6 stars: PV 1014, ATQ 106, DEF 156, VIT 274).
function starBonus(star) {
  const row = (T.starAttr && T.starAttr[String(star)]) || {};
  const out = { hp: 0, atk: 0, def: 0, speed: 0, hpPct: 0, atkPct: 0, defPct: 0, speedPct: 0 };
  return addAttrs(out, `${row.flat || ''};${row.pct || ''}`);
}

function heroStats(a, level, star, rarity) {
  const g = growth(level, rarity);
  const sb = starBonus(star);
  return {
    hp: a.t_hp * (1 + (g['1+2'] || 0) / 10000) * (1 + sb.hpPct) + sb.hp,
    atk: a.t_atk * (1 + (g['2+2'] || 0) / 10000) * (1 + sb.atkPct) + sb.atk,
    def: a.t_def * (1 + (g['3+2'] || 0) / 10000) * (1 + sb.defPct) + (g['3+3'] || 0) + sb.def,
    speed: a.t_speed + (g['4+1'] || 0) + sb.speed,
  };
}

// Flat and ratio bonuses from "attr+kind+value" lists (kind 3 flat,
// kind 1 flat speed, kind 10/12 per 10000). attr 1 hp, 2 atk, 3 def, 4 speed.
const ATTR = { 1: 'hp', 2: 'atk', 3: 'def', 4: 'speed' };
function addAttrs(out, list) {
  for (const part of String(list || '').split(';')) {
    if (!part) continue;
    const [attr, kind, v] = part.split('+').map(Number);
    const k = ATTR[attr];
    // Other properties (client PropertyType) are rates in 1/10000: 5 DEG
    // CRIT, 6 vol de vie, 7 pénétration, 10/11 réduction/bonus, 20 Taux
    // CRIT, 21 anti-CRIT, 22/23 effet, 24/25 toucher/esquive, 26/27 soins,
    // 28/29 DEG bonus/réduction, 41-43 et 51-54 contre un rôle/une faction...
    if (!k) { if (out.rates) out.rates[attr] = (out.rates[attr] || 0) + v; continue; }
    if (kind === 10 || kind === 11 || kind === 12) out[`${k}Pct`] += v / 10000;
    else out[k] += v;
  }
  return out;
}

// Advancement (t_pro_growBean[quality].t_attr_up) and worn equipment
// (t_equipBean.t_arrt).
// Bonuses shared by every hero of the role (client PetState.RefreshProperty):
// ship of the main team (station 1 artifact): t_ship_lvlBean[level],
// t_ship_rankBean[quality], t_flag_lvlBean[flag] when flag >= 1, plus the
// flag of every other ship with level >= 1; head frame (t_frameBean.t_att);
// guild activity level (t_activity_levelBean.t_pro_add).
const DOCK = require('../gamedata/dock-rune-rules.json');
function roleAttributes(role) {
  if (!role) return [];
  const out = [];
  const st = (role.stations || []).find((s) => s.stationType === 1);
  const art = (st && st.artifact) || 0;
  const ships = (role.dock && role.dock.ships) || [];
  if (art >= 1) {
    const ship = ships.find((s) => s.warshipId === art);
    if (ship) {
      if (ship.quality >= 1) out.push(DOCK.ranks[ship.quality]?.attrs);
      if (ship.level >= 1) out.push(DOCK.levels[ship.level]?.attrs);
      if (ship.flag >= 1) out.push(DOCK.flags[ship.flag]?.attrs);
    }
    for (const s of ships) if (s.level >= 1 && s.warshipId !== art) out.push(DOCK.flags[s.flag || 0]?.attrs);
  }
  if (role.headFrame >= 1) out.push(DOCK.frames[role.headFrame]);
  if (guild.of(role)) out.push(DOCK.activityLevels[guild.activeInfo(role).activeLevel]);
  return out.filter(Boolean);
}

function gearOf(pet, role = null) {
  const out = { hp: 0, atk: 0, def: 0, speed: 0, hpPct: 0, atkPct: 0, defPct: 0, speedPct: 0, rates: {} };
  if (!pet) return out;
  const q = T.proGrow && T.proGrow[String(pet.quality || 0)];
  if (q) addAttrs(out, q.attr);
  for (const id of pet.equipList || []) {
    const e = id && T.equip[String(id)];
    if (e) addAttrs(out, e.attr);
  }
  for(const attrs of runeState.attributes(role,pet)) addAttrs(out,attrs);
  for(const attrs of relics.attributes(role,pet)) addAttrs(out,attrs);
  for(const attrs of guild.attributes(role,pet)) addAttrs(out,attrs);
  for(const attrs of roleAttributes(role)) addAttrs(out,attrs);
  // Faction soul (CampSkillData.GetProperty) of the hero's faction.
  if(role&&T.pet[String(pet.petId)])for(const attrs of campSkill.attributes(role,T.pet[String(pet.petId)].t_camp))addAttrs(out,attrs);
  // Awakening level (t_awaken_lvBean[level].t_add, flat; level 0 included).
  const awake=(role?.awakeEquips||[]).find(x=>x.petInsId===pet.instanceId&&x.enable);
  if(awake&&T.awakeLv)addAttrs(out,(T.awakeLv[String(awake.level||0)]||[''])[0]);
  // Suit rows are threshold + attribute + modifier kind + value.
  const worn = new Set((pet.equipList || []).filter(Boolean));
  for (const suit of RULES.suits) {
    const count = suit.items.filter(id=>worn.has(id)).length;
    for (const entry of suit.bonuses.split(';')) {
      const [need,attr,kind,value] = entry.split('+').map(Number);
      if (count >= need && Number.isFinite(value)) addAttrs(out, [attr,kind,value].join('+'));
    }
  }
  return out;
}

// t_attBean columns of the rate properties (client PropertyUtils.BuildAttProperty).
const ATT_RATES = { t_crit_rate: 20, t_crit_ratio: 5, t_tenacity: 21, t_hit_magic: 22, t_dodge_magic: 23, t_hit_rate: 24,
  t_dodge_rate: 25, t_cure: 26, t_be_cure: 27, t_dam: 28, t_res: 29, t_suck: 6 };
function makeEntity({ templateId, star, level, type, grid, model, attId, skill, camp, bonus, rarity, gear, quality, talents, awake, runeSkillIds, race = 0, profession = 0, campSkills = [] }) {
  const a = T.att[String(attId)] || { t_hp: 100, t_atk: 10, t_def: 10, t_speed: 50, t_crit_rate: 0, t_crit_ratio: 15000 };
  const b = bonus || { hp: 0, atk: 0 };
  // Monster rows (t_attBean 110xxx) are already scaled to their level.
  const st = type === 1 ? heroStats(a, level, star, rarity || 'ssr')
    : { hp: a.t_hp, atk: a.t_atk, def: a.t_def, speed: a.t_speed };
  if (gear) {
    st.hp = st.hp * (1 + gear.hpPct) + gear.hp;
    st.atk = st.atk * (1 + gear.atkPct) + gear.atk;
    st.def = st.def * (1 + gear.defPct) + gear.def;
    st.speed = st.speed * (1 + gear.speedPct) + gear.speed;
  }
  const base = { hp: Math.floor(st.hp), atk: Math.floor(st.atk), def: Math.floor(st.def), speed: Math.floor(st.speed) };
  // Rate properties out of battle (shown on the hero screen, counted in power).
  const rates = {};
  for (const [col, id] of Object.entries(ATT_RATES)) if (a[col]) rates[id] = (rates[id] || 0) + a[col];
  if (!a.t_crit_ratio) rates[5] = (rates[5] || 0) + 15000;
  for (const [id, v] of Object.entries((gear && gear.rates) || {})) rates[id] = (rates[id] || 0) + v;
  const skills = skillsOf(skill, star, type === 1 ? (quality || 0) : null, templateId, type === 1 ? awake : null);
  const pm = passiveMods(skills);
  // Rage I-III: confirmed critical damage bonus from the client's tooltip
  // and effects 700001-700003. Other talent effects remain unsupported.
  const hakiSkills=[...(talents||[]).map(id=>talentRules[id]?.skill),...(runeSkillIds||[])];
  // For the confirmed Rage effect, retain the highest level across Haki
  // and runes rather than adding the same named effect multiple times.
  const rage=Math.max(0,...hakiSkills.filter(id=>id>=20001&&id<=20003).map(id=>id-20000));
  pm.critDmg+=rage*0.1;
  // Haki and rune skills with permanent self buffs (t_buffBean type 1,
  // 999 turns: e.g. 20004 Taux CRIT +5 %, 20007 DEG CRIT +10 %, 20040 VIT):
  // same handling as hero passives.
  const extra=passiveMods({passive:hakiSkills.filter(id=>id&&!(id>=20001&&id<=20003))});
  for(const k of Object.keys(pm))pm[k]+=extra[k]||0;
  // In battle the permanent passive buffs add to them.
  const p = { ...rates };
  const addP = (id, v) => { if (v) p[id] = (p[id] || 0) + Math.round(v * 10000); };
  addP(20, pm.crit); addP(5, pm.critDmg); addP(28, pm.dmg); addP(29, pm.reduce);
  const hp = Math.max(1, Math.round(st.hp * (1 + b.hp + pm.hp)));
  const entityId = entityIdOf(grid, camp, type, templateId);
  // Battle engine input (battle.js): stats before the passives, which the
  // engine applies itself as OnStage triggers, and every skill id.
  const raw = { hp: Math.max(1, Math.round(st.hp * (1 + b.hp))), atk: Math.max(1, Math.round(st.atk * (1 + b.atk))),
    def: Math.max(0, Math.round(st.def)), speed: Math.round(st.speed) };
  const skillList = [...skills.active.map((s) => s.id), ...skills.passive];
  return {
    raw, rawRates: { ...rates }, skillList, extraSkills: [...hakiSkills.filter(Boolean), ...campSkills], quality: quality || 0,
    templateId, entityId, star, level, type, grid, model, camp,
    maxHp: hp, hp,
    atk: Math.max(1, Math.round(st.atk * (1 + b.atk + pm.atk))),
    def: Math.max(0, Math.round(st.def * (1 + pm.def))),
    speed: Math.round(st.speed + pm.speed),
    p, race, profession,
    skills,
    base: { ...base, rates },
    extraPower: type === 1 ? extraPower(awake, runeSkillIds) : 0,
    actions: 0,
    deathTurn: null,
    exportHurt: 0, bearHurt: 0, cure: 0,
  };
}

// Power (t_propertyBean.t_fight_coe, per 10000) of one entity.
// Client formula (BattleEntity.GetPropertyAndFightPower, GetSkillFightPower,
// GetAwakeFightPower): value_type 1 (PV, ATQ, DEF, VIT): v * coe / 10000;
// value_type 2 (rates in 1/10000): v * coe / 10000 / 100. Property 5 is
// DEG CRIT (crit damage, 15000 base), 20 Taux CRIT, 28/29 DEG bonus and
// reduction. Plus rune skill scores (t_rune_skillBean.t_score) and
// awakening power (t_awaken_skillBean per skill level, t_awaken_starBean
// per rank).
function powerOf(e) {
  const c = T.fightCoe || {};
  const b = e.base || { hp: e.maxHp, atk: e.atk, def: e.def, speed: e.speed, rates: e.p || {} };
  const flat = b.hp * (c['1'] || 0) + b.atk * (c['2'] || 0) + b.def * (c['3'] || 0) + b.speed * (c['4'] || 0);
  let rates = 0;
  for (const [id, v] of Object.entries(b.rates || {})) rates += v * (c[id] || 0);
  return Math.round(flat / 10000 + rates / 1000000) + (e.extraPower || 0);
}

const POWER = require('../gamedata/power-rules.json');
function extraPower(awake, runeSkillIds) {
  let n = 0;
  for (const id of runeSkillIds || []) n += POWER.runeSkill[String(id)] || 0;
  if (awake && awake.enable !== false) {
    (awake.skillLevel || []).forEach((lv, i) => { n += POWER.awakeSkill[`${i + 1}+${lv}`] || 0; });
    n += POWER.awakeRank[String(awake.star || 0)] || 0;
  }
  return n;
}

function petTeam(role, stationType = 1, camp = 1) {
  const st = role.stations.find((s) => s.stationType === stationType) || role.stations[0];
  if (!st || !Array.isArray(st.gridList)) return [];
  const grids = slots(st.station);
  const ents = [];
  const seen = new Set();
  st.gridList.forEach((instId, i) => {
    if (!instId || seen.has(Number(instId)) || ents.length >= grids.length) return;
    seen.add(Number(instId));
    const pet = role.pets.find((p) => p.instanceId === Number(instId));
    const cfg = pet && T.pet[String(pet.petId)];
    if (!cfg) return;
    ents.push(makeEntity({
      templateId: pet.petId, star: pet.star, level: require('./fleet').level(role, pet, T),
      type: 1, grid: grids[i] ?? i, model: pet.skinId || cfg.t_prefab, attId: cfg.t_att, skill: heroSkillString(pet.petId,cfg), camp,
      bonus: skinsOfPet(role, pet.petId).length ? SKIN_BONUS : null,
      rarity: rarityOf(cfg), race: cfg.t_camp || 0, profession: cfg.t_type || 0,
      gear: gearOf(pet,role), quality: pet.quality || 0, talents:pet.talentList,
      runeSkillIds:runeState.runeSkills(role,pet),
      campSkills:campSkill.skills(role,cfg.t_camp,cfg.t_type),
      awake:(role.awakeEquips||[]).find(x=>x.petInsId===pet.instanceId),
    }));
    // Damage multiplier chosen with /degats (the player's own team only).
    if (camp === 1 && role.dmgMul > 0) ents[ents.length - 1].dmgMul = role.dmgMul;
    ents[ents.length - 1].awakened = (role.awakeEquips || []).some((x) => x.petInsId === pet.instanceId && x.enable);
  });
  return ents;
}

function monsterTeam(checkpointId) {
  const cp = T.checkpoint[String(checkpointId)];
  if (!cp) return [];
  return monsterList(cp.t_moster_id, cp.t_formation);
}

// Monsters "id+id+..." placed with a t_formationBean id.
function monsterList(ids, formation) {
  const grids = slots(formation);
  return String(ids).split('+').filter(Boolean).filter((mid) => T.monster[mid]).map((mid, i) => {
    const m = T.monster[mid];
    return makeEntity({
      templateId: Number(mid), star: m.t_star, level: m.t_lv,
      type: 2, grid: grids[i] ?? i, model: m.t_battle_prefab, attId: m.t_att, skill: m.t_skill, camp: 2,
      race: m.t_camp || 0, profession: m.t_type || 0,
    });
  });
}

function entityInfo(e) {
  return {
    templateId: e.templateId, entityId: e.entityId, star: e.star, level: e.level, type: e.type,
    grid: e.grid, model: e.model, maxHp: e.maxHp * FP, hp: e.hp * FP, speed: e.speed * FP, awakenType: 0,
  };
}

// Damage/HP multipliers of a fight (/degats, /pv, arena bot boost).
function scaleTeams(role, friends, enemies, opts = {}) {
  // /degats: opposing heroes (bots, other players) get the player's damage
  // multiplier scaled by their stars (11 stars or awakened: all of it).
  if (role && role.dmgMul > 1) for (const e of enemies) {
    if (e.type !== 1 || e.dmgMul > 1) continue;
    const f = e.awakened ? 1 : Math.min(1, Math.max(0.5, (e.star || 0) / 11));
    e.dmgMul = 1 + (role.dmgMul - 1) * f;
  }
  // Bots lack runes, relics, awakening, URs...: damage and HP raised from
  // the team power ratio, x1.3 for the lowest points to x2 for the top
  // (power underrates the player's skills), at most x2.5; HP get its square root.
  const opp = opts && opts.opponent;
  if (opp && opp.isBot) {
    const pw = (list) => list.reduce((n, e) => n + powerOf(e), 0);
    const mine = pw(friends), theirs = pw(enemies);
    const t = opts.botLevel != null ? opts.botLevel : Math.max(0, Math.min(1, (((opp.arena && opp.arena.integral) || 1000) - 700) / 1500));
    const boost = theirs > 0 ? Math.max(1, Math.min(2.5, mine / theirs * (1.3 + 0.7 * t))) : 1;
    for (const e of enemies) if (e.type === 1) {
      e.dmgMul = (e.dmgMul > 0 ? e.dmgMul : 1) * boost;
      e.hpMul = (e.hpMul > 0 ? e.hpMul : 1) / Math.sqrt(boost);
    }
  }
  // /pv: extra HP for every hero of the fight (both sides).
  if (role && role.hpMul > 1) for (const e of friends.concat(enemies)) if (e.type === 1) e.hpMul = (e.hpMul > 0 ? e.hpMul : 1) * role.hpMul;
}

// One battle: runs it, copies the results onto the entities, returns the
// battle result and the replay entity lists.
function runOne(role, friends, enemies) {
  const battle = require('./battle');
  const res = battle.run(friends, enemies, MAX_TURN);
  const byId = new Map(res.units.map((u) => [u.id, u]));
  const info = (e) => { const u = byId.get(e.entityId); return { ...entityInfo(e), maxHp: u.base[0] * FP,
    hp: (e.startHp > 0 ? Math.min(e.startHp, u.base[0]) : u.base[0]) * FP, speed: u.base[4] * FP }; };
  const p1Entities = friends.map(info);
  const p2Entities = enemies.map(info);
  for (const e of friends.concat(enemies)) {
    const u = byId.get(e.entityId);
    e.hp = Math.max(0, Math.round(u.hp)); e.maxHp = Math.round(u.maxHp);
    e.exportHurt = Math.round(u.exportHurt); e.bearHurt = Math.round(u.bearHurt); e.cure = Math.round(u.cure);
    e.deathTurn = u.dead ? u.deathTurn : null;
  }
  LAST.set(role, summary(friends, enemies, res));
  if (process.env.FIGHT_AUDIT !== '0') {
    const st = (u) => `${u.templateId} lv${u.level} ATQ ${Math.round(u.prop(2))} PV ${Math.round(u.maxHp)} DEF ${Math.round(u.prop(3))} crit ${u.prop(20)} critDmg ${u.prop(5)} dmg+ ${u.prop(28)} skills ${u.skills.join(',')}`;
    console.log('[FIGHT_AUDIT] team ' + res.units.filter((u) => u.camp === 1).map(st).join(' | '));
    console.log('[FIGHT_AUDIT] foes ' + res.units.filter((u) => u.camp === 2).map(st).join(' | '));
    for (const l of res.audit.slice(0, 25)) console.log('[FIGHT_AUDIT] ' + l);
  }
  return { res, p1Entities, p2Entities };
}

// Returns { win, replay } where replay matches Message.Fight.ReplayInfo.
function simulate(role, friends, enemies, fightType = 1, opts = {}) {
  if (process.env.OLD_FIGHT === '1') return simulateOld(role, friends, enemies, fightType, opts);
  scaleTeams(role, friends, enemies, opts);
  const { res, p1Entities, p2Entities } = runOne(role, friends, enemies);
  return finish(role, friends, enemies, fightType, opts, res.win, res.handList, res.turn, p1Entities, p2Entities);
}

// Rolling 2v2 (Match classé, client rules): the first teams fight; the
// winner keeps its survivors (HP kept, skills and buffs reset, the dead stay
// dead) against the other side's next team, until one side has no team left.
// A draw (time out) eliminates both teams; if both sides run out together,
// the side that dealt more damage wins. Returns { win, replay, fights }.
function simulateRolling(role, myTeams, theirTeams, fightType, opts = {}) {
  myTeams = myTeams.filter((t) => t.length); theirTeams = theirTeams.filter((t) => t.length);
  for (let i = 0; i < Math.max(myTeams.length, theirTeams.length); i++) scaleTeams(role, myTeams[i] || [], theirTeams[i] || [], opts);
  const mine = myTeams.slice(), theirs = theirTeams.slice();
  const fights = [];
  let dealtMine = 0, dealtTheirs = 0;
  const fresh = (team) => team.filter((e) => !(e.hp === 0 && e.done)).map((e) => e);
  while (mine.length && theirs.length && fights.length < 4) {
    const a = fresh(mine[0]), b = fresh(theirs[0]);
    for (const e of a.concat(b)) { e.startHp = e.done ? e.hp : 0; }
    const { res, p1Entities, p2Entities } = runOne(role, a, b);
    for (const e of a.concat(b)) e.done = true;
    dealtMine += a.reduce((n, e) => n + e.exportHurt, 0); dealtTheirs += b.reduce((n, e) => n + e.exportHurt, 0);
    const aliveA = a.some((e) => e.hp > 0), aliveB = b.some((e) => e.hp > 0);
    fights.push(finish(role, a, b, fightType, opts, res.win, res.handList, res.turn, p1Entities, p2Entities).replay.fightList[0]);
    if (res.win) { theirs.shift(); mine[0] = a.filter((e) => e.hp > 0); }
    else if (aliveA && aliveB) { mine.shift(); theirs.shift(); }
    else { mine.shift(); theirs[0] = b.filter((e) => e.hp > 0); }
    if (mine[0] && !mine[0].length) mine.shift();
    if (theirs[0] && !theirs[0].length) theirs.shift();
  }
  const win = theirs.length === 0 && (mine.length > 0 || dealtMine > dealtTheirs);
  return { win, fights, replay: { fightList: fights, fightType, version: 1, friendWin: win } };
}

// Summary of the last fight of a role (/combat): per hero, actions, skills,
// combos (extra attacks), counter-attacks, crits, misses, turns lost.
const LAST = new WeakMap();
function summary(friends, enemies, res) {
  const rows = new Map();
  for (const e of friends.concat(enemies)) rows.set(e.entityId, { id: e.templateId, camp: e.camp, actions: 0, lost: 0, skills: {}, combo: 0, counter: 0, crit: 0, hits: 0, miss: 0, haki: (e.extraSkills || []).filter((x) => x >= 20000 && x < 30000) });
  const walk = (s, kind) => {
    const r = rows.get(s.attackerId);
    if (!r) return;
    if (kind === 'more') r.combo++;
    else if (kind === 'back') r.counter++;
    else { r.actions++; r.skills[s.skillId] = (r.skills[s.skillId] || 0) + 1; }
    for (const h of s.hurtList) { if (h.type === 3 || h.type === 8) r.crit++; if (h.type === 1 || h.type === 3 || h.type === 8 || h.type === 9) r.hits++; if (h.type === 2) r.miss++; }
    for (const x of s.attackMore || []) walk(x, 'more');
    for (const x of s.attackBack || []) walk(x, 'back');
  };
  for (const h of res.handList) { if (h.skillInfo) walk(h.skillInfo, 'main'); else if (rows.get(h.entityId)) rows.get(h.entityId).lost++; }
  return { win: res.win, turn: res.turn, rows: [...rows.values()] };
}
const lastFight = (role) => LAST.get(role) || null;

function simulateOld(role, friends, enemies, fightType = 1, opts = {}) {
  const p1Entities = friends.map(entityInfo);
  const p2Entities = enemies.map(entityInfo);
  const handList = [];
  const alive = (list) => list.filter((e) => e.hp > 0);
  let turn = 0;

  while (turn < MAX_TURN && alive(friends).length && alive(enemies).length) {
    turn++;
    const order = alive(friends.concat(enemies)).sort((a, b) => b.speed - a.speed);
    for (const e of order) {
      if (e.hp <= 0) continue;
      const foes = alive(e.camp === 1 ? enemies : friends).sort((a, b) => a.grid - b.grid);
      if (!foes.length) break;
      e.actions++;
      const pick = pickSkill(e, turn);
      e.useSkill = pick.kind;
      const actionList = [];
      const hurtList = [];
      let total = 0;
      let displayTotal = 0;
      const audit = [];
      // Execute only directly understood damage effects; unsupported triggered
      // or conditional effects are retained in the data, not fabricated.
      // Effects in t_skillBean order of kind: 2 buffs before the hits,
      // 1 damage, 3 buffs after. Only unconditional effects (condition 100,
      // no trigger); conditional SP effects are not handled yet.
      const effects = (RULES.skills[pick.id]?.effects || []).map((k) => RULES.effects[k]).filter((x) => x && x[5] === '100' && !x[6]);
      const allies = alive(e.camp === 1 ? friends : enemies);
      let skillTargets = [];
      const giveBuffs = (effect) => {
        for (const t of pickTargetsByRange(effect[2], alive(foes), e, allies, skillTargets)) {
          if (effect[3] < 10000 && Math.random() * 10000 >= effect[3]) continue;
          for (const id of String(effect[7] || '').split('+').filter(Boolean)) addBuff(t, Number(id));
        }
      };
      for (const effect of effects) if (effect[0] === 2) giveBuffs(effect);
      for (const effect of effects) {
        if (effect[0] !== 1 || effect[1] !== 0 || !(effect[4] > 0)) continue;
        const living = alive(foes);
        if (!living.length) break;
        const targets = pickTargetsByRange(effect[2], living, e, allies, skillTargets);
        if (!skillTargets.length) skillTargets = targets;
        for (const target of targets) {
          if (effect[3] < 10000 && Math.random()*10000 >= effect[3]) continue;
          if (!rollHit(e, target)) {
            hurtList.push({ defenderId: target.entityId, type: HURT_MISS, value: 0 });
            continue;
          }
          const critical = rollCrit(e, target);
          const hpBefore = target.hp;
          const {calculated,applied:dmg} = resolveHit(e,target,effect[4]/10000,critical);
          target.hp -= dmg;
          total += dmg;
          displayTotal += calculated;
          // The end-of-fight damage report uses the same full values as the replay.
          target.bearHurt += calculated;
          hurtList.push({ defenderId: target.entityId, type: critical ? HURT_CRIT : HURT, value: calculated * FP });
          if (e.templateId === 204 && e.type === 1) audit.push({
            target:target.templateId,def:target.def,hpBefore,coefficient:effect[4]/10000,critical,calculated,applied:dmg
          });
          actionList.push(propertyAction(target.entityId, PROP_HP, -dmg * FP));
          if (target.hp <= 0) {
            target.deathTurn = turn;
            actionList.push(lifeAction(target.entityId, 3, e.entityId));
          }
        }
      }
      // Vol de vie (property 6, per 10000 of the damage dealt).
      const heal = Math.max(0, Math.min(e.maxHp - e.hp, Math.round(total * P(e, 6) / 10000)));
      if (heal) {
        e.hp += heal;
        e.cure += heal;
        actionList.push(propertyAction(e.entityId, PROP_HP, heal*FP));
      }
      for (const effect of effects) if (effect[0] === 3) giveBuffs(effect);
      // The holder's buffs last t_turn of its own actions.
      e.buffs = (e.buffs || []).filter((b) => b.turns >= 999 || --b.left > 0);
      e.exportHurt += displayTotal;
      if (audit.length && process.env.FIGHT_AUDIT !== '0') console.log('[FIGHT_AUDIT] '+JSON.stringify({
        hero:e.templateId,level:e.level,star:e.star,atk:e.atk,baseAtk:e.base.atk,turn,skill:pick.id,displayTotal,appliedTotal:total,targets:audit
      }));
      handList.push({
        turn,
        entityId: e.entityId,
        skillInfo: {
          attackerId: e.entityId, skillId: pick.id, cureRaw: heal * FP, hurtRaw: displayTotal * FP, actionList, hurtList,
        },
      });
    }
  }

  const win = alive(enemies).length === 0;
  return finish(role, friends, enemies, fightType, opts, win, handList, turn, p1Entities, p2Entities);
}

function finish(role, friends, enemies, fightType, opts, win, handList, turn, p1Entities, p2Entities) {
  const player = (r, ents) => ({
    roleName: r.roleName,
    roleId: r.roleId,
    level: r.level,
    vip: r.vipLevel || 0,
    head: r.headIcon,
    frame: r.headFrame || 101,
    shenqi: 0,
    entityList: ents,
    showModel: r.showModel || 0,
  });
  // Monsters have no role: show the strongest one as the opponent.
  const boss = enemies.slice().sort((a, b) => b.level - a.level || b.maxHp - a.maxHp)[0];
  const bossCfg = boss ? T.monster[String(boss.templateId)] || {} : {};
  const opponent = opts.opponent || {
    roleName: bossCfg.name || 'Marine', roleId: 0, level: boss ? boss.level : 1,
    headIcon: bossCfg.t_head || 0, headFrame: 101, showModel: boss ? boss.model : 0,
  };
  const statistics = friends.concat(enemies).map((e) => ({
    entityId: e.entityId, exportHurt: e.exportHurt * FP, bearHurt: e.bearHurt * FP, cure: e.cure * FP,
    hp: Math.max(0, e.hp) * FP, maxHp: e.maxHp * FP, maxTurn: e.deathTurn ?? turn,
  }));
  const fight = {
    friendWin: win, maxTurn: MAX_TURN,
    player1: player(role, p1Entities), player2: player(opponent, p2Entities),
    handList, statistics, dogfall: false,
  };
  return { win, replay: { fightList: [fight], fightType, version: 1, friendWin: win } };
}

function parseItems(str) {
  if (!str) return [];
  return str.split(';').filter(Boolean).map((s) => {
    const [id, num] = s.split('+').map(Number);
    return { id, num };
  });
}

function nextCheckpoint(id) {
  return T.checkpoint[String(id + 1)] ? id + 1 : id;
}

function chapterOf(checkpointId) {
  for (const [id, d] of Object.entries(T.dungeon)) {
    if (d.t_checkpoint_id.split('+').map(Number).includes(checkpointId)) return Number(id);
  }
  return 1;
}

module.exports = { lastFight, gearOf, powerOf, simulate, simulateRolling, entityIdOf, petTeam, monsterTeam, monsterList, parseItems, nextCheckpoint, chapterOf, skillsOf, directEffects, calculateDamage, resolveHit, heroSkillString, T };
