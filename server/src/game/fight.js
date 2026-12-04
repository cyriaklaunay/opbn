// Simple turn-based fight simulator producing a ReplayInfo the client can play.
// Stats come from the client tables (t_attBean); the damage formula is ours,
// the original server's formula is unknown.
const T = require('../gamedata/tables.json');
const { XWriter } = require('../protocol/xbuffer');
const { SKIN_BONUS, skinsOfPet } = require('./skins');

const MAX_TURN = 15;
// Replay HP/damage values are raw LNumber (fixed point, 14 fraction bits):
// the client converts them with LNumber.Create_Row.
const FP = 16384;
const HURT = 1;
const NORMAL_ATTACK = 31031; // generic t_type 0 attack, no name tip (t_show 0)
const HURT_CRIT = 3;

// Custom UR balance for the nine alternate heroes only. These are server
// coefficients, not new client animations. Existing five URs are unchanged.
const CUSTOM_UR = {
  205:{normal:1.2,skill:1.9,ult:3.0,passive1:{atk:0.12},passive2:{dmg:0.15}}, // Crocodile
  206:{normal:1.4,skill:2.2,ult:3.4,passive1:{crit:0.12},passive2:{critDmg:0.35}}, // Shanks
  207:{normal:1.3,skill:2.0,ult:3.2,passive1:{hp:0.18},passive2:{atk:0.18}}, // Whitebeard
  208:{normal:1.15,skill:2.1,ult:3.3,passive1:{reduce:0.10},passive2:{dmg:0.22}}, // Blackbeard
  209:{normal:1.5,skill:2.4,ult:3.5,passive1:{crit:0.10},passive2:{critDmg:0.30}}, // Mihawk
  210:{normal:1.2,skill:1.8,ult:2.8,passive1:{def:0.20},passive2:{reduce:0.12}}, // Jinbe
  211:{normal:1.35,skill:2.0,ult:3.1,passive1:{speed:30},passive2:{crit:0.12}}, // Kizaru
  212:{normal:1.3,skill:2.2,ult:3.3,passive1:{atk:0.15},passive2:{dmg:0.18}}, // Akainu
  213:{normal:1.25,skill:2.1,ult:3.2,passive1:{atk:0.12},passive2:{critDmg:0.25}}, // Ace
};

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
function skillsOf(skillStr, star = 5, quality = null) {
  const groups = String(skillStr || '').split(';').map((g) => g.split('+').filter(Boolean).map(Number));
  // Client screenshots confirm one skill at quality 0 and two at quality 1.
  // Higher quality thresholds are not yet extracted; keep those unchanged.
  const ids = groups.length > 1
    // Skill level follows the stars (t_star_growBean.t_skill_lv: 1 up to
    // 5 stars, 2 from 6, 3 from 7).
    ? groups.slice(0, quality === 0 ? 1 : quality === 1 ? 2 : groups.length).map((g) => g[Math.min(g.length - 1, star >= 7 ? 2 : star >= 6 ? 1 : 0)])
    : groups[0];
  const out = { active: [], passive: [] };
  for (const id of ids) {
    const info = (T.skill || {})[String(id)];
    if (!info) continue;
    const [type, first, cold] = info;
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
    for (const [prop, , v] of (T.skillStat || {})[String(id)] || []) {
      const r = v / 10000;
      if (prop === 0 || prop === 1) m.hp += r;
      else if (prop === 2) m.atk += r;
      else if (prop === 3) m.def += r;
      else if (prop === 4) m.speed += v;
      else if (prop === 20) m.crit += r;
      else if (prop === 5) m.critDmg += r;
      else if (prop === 11 || prop === 28) m.dmg += r;
      else if (prop === 10 || prop === 29) m.reduce += r;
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
const lineOf = (e) => Math.floor(e.grid / 3);
function pickTargets(skillId, foes) {
  const info = (T.skill || {})[String(skillId)];
  const range = info && (T.range || {})[String(info[3])];
  if (!range || range[0] !== 2) return foes.slice(0, 1);
  const [, kind, count, cond] = range;
  const n = Math.max(1, count || 1);
  const shuffled = () => foes.slice().sort(() => Math.random() - 0.5);
  switch (kind) {
    case 1: return foes.slice(0, 1);
    case 2: { const line = lineOf(foes[0]); return foes.filter((f) => lineOf(f) === line).slice(0, n); }
    case 9: {
      const byLine = {};
      for (const f of foes) (byLine[lineOf(f)] = byLine[lineOf(f)] || []).push(f);
      return Object.values(byLine).sort((a, b) => b.length - a.length)[0].slice(0, n);
    }
    case 8:
      if (n >= 5) return foes.slice();
      if (cond === 1) return foes.slice().sort((a, b) => a.hp - b.hp).slice(0, n);
      return shuffled().slice(0, n);
    case 4: case 6: return foes.slice().reverse().slice(0, n);
    default: return shuffled().slice(0, n);
  }
}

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
const BASE_CRIT = 1000; // 10 % crit rate for every hero
const ATTR = { 1: 'hp', 2: 'atk', 3: 'def', 4: 'speed' };
function addAttrs(out, list) {
  for (const part of String(list || '').split(';')) {
    if (!part) continue;
    const [attr, kind, v] = part.split('+').map(Number);
    const k = ATTR[attr];
    if (!k) continue;
    if (kind === 10 || kind === 11 || kind === 12) out[`${k}Pct`] += v / 10000;
    else out[k] += v;
  }
  return out;
}

// Advancement (t_pro_growBean[quality].t_attr_up) and worn equipment
// (t_equipBean.t_arrt).
function gearOf(pet) {
  const out = { hp: 0, atk: 0, def: 0, speed: 0, hpPct: 0, atkPct: 0, defPct: 0, speedPct: 0 };
  if (!pet) return out;
  const q = T.proGrow && T.proGrow[String(pet.quality || 0)];
  if (q) addAttrs(out, q.attr);
  for (const id of pet.equipList || []) {
    const e = id && T.equip[String(id)];
    if (e) addAttrs(out, e.attr);
  }
  return out;
}

function makeEntity({ templateId, star, level, type, grid, model, attId, skill, camp, bonus, rarity, gear, quality }) {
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
  const base = {
    hp: Math.floor(st.hp), atk: Math.floor(st.atk), def: Math.floor(st.def), speed: Math.floor(st.speed),
    critRate: (a.t_crit_rate || 0) + BASE_CRIT,
  };
  const skills = skillsOf(skill, star, type === 1 ? (quality || 0) : null);
  const customUR = type === 1 ? CUSTOM_UR[templateId] : undefined;
  const pm = passiveMods(skills);
  // Replace passive balance only for the alternate URs; respect advancement.
  if (customUR) {
    for (const key of Object.keys(pm)) pm[key] = 0;
    for (const passive of [(quality || 0) >= 1 ? customUR.passive1 : {}, (quality || 0) >= 2 ? customUR.passive2 : {}]) {
      for (const [key, value] of Object.entries(passive)) pm[key] += value;
    }
  }
  const hp = Math.max(1, Math.round(st.hp * (1 + b.hp + pm.hp)));
  const entityId = entityIdOf(grid, camp, type, templateId);
  return {
    templateId, entityId, star, level, type, grid, model, camp,
    maxHp: hp, hp,
    atk: Math.max(1, Math.round(st.atk * (1 + b.atk + pm.atk))),
    def: Math.max(0, Math.round(st.def * (1 + pm.def))),
    speed: Math.round(st.speed + pm.speed),
    critRate: Math.min(0.6, (a.t_crit_rate || 0) / 10000 + 0.1 + pm.crit),
    critRatio: (a.t_crit_ratio || 15000) / 10000 + pm.critDmg,
    dmgBonus: pm.dmg,
    dmgReduce: Math.min(0.6, pm.reduce),
    skills,
    base,
    actions: 0,
    exportHurt: 0, bearHurt: 0,
  };
}

// Power (t_propertyBean.t_fight_coe, per 10000) of one entity.
function powerOf(e) {
  const c = T.fightCoe || {};
  const b = e.base || { hp: e.maxHp, atk: e.atk, def: e.def, speed: e.speed, critRate: BASE_CRIT };
  // value_type 1 (hp, atk, def, speed): v * coe / 10000; value_type 2
  // (rates in 1/10000, crit rate = property 5): percent * coe / 10000.
  return Math.round((b.hp * (c['1'] || 0) + b.atk * (c['2'] || 0) + b.def * (c['3'] || 0)
    + b.speed * (c['4'] || 0) + (b.critRate / 100) * (c['5'] || 0)) / 10000);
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
      templateId: pet.petId, star: pet.star, level: pet.level,
      type: 1, grid: grids[i] ?? i, model: pet.skinId || cfg.t_prefab, attId: cfg.t_att, skill: cfg.t_skill, camp,
      bonus: skinsOfPet(role, pet.petId).length ? SKIN_BONUS : null,
      rarity: rarityOf(cfg),
      gear: gearOf(pet), quality: pet.quality || 0,
    }));
  });
  return ents;
}

function monsterTeam(checkpointId) {
  const cp = T.checkpoint[String(checkpointId)];
  if (!cp) return [];
  const grids = slots(cp.t_formation);
  return cp.t_moster_id.split('+').filter(Boolean).map((mid, i) => {
    const m = T.monster[mid];
    return makeEntity({
      templateId: Number(mid), star: m.t_star, level: m.t_lv,
      type: 2, grid: grids[i] ?? i, model: m.t_battle_prefab, attId: m.t_att, skill: m.t_skill, camp: 2,
    });
  });
}

function entityInfo(e) {
  return {
    templateId: e.templateId, entityId: e.entityId, star: e.star, level: e.level, type: e.type,
    grid: e.grid, model: e.model, maxHp: e.maxHp * FP, hp: e.hp * FP, speed: e.speed * FP, awakenType: 0,
  };
}

// Returns { win, replay } where replay matches Message.Fight.ReplayInfo.
function simulate(role, friends, enemies, fightType = 1, opts = {}) {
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
      const targets = pickTargets(pick.id, foes);
      // Single-target hits hit harder than area ones.
      const custom = e.type === 1 ? CUSTOM_UR[e.templateId] : undefined;
      const base = custom ? custom[e.useSkill] : e.useSkill === 'ult' ? 2.2 : e.useSkill === 'skill' ? 1.4 : 1;
      // Provisional balance: area attacks retain their per-target coefficient.
      // Private test-server balance: strengthen player heroes, not adventure monsters.
      const mult = base * (e.type === 1 ? 1.75 : 1);
      const actionList = [];
      const hurtList = [];
      let total = 0;
      for (const target of targets) {
        let dmg = Math.max(1, Math.round(Math.max(e.atk * (e.type === 1 ? 0.9 : 0.35), (e.atk * e.atk) / (e.atk + target.def) * 2) * mult
          * (1 + (e.dmgBonus || 0)) * (1 - (target.dmgReduce || 0)) * (0.9 + Math.random() * 0.2)));
        let type = HURT;
        if (Math.random() < e.critRate) { dmg = Math.round(dmg * e.critRatio); type = HURT_CRIT; }
        dmg = Math.min(dmg, target.hp);
        target.hp -= dmg;
        total += dmg;
        target.bearHurt += dmg;
        hurtList.push({ defenderId: target.entityId, type, value: dmg * FP });
        actionList.push(propertyAction(target.entityId, PROP_HP, -dmg * FP));
        if (target.hp <= 0) actionList.push(lifeAction(target.entityId, 3, e.entityId));
      }
      e.exportHurt += total;
      handList.push({
        turn,
        entityId: e.entityId,
        skillInfo: {
          attackerId: e.entityId, skillId: pick.id, cureRaw: 0, hurtRaw: total * FP, actionList, hurtList,
        },
      });
    }
  }

  const win = alive(enemies).length === 0;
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
    entityId: e.entityId, exportHurt: e.exportHurt * FP, bearHurt: e.bearHurt * FP, cure: 0,
    hp: e.hp * FP, maxHp: e.maxHp * FP, maxTurn: turn,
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

module.exports = { gearOf, powerOf, simulate, petTeam, monsterTeam, parseItems, nextCheckpoint, chapterOf, T };
