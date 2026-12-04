// Traversée (Voyage): hero expeditions from t_voyageBean. A quest's star
// is drawn with t_voyage_libBean weights for the role level, then a quest of
// that star with t_weight. Heroes are sent for t_time minutes, then the
// reward is collected. 3 free list refreshes per day.
const T = require('../gamedata/tables.json');
const { parseItems } = require('./fight');
const { weighted } = require('./economy');

const TASKS = 8;
const FREE_REFRESH = 3;
// Provisional mapping: -7 is the adventure-produced resource. The player
// confirmed a 2000-point mission cost; the original item/global row is missing.
const START_COST = Object.freeze({id:-7,num:2000});
const REFRESH_COST = [{ id: -2, num: 50 }];
const TZ = process.env.GAME_TZ || 'Europe/Paris';

const today = () => new Date().toLocaleDateString('fr-CA', { timeZone: TZ });

function rollQuest(role) {
  const lib = T.voyageLib.find((l) => {
    const [min, max] = l.level.split('+').map(Number);
    return role.level >= min && role.level <= max;
  }) || T.voyageLib[T.voyageLib.length - 1];
  const star = weighted(lib.weights) || 1;
  const pool = Object.entries(T.voyage).filter(([, q]) => q.star === star && q.lv <= role.level);
  const list = pool.length ? pool : Object.entries(T.voyage).filter(([, q]) => q.star === 1 && q.lv <= role.level);
  return Number(weighted(list.map(([id, q]) => `${id}+${q.w}`).join(';')));
}

function state(role) {
  if (!role.voyage) role.voyage = { nextId: 1, tasks: [], day: '', refreshUsed: 0 };
  const v = role.voyage;
  if (v.day !== today()) { v.day = today(); v.refreshUsed = 0; }
  while (v.tasks.length < TASKS) v.tasks.push({ id: v.nextId++, beanId: rollQuest(role), endMs: 0, petList: [] });
  return v;
}

// endTimeTick: 0 while the quest is not started.
function info(task, toTicks) {
  return { id: task.id, beanId: task.beanId, endTimeTick: task.endMs ? toTicks(task.endMs) : 0, petList: task.petList };
}

function start(role, id, petList) {
  const v = state(role);
  const task = v.tasks.find((t) => t.id === id);
  if (!task) return { error: 'unknown quest' };
  if (task.endMs) return { error: 'already started' };
  const busy = new Set(v.tasks.flatMap((t) => (t.endMs ? t.petList : [])));
  const pets = petList.map(Number);
  if (!pets.length || new Set(pets).size !== pets.length || pets.some((p) => !Number.isSafeInteger(p) || p <= 0 || busy.has(p) || !role.pets.find((x) => x.instanceId === p))) return { error: 'bad heroes' };
  const q = T.voyage[String(task.beanId)];
  if (!q || q.lv > role.level || !Number.isFinite(q.time) || q.time <= 0) return { error: 'quest unavailable' };
  const points = (role.items || []).find(it => it.id === START_COST.id)?.num || 0;
  if (points < START_COST.num) return { error: 'not enough voyage points' };
  task.petList = pets;
  task.endMs = Date.now() + q.time * 60000;
  return { task, cost: START_COST };
}

function quickFinish(role, id) {
  const task = state(role).tasks.find((t) => t.id === id);
  if (!task || !task.endMs) return { error: 'quest not started' };
  task.endMs = Math.min(task.endMs, Date.now());
  return { task };
}

// Collects finished quests; each is replaced by a new one.
function collect(role, ids) {
  const v = state(role);
  const now = Date.now();
  const done = v.tasks.filter((t) => ids.includes(t.id) && t.endMs && t.endMs <= now);
  if (!done.length) return { error: 'nothing finished' };
  const reward = done.flatMap((t) => parseItems((T.voyage[String(t.beanId)] || {}).reward));
  v.tasks = v.tasks.filter((t) => !done.includes(t));
  state(role);
  return { reward, removed: done.map((t) => t.id), count: done.length };
}

// Re-rolls the quests not started.
function refresh(role) {
  const v = state(role);
  const free = v.refreshUsed < FREE_REFRESH;
  v.tasks = v.tasks.filter((t) => t.endMs);
  if (free) v.refreshUsed++;
  state(role);
  return { cost: free ? [] : REFRESH_COST };
}

module.exports = { state, info, start, quickFinish, collect, refresh, REFRESH_COST, START_COST };
