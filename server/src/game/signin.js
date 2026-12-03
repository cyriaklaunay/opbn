// Monthly sign-in (t_welfare_signBean, one reward per day of the month)
// and the 8-day login gift (t_open_loginBean).
const T = require('../gamedata/tables.json');
const { parseItems } = require('./fight');

const TZ = process.env.GAME_TZ || 'Europe/Paris';
const RESIGN_COST = [{ id: -2, num: 50 }]; // diamonds to catch up a missed day
const CLAIMABLE = 1;
const CLAIMED = 2;

function now() {
  const [y, m, d] = new Date().toLocaleDateString('fr-CA', { timeZone: TZ }).split('-').map(Number);
  return { key: `${y}-${m}`, month: m, day: d, date: `${y}-${m}-${d}` };
}

function monthState(role) {
  const t = now();
  if (!role.signIn || role.signIn.month !== t.key) role.signIn = { month: t.key, claimed: [] };
  return role.signIn;
}

// One entry per day up to today: 2 claimed, 1 today unclaimed, 0 missed.
function monthInfo(role) {
  const t = now();
  const s = monthState(role);
  const out = [];
  for (let d = 1; d <= t.day; d++) {
    const state = s.claimed.includes(d) ? CLAIMED : d === t.day ? CLAIMABLE : 0;
    out.push({ date: d, state, rechageDay: false });
  }
  return out;
}

function signMonth(role, day, again) {
  const t = now();
  const s = monthState(role);
  if (!day || day > t.day) return { error: 'day not reached' };
  if (s.claimed.includes(day)) return { error: 'already signed' };
  if (!again && day !== t.day) return { error: 'missed day' };
  const reward = parseItems(T.welfareSign[`${t.month}-${day}`]);
  s.claimed.push(day);
  return { reward, cost: again ? RESIGN_COST : [], info: { date: day, state: CLAIMED, rechageDay: false } };
}

// 8-day gift: one more login day counted per calendar day, up to 8.
function eightState(role) {
  if (!role.eightSign) role.eightSign = { days: 0, lastDate: '', claimed: [] };
  return role.eightSign;
}

function countLogin(role) {
  const s = eightState(role);
  const t = now();
  if (s.lastDate !== t.date && s.days < 8) { s.days++; s.lastDate = t.date; return true; }
  return false;
}

function eightInfo(role) {
  const s = eightState(role);
  return { date: s.days, days: s.claimed };
}

function signEight(role, day) {
  const s = eightState(role);
  if (!day || day > s.days) return { error: 'day not reached' };
  if (s.claimed.includes(day)) return { error: 'already claimed' };
  s.claimed.push(day);
  return { reward: parseItems(T.openLogin[String(day)]) };
}

function eightPending(role) {
  const s = eightState(role);
  const open = s.claimed.length < 8;
  let claimable = false;
  for (let d = 1; d <= s.days; d++) if (!s.claimed.includes(d)) claimable = true;
  return { state: claimable, closeState: !open };
}

module.exports = { monthInfo, signMonth, countLogin, eightInfo, signEight, eightPending };
