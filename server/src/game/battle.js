// Battle engine: a port of the client's own battle logic
// (Logic.BattleLogic in libil2cpp.so: Fight, Skill, TriggerMgr,
// ConditionMgr, RangeMgr, Buff.*), run on the client's skill tables
// (battle-data.json). It produces the ReplayInfo the client plays.
//
// Flow (BaseFight.fightFlow): passives are registered as triggers
// (BeforeStage/OnStage); each global turn fires TurnStart and ticks the
// global-turn buffs, then every unit acts by speed: its expired short
// buffs end, SelfTurnStart fires, its own-turn buffs tick (damage or heal
// over time, stun...), it casts its skill (GetColdSkillId) unless a mark
// stops it. A skill: targets (taunt/charm marks), dodge, effects before,
// damage / heal / direct damage, effects after, triggers (crit, attacked,
// death...), counter-attack and extra attack marks.
const D = require('../gamedata/battle-data.json');
const { XWriter } = require('../protocol/xbuffer');

const FP = 16384;
const NORMAL_SKILL = 1234;
const INF = 0x7fffffff;
const CONTROL_HIT_CAP = 8500; // t_globalBean 2040002
const R = (v) => v / 10000;

// Columns of battle-data.json (tools/build_battle.py).
const SK = { type: 0, main: 1, ce: 2, first: 3, cold: 4, tag: 5, lvl: 6 };
const EF = { type: 0, eff: 1, condType: 2, conds: 3, trigger: 4, range: 5, buff: 6, prob: 7, probGrow: 8, val: 9, show: 10,
  valGrow: 11, count: 12, int1: 13, int2: 14, int3: 15, hit: 16, str: 17, str1: 18, global: 19, roundCount: 20 };
const BF = { type: 0, time: 1, debuff: 2, disperse: 3, ctrl: 4, steal: 5, deadStay: 6, mutex: 7, overlay: 8, addMax: 9, turn: 10,
  int1: 11, int2: 12, str1: 13, str2: 14, str3: 15, number: 16, show: 17 };

// PropertyType / MarkState / HurtType / TriggerEvent of the client.
const P_MAXHP = 0, P_HP = 1, P_ATK = 2, P_DEF = 3, P_SPEED = 4, P_SHIELD = -10;
const M = { ActionFreeze: 1, SkillFreeze: 2, Taunt: 3, ReviveFree: 4, BaoJiFreeze: 5, TriggerFreeze: 6, EnemyLoss: 7, Friend2Enemy: 8,
  BeCureFreeze: 9, AttackBack: 10, AttackMore: 11, CureOverFlow: 12, SkillInvincible: 13, BuffInvincible: 14, ArtifactInvincible: 15,
  IgnoreMianKong: 16, NoDead: 17, IgnoreShield: 18, IgnoreImmuneShield: 19, UnFightBack: 20, BaoJiFreezeDef: 21, BuffHurtAdd: 22,
  ImmediatelyTrigger: 23, NewNoDead: 24, Cumulative: 25, ShieldInvalid: 26, ImmuneShieldInvalid: 27, DamageLimit: 28, DamageCure: 29 };
const H = { CureFreeze: -2, Cure: -1, Hurt: 1, Miss: 2, Crit: 3, Absorb: 6, Immune: 10, IgnoreHurtCrit: 8, IgnoreHurt: 9, Buff: 102 };
const E = { BeforeAttack: 1, AfterAttack: 2, BeforeBeAttack: 3, AfterBeAttack: 4, AfterCrit: 5, AfterBeCrit: 6, BeforeDeath: 7, BeHurt: 8,
  AddBuff: 9, TurnStart: 10, SelfTurnStart: 11, AfterDeath: 12, SkillEndTag: 13, BeforeSkillHurt: 14, AfterRevive: 15, AfterAllAttack: 16,
  ShieldRemove: 17, ImmuneShieldRemove: 18, BeforeCure: 19, RemoveBuff: 21, BeforeDeathOnly: 22, AfterSkillBeforeTargetDead: 23,
  AttackNotCrit: 24, DisperseBuff: 25, BeforeStage: 100, OnStage: 101 };
const VIEW = { Immune: 3, Resist: 4 };

const ints = (s, sep = '+') => String(s || '').split(sep).filter((x) => x !== '').map(Number);
const rnd = (n) => Math.floor(Math.random() * n);
const willOccur = (prob) => prob >= 10000 || (prob > 0 && rnd(10000) + 1 <= prob);

// Replay actions (polymorphic BaseAction): BaseAction block {entityId}
// then the subclass block.
function lifeAction(entityId, type, attackerId, hp) {
  const w = new XWriter();
  w.byte(7);
  w.nested(1, (o) => o.long(entityId));
  w.nested(3, (o) => { o.short(type); o.long(attackerId); if (hp == null) o.byte(0); else { o.byte(1); o.long(hp); } });
  return w.toBuffer();
}
function propertyAction(entityId, prop, delta) {
  const w = new XWriter();
  w.byte(6);
  w.nested(1, (o) => o.long(entityId));
  w.nested(2, (o) => { o.short(prop); o.long(delta); });
  return w.toBuffer();
}
function buffAction(entityId, buffId, num) {
  const w = new XWriter();
  w.byte(5);
  w.nested(1, (o) => o.long(entityId));
  w.nested(3, (o) => { o.int(buffId); o.short(num); });
  return w.toBuffer();
}

// Buff.BaseBuff.IsTypeOrIdBuff: 1 debuff, 2 positive buff, 3 control,
// 4 shield, 11 debuff or control, 100 any, else the buff id itself.
function isTypeOrId(buffId, k) {
  const b = D.buffs[buffId];
  if (!b) return buffId === k;
  switch (k) {
    case 1: return b[BF.debuff] === 1;
    case 2: return b[BF.debuff] !== 1 && b[BF.ctrl] !== 1;
    case 3: return b[BF.ctrl] === 1;
    case 4: return b[BF.type] === 6;
    case 11: return b[BF.debuff] === 1 || b[BF.ctrl] === 1;
    case 100: return true;
    default: return buffId === k;
  }
}

class Unit {
  constructor(fight, src) {
    this.fight = fight;
    this.src = src;
    this.id = src.entityId;
    this.camp = src.camp;
    this.grid = src.grid;
    this.type = src.type;
    this.templateId = src.templateId;
    this.level = src.level || 1;
    this.star = src.star || 0;
    this.quality = src.quality || 0;
    this.race = src.race || 0;
    this.profession = src.profession || 0;
    this.dmgMul = src.dmgMul > 0 ? src.dmgMul : 1;
    const raw = src.raw || { hp: src.maxHp, atk: src.atk, def: src.def, speed: src.speed };
    this.base = { ...(src.rawRates || src.p || {}) };
    // /degats multiplies damage, HP and heals alike, so fights last as long.
    const hp = Math.round(raw.hp * this.dmgMul * (src.hpMul > 0 ? src.hpMul : 1));
    this.base[P_MAXHP] = hp; this.base[P_HP] = hp; this.base[P_ATK] = raw.atk;
    this.base[P_DEF] = raw.def; this.base[P_SPEED] = raw.speed;
    if (!this.base[5]) this.base[5] = 15000;
    if (this.base[24] == null) this.base[24] = 10000;
    this.cur = { ...this.base };
    // Rolling fights (Match classé): survivors keep the HP they had left.
    if (src.startHp > 0) this.cur[P_HP] = Math.min(src.startHp, this.cur[P_MAXHP]);
    this.buffs = [];
    this.round = 1;
    this.dead = false;
    this.judging = false;
    this.acted = false;
    this.extraEffects = {};
    // Skills in registration order; the normal attack for every unit.
    this.skills = [];
    const seen = new Set();
    for (const id of [...(src.skillList || []), ...(src.extraSkills || [])]) {
      if (!id || seen.has(id) || !D.skills[id]) continue;
      seen.add(id);
      this.skills.push(id);
    }
    if (this.type !== 3 && !seen.has(NORMAL_SKILL)) this.skills.unshift(NORMAL_SKILL);
    this.exportHurt = 0; this.bearHurt = 0; this.cure = 0; this.deathTurn = null;
  }
  get hp() { return this.cur[P_HP]; }
  get maxHp() { return this.cur[P_MAXHP]; }
  alive() { return !this.dead; }
  // Entity.GetProperty(prop, now): current or initial value. 58 is the
  // HP lost.
  prop(p, now = true) {
    if (p === 58) return Math.max(0, this.cur[P_MAXHP] - this.cur[P_HP]);
    const v = (now ? this.cur : this.base)[p];
    return v || 0;
  }
  skillLevel(id) { return (D.skills[id] && D.skills[id][SK.lvl]) || 1; }
  mark(m) { return this.buffs.some((b) => b.type === 2 && b.int1 === m && !b.removed); }
  markBuff(m) { return this.buffs.find((b) => b.type === 2 && b.int1 === m && !b.removed); }
  buffNum(k) { return this.buffs.filter((b) => !b.removed && isTypeOrId(b.id, k)).length; }
  enemyCamp() { return this.camp === 1 ? 2 : 1; }
}

class Fight {
  constructor(friends, enemies, maxTurn) {
    this.maxTurn = maxTurn;
    this.units = [...friends, ...enemies].map((s) => new Unit(this, s));
    this.byId = new Map(this.units.map((u) => [u.id, u]));
    this.turn = 0;
    this.hands = [];
    this.hand = null;
    this.skillStack = [];
    this.pending = []; // actions before the first hand
    this.events = new Map(); // TriggerEvent -> passive entries
    this.depth = 0;
    this.audit = [];
  }
  get(id) { return this.byId.get(id); }
  camp(c) { return this.units.filter((u) => c === 4 || u.camp === c); }
  aliveIn(c) { return this.camp(c).filter((u) => u.alive()); }

  // ----- replay collector -----
  get skillInfo() { return this.skillStack[this.skillStack.length - 1] || null; }
  action(buf) {
    if (this.skillInfo) this.skillInfo.actionList.push(buf);
    else if (this.hand) this.hand.turnActionList.push(buf);
    else this.pending.push(buf);
  }
  buffHurtList() {
    if (this.skillInfo) return this.skillInfo.buffHurtList;
    if (this.hand) return this.hand.buffHurtList;
    return (this.pendingBuffHurt = this.pendingBuffHurt || []);
  }
  special(entityId, type, num = 0) {
    const list = this.skillInfo ? this.skillInfo.effectList : this.hand ? this.hand.effectList : null;
    if (list) list.push({ entityId, eftType: type, effectNum: num });
  }
  newHand(u) {
    this.hand = { turn: this.turn, entityId: u.id, skillInfo: null, effectList: [], buffHurtList: [], turnActionList: [] };
    if (this.pending.length) { this.hand.turnActionList.push(...this.pending); this.pending = []; }
    if (this.pendingBuffHurt) { this.hand.buffHurtList.push(...this.pendingBuffHurt); this.pendingBuffHurt = null; }
    this.hands.push(this.hand);
  }
  useSkill(u, skillId, type) {
    const info = { attackerId: u.id, skillId, cureRaw: 0, hurtRaw: 0, actionList: [], hurtList: [], buffHurtList: [], effectList: [], attackBack: [], attackMore: [] };
    const parent = this.skillInfo;
    if (parent && type === 2) parent.attackBack.push(info);
    else if (parent && type === 1) parent.attackMore.push(info);
    else if (parent) parent.attackMore.push(info);
    else if (this.hand && !this.hand.skillInfo) this.hand.skillInfo = info;
    else { this.newHand(u); this.hand.skillInfo = info; }
    this.skillStack.push(info);
    return info;
  }
  endSkill() { this.skillStack.pop(); }
  skillHurt(type, attacker, defender, value, extra = {}) {
    const info = this.skillInfo;
    if (!info) {
      this.buffHurtList().push({ defenderId: defender.id, buffId: 0, value: Math.round(value) * FP });
      return;
    }
    const h = { defenderId: defender.id, type, value: Math.round(value) * FP, share: [], actionShare: [] };
    const shield = this.shieldTotal(defender);
    if (shield > 0) h.shieldValue = shield * FP;
    if (extra.absorb) h.absorbValue = Math.round(extra.absorb) * FP;
    if (extra.bounce) h.bounceValue = Math.round(extra.bounce) * FP;
    info.hurtList.push(h);
  }
  addSkillValue(u, cure, hurt) {
    const info = this.skillInfo;
    if (info && info.attackerId === u.id) { info.cureRaw += Math.round(cure) * FP; info.hurtRaw += Math.round(hurt) * FP; }
    u.cure += cure; u.exportHurt += hurt;
  }

  // ----- properties -----
  // Entity.ChangeProperty: HP heals stop at max HP, damage goes through
  // shields first (unless ignored), NoDead marks keep 1 HP. Speed and max
  // HP changes are shown too.
  changeProperty(u, changer, p, value, allowOverflow = false) {
    value = Math.round(value);
    if (p === P_HP) {
      const before = u.cur[P_HP];
      if (value > 0) {
        if (allowOverflow) u.cur[P_HP] = before + value;
        else { if (before >= u.cur[P_MAXHP]) return 0; u.cur[P_HP] = Math.min(u.cur[P_MAXHP], before + value); }
      } else {
        let v = value;
        if (!(changer && changer.mark(M.IgnoreShield)) && !u.mark(M.ShieldInvalid) && v < 0) v = -this.shieldHurt(u, -v);
        u.cur[P_HP] = before + v;
        if (v < 0) {
          u.bearHurt += -v;
          if (u.cur[P_HP] < 1 && (u.mark(M.NoDead) || u.mark(M.NewNoDead))) {
            u.cur[P_HP] = 1;
            const nb = u.markBuff(M.NewNoDead);
            if (nb && nb.uses >= 0 && --nb.uses < 1) this.removeBuff(u, nb);
          }
        }
      }
      const delta = u.cur[P_HP] - before;
      if (delta) this.action(propertyAction(u.id, P_HP, delta * FP));
      return delta;
    }
    u.cur[p] = (u.cur[p] || 0) + value;
    if (p === P_MAXHP || p === P_SPEED) this.action(propertyAction(u.id, p, value * FP));
    if (p === P_MAXHP && u.cur[P_HP] > u.cur[P_MAXHP]) this.changeProperty(u, null, P_HP, u.cur[P_MAXHP] - u.cur[P_HP]);
    return value;
  }
  heal(attacker, target, value) {
    if (value <= 0 || target.dead) return 0;
    // Skill.DefenderCureOverFlow: mark 12 turns overheal into a shield.
    const of = target.markBuff(M.CureOverFlow);
    const over = value - (target.maxHp - target.hp);
    if (of && over > 0 && D.effects[of.effId]) {
      const sid = D.effects[of.effId][EF.int1];
      if (D.buffs[sid] && D.buffs[sid][BF.type] === 6) this.addBuff(target, { id: sid, caster: attacker, skillId: of.skillId, effId: of.effId, level: 1, value: over });
    }
    const got = this.changeProperty(target, attacker, P_HP, value);
    return got;
  }
  shieldTotal(u) { return u.buffs.filter((b) => b.type === 6 && !b.removed).reduce((n, b) => n + Math.max(0, b.shield || 0), 0); }
  shieldHurt(u, dmg) {
    for (const b of u.buffs.slice()) {
      if (dmg <= 0) break;
      if (b.type !== 6 || b.removed || !(b.shield > 0)) continue;
      const take = Math.min(b.shield, dmg);
      b.shield -= take; dmg -= take;
      this.action(propertyAction(u.id, P_SHIELD, -take * FP));
      if (b.shield <= 0) { this.removeBuff(u, b); this.fire(E.ShieldRemove, u.id, 0); }
    }
    return dmg;
  }

  // ----- death -----
  judgeIfDead(u, attacker, byBuff = false) {
    if (u.judging || u.dead || u.hp > 0) return;
    u.judging = true;
    this.action(lifeAction(u.id, byBuff ? 4 : 3, attacker ? attacker.id : 0));
    const by = attacker ? attacker.id : 0;
    this.fire(E.BeforeDeath, u.id, by);
    this.fire(E.BeforeDeathOnly, u.id, by);
    if (u.hp <= 0) {
      u.dead = true;
      u.deathTurn = this.turn;
      // Buffs end with the unit unless they stay after death.
      for (const b of u.buffs.slice()) if (!b.deadStay) this.removeBuff(u, b, false);
      this.fire(E.AfterDeath, u.id, by);
    }
    u.judging = false;
  }

  // ----- ranges (RangeMgr.GetTargets) -----
  targets(self, skillDefs, rangeId, targetId = 0) {
    const r = D.ranges[rangeId];
    if (!r || rangeId < 1) return [];
    const [camp, kind, cond, count, exclude, int1, int2, str] = r;
    let list;
    if (targetId > 0 && kind === 98) list = this.get(targetId) ? [this.get(targetId)] : [];
    else {
      const c = camp === 2 ? self.enemyCamp() : camp === 1 ? self.camp : 4;
      const all = this.camp(c);
      if (kind === 11 || kind === 12) {
        list = all.filter((u) => u.dead);
        if (kind === 12) list = list.filter((u) => u.deathTurn === this.turn);
      } else if (kind === 96) list = all.slice();
      else {
        const alive = all.filter((u) => u.alive());
        const defs = (skillDefs || []).map((id) => this.get(id)).filter((u) => u && u.alive());
        const line = (u) => Math.floor(u.grid / 3), row = (u) => u.grid % 3;
        const myRow = row(self);
        switch (kind) {
          case 97: list = alive.filter((u) => !(skillDefs || []).includes(u.id)); break;
          case 98: list = []; break;
          case 99: list = defs.filter((u) => c === 4 || u.camp === c); break;
          case 100: {
            const d = defs.filter((u) => c === 4 || u.camp === c);
            list = d.length ? [d.reduce((a, b) => (line(b) < line(a) ? b : a))] : [];
            break;
          }
          case 1: {
            list = [];
            for (let l = 0; l <= 2 && !list.length; l++) {
              const ln = alive.filter((u) => line(u) === l);
              if (ln.length) list = [ln.slice().sort((a, b) => Math.abs(row(a) - myRow) - Math.abs(row(b) - myRow) || row(a) - row(b))[0]];
            }
            break;
          }
          case 2: {
            list = [];
            for (let d = 0; d <= 2 && !list.length; d++) for (const rw of [myRow - d, myRow + d]) {
              const got = alive.filter((u) => row(u) === rw);
              if (got.length) { list = got; break; }
            }
            break;
          }
          case 3: case 4: {
            list = [];
            for (const l of kind === 3 ? [0, 1, 2] : [2, 1, 0]) { list = alive.filter((u) => line(u) === l); if (list.length) break; }
            break;
          }
          case 5: case 6: {
            const ls = kind === 5 ? [0, 1] : [1, 2];
            list = alive.filter((u) => ls.includes(line(u)));
            if (!list.length) list = alive.slice();
            break;
          }
          case 7: list = self.alive() ? [self] : []; break;
          case 9: case 10: case 13: {
            const key = kind === 10 ? line : row;
            const groups = {};
            for (const u of alive) (groups[key(u)] = groups[key(u)] || []).push(u);
            const ref = kind === 10 ? 0 : myRow;
            list = Object.entries(groups).sort((a, b) => b[1].length - a[1].length || Math.abs(a[0] - ref) - Math.abs(b[0] - ref))
              .map((x) => x[1])[0] || [];
            break;
          }
          default: list = alive.slice();
        }
      }
    }
    // RangeMgr.condition: exclusions, filters, sort, then random down to count.
    if (exclude === 1) list = list.filter((u) => u !== self);
    else if (exclude === 2) list = list.filter((u) => u.camp !== self.camp);
    else if (exclude === 3) list = list.filter((u) => u.camp === self.camp);
    const set = ints(str);
    switch (cond) {
      case 1: {
        const pct = (u) => (int1 === P_HP ? u.hp / Math.max(1, u.maxHp) : u.prop(int1) / Math.max(1, u.prop(int1, false)));
        const mode = Number(str) || 2;
        const key = mode <= 2 ? pct : (u) => u.prop(int1);
        list = list.slice().sort((a, b) => (mode === 1 || mode === 3 ? key(b) - key(a) : key(a) - key(b)));
        return list.slice(0, Math.max(1, count || 1));
      }
      case 2: list = list.filter((u) => set.includes(u.templateId)); break;
      case 3: { // RangeMgr.CompareBuffNum: per listed buff (or kind),
        // count >= n (str1 0), == n (str1 1) or <= n; int1 1 all of them.
        const n = Math.max(1, int2 || 1), mode = Number(r[8]) || 0;
        const ok = (u, k) => { const c2 = u.buffNum(k); return mode < 1 ? c2 >= n : mode === 1 ? c2 === n : c2 <= n; };
        list = list.filter((u) => (int1 === 1 ? set.every((k) => ok(u, k)) : set.some((k) => ok(u, k))));
        break;
      }
      case 4: list = list.filter((u) => (int1 === 1 ? !set.some((k) => u.buffs.some((b) => b.id === k && !b.removed)) : !set.every((k) => u.buffs.some((b) => b.id === k && !b.removed)))); break;
      case 5: list = list.filter((u) => set.includes(u.race)); break;
      case 6: list = list.filter((u) => set.includes(u.profession)); break;
      case 7: {
        const ref = Number(str);
        const val = (u) => (int1 === P_HP ? Math.floor(u.hp / Math.max(1, u.maxHp) * 10000) : u.prop(int1));
        // RangeMgr.CompareProperty: against the caster (str 0) or a value.
        list = list.filter((u) => {
          if (ref >= 1) { const a = val(u); return int2 > 1 ? a <= ref : a > ref; }
          const a = u.prop(int1), b = self.prop(int1);
          return int2 > 1 ? b <= a : a < b;
        });
        break;
      }
      default: break;
    }
    list = list.slice();
    const n = Math.max(1, count || 1);
    while (list.length > n) list.splice(rnd(list.length), 1);
    return list;
  }

  // ----- conditions (ConditionMgr.IsMeet) -----
  meets(self, conds, targetId = 0, defs = null) {
    const s = String(conds || '');
    if (!s || s === '0') return true;
    if (s.includes('-')) return ints(s, '-').some((id) => id <= 0 || this.meetOne(self, id, targetId, defs));
    return ints(s).every((id) => id <= 0 || this.meetOne(self, id, targetId, defs));
  }
  meetOne(self, id, targetId, defs) {
    const c = D.conditions[id];
    if (!c) return false;
    const [type, range, all, int1, int2, str] = c;
    const list = type === 4 || type === 6 ? [] : this.targets(self, defs, range, targetId);
    const cmp = (n) => (int1 === 0 ? n > int2 : int1 === 1 ? n < int2 : int1 === 2 ? n >= int2 : int1 === 3 ? n <= int2 : n === int2);
    switch (type) {
      case 0: return cmp(list.length);
      case 1: {
        let res = false;
        for (const u of list) {
          const r = Math.floor(u.hp / Math.max(1, u.maxHp) * 10000);
          if (int1 === 1) { if (all === 1) return r <= int2; if (r > int2) return true; res = false; }
          else { if (all !== 1) return r <= int2; if (r > int2) return false; res = true; }
        }
        return res;
      }
      case 2: {
        let res = false;
        for (const u of list) {
          const a = self.prop(int1), b = u.prop(int1);
          const ok = int2 === 1 ? a > b : int2 === 2 ? a >= b : int2 === 3 ? a < b : a <= b;
          if (all === 1) { if (!ok) return false; res = true; } else if (ok) return true;
        }
        return res;
      }
      case 3: {
        const set = ints(str);
        for (const u of list) {
          const single = int1 !== 1;
          let ok = !single;
          for (const k of set) {
            const n = u.buffNum(k);
            const has = int2 > 0 ? n >= int2 : n <= int2;
            if (single && has) { ok = true; break; }
            if (!single && !has) { ok = false; break; }
          }
          if (all === 1 && !ok) return false;
          if (all !== 1 && ok) return true;
        }
        return all === 1;
      }
      case 4: return rnd(10000) <= int1;
      case 5: {
        const a = this.targets(self, null, range, 0).length, b = this.targets(self, null, int1, 0).length;
        return int2 === 2 ? a >= b : int2 === 1 ? a > b : int2 === 3 ? a < b : a <= b;
      }
      case 6: {
        const arr = ints(str);
        if (!arr.length) return false;
        const okStar = int1 < 1 ? self.star === arr[0] : int1 === 1 ? self.star > arr[0] : self.star < arr[0];
        if (!okStar) return false;
        if (arr.length < 2) return true;
        return int2 < 1 ? self.quality === arr[1] : int2 === 1 ? self.quality > arr[1] : self.quality < arr[1];
      }
      default: return false;
    }
  }

  // ----- buffs -----
  // BaseBuff.GetStrValue: "v" or "who+prop+now(+ratio)": who 1 the owner,
  // 2 the caster, else a range; now 1 the current value, else the
  // initial one; ratio per 10000.
  strValue(b, s) {
    const a = ints(s);
    if (!a.length) return 0;
    if (a.length === 1) return a[0];
    let who = a[0] === 1 ? b.owner : a[0] === 2 ? b.caster : this.targets(b.owner, null, a[0], b.caster ? b.caster.id : 0)[0];
    if (!who) return 0;
    const v = who.prop(a[1], a[2] === 1);
    return a.length >= 4 ? v * a[3] / 10000 : v * a[2] / 10000;
  }
  addBuff(owner, info) {
    const bean = D.buffs[info.id];
    if (!bean || !owner) return null;
    if (owner.dead && bean[BF.type] !== 3) return null;
    const type = bean[BF.type];
    if (type === 2 && ((owner.mark(M.SkillInvincible) && bean[BF.int1] === M.SkillInvincible) || (owner.mark(M.AttackBack) && bean[BF.int1] === M.AttackBack))) return null;
    for (const im of owner.buffs) {
      if (im.type !== 4 || im.removed) continue;
      if (ints(im.bean[BF.str1]).some((k) => isTypeOrId(info.id, k))) {
        if (bean[BF.number] > 0 || bean[BF.show]) this.special(owner.id, VIEW.Immune);
        return null;
      }
    }
    let ok;
    if (bean[BF.overlay] === 2) { for (const x of owner.buffs.slice()) if (x.id === info.id) this.removeBuff(owner, x); ok = true; }
    else if (bean[BF.overlay] === 1) ok = owner.buffNum(info.id) < Math.max(1, bean[BF.addMax]);
    else ok = !owner.buffs.some((x) => x.id === info.id && !x.removed);
    const mutex = ints(bean[BF.mutex]);
    if (mutex.length > 1) {
      for (const x of owner.buffs.slice()) {
        const m2 = ints(x.bean[BF.mutex]);
        if (m2.length < 2 || m2[0] !== mutex[0] || x.removed) continue;
        if (m2[1] < mutex[1]) this.removeBuff(owner, x); else ok = false;
      }
    }
    if (!ok) return null;
    const b = {
      id: info.id, bean, type, time: bean[BF.time], owner, caster: info.caster || owner, skillId: info.skillId || 0, effId: info.effId || 0,
      level: info.level || 1, value: info.value || 0, int1: bean[BF.int1], int2: bean[BF.int2], deadStay: bean[BF.deadStay] === 1,
      left: 0, applied: false, delta: 0, removed: false,
    };
    owner.buffs.push(b);
    if (bean[BF.show]) this.action(buffAction(owner.id, b.id, owner.buffNum(b.id)));
    this.onAdd(b);
    if (!b.removed) this.fire(E.AddBuff, owner.id, b.caster.id, null, null, b.id);
    return b;
  }
  onAdd(b) {
    const u = b.owner;
    if (b.type === 2) {
      b.hits = b.int2 > 0 ? b.int2 : 0;
      if (b.int1 === M.NewNoDead) { const n = Number(b.bean[BF.str2]); b.uses = n > 0 ? n : -1; }
      if (b.int1 === M.DamageLimit) b.limit = this.strValue(b, b.bean[BF.str1]);
    } else if (b.type === 6) {
      const mode = Number(b.bean[BF.str3]) || 0;
      b.shield = Math.round(mode === 1 ? b.value * (ints(b.bean[BF.str2])[0] || 0) / 10000 : this.strValue(b, b.bean[BF.str1]));
      if (b.shield > 0) this.action(propertyAction(u.id, P_SHIELD, b.shield * FP));
    } else if (b.type === 7) {
      const effId = b.int1, ef = D.effects[effId];
      if (ef && ef[EF.trigger] > 0 && D.triggers[ef[EF.trigger]]) {
        b.entry = { unit: u, effId, level: b.level, triggerId: ef[EF.trigger], count: 0, roundCount: 0, buff: b };
        this.register(D.triggers[ef[EF.trigger]][0], b.entry);
      }
    } else if (b.type === 8) {
      this.disperse(u, ints(b.bean[BF.str1])[0] || 1, b.int2, b.caster);
      this.removeBuff(u, b);
      return;
    }
    b.left = b.bean[BF.turn] > 0 ? b.bean[BF.turn] : INF;
    if ([0, 10, 1, 11, 4].includes(b.time)) this.applyTick(b, true, false);
  }
  // BaseBuff.apply: timing by t_effect_type (0/10 on add and own turns,
  // 1/11 on add and global turns, 2/12 own turns, 3/13 global turns,
  // 4 always); each application uses one turn; past the last it ends.
  applyTick(b, onAdd, selfTurn) {
    if (b.removed) return;
    const t = b.time % 10 === b.time || b.time >= 10 ? b.time % 10 : b.time;
    let go;
    switch (b.time) {
      case 0: case 10: go = onAdd || selfTurn; break;
      case 1: case 11: go = onAdd || !selfTurn; break;
      case 2: case 12: go = !onAdd && selfTurn; break;
      case 3: case 13: go = !onAdd && !selfTurn; break;
      case 4: go = true; break;
      default: go = false;
    }
    void t;
    if (!go) return;
    if (b.left !== INF) b.left--;
    if (b.left >= 0) this.applyEffect(b, onAdd);
    else this.removeBuff(b.owner, b);
  }
  applyEffect(b, onAdd) {
    const u = b.owner;
    switch (b.type) {
      case 1: return this.applyProperty(b);
      case 3: return this.applyRevive(b);
      case 9: return this.applyChangeHp(b);
      default: void onAdd;
    }
  }
  // PropertyBuff: a stat change applied once (undone at the end), or
  // HP damage / heal applied at every tick.
  applyProperty(b) {
    const u = b.owner, c = b.caster || u;
    const prop = b.int1, mode = b.int2;
    if (b.applied && prop !== P_HP) return;
    b.applied = true;
    let v = this.strValue(b, b.bean[BF.str1]);
    let isHp = false;
    if (prop === P_HP) {
      if (mode < 0) {
        v *= 1 + R(c.prop(14));
        if (mode === -3) { const d = Number(b.bean[BF.str3]) / 10000; v = v * c.level / (d > 0 ? d : 1); }
        else if (mode === -2) v *= Math.abs(1 + R(c.prop(33)));
        v += c.prop(15);
      } else if (mode === 2) {
        v *= (1 + R(u.prop(27))) * (1 + R(c.prop(26)));
        if (u.mark(M.BeCureFreeze)) v = 0;
        isHp = true;
      }
    }
    const cap = ints(b.bean[BF.str2]);
    if (cap.length > 3) {
      const who = cap[0] === 1 ? u : cap[0] === 2 ? c : this.targets(u, null, cap[0], c.id)[0];
      if (who) v = Math.min(v, who.prop(cap[1], cap[2] === 1) * cap[3] / 10000);
    }
    if (mode < 0) v = -v;
    v = Math.round(v);
    if (prop === P_HP) {
      if (v < 0 && u.mark(M.BuffInvincible)) v = 0;
      if (v > 0 && isHp) this.fire(E.BeforeCure, u.id, 0, null, null, b.id);
      if (b.bean[BF.number] > 0) this.buffHurtList().push({ defenderId: u.id, buffId: b.id, value: v * FP, ...(this.shieldTotal(u) > 0 ? { shieldValue: this.shieldTotal(u) * FP } : {}) });
      if (v > 0) { const got = this.heal(c, u, v); c.cure += got; }
      else if (v < 0) {
        const got = -this.changeProperty(u, c, P_HP, v);
        c.exportHurt += got;
        this.judgeIfDead(u, c, true);
      }
      return;
    }
    b.delta = v;
    this.changeProperty(u, c, prop, v);
  }
  applyRevive(b) {
    const u = b.owner;
    if (u.mark(M.ReviveFree) || u.hp > 0) return;
    const a = ints(b.bean[BF.str1]);
    const who = a[0] === 1 ? u : b.caster || u;
    let hp = Math.round(who.prop(a[1] || 0, true) * (a[2] || 0) / 10000);
    hp = Math.max(1, Math.min(hp, u.maxHp));
    u.cur[P_HP] = hp;
    u.dead = false;
    // Entity round on revive: the team's round (EntityMgr.GetTeamRound).
    u.round = Math.max(1, ...this.camp(u.camp).filter((x) => x !== u && x.alive()).map((x) => x.round));
    this.action(lifeAction(u.id, 2, (b.caster || u).id, hp * FP));
    for (const x of u.buffs.slice()) if (x !== b) this.removeBuff(u, x, false);
    this.fire(E.AfterRevive, u.id, 0);
  }
  applyChangeHp(b) {
    const u = b.owner, c = b.caster || u;
    let delta = u.maxHp * b.int1 / 10000 - u.hp;
    if (delta >= 0) {
      if (b.int2 === 1) delta *= (1 + R(u.prop(27))) * (1 + R(c.prop(26)));
      if (u.mark(M.BeCureFreeze)) delta = 0;
    } else if (u.mark(M.BuffInvincible)) delta = 0;
    delta = Math.round(delta);
    if (!delta) return;
    if (b.bean[BF.number] > 0) this.buffHurtList().push({ defenderId: u.id, buffId: b.id, value: delta * FP });
    this.changeProperty(u, c, P_HP, delta);
    this.judgeIfDead(u, c, true);
  }
  removeBuff(u, b, triggerEvent = true) {
    if (!b || b.removed) return;
    b.removed = true;
    const i = u.buffs.indexOf(b);
    if (i >= 0) u.buffs.splice(i, 1);
    if (b.type === 1 && b.applied && b.int1 !== P_HP && b.delta) this.changeProperty(u, b.caster, b.int1, -b.delta);
    if (b.type === 6 && b.shield > 0) this.action(propertyAction(u.id, P_SHIELD, -b.shield * FP));
    if (b.type === 7 && b.entry) this.unregister(b.entry);
    if (b.bean[BF.show]) this.action(buffAction(u.id, b.id, u.buffNum(b.id)));
    if (triggerEvent && !u.dead) this.fire(E.RemoveBuff, u.id, b.caster ? b.caster.id : 0, null, null, b.id);
  }
  // BuffMgr.Disperse: removes dispellable buffs of a kind (count <= 0: all).
  disperse(u, kind, count, by) {
    let n = 0;
    for (const b of u.buffs.slice().reverse()) {
      if (count > 0 && n >= count) break;
      if (b.removed || b.bean[BF.disperse] !== 1 || !isTypeOrId(b.id, kind)) continue;
      this.removeBuff(u, b);
      n++;
    }
    if (n) this.fire(E.DisperseBuff, u.id, by ? by.id : 0);
    return n;
  }
  turnStart(u, selfTurn) { for (const b of u.buffs.slice().reverse()) if (!u.dead || b.deadStay) this.applyTick(b, false, selfTurn); }
  turnEnd(u) { for (const b of u.buffs.slice().reverse()) if (b.left < 1 && b.time >= 10) this.removeBuff(u, b); }
  onBeHit(u) {
    for (const b of u.buffs.slice()) {
      if (b.type !== 2 || b.removed || !(b.hits > 0)) continue;
      if (--b.hits < 1) this.removeBuff(u, b);
    }
  }

  // ----- triggers (TriggerMgr) -----
  register(evt, entry) {
    if (!this.events.has(evt)) this.events.set(evt, []);
    this.events.get(evt).push(entry);
  }
  unregister(entry) { for (const l of this.events.values()) { const i = l.indexOf(entry); if (i >= 0) l.splice(i, 1); } }
  initPassives(u) {
    if (u.dead) return;
    for (const skillId of u.skills) {
      const sk = D.skills[skillId];
      if (!sk || sk[SK.type] >= 0 || !sk[SK.ce]) continue;
      const level = u.skillLevel(skillId);
      const groups = String(sk[SK.ce]).split(';').map((g) => ints(g));
      const g = groups.find((x) => x.length && this.meets(u, String(x[0]), 0, null));
      if (!g) continue;
      for (const effId of [...g.slice(2), ...(u.extraEffects[skillId] || [])]) {
        const ef = D.effects[effId];
        if (!ef || !(ef[EF.trigger] > 0) || !D.triggers[ef[EF.trigger]]) continue;
        this.register(D.triggers[ef[EF.trigger]][0], { unit: u, effId, skillId, level, triggerId: ef[EF.trigger], count: 0, roundCount: 0 });
      }
    }
  }
  fire(evt, selfId, targetId = 0, defs = null, missed = null, param = -1) {
    const list = this.events.get(evt);
    if (!list || !list.length || this.depth > 40) return false;
    this.depth++;
    let any = false;
    for (const entry of list.slice()) {
      const ef = D.effects[entry.effId];
      const tr = D.triggers[entry.triggerId];
      if (!ef || !tr) continue;
      if (ef[EF.count] > 0 && entry.count >= ef[EF.count]) continue;
      if (ef[EF.roundCount] > 0 && entry.roundCount >= ef[EF.roundCount]) continue;
      const owner = entry.unit;
      const [, trRange, i1, i2, deadOk, freezeOk] = tr;
      if (freezeOk < 1 && owner.mark(M.TriggerFreeze)) continue;
      if (deadOk < 1 && owner.dead) continue;
      const tgt = targetId > 0 ? targetId : owner.id;
      let ok = true;
      switch (evt) {
        case 1: case 2: case 3: case 4: case 5: case 6: case 16: case 19: case 24: case 25:
          ok = i1 < 1 || i1 === param; break;
        case 8: {
          const s = this.get(selfId);
          ok = !!s && Math.floor(s.hp / Math.max(1, s.maxHp) * 10000) < i1; break;
        }
        case 9: ok = isTypeOrId(param, i1) && (this.get(selfId) ? this.get(selfId).buffNum(i1) >= i2 : false); break;
        case 10: case 11: { const s = this.get(selfId); ok = !!s && s.round >= i1 && s.round <= i2; break; }
        case 13: ok = param > 0 && i1 === param; break;
        case 14: {
          const s = this.get(i1 > 0 ? tgt : selfId);
          ok = !!s && param / Math.max(1, s.maxHp) * 10000 >= i2; break;
        }
        case 21: ok = param > 0 && i1 === param; break;
        case 100: case 101: {
          const s = this.get(tgt);
          if (i1 === 1) ok = !!s && s.race === i2;
          else if (i1 === 2) ok = !!s && s.profession === i2;
          break;
        }
        default: break;
      }
      if (!ok) continue;
      if (trRange > 0 && !this.targets(owner, null, trRange, tgt).some((u) => u.id === selfId)) continue;
      const info = { unit: owner, effId: entry.effId, skillId: entry.skillId || 0, level: entry.level || 1, targetId: tgt, defs, missed };
      if (this.doEffect(info, evt, null)) { entry.count++; entry.roundCount++; any = true; }
    }
    this.depth--;
    return any;
  }

  // ----- effects (Skill.DoEffect) -----
  doEffect(info, trigger, skill) {
    const ef = D.effects[info.effId];
    if (!ef) return false;
    const att = info.unit;
    if (ef[EF.condType] !== 1 && !this.meets(att, ef[EF.conds], info.targetId, info.defs)) return false;
    const targets = this.targets(att, info.defs, ef[EF.range], info.targetId);
    if (!targets.length) return false;
    const lv = Math.max(0, (info.level || 1) - 1);
    let done = false;
    const hits = [];
    for (const t of targets) {
      if (info.missed && info.missed.includes(t.id)) continue;
      if (ef[EF.condType] === 1 && !this.meets(att, ef[EF.conds], t.id, info.defs)) continue;
      let prob = ef[EF.prob] + ef[EF.probGrow] * lv;
      if (ef[EF.hit]) {
        // Control hit (22) against control resistance (23), capped.
        if (!t.mark(M.IgnoreMianKong)) {
          const lost = t.maxHp > 0 ? t.prop(58) / t.maxHp * t.prop(57) : 0;
          prob = ef[EF.prob] * (10000 + att.prop(22) - t.prop(23) - lost) / 10000;
        } else prob = ef[EF.prob] * (10000 + att.prop(22)) / 10000;
        prob = Math.min(Math.floor(prob), CONTROL_HIT_CAP);
      }
      if (prob < 10000 && !willOccur(prob)) {
        if (ef[EF.hit] && ef[EF.show] < 1) this.special(t.id, VIEW.Resist);
        continue;
      }
      done = true;
      const value = skill ? skill.results.reduce((n, r) => n + r.value, 0) : 0;
      const casterFor = (flag) => (flag === 1 ? t : att);
      switch (ef[EF.eff]) {
        case 1:
          for (const id of ints(ef[EF.buff])) this.addBuff(t, { id, caster: casterFor(ef[EF.int1]), skillId: info.skillId, effId: info.effId, level: info.level, value });
          for (const id of ints(ef[EF.str])) this.addBuff(att, { id, caster: casterFor(ef[EF.int2]), skillId: info.skillId, effId: info.effId, level: info.level, value });
          break;
        case 2: { // Absorb a property
          const p = ef[EF.int1];
          const v = Math.round(t.prop(p, true) * ef[EF.int2] / 10000);
          if (p === P_HP) this.skillHurt(H.Absorb, att, t, v);
          this.changeProperty(t, att, p, -v);
          if (p === P_HP) this.heal(att, att, v); else this.changeProperty(att, att, p, v);
          this.judgeIfDead(t, att);
          break;
        }
        case 3: this.disperse(t, ef[EF.int1] || 1, ef[EF.int2], att); break;
        case 4: { // Splash damage, a share of the skill's main value
          this.fire(E.BeforeBeAttack, t.id, att.id, info.defs, info.missed, info.skillId);
          const r = this.hurt(att, t, info.skillId, (ef[EF.val] / 10000) * (skill ? skill.value : 0), null);
          if (r) hits.push(r);
          if (skill && !skill.defs.includes(t.id)) skill.defs.push(t.id);
          break;
        }
        case 5: { // Extra effects for skills
          const skills = ints(ef[EF.str1]), effs = ints(ef[EF.str]);
          for (const s of skills) t.extraEffects[s] = ef[EF.int3] === 1 ? effs.slice() : [...(t.extraEffects[s] || []), ...effs];
          break;
        }
        case 6: { // Steal positive buffs
          let n = 0;
          for (const b of t.buffs.slice()) {
            if (n >= Math.max(1, ef[EF.int1])) break;
            if (b.removed || b.bean[BF.steal] !== 1 || b.bean[BF.debuff] === 1) continue;
            this.removeBuff(t, b);
            this.addBuff(att, { id: b.id, caster: att, skillId: info.skillId, effId: info.effId, level: info.level });
            n++;
          }
          break;
        }
        case 7: { // Change a skill
          const olds = ints(ef[EF.str1]);
          const i = t.skills.findIndex((s) => olds.includes(s));
          if (i >= 0 && D.skills[ef[EF.int2]]) t.skills[i] = ef[EF.int2];
          break;
        }
        case 9: { // Change buff turns
          const kinds = ints(ef[EF.str]);
          for (const b of t.buffs) {
            if (b.removed || b.left === INF || !kinds.some((k) => isTypeOrId(b.id, k))) continue;
            if (ef[EF.int1] <= 0 && b.bean[BF.disperse] !== 1) continue;
            b.left += ef[EF.int2];
            if (b.left <= 0) this.removeBuff(t, b);
          }
          break;
        }
        case 10: // Spread the caster's debuffs
          for (const b of att.buffs.slice()) if (!b.removed && b.bean[BF.debuff] === 1) this.addBuff(t, { id: b.id, caster: att, skillId: info.skillId, effId: info.effId, level: info.level });
          break;
        default: break;
      }
    }
    for (const r of hits) this.afterHit(att, r, info);
    return done;
  }
  afterHit(att, r, info) {
    const t = r.target;
    if (r.crit) {
      this.fire(E.AfterCrit, att.id, t.id, info.defs, info.missed, info.skillId);
      this.fire(E.AfterBeCrit, t.id, att.id, info.defs, info.missed, info.skillId);
    } else this.fire(E.AttackNotCrit, att.id, t.id, info.defs, info.missed, info.skillId);
    this.fire(E.AfterBeAttack, t.id, att.id, info.defs, info.missed, info.skillId);
    this.onBeHit(t);
    this.judgeIfDead(t, att);
  }

  // ----- damage and heal (Skill.hurtTarget / cureTarget / directHurtTarget) -----
  hurt(att, t, skillId, value, effId) {
    if (!t || t.dead) return null;
    const pen = 1 - R(att.prop(7));
    let ratio = t.prop(P_DEF) * pen / (20 * t.level + 180);
    if (ratio > 0.9) ratio = 0.9;
    let atk = att.prop(P_ATK);
    const ef = effId ? D.effects[effId] : null;
    if (ef && ef[EF.int1] === 1) {
      const a = ints(ef[EF.str]);
      const who = this.targets(att, null, a[0], t.id)[0];
      if (who) atk = who.prop(a.length > 1 ? a[1] : P_ATK, a.length > 2 ? a[2] === 1 : true);
    }
    let dmg = atk * (1 - ratio);
    if (dmg < 1) dmg = 1;
    dmg *= value / 10000;
    let crit = false;
    if (!att.mark(M.BaoJiFreeze) && !t.mark(M.BaoJiFreezeDef) && willOccur(att.prop(20) - t.prop(21))) {
      crit = true;
      dmg *= R(att.prop(5));
    }
    const race = t.race >= 2 && t.race <= 4 ? 50 + t.race : 51;
    const prof = t.profession === 2 ? 42 : t.profession === 3 ? 43 : 41;
    dmg *= (1 + R(att.prop(race))) * (1 + R(att.prop(prof)));
    const lostA = att.maxHp > 0 ? (att.maxHp - att.hp) / att.maxHp : 0;
    dmg *= 1 + R(Math.min(att.prop(16) * lostA, att.prop(17)) + att.prop(18));
    const lostT = t.maxHp > 0 ? (t.maxHp - t.hp) / t.maxHp : 0;
    const capLow = t.prop(56) >= 10000 ? 9999 : t.prop(56);
    dmg *= 1 - R(Math.min(t.prop(55) * lostT, capLow));
    dmg *= 1 + R(att.prop(28) - Math.min(t.prop(29), 10000));
    dmg *= 1 + R(att.prop(11) - t.prop(10));
    const up = att.prop(30), down = att.prop(31);
    if (up + down >= 1) dmg *= 1 + R(rnd(up + down) - down);
    this.fire(E.BeforeSkillHurt, t.id, att.id, null, null, Math.floor(dmg));
    dmg *= (1 + R(att.prop(33) - t.prop(32))) * (1 + R(att.prop(35) - t.prop(34)));
    dmg = Math.max(1, Math.floor(dmg));
    if (!att.mark(M.IgnoreImmuneShield) && t.mark(M.SkillInvincible) && !t.mark(M.ImmuneShieldInvalid)) {
      this.skillHurt(H.Immune, att, t, 0);
      this.fire(E.ImmuneShieldRemove, t.id, att.id);
      dmg = 0;
    }
    if (att.dmgMul !== 1 && dmg > 0) dmg = Math.floor(dmg * att.dmgMul);
    const maxDmg = att.prop(59);
    if (maxDmg > 0 && dmg > maxDmg) dmg = maxDmg;
    const steal = Math.floor(dmg * att.prop(6) / 10000);
    let bounce = dmg * t.prop(12) / 10000;
    const bCap = t.prop(13) / 10000 * t.maxHp;
    if (bounce > bCap) bounce = bCap;
    if (bounce < 0) bounce = 0;
    let fanTan = dmg * t.prop(60) / 10000;
    const fCap = t.prop(61) / 10000 * t.maxHp;
    if (fanTan > fCap && fCap !== 0) fanTan = fCap;
    if (fanTan < 0) fanTan = 0;
    let real = dmg - fanTan;
    const lim = t.markBuff(M.DamageLimit);
    if (lim && lim.limit > 0 && real > lim.limit) real = lim.limit;
    real = Math.max(0, Math.floor(real));
    const ignore = att.mark(M.IgnoreShield) || t.mark(M.ShieldInvalid);
    const type = ignore ? (crit ? H.IgnoreHurtCrit : H.IgnoreHurt) : (crit ? H.Crit : H.Hurt);
    // Shown value: the full hit; the HP lost stops at 0.
    this.skillHurt(dmg === 0 && real === 0 && t.mark(M.SkillInvincible) ? H.Immune : type, att, t, real, { absorb: steal, bounce: Math.floor(bounce + fanTan) });
    this.addSkillValue(att, 0, real);
    if (att.camp === 1 && this.audit.length < 40) this.audit.push(`${att.templateId}>${t.templateId} skill ${skillId} coef ${Math.round(value)} atk ${Math.round(atk)} def ${Math.round(t.prop(P_DEF))} lv ${t.level} red ${Math.round(ratio * 100)}% crit ${crit ? 1 : 0} critDmg ${att.prop(5)} dmg ${real}`);
    if (real > 0) this.changeProperty(t, att, P_HP, -real);
    if (real > 0) this.fire(E.BeHurt, t.id, att.id);
    const back = Math.floor(bounce + fanTan);
    if (back > 0 && !att.dead) { this.changeProperty(att, t, P_HP, -back); }
    if (steal > 0 && effId) { const got = this.heal(att, att, steal); att.cure += got; }
    return { target: t, crit, value: real };
  }
  cure(att, t, value, skillId) {
    if (!t || t.dead) return;
    let v = att.prop(P_ATK) * att.dmgMul * value / 10000 * (1 + R(t.prop(27))) * (1 + R(att.prop(26)));
    v = Math.floor(v);
    if (t.mark(M.BeCureFreeze)) { this.skillHurt(H.CureFreeze, att, t, v); return; }
    this.skillHurt(H.Cure, att, t, v);
    this.addSkillValue(att, v, 0);
    this.heal(att, t, v);
  }
  directHurt(att, t) {
    if (!t || t.dead) return null;
    let v = Math.floor(att.prop(P_ATK) * att.dmgMul);
    if (t.mark(M.ArtifactInvincible)) v = 0;
    this.skillHurt(H.Hurt, att, t, v);
    this.addSkillValue(att, 0, v);
    this.changeProperty(t, att, P_HP, -v);
    return { target: t, crit: false, value: v };
  }

  // ----- skills (Skill.Excute) -----
  coldSkill(u) {
    if (u.mark(M.ActionFreeze)) return 0;
    if (u.mark(M.SkillFreeze) || u.mark(M.Taunt) || u.mark(M.EnemyLoss) || u.mark(M.Friend2Enemy)) return NORMAL_SKILL;
    for (const id of u.skills) {
      if (id === NORMAL_SKILL) continue;
      const sk = D.skills[id];
      if (!sk || sk[SK.type] < 0 || sk[SK.cold] < 1) continue;
      const first = Math.max(1, sk[SK.first]);
      if (u.round >= first && (u.round - first) % sk[SK.cold] === 0) return id;
    }
    return NORMAL_SKILL;
  }
  execSkill(att, skillId, level, type = 0, pointTarget = 0, moreTag = -1, backTag = -1) {
    const sk = D.skills[skillId];
    if (!sk || att.dead || this.over()) return;
    this.useSkill(att, skillId, type);
    const s = { skillId, level, att, main: sk[SK.main], effects: [], defs: [], missed: [], results: [], value: 0 };
    // calculateDefenders: the first condition group that holds.
    const groups = String(sk[SK.ce] || '').split(';').map((g) => ints(g)).filter((g) => g.length >= 2);
    const g = groups.find((x) => this.meets(att, String(x[0]), 0, null)) || groups[0];
    if (g) {
      s.effects = [...g.slice(2), ...(att.extraEffects[skillId] || [])];
      let defs;
      const hostile = s.main === 0 || s.main === 2;
      if (pointTarget > 0 && this.get(pointTarget) && this.get(pointTarget).alive()) defs = [this.get(pointTarget)];
      else if (hostile && att.mark(M.Friend2Enemy)) { const l = this.aliveIn(att.camp).filter((u) => u !== att); defs = l.length ? [l[rnd(l.length)]] : []; }
      else if (hostile && att.mark(M.EnemyLoss)) { const l = this.aliveIn(att.enemyCamp()); defs = l.length ? [l[rnd(l.length)]] : []; }
      else if (hostile && att.mark(M.Taunt)) {
        const tb = att.markBuff(M.Taunt);
        defs = tb && tb.caster && tb.caster.alive() ? [tb.caster] : this.targets(att, null, g[1], 0);
      } else defs = this.targets(att, null, g[1], 0);
      s.defs = defs.map((u) => u.id);
    }
    // judgeMingZhong: dodge (hit 24 against dodge 25) for damage skills.
    if (s.main === 0) {
      for (const id of s.defs) {
        const t = this.get(id);
        if (t && t.camp !== att.camp && !willOccur(att.prop(24) - t.prop(25))) { s.missed.push(id); this.skillHurt(H.Miss, att, t, 0); }
      }
    }
    // beforeSkill
    this.fire(E.BeforeAttack, att.id, 0, s.defs, s.missed, skillId);
    if (s.main === 0 || s.main === 2) for (const id of s.defs) if (!s.missed.includes(id)) this.fire(E.BeforeBeAttack, id, att.id, s.defs, s.missed, skillId);
    this.skillEffects(s, true);
    this.doSkill(s);
    this.skillEffects(s, false);
    this.afterSkill(s, type, moreTag, backTag);
    this.endSkill();
  }
  skillEffects(s, before) {
    for (const effId of s.effects) {
      const ef = D.effects[effId];
      if (!ef || ef[EF.type] !== (before ? 2 : 3)) continue;
      this.doEffect({ unit: s.att, effId, skillId: s.skillId, level: s.level, targetId: 0, defs: s.defs, missed: s.missed }, -1, s);
    }
  }
  doSkill(s) {
    const mainId = s.effects.find((id) => D.effects[id] && D.effects[id][EF.type] === 1);
    if (!mainId) return;
    const ef = D.effects[mainId];
    s.value = ef[EF.val] + s.level * ef[EF.valGrow];
    if (s.value <= 0) return;
    for (const id of s.defs) {
      const t = this.get(id);
      if (!t) continue;
      if (s.main === 2) { const r = this.directHurt(s.att, t); if (r) s.results.push(r); }
      else if (s.main === 1) this.cure(s.att, t, s.value, s.skillId);
      else if (s.main === 0 && !s.missed.includes(id)) {
        let value = s.value;
        // int1 2: more damage by a property ("who+prop+ratio", 58 = HP lost).
        if (ef[EF.int1] === 2 && ef[EF.str]) {
          const a = ints(ef[EF.str]);
          const who = a[0] === 1 ? s.att : t;
          const pv = a[1] === 58 ? who.prop(58) / Math.max(1, who.maxHp) : who.prop(a[1]);
          value += pv * (a[2] || 0);
        }
        const r = this.hurt(s.att, t, s.skillId, value, mainId);
        if (r) s.results.push(r);
      }
    }
  }
  afterSkill(s, type, moreTag, backTag) {
    const att = s.att;
    this.fire(E.AfterSkillBeforeTargetDead, att.id, 0, s.defs, s.missed, s.skillId);
    if (s.main === 0 || s.main === 2) {
      for (const id of s.defs) {
        const t = this.get(id);
        if (!t) continue;
        if (!s.missed.includes(id)) {
          const r = s.results.find((x) => x.target === t);
          if (r) {
            if (r.crit) {
              this.fire(E.AfterCrit, att.id, t.id, s.defs, s.missed, s.skillId);
              this.fire(E.AfterBeCrit, t.id, att.id, s.defs, null, s.skillId);
            } else this.fire(E.AttackNotCrit, att.id, t.id, s.defs, s.missed, s.skillId);
            this.fire(E.AfterBeAttack, t.id, att.id, s.defs, s.missed, s.skillId);
          }
        }
        this.onBeHit(t);
        this.judgeIfDead(t, att);
      }
    }
    const tags = ints(D.skills[s.skillId][SK.tag]);
    for (const tag of tags) this.fire(E.SkillEndTag, att.id, 0, s.defs, s.missed, tag);
    this.fire(E.AfterAttack, att.id, 0, s.defs, s.missed, s.skillId);
    // Counter-attacks (mark 10) of the units hit by a normal action.
    for (const id of s.defs) {
      const t = this.get(id);
      if (!t || t.dead || s.missed.includes(id) || type !== 0 || t.camp === att.camp || att.type === 3) continue;
      if (!t.mark(M.AttackBack) || t.mark(M.ActionFreeze) || att.mark(M.UnFightBack) || att.dead) continue;
      const mb = t.markBuff(M.AttackBack);
      const a = ints(mb.bean[BF.str1]);
      const backId = a[0] > 0 ? a[0] : NORMAL_SKILL;
      for (const e of ints(mb.bean[BF.str2])) this.doEffect({ unit: t, effId: e, skillId: backId, level: 1, targetId: att.id }, -1, null);
      this.execSkill(t, backId, t.skillLevel(backId), 2, att.id, moreTag, a[1] || backTag);
    }
    // Extra attacks (mark 11).
    let guard = 0;
    while (type === 0 && att.alive() && guard++ < 3 && !att.mark(M.ActionFreeze) && !att.mark(M.EnemyLoss) && !att.mark(M.Friend2Enemy)) {
      const mb = att.markBuff(M.AttackMore);
      if (!mb || !this.aliveIn(att.enemyCamp()).length) break;
      const a = ints(mb.bean[BF.str1]);
      const moreId = a[0] > 0 ? a[0] : s.skillId;
      this.removeBuff(att, mb);
      for (const e of ints(mb.bean[BF.str2])) this.doEffect({ unit: att, effId: e, skillId: moreId, level: 1, targetId: att.id }, -1, null);
      this.execSkill(att, moreId, att.skillLevel(moreId), 1, 0, a[1] || moreTag, backTag);
    }
    if (type === 0) this.fire(E.AfterAllAttack, att.id, 0, s.defs, s.missed, s.skillId);
    // Skill-only buffs end with the skill.
    for (const u of this.units) for (const b of u.buffs.slice()) if (b.time === 4 && b.skillId === s.skillId) this.removeBuff(u, b, false);
  }

  // ----- flow -----
  over() { return !this.aliveIn(1).length || !this.aliveIn(2).length; }
  nextActor() {
    const ready = this.units.filter((u) => u.alive() && !u.acted);
    if (!ready.length) return null;
    return ready.sort((a, b) => b.prop(P_SPEED) - a.prop(P_SPEED) || a.camp - b.camp || a.grid - b.grid)[0];
  }
  run() {
    for (const u of this.units) this.initPassives(u);
    for (const u of this.units) if (u.alive()) this.fire(E.BeforeStage, u.id, u.id);
    this.events.clear();
    for (const u of this.units) this.initPassives(u);
    for (const u of this.units) if (u.alive()) this.fire(E.OnStage, u.id, u.id);
    while (this.turn < this.maxTurn && !this.over()) {
      this.turn++;
      for (const l of this.events.values()) for (const e of l) e.roundCount = 0;
      for (const u of this.units) if (u.alive()) this.fire(E.TurnStart, u.id, 0);
      for (const u of this.units) if (u.alive()) this.turnStart(u, false);
      for (const u of this.units) u.acted = false;
      let actor;
      while (!this.over() && (actor = this.nextActor())) {
        actor.acted = true;
        this.newHand(actor);
        this.turnEnd(actor);
        this.fire(E.SelfTurnStart, actor.id, 0);
        this.turnStart(actor, true);
        if (actor.alive() && !this.over()) {
          const skillId = this.coldSkill(actor);
          if (skillId > 0) this.execSkill(actor, skillId, actor.skillLevel(skillId));
        }
        actor.round++;
      }
    }
    return this.aliveIn(2).length === 0 && this.aliveIn(1).length > 0;
  }
}

// Runs a fight between two lists of entities (fight.makeEntity) and
// returns { win, handList, units, turn }.
function run(friends, enemies, maxTurn = 15) {
  const f = new Fight(friends, enemies, maxTurn);
  const win = f.run();
  if (f.pending.length && f.hands.length) f.hands[f.hands.length - 1].turnActionList.push(...f.pending);
  return { win, handList: f.hands, units: f.units, turn: f.turn, audit: f.audit };
}

module.exports = { run, Fight, NORMAL_SKILL, FP };
