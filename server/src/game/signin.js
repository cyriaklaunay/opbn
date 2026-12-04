// Monthly sign-in (t_welfare_signBean, one reward per day of the month)
// and the 8-day login gift (t_open_loginBean).
const T = require('../gamedata/tables.json');
const { parseItems } = require('./fight');

const TZ = process.env.GAME_TZ || 'Europe/Paris';
const CLAIMABLE = 1;
const CLAIMED = 2;

function now() {
  const [y, m, d] = new Date().toLocaleDateString('fr-CA', { timeZone: TZ }).split('-').map(Number);
  return { key: `${y}-${m}`, month: m, day: d, date: `${y}-${m}-${d}` };
}

// "S'inscrire" (SignInWindow, t_newsignBean): a 30-day cycle, one more day
// per calendar day logged in. The client matches RoleSignInInfo.date with
// t_newsignBean.t_id and treats the last entry as today.
const CYCLE = 30;
function monthState(role) {
  const t = now();
  if (!role.signIn || role.signIn.v !== 2) role.signIn = { v: 2, day: 0, lastDate: '', claimed: [] };
  const s = role.signIn;
  if (s.lastDate !== t.date) {
    s.lastDate = t.date;
    if (s.day >= CYCLE) { s.day = 0; s.claimed = []; }
    s.day++;
  }
  return s;
}

// 2 claimed, 1 today unclaimed, 0 earlier day not claimed (can be caught up).
function monthInfo(role) {
  const s = monthState(role);
  const out = [];
  for (let d = 1; d <= s.day; d++) {
    const state = s.claimed.includes(d) ? CLAIMED : d === s.day ? CLAIMABLE : 0;
    out.push({ date: d, state, rechageDay: false });
  }
  return out;
}

// Any day of the cycle reached and not claimed yet; catching up is free.
function signMonth(role, day) {
  const s = monthState(role);
  if (day === 0 || day == null) day = [...Array(s.day).keys()].map((i) => i + 1).find((d) => !s.claimed.includes(d));
  if (!Number.isSafeInteger(day) || day < 1 || day > s.day || !T.newSign[String(day)]) return { error: 'day not reached' };
  if (!day) return { error: 'already signed' };
  if (s.claimed.includes(day)) return { error: 'already signed' };
  s.claimed.push(day);
  return { reward: parseItems(T.newSign[String(day)]), cost: [], info: { date: day, state: CLAIMED, rechageDay: false } };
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
  if (!Number.isSafeInteger(day) || day < 1 || day > s.days || !T.openLogin[String(day)]) return { error: 'day not reached' };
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
