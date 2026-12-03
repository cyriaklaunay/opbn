// Daily missions (t_taskBean type 1), achievements (type 2, chained by
// "2+previousId" open conditions) and the daily activity chests
// (t_globalBean 1110001-1110004, activity points = item -14).
const T = require('../gamedata/tables.json');
const { parseItems } = require('./fight');

const DAILY = 1;
const ACHIEVEMENT = 2;
const ACTIVITY_ITEM = -14;
const TZ = process.env.GAME_TZ || 'Europe/Paris';

// Condition types (first number of t_finish_condition), from the task texts.
const COND = {
  LOGIN: 1,
  RECRUIT: 3,
  FAST_FIGHT: 5,
  BLACK_MARKET_REFRESH: 13,
  FACTION_RECRUIT: 16,
  BLACK_MARKET_BUY: 23,
  HEROES_STAR: 27, // "27+star+count": own count heroes of that star or more
  POWER: 32,
  PLAYER_LEVEL: 62,
  STORY_STAGE: 67,
  HEROES_LEVEL: 68, // "68+level+count"
  ADVANCED_RECRUIT: 69,
  NORMAL_RECRUIT: 71,
  FRIEND_RECRUIT: 72,
};

const tasksOfType = (type) => Object.entries(T.task)
  .filter(([, t]) => t.type === type)
  .map(([id, t]) => ({ id: Number(id), ...t }))
  .sort((a, b) => a.index - b.index || a.id - b.id);

function today() {
  return new Date().toLocaleDateString('fr-CA', { timeZone: TZ });
}

function state(role) {
  if (!role.tasks) role.tasks = { day: '', daily: {}, dailyClaimed: [], active: [], total: {}, done: [] };
  return role.tasks;
}

// Starts a new day: daily counters, claimed missions, chests and activity
// points go back to zero. Returns true when a reset happened.
function rollDay(role) {
  const s = state(role);
  const d = today();
  if (s.day === d) return false;
  s.day = d;
  s.daily = {};
  s.dailyClaimed = [];
  s.active = [];
  const it = role.items.find((x) => x.id === ACTIVITY_ITEM);
  if (it) it.num = 0;
  return true;
}

// Counts an action for both daily missions and achievements.
function add(role, cond, n = 1) {
  rollDay(role);
  const s = state(role);
  s.daily[cond] = (s.daily[cond] || 0) + n;
  s.total[cond] = (s.total[cond] || 0) + n;
}

function parts(cond) {
  return String(cond || '').split('+').map(Number);
}

// Current value and target of a finish condition.
function measure(role, type, finish) {
  const [kind, a, b] = parts(finish);
  const s = state(role);
  const counter = () => (type === DAILY ? s.daily[kind] : s.total[kind]) || 0;
  switch (kind) {
    case COND.PLAYER_LEVEL: return [role.level, a];
    case COND.STORY_STAGE: return [Math.max(0, (role.curDungeon || 1) - 1), a];
    case COND.POWER: return [role.fightPower || 0, a];
    case COND.HEROES_STAR: return [role.pets.filter((p) => p.star >= a).length, b || 1];
    case COND.HEROES_LEVEL: return [role.pets.filter((p) => p.level >= a).length, b || 1];
    default: return [counter(), a || 1];
  }
}

function isOpen(role, task) {
  const s = state(role);
  return String(task.open || '').split(';').filter(Boolean).every((c) => {
    const [kind, v] = parts(c);
    if (kind === 1) return role.level >= v;
    if (kind === 2) return s.done.includes(v);
    return false; // other unlocks (functions not implemented yet)
  });
}

function info(role, task) {
  const s = state(role);
  const [value, target] = measure(role, task.type, task.finish);
  const claimed = task.type === DAILY ? s.dailyClaimed.includes(task.id) : s.done.includes(task.id);
  return { taskId: task.id, finshValue: Math.min(value, target), condition: target, lingQu: claimed, show: true };
}

// Visible missions: open daily ones, and for achievements the first
// unclaimed task of each chain.
function visible(role, type) {
  const s = state(role);
  const list = tasksOfType(type).filter((t) => isOpen(role, t));
  if (type === ACHIEVEMENT) return list.filter((t) => !s.done.includes(t.id)).map((t) => info(role, t));
  return list.map((t) => info(role, t));
}

function snapshot(role) {
  rollDay(role);
  const out = {};
  for (const t of [...visible(role, DAILY), ...visible(role, ACHIEVEMENT)]) out[t.taskId] = t;
  return out;
}

// Missions whose display changed since the last snapshot.
function diff(before, after) {
  return Object.values(after).filter((t) => {
    const b = before[t.taskId];
    return !b || b.finshValue !== t.finshValue || b.lingQu !== t.lingQu;
  });
}

function claim(role, taskId) {
  rollDay(role);
  const task = T.task[String(taskId)];
  if (!task) return { error: 'unknown task' };
  const t = { id: Number(taskId), ...task };
  if (!isOpen(role, t)) return { error: 'task locked' };
  const i = info(role, t);
  if (i.lingQu) return { error: 'already claimed' };
  if (i.finshValue < i.condition) return { error: 'not finished' };
  const s = state(role);
  if (t.type === DAILY) s.dailyClaimed.push(t.id); else s.done.push(t.id);
  return { reward: parseItems(t.reward) };
}

function activity(role) {
  const it = role.items.find((x) => x.id === ACTIVITY_ITEM);
  return it ? it.num : 0;
}

function claimBox(role, id) {
  rollDay(role);
  const s = state(role);
  // The client may send the chest's global id, its index or its threshold.
  const box = T.activeBox.find((b) => b.id === id) || T.activeBox[id - 1] || T.activeBox.find((b) => b.need === id);
  if (!box) return { error: 'unknown chest' };
  if (s.active.includes(box.id)) return { error: 'already claimed' };
  if (activity(role) < box.need) return { error: 'not enough activity' };
  s.active.push(box.id);
  return { reward: parseItems(box.reward), box };
}

module.exports = { DAILY, ACHIEVEMENT, COND, add, rollDay, visible, snapshot, diff, claim, claimBox, state };
