// Faction soul ("Âme de faction", client Logic.CampSkill): per faction
// (t_petBean.t_camp 1-4) a base level (t_soul_lvBean, camp*1000+level,
// max 100) and a stage (t_soul_gradeBean, max 9) that needs the base level
// t_limit and consumes heroes of the faction (t_pet_con "camp+star+count").
// Bonus of a faction's heroes (CampSkillData.GetProperty): for each
// property of global 1300003 ("1+2+4": PV, ATQ, VIT) the base level value
// (first two), plus the stage ratio of that value (t_attr "p+13+ratio"),
// or the stage value itself (VIT). The stage also gives the faction's
// heroes battle skills (t_skill_lv).
const R = require('../gamedata/camp-rules.json');

const CAMPS = [1, 2, 3, 4];
const pairs = (s) => String(s || '').split(';').filter(Boolean).map((p) => p.split('+').map(Number));

function state(role) {
  if (!role.campSkill) role.campSkill = {};
  for (const c of CAMPS) if (!role.campSkill[c]) role.campSkill[c] = { baseLv: 0, stageLv: 0 };
  return role.campSkill;
}
const list = (role) => CAMPS.map((c) => ({ baseLv: state(role)[c].baseLv, stageLv: state(role)[c].stageLv }));
const info = (role, camp) => ({ ...state(role)[camp] });

// Attribute string ("prop+3+value;...") for the heroes of a faction.
function attributes(role, camp) {
  if (!role || !CAMPS.includes(camp)) return [];
  const s = state(role)[camp];
  if (!(s.baseLv > 0)) return [];
  const base = pairs((R.levels[camp * 1000 + s.baseLv] || [])[0]);
  const stage = s.stageLv > 0 ? pairs((R.stages[camp * 1000 + s.stageLv] || [])[1]) : [];
  const out = String(R.props).split('+').map(Number).map((prop, i) => {
    let v;
    if (i < 2) {
      const b = (base[i] && base[i][2]) || 0;
      v = b + Math.trunc(((stage[i] && stage[i][2]) || 0) / 10000 * b);
    } else v = (stage[i] && stage[i][2]) || 0;
    return `${prop}+3+${v}`;
  });
  return [out.join(';')];
}

// Battle skills of the faction's stage for a hero (t_range per skill: "0"
// every hero of the faction, else its professions; t_is_all 1 every hero).
function skills(role, camp, profession) {
  if (!role || !CAMPS.includes(camp)) return [];
  const s = state(role)[camp];
  const row = s.stageLv > 0 && R.stages[camp * 1000 + s.stageLv];
  if (!row) return [];
  const ids = String(row[4]).split('+').map(Number);
  const ranges = String(row[5]).split(';');
  return ids.filter((id, i) => {
    const r = String(ranges[i] || '0').split('+').map(Number).filter(Boolean);
    return !r.length || r.includes(profession);
  });
}
const skillPower = (role, camp) => { const s = state(role)[camp]; const row = s.stageLv > 0 && R.stages[camp * 1000 + s.stageLv]; return row ? row[7] : 0; };

const parseItems = (s) => pairs(s).filter((p) => p.length >= 2).map(([id, num]) => ({ id, num }));

// eventType 1/2: base level (activation then levels), 3: stage.
function levelPlan(role, camp, eventType, pets) {
  if (!CAMPS.includes(camp)) return { error: 'unknown faction' };
  const s = state(role)[camp];
  if (eventType !== 3) {
    if (s.baseLv >= R.maxLevel) return { error: 'max level' };
    const row = R.levels[camp * 1000 + s.baseLv + 1];
    if (!row) return { error: 'max level' };
    return { items: parseItems(row[1]), pets: [], apply: () => { s.baseLv++; } };
  }
  if (s.stageLv >= R.maxStage) return { error: 'max stage' };
  const row = R.stages[camp * 1000 + s.stageLv + 1];
  if (!row) return { error: 'max stage' };
  if (s.baseLv < row[0]) return { error: 'base level too low' };
  // Heroes: "camp+star+count" per requirement, each filled by its own heroes.
  const need = pairs(row[2]);
  const left = pets.slice();
  for (const [c, star, count] of need) {
    for (let k = 0; k < count; k++) {
      const i = left.findIndex((p) => p.star === star && (c === 0 || p.camp === c));
      if (i < 0) return { error: 'missing heroes' };
      left.splice(i, 1);
    }
  }
  return { items: parseItems(row[3]), pets: pets.map((p) => p.instanceId), apply: () => { s.stageLv++; } };
}

module.exports = { state, list, info, attributes, skills, skillPower, levelPlan, CAMPS, R };
