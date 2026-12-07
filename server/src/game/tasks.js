// Daily missions (t_taskBean type 1), achievements (type 2, chained by
// "2+previousId" open conditions) and the daily activity chests
// (t_globalBean 1110001-1110004, activity points = item -14).
const T = require('../gamedata/tables.json');
const { parseItems } = require('./fight');
const bag = require('./bag');

const DAILY = 1;
const ACHIEVEMENT = 2;
const WEEKLY = 11;
const SHIP = 6; // dock: 4 missions per ship unlock the next ship
const ACTIVITY_ITEM = -14;
const WEEK_ACTIVITY_ITEM = -29;
// Weekly chests (t_globalBean 1110012-1110015, item -29); daily ones are
// T.activeBox (1110001-1110004, item -14).
const WEEK_BOXES = [
  { id: 1110012, need: 25, reward: '101029+3;101009+200' },
  { id: 1110013, need: 50, reward: '101037+100;101013+10000' },
  { id: 1110014, need: 75, reward: '-2+200;101010+1' },
  { id: 1110015, need: 100, reward: '101002+2;101009+500' },
];
const WEEK_BOX_IDS = new Set(WEEK_BOXES.map((b) => b.id));
const TZ = process.env.GAME_TZ || 'Europe/Paris';

// Condition types (first number of t_finish_condition), from the task texts.
const COND = {
  LOGIN: 1,
  PRISON: 6, // challenge or sweep the Prison du Fond Marin
  DAILY_COPY: 11,
  PRISON_FLOOR: 24, // floors cleared in the Prison du Fond Marin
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
  AWAKEN_TIMES: 92, // total awakening ranks
  AWAKEN_LEVEL: 93, // "93+level+count": heroes whose awakening level is at least level
  AWAKEN_RANK: 94, // "94+rank+count"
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

// Monday of the current week (game time zone), as YYYY-MM-DD.
function thisWeek() {
  const d = new Date(`${today()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function state(role) {
  if (!role.tasks) role.tasks = { day: '', daily: {}, dailyClaimed: [], active: [], total: {}, done: [] };
  const s = role.tasks;
  if (!s.weekly) Object.assign(s, { week: '', weekly: {}, weeklyClaimed: [] });
  return s;
}

// Starts a new week: weekly counters, claimed missions, chests and weekly
// activity points (item -29) go back to zero.
function rollWeek(role) {
  const s = state(role);
  const w = thisWeek();
  if (s.week === w) return false;
  s.week = w;
  s.weekly = {};
  s.weeklyClaimed = [];
  s.active = s.active.filter((id) => !WEEK_BOX_IDS.has(id));
  const it = role.items.find((x) => x.id === WEEK_ACTIVITY_ITEM);
  if (it) { bag.change(role, it.id, -it.num); it.num = 0; }
  return true;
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
  s.active = s.active.filter((id) => WEEK_BOX_IDS.has(id));
  const it = role.items.find((x) => x.id === ACTIVITY_ITEM);
  if (it) { bag.change(role, it.id, -it.num); it.num = 0; }
  rollWeek(role);
  return true;
}

// Counts an action for both daily missions and achievements.
function add(role, cond, n = 1) {
  rollDay(role);
  const s = state(role);
  s.daily[cond] = (s.daily[cond] || 0) + n;
  s.weekly[cond] = (s.weekly[cond] || 0) + n;
  s.total[cond] = (s.total[cond] || 0) + n;
}

function parts(cond) {
  return String(cond || '').split('+').map(Number);
}

// Current value and target of a finish condition.
function measure(role, type, finish) {
  const [kind, a, b] = parts(finish);
  const s = state(role);
  const counter = () => (type === DAILY ? s.daily[kind] : type === WEEKLY ? s.weekly[kind] : s.total[kind]) || 0;
  switch (kind) {
    case COND.PLAYER_LEVEL: return [role.level, a];
    case COND.STORY_STAGE: return [Math.max(0, (role.curDungeon || 1) - 1), a];
    case COND.POWER: return [role.fightPower || 0, a];
    case COND.PRISON_FLOOR: return [(role.prison && role.prison.cardId) || 0, a];
    case COND.HEROES_STAR: return [role.pets.filter((p) => p.star >= a).length, b || 1];
    case COND.HEROES_LEVEL: return [role.pets.filter((p) => p.level >= a).length, b || 1];
    case COND.AWAKEN_TIMES: return [awakened(role).reduce((n, e) => n + (e.star || 0), 0), a];
    case COND.AWAKEN_LEVEL: return [awakened(role).filter((e) => (e.level || 0) >= a).length, b || 1];
    case COND.AWAKEN_RANK: return [awakened(role).filter((e) => (e.star || 0) >= a).length, b || 1];
    default: return [counter(), a || 1];
  }
}

const awakened = (role) => (role.awakeEquips || []).filter((e) => e.enable);

// Special missions (type 5) have no list in the client: the awakening ones
// (t_taskBean 5013-5021, rewards include Diamants d'éveil) are claimed
// automatically once done. Returns the claimed tasks.
const SPECIAL = 5;
function autoClaimAwakening(role) {
  const out = [];
  for (const t of tasksOfType(SPECIAL)) {
    if (![COND.AWAKEN_TIMES, COND.AWAKEN_LEVEL, COND.AWAKEN_RANK].includes(parts(t.finish)[0])) continue;
    const r = claim(role, t.id);
    if (!r.error) out.push({ id: t.id, reward: r.reward });
  }
  return out;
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
  const claimed = task.type === DAILY ? s.dailyClaimed.includes(task.id)
    : task.type === WEEKLY ? s.weeklyClaimed.includes(task.id) : s.done.includes(task.id);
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
  for (const t of [...visible(role, DAILY), ...visible(role, WEEKLY), ...visible(role, ACHIEVEMENT), ...visible(role, SHIP)]) out[t.taskId] = t;
  return out;
}

// Missions whose display changed since the last snapshot.
function diff(before, after) {
  const changed = Object.values(after).filter((t) => {
    const b = before[t.taskId];
    return !b || b.finshValue !== t.finshValue || b.lingQu !== t.lingQu;
  });
  // Claimed achievements leave the visible list: tell the client they are
  // claimed, the next task of the chain comes in "changed" above.
  for (const b of Object.values(before)) {
    if (!after[b.taskId]) changed.push({ ...b, finshValue: b.condition, lingQu: true, show: false });
  }
  return changed;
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
  if (t.type === DAILY) s.dailyClaimed.push(t.id);
  else if (t.type === WEEKLY) s.weeklyClaimed.push(t.id);
  else s.done.push(t.id);
  return { reward: parseItems(t.reward) };
}

function activity(role, item = ACTIVITY_ITEM) {
  const it = role.items.find((x) => x.id === item);
  return it ? it.num : 0;
}

function claimBox(role, id) {
  rollDay(role);
  const s = state(role);
  // The client may send the chest's global id, its index or its threshold.
  const weekBox = WEEK_BOXES.find((b) => b.id === id);
  const box = weekBox || T.activeBox.find((b) => b.id === id) || T.activeBox[id - 1] || T.activeBox.find((b) => b.need === id);
  if (!box) return { error: 'unknown chest' };
  if (s.active.includes(box.id)) return { error: 'already claimed' };
  if (activity(role, weekBox ? WEEK_ACTIVITY_ITEM : ACTIVITY_ITEM) < box.need) return { error: 'not enough activity' };
  s.active.push(box.id);
  return { reward: parseItems(box.reward), box };
}

module.exports = { DAILY, ACHIEVEMENT, WEEKLY, SHIP, autoClaimAwakening, COND, add, rollDay, visible, snapshot, diff, claim, claimBox, state };
