// Match classé (client Logic.CrossDanContest, messages Message.RankMatch,
// FightType 19). Played alone on this server: the opponents are generated
// pirates whose two teams follow the player's progression.
// Client rules (1310086) and tables:
// - weekly season starting Monday; points reset to 1000
//   (t_ranked_match_gradingBean.t_qualifier_recession) and, with at least
//   3 challenges in the season, the weekly reward of the grade reached
//   (t_qualifier_award) can be collected;
// - grades (t_ranked_match_gradingBean): Bronze 1000, Argent 1200, Or 1500,
//   Platine 1800, Cristal 2100, Légende 2400; Suzerain = 2400 and top 10
//   (CrossDanTools.GetRankBean);
// - first completion reward of each grade (t_achieve_award), once;
// - two teams (stations 24 and 25), rolling 2v2 fight;
// - a win gains points, a loss loses some (never under 1000); the K factor
//   of the grade (t_qualifier_k) scales the change; every 4th challenge a
//   loss costs nothing;
// - a challenge costs 2 Tickets de Défi d'Arène (global 1310018 "101007+2");
//   reward t_ranked_match_libraryBean 101 (win) / 201 (loss).
const fight = require('./fight');
const NAMES = require('../gamedata/names.json');

const STATIONS = [24, 25];
const FIGHT_TYPE = 19;
const COST = [{ id: 101007, num: 2 }];
const START = 1000;
// [id, points, weekly reward, K, first completion reward]
const GRADES = [
  [1, 2400, '-30+8000;-2+1000;105014+1', 50, '521003+200;501107+1;-30+16000'],
  [2, 2400, '-30+4000;-2+500', 50, '521003+150;901009+1;-30+8000'],
  [3, 2100, '-30+2000;-2+250', 60, '521003+100;501017+1;-30+4000'],
  [4, 1800, '-30+1000;-2+125', 70, '401004+1;-11+5000;-30+2000'],
  [5, 1500, '-30+500;-2+60', 80, '301003+50;-9+1000;-30+1000'],
  [6, 1200, '-30+200;-2+25', 90, '101002+10;101009+1000;-30+400'],
  [7, 1000, '-30+100;-2+10', 100, ''],
];
const WIN_REWARD = '-30+10;-1+10000';
const LOSS_REWARD = '-30+5;-1+5000';
// Buying a challenge (2 tickets): diamonds by purchase number (1310002
// "from+item+num"), purchases a day by VIP level (1310001 "vip+count").
const BUY_PRICE = [[1, 30], [3, 50], [4, 80], [7, 100], [10, 150]];
const BUY_MAX = [[0, 3], [3, 6], [4, 9], [7, 12], [10, 15]];
const BOTS = 40;
const BOT_ID = 810000001;
const TZ = process.env.GAME_TZ || 'Europe/Paris';

const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });
const day = (ms = Date.now()) => new Date(ms).toLocaleDateString('fr-CA', { timeZone: TZ });
// Monday of the current week (local date), the season key.
function week(ms = Date.now()) {
  const d = new Date(`${day(ms)}T12:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd);
  return d.toISOString().slice(0, 10);
}
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };

function state(role) {
  if (!role.rankMatch) role.rankMatch = { score: START, week: '', fights: 0, best: 8, got: [], logs: [], lastWeekRank: 0, weekAward: 0, bought: 0, buyDay: '', last: 0 };
  const s = role.rankMatch;
  const w = week();
  if (s.week !== w) {
    if (s.week) {
      s.lastWeekRank = botsOf(role, s.week).filter((b) => b.score > s.score).length + 1;
      s.weekAward = s.fights >= 3 ? gradeOf(s.score, s.lastWeekRank) : 0;
    }
    s.week = w; s.score = START; s.fights = 0; s.logs = []; s.last = 0;
  }
  if (s.buyDay !== day()) { s.buyDay = day(); s.bought = 0; }
  return s;
}

// Grade of a score (CrossDanTools.GetRankBean): Suzerain needs 2400 and
// the top 10, else the best grade whose points are reached.
function gradeOf(score, rank) {
  if (score >= 2400 && rank > 0 && rank <= 10) return 1;
  for (const g of GRADES) if (g[0] !== 1 && score >= g[1]) return g[0];
  return 7;
}
const grade = (id) => GRADES.find((g) => g[0] === id) || GRADES[GRADES.length - 1];

// Season opponents: deterministic per player and week.
const bots = (role) => botsOf(role, state(role).week);
function botsOf(role, w) {
  const r = rng(hash(`${role.roleId}:${w}`));
  const out = [];
  for (let i = 0; i < BOTS; i++) {
    const score = Math.round(START + Math.pow(r(), 1.6) * 1700);
    out.push({ roleId: BOT_ID + i, name: `${NAMES.b[Math.floor(r() * NAMES.b.length)]} ${NAMES.a[Math.floor(r() * NAMES.a.length)]}`,
      score, seed: Math.floor(r() * 1e9) });
  }
  return out;
}

function ranking(role) {
  const s = state(role);
  const list = bots(role).map((b) => ({ roleId: b.roleId, name: b.name, score: b.score, bot: b }));
  list.push({ roleId: role.roleId, name: role.roleName, score: s.score, self: true });
  return list.sort((a, b) => b.score - a.score || a.roleId - b.roleId);
}
const rankOf = (role) => ranking(role).findIndex((x) => x.self) + 1;

// Hero pool of the bots (as the arena: SSR and better).
let POOL = null;
const pool = () => (POOL ||= Object.entries(fight.T.pet).filter(([id, p]) => Number(id) < 1000 && p.t_att && p.t_lim_star >= 9).map(([id]) => Number(id)));

// A bot as a role with two teams (stations 24 and 25), following the
// player's progression: hero level, stars, advancement, equipment, haki,
// faction soul and guild skills; level from 75 % to 100 % by its points.
function botRole(role, bot) {
  const own = (role.pets || []).slice().sort((a, b) => b.level - a.level).slice(0, 10);
  const avg = (f, d) => (own.length ? own.reduce((n, p) => n + (f(p) || 0), 0) / own.length : d);
  const f = 0.75 + Math.max(0, Math.min(1, (bot.score - START) / 1500)) * 0.25;
  const r = rng(bot.seed);
  const ids = [];
  const list = pool();
  while (ids.length < 10 && ids.length < list.length) { const id = list[Math.floor(r() * list.length)]; if (!ids.includes(id)) ids.push(id); }
  const pets = ids.map((id, j) => {
    const cfg = fight.T.pet[String(id)];
    const src = own.length ? own[j % own.length] : {};
    return { instanceId: j + 1, petId: id, star: Math.max(cfg.t_ini_star, Math.min(cfg.t_lim_star, Math.round(avg((p) => p.star, 5)))),
      level: Math.max(1, Math.min(280, Math.round(avg((p) => p.level, 1) * f))), quality: Math.max(3, Math.round(avg((p) => p.quality, 0))),
      equipList: (src.equipList || [0, 0, 0, 0]).slice(), talentList: (src.talentList || []).slice(), skinId: 0 };
  });
  return { roleId: bot.roleId, roleName: bot.name, level: role.level, headIcon: ids[0] * 100 + 1, headFrame: 101, showModel: 0, vipLevel: 0,
    pets, isBot: true, arena: { integral: bot.score },
    stations: [{ stationType: 24, station: 1, artifact: 0, gridList: [1, 2, 3, 4, 5] }, { stationType: 25, station: 1, artifact: 0, gridList: [6, 7, 8, 9, 10] }],
    campSkill: role.campSkill ? JSON.parse(JSON.stringify(role.campSkill)) : undefined,
    guildSkills: role.guildSkills ? { ...role.guildSkills } : undefined };
}

const hasTeam = (r, type) => (r.stations || []).some((st) => st.stationType === type && (st.gridList || []).some(Boolean));
const teams = (r, camp) => STATIONS.map((t) => (hasTeam(r, t) ? fight.petTeam(r, t, camp) : []));

// Opponent near the player's points (one of the three closest, not the last one).
function match(role) {
  const s = state(role);
  const list = bots(role).filter((b) => b.roleId !== s.last).sort((a, b) => Math.abs(a.score - s.score) - Math.abs(b.score - s.score)).slice(0, 3);
  const b = list[Math.floor(Math.random() * list.length)];
  s.last = b.roleId;
  return b;
}

// Points change: Elo with the K of the player's grade; never under 1000;
// every 4th challenge a loss costs nothing.
function scoreChange(role, oppScore, win) {
  const s = state(role);
  const k = grade(gradeOf(s.score, rankOf(role)))[3];
  const expected = 1 / (1 + Math.pow(10, (oppScore - s.score) / 400));
  if (win) return Math.max(5, Math.round(k * (1 - expected)));
  if ((s.fights + 1) % 4 === 0) return 0;
  return -Math.min(s.score - START, Math.round(k * expected));
}

function buyPlan(role) {
  const s = state(role);
  const max = BUY_MAX.filter(([v]) => (role.vipLevel || 0) >= v).pop()[1];
  if (s.bought >= max) return { error: 'buy limit reached' };
  const price = BUY_PRICE.filter(([n]) => s.bought + 1 >= n).pop()[1];
  return { cost: [{ id: -2, num: price }], gain: COST.map((c) => ({ ...c })), apply: () => { s.bought++; } };
}

module.exports = { state, gradeOf, grade, bots, ranking, rankOf, botRole, teams, hasTeam, match, scoreChange, buyPlan, parse,
  GRADES, STATIONS, FIGHT_TYPE, COST, WIN_REWARD, LOSS_REWARD };
