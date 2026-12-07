// Donjon Quotidien (DailyCopy, t_transcript*) and Prison du Fond Marin
// (Impel Down / HaiDi, t_prisonBean).
//
// Daily dungeon: 5 types of 9 stages. fightNum is the number of entries
// used today: t_transcript_free free ones, then VIP extra entries
// (t_vipBean.t_copies_num) at t_transcript_consume. The stage fought is
// the furthest unlocked stage after the last one passed (client
// DailyCopyService.GetCurrentId): unlock "1+level;2+power".
//
// Prison: cardId is the highest floor cleared; the next floor is fought,
// cleared floors give their t_sweep_reward on sweep. 2 free sweeps a day,
// up to 3 bought (global 1060003: 20/30/40 diamonds).
const D = require('../gamedata/dungeon-rules.json');
const { dayKey } = require('../util/time');

const PRISON_FREE_SWEEPS = 2;
const PRISON_BUY_PRICES = [20, 30, 40];
const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });

function daily(role) {
  if (!role.dailyCopy) role.dailyCopy = { day: '', used: {}, passed: {} };
  const s = role.dailyCopy;
  if (s.day !== dayKey()) { s.day = dayKey(); s.used = {}; }
  return s;
}

const stagesOf = (type) => String((D.transcript[String(type)] || {}).t_transcript_auxiliary || '').split('+').filter(Boolean).map(Number);

function unlocked(stage, role, power) {
  return String((D.transcriptStage[String(stage)] || {}).t_transcript_unlock || '').split(';').filter(Boolean).every((c) => {
    const [kind, v] = c.split('+').map(Number);
    return kind === 1 ? role.level >= v : kind === 2 ? power >= v : true;
  });
}

function currentStage(role, type, power) {
  const s = daily(role);
  const stages = stagesOf(type);
  const passed = s.passed[type] || 0;
  let cur = passed;
  for (let i = stages.indexOf(passed) + 1; i < stages.length; i++) {
    if (!unlocked(stages[i], role, power)) break;
    cur = stages[i];
  }
  return cur;
}

function dailyList(role) {
  const s = daily(role);
  return Object.keys(D.transcript).map(Number).map((type) => ({ copyType: type, fightNum: s.used[type] || 0, passedCopyId: s.passed[type] || 0 }));
}

// Entry check and cost of the next entry of a type.
function entryPlan(role, type) {
  const t = D.transcript[String(type)];
  if (!t) return { error: 'unknown dungeon' };
  const used = daily(role).used[type] || 0;
  const extra = D.vipCopies[String(role.vipLevel || 0)] || 0;
  if (used >= t.t_transcript_free + extra) return { error: 'no entries left' };
  return { cost: used >= t.t_transcript_free ? parse(t.t_transcript_consume) : [] };
}

function stageInfo(stage) {
  const st = D.transcriptStage[String(stage)];
  return st && { monsters: st.t_transcript_monster, formation: st.t_transcript_array, reward: parse(st.t_transcript_award) };
}

function dailyWin(role, type, stage) {
  const s = daily(role);
  s.used[type] = (s.used[type] || 0) + 1;
  if (stage > (s.passed[type] || 0)) s.passed[type] = stage;
}

// Prison du Fond Marin.
function prison(role) {
  if (!role.prison) role.prison = { cardId: 0, day: '', sweeps: 0, buys: 0, bonus: [] };
  const s = role.prison;
  if (s.day !== dayKey()) { s.day = dayKey(); s.sweeps = 0; s.buys = 0; }
  return s;
}

const prisonData = (role) => { const s = prison(role); return { cardId: s.cardId, buyCount: s.buys, saoDangCount: s.sweeps, getBounsList: s.bonus }; };

function prisonFloor(role, floor) {
  const s = prison(role);
  const row = D.prison[String(floor)];
  if (!row) return { error: 'unknown floor' };
  if (floor !== s.cardId + 1) return { error: 'floor locked' };
  return { monsters: row.t_guard, formation: row.t_formation };
}

function prisonWin(role, floor) {
  const s = prison(role);
  if (floor === s.cardId + 1) s.cardId = floor;
  return parse(D.prison[String(floor)].t_first_reward);
}

function prisonSweep(role) {
  const s = prison(role);
  if (!s.cardId) return { error: 'no stage cleared' };
  if (s.sweeps >= PRISON_FREE_SWEEPS + s.buys) return { error: 'no sweeps left' };
  s.sweeps++;
  return { reward: parse(D.prison[String(s.cardId)].t_sweep_reward) };
}

function prisonBuyPlan(role) {
  const s = prison(role);
  if (s.buys >= PRISON_BUY_PRICES.length) return { error: 'no purchases left' };
  return { cost: [{ id: -2, num: PRISON_BUY_PRICES[s.buys] }], apply: () => { s.buys++; } };
}

module.exports = { daily, dailyList, currentStage, entryPlan, stageInfo, dailyWin, stagesOf, prison, prisonData, prisonFloor, prisonWin, prisonSweep, prisonBuyPlan };
