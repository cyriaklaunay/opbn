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
const NORMAL_ATTACK = 1234;
const HURT_CRIT = 3;

function slots(formationId) {
  const f = T.formation[String(formationId)] || T.formation['1'];
  const out = [];
  f.t_formation.split('+').forEach((v, i) => { if (Number(v) >= 1) out.push(i); });
  return out;
}

function skillsOf(skillStr) {
  // Pets: "x101+x102+x103;x201..;x301..;x401.." = skill (t_type 1),
  // passive, ultimate (t_type 2), passive. Monsters: "a+b+c+d" in that order.
  const groups = skillStr.split(';').map((g) => g.split('+').filter(Boolean).map(Number));
  if (groups.length > 2) return { normal: groups[0][0], active: groups[2][0] };
  if (groups.length > 1) return { normal: groups[0][0], active: groups[1][0] };
  if (groups[0].length >= 3) return { normal: groups[0][0], active: groups[0][2] };
  return { normal: groups[0][0], active: groups[0][1] || groups[0][0] };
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
// "2+2+v" ATK scale the base by (1 + v/1000), "3+2+v" DEF by (1 + v/10000)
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

// Stars above 5 (t_star_growBean.t_attr_lv_up grows with the star).
const starMult = (star) => 1 + Math.max(0, star - 5) * 0.15;

function heroStats(a, level, star, rarity) {
  const g = growth(level, rarity);
  const m = starMult(star);
  return {
    hp: a.t_hp * (1 + (g['1+2'] || 0) / 1000) * m,
    atk: a.t_atk * (1 + (g['2+2'] || 0) / 1000) * m,
    def: a.t_def * (1 + (g['3+2'] || 0) / 10000) + (g['3+3'] || 0),
    speed: a.t_speed + (g['4+1'] || 0),
  };
}

function makeEntity({ templateId, star, level, type, grid, model, attId, skill, camp, bonus, rarity }) {
  const a = T.att[String(attId)] || { t_hp: 100, t_atk: 10, t_def: 10, t_speed: 50, t_crit_rate: 0, t_crit_ratio: 15000 };
  const b = bonus || { hp: 0, atk: 0 };
  // Monster rows (t_attBean 110xxx) are already scaled to their level.
  const st = type === 1 ? heroStats(a, level, star, rarity || 'ssr')
    : { hp: a.t_hp, atk: a.t_atk, def: a.t_def, speed: a.t_speed };
  const hp = Math.max(1, Math.round(st.hp * (1 + b.hp)));
  const entityId = entityIdOf(grid, camp, type, templateId);
  return {
    templateId, entityId, star, level, type, grid, model, camp,
    maxHp: hp, hp,
    atk: Math.max(1, Math.round(st.atk * (1 + b.atk))),
    def: Math.max(0, Math.round(st.def)),
    speed: Math.round(st.speed),
    critRate: Math.min(0.5, (a.t_crit_rate || 0) / 10000 + 0.1),
    critRatio: (a.t_crit_ratio || 15000) / 10000,
    skills: skillsOf(skill),
    actions: 0,
    exportHurt: 0, bearHurt: 0,
  };
}

// Power (t_propertyBean.t_fight_coe, per 10000) of one entity.
function powerOf(e) {
  const c = T.fightCoe || {};
  return Math.round((e.maxHp * (c['1'] || 0) + e.atk * (c['2'] || 0) + e.def * (c['3'] || 0) + e.speed * (c['4'] || 0)) / 10000);
}

function petTeam(role, stationType = 1) {
  const st = role.stations.find((s) => s.stationType === stationType) || role.stations[0];
  const grids = slots(st.station);
  const ents = [];
  st.gridList.forEach((instId, i) => {
    if (!instId) return;
    const pet = role.pets.find((p) => p.instanceId === Number(instId));
    const cfg = pet && T.pet[String(pet.petId)];
    if (!cfg) return;
    ents.push(makeEntity({
      templateId: pet.petId, star: pet.star, level: pet.level,
      type: 1, grid: grids[i] ?? i, model: pet.skinId || cfg.t_prefab, attId: cfg.t_att, skill: cfg.t_skill, camp: 1,
      bonus: skinsOfPet(role, pet.petId).length ? SKIN_BONUS : null,
      rarity: rarityOf(cfg),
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
      const target = foes[0];
      e.actions++;
      // Rotation: normal attack, skill, normal attack, ultimate. The client
      // picks the animation from the skill's t_type (0 normal, 1 skill,
      // 2 ultimate); 1234 is the generic type-0 attack.
      e.useSkill = e.actions % 4 === 0 ? 'ult' : e.actions % 2 === 0 ? 'skill' : 'normal';
      // Defence halves its weight; x1.5 keeps early stages to 2-3 hits.
      const mult = e.useSkill === 'ult' ? 2.2 : e.useSkill === 'skill' ? 1.4 : 1;
      let dmg = Math.max(1, Math.round((e.atk * e.atk) / (e.atk + target.def) * 2 * mult * (0.9 + Math.random() * 0.2)));
      let type = HURT;
      if (Math.random() < e.critRate) { dmg = Math.round(dmg * e.critRatio); type = HURT_CRIT; }
      dmg = Math.min(dmg, target.hp);
      target.hp -= dmg;
      e.exportHurt += dmg;
      target.bearHurt += dmg;
      handList.push({
        turn,
        entityId: e.entityId,
        skillInfo: {
          attackerId: e.entityId,
          skillId: e.useSkill === 'ult' ? e.skills.active : e.useSkill === 'skill' ? e.skills.normal : NORMAL_ATTACK,
          cureRaw: 0,
          hurtRaw: dmg * FP,
          actionList: [
            propertyAction(target.entityId, PROP_HP, -dmg * FP),
            ...(target.hp <= 0 ? [lifeAction(target.entityId, 3, e.entityId)] : []),
          ],
          hurtList: [{ defenderId: target.entityId, type, value: dmg * FP }],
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

module.exports = { powerOf, simulate, petTeam, monsterTeam, parseItems, nextCheckpoint, chapterOf, T };
