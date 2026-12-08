// Arène (func 2, FightType 5). Rules from the client text (1140052):
// 3 free challenges a day (global 1140001), then a Ticket de Défi d'Arène
// (101007) or 20 diamonds (1140002); a win raises the tournament points
// (more against a stronger opponent) and lowers the opponent's, a loss
// changes nothing; 7-day seasons; daily rank rewards at 21:00 and season
// rewards by mail (t_arena_rewardBean); at season end points go to 70 %
// (minimum 1000). Each challenge gives a random reward (1140022 win,
// 1140023 loss: "item+num+weight").
// Opponents: the other roles of this server plus generated pirates whose
// teams scale with the player's own heroes.
const fight = require('./fight');
const store = require('../services/role-store');
const NAMES = require('../gamedata/names.json');

const FREE = 3;
const COST = [{ id: 101007, num: 1 }, { id: -2, num: 20 }];
const START = 1000;
const SEASON_MS = 7 * 86400000;
const BOTS = 30;
const BOT_ID = 800000001;
const WIN_REWARD = '101009+10+20;-6+8000+25;-13+15+8;-1+20000+50';
const LOSS_REWARD = '101009+6+20;-6+4800+25;-13+9+8;-1+12000+50';
const ADORE_REWARD = [{ id: -1, num: 10000 }];
const RANK_REWARDS = [
  [1, 1, '-2+200;-13+500', '-2+600;-13+5000'], [2, 2, '-2+150;-13+400', '-2+400;-13+4000'], [3, 3, '-2+120;-13+300', '-2+300;-13+3000'],
  [4, 5, '-2+100;-13+250', '-2+260;-13+2500'], [6, 10, '-2+80;-13+220', '-2+200;-13+2000'], [11, 20, '-2+60;-13+200', '-2+160;-13+1500'],
  [21, 50, '-2+50;-13+180', '-2+140;-13+1000'], [51, 100, '-2+40;-13+160', '-2+120;-13+750'], [101, 200, '-2+30;-13+140', '-2+100;-13+500'],
  [201, 500, '-2+20;-13+120', '-2+80;-13+400'], [501, 1000, '-2+10;-13+100', '-2+60;-13+300'],
];
const TZ = process.env.GAME_TZ || 'Europe/Paris';
const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });
const day = (ms = Date.now()) => new Date(ms).toLocaleDateString('fr-CA', { timeZone: TZ });
const hour = (ms = Date.now()) => Number(new Date(ms).toLocaleString('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }));

// Small deterministic random generator (bots keep their name and team).
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

function state(role) {
  if (!role.arena) role.arena = { integral: START, day: '', used: 0, seasonStart: Date.now(), seasonFights: 0, adored: [], logs: [], bots: [], fightList: [], rewardDay: '' };
  const s = role.arena;
  if (!s.bots.length) {
    const r = rng(role.roleId || 7);
    for (let i = 0; i < BOTS; i++) {
      s.bots.push({ roleId: BOT_ID + i, name: `${NAMES.b[Math.floor(r() * NAMES.b.length)]} ${NAMES.a[Math.floor(r() * NAMES.a.length)]}`,
        integral: Math.round(700 + r() * 1500), seed: Math.floor(r() * 1e9), head: 0 });
    }
  }
  if (s.day !== day()) { s.day = day(); s.used = 0; s.adored = []; }
  return s;
}

// Hero pool for generated teams: SSR and better heroes known by the tables.
let POOL = null;
function pool() {
  if (!POOL) POOL = Object.entries(fight.T.pet).filter(([id, p]) => Number(id) < 1000 && p.t_att && p.t_lim_star >= 9).map(([id]) => Number(id));
  return POOL;
}

// Generated team strength follows the bot's points: from ~70 % to ~130 %
// of the player's average hero level.
function botRole(role, bot) {
  const own = (role.pets || []).slice().sort((a, b) => b.level - a.level).slice(0, 6);
  const avgLv = own.length ? own.reduce((n, p) => n + p.level, 0) / own.length : 1;
  const avgStar = own.length ? Math.round(own.reduce((n, p) => n + p.star, 0) / own.length) : 5;
  // Advancement (quality) unlocks the skills: bots follow the player's
  // own heroes, so they use their skills and ultimates too.
  const avgQuality = own.length ? Math.round(own.reduce((n, p) => n + (p.quality || 0), 0) / own.length) : 0;
  const f = 0.7 + Math.max(0, Math.min(1, (bot.integral - 700) / 1500)) * 0.6;
  const r = rng(bot.seed);
  const ids = [];
  const list = pool();
  while (ids.length < 6 && ids.length < list.length) { const id = list[Math.floor(r() * list.length)]; if (!ids.includes(id)) ids.push(id); }
  const pets = ids.map((id, j) => {
    const cfg = fight.T.pet[String(id)];
    return { instanceId: j + 1, petId: id, star: Math.max(cfg.t_ini_star, Math.min(cfg.t_lim_star, avgStar)),
      level: Math.max(1, Math.min(280, Math.round(avgLv * f))), quality: Math.max(3, avgQuality),
      // The player's progression, hero by hero: equipment and haki.
      equipList: own.length ? (own[j % own.length].equipList || [0, 0, 0, 0]).slice() : [0, 0, 0, 0],
      talentList: own.length ? (own[j % own.length].talentList || []).slice() : [], skinId: 0 };
  });
  const b = { roleId: bot.roleId, roleName: bot.name, level: role.level, headIcon: headOf(bot), headFrame: 101, showModel: 0,
    vipLevel: 0, pets, stations: [{ stationType: 1, station: 1, gridList: pets.map((p) => p.instanceId) }], arena: { integral: bot.integral }, isBot: true,
    // and the player's faction soul and guild skills.
    campSkill: role.campSkill ? JSON.parse(JSON.stringify(role.campSkill)) : undefined,
    guildSkills: role.guildSkills ? { ...role.guildSkills } : undefined };
  return b;
}

const headOf = (bot) => { const p = pool(); return p.length ? p[bot.seed % p.length] * 100 + 1 : 10201; };
const realOpponents = (role) => store.all().filter((r) => r && r.roleId !== role.roleId && r.roleName && (r.pets || []).length && r.stations);
const integralOf = (r) => (r.arena && r.arena.integral) || START;

function power(r) {
  try { return fight.petTeam(r, 1, 2).reduce((n, e) => n + fight.powerOf(e), 0); } catch (e) { return 0; }
}

// Everybody in the ranking: bots, other roles and the player.
function everyone(role) {
  const s = state(role);
  const list = [...s.bots.map((b) => ({ roleId: b.roleId, roleName: b.name, level: role.level, headIcon: headOf(b), headFrame: 101, vipLevel: 0, arena: { integral: b.integral }, bot: b })),
    ...realOpponents(role), role];
  return list.sort((a, b) => integralOf(b) - integralOf(a) || a.roleId - b.roleId);
}

const rankOf = (role) => everyone(role).findIndex((r) => r.roleId === role.roleId) + 1;

function find(role, roleId) {
  const s = state(role);
  const bot = s.bots.find((b) => b.roleId === roleId);
  if (bot) return { r: botRole(role, bot), bot };
  const r = realOpponents(role).find((x) => x.roleId === roleId);
  return r ? { r } : null;
}

function listing(role, r, rank) {
  return { roleId: r.roleId, modelId: r.showModel || 0, roleName: r.roleName, guildName: '', lv: r.level || 1, vip: r.vipLevel || 0,
    headID: r.headIcon || 10201, frameID: r.headFrame || 101, integral: integralOf(r), strength: r.isBot ? power(r) : (r.fightPower || power(r)), adore: 0, ranking: rank };
}

// Three opponents: one stronger, one close, one weaker (in points).
function refresh(role) {
  const s = state(role);
  const me = s.integral;
  const all = everyone(role).filter((r) => r.roleId !== role.roleId);
  const pickNear = (lo, hi, taken) => {
    const c = all.filter((r) => !taken.includes(r.roleId) && integralOf(r) >= lo && integralOf(r) <= hi);
    return c.length ? c[Math.floor(Math.random() * c.length)].roleId : null;
  };
  const ids = [];
  for (const [lo, hi] of [[me + 30, me + 400], [me - 60, me + 60], [me - 400, me - 30]]) { const id = pickNear(lo, hi, ids); if (id) ids.push(id); }
  for (const r of all) { if (ids.length >= 3) break; if (!ids.includes(r.roleId)) ids.push(r.roleId); }
  s.fightList = ids;
  return ids;
}

function fightList(role) {
  const s = state(role);
  if (s.fightList.length < 3) refresh(role);
  const ranks = new Map(everyone(role).map((r, i) => [r.roleId, i + 1]));
  return s.fightList.map((id) => find(role, id)).filter(Boolean).map(({ r }) => listing(role, r, ranks.get(r.roleId) || 0));
}

function topThree(role) {
  return everyone(role).slice(0, 3).map((r, i) => listing(role, r.bot ? botRole(role, r.bot) : r, i + 1));
}

function costOf(role, count) {
  const s = state(role);
  if (s.used < FREE) return [];
  return count(COST[0].id) >= COST[0].num ? [COST[0]] : [COST[1]];
}

function pickReward(list) {
  const pool = list.split(';').map((p) => p.split('+').map(Number));
  const total = pool.reduce((n, p) => n + p[2], 0);
  let x = Math.random() * total;
  for (const [id, num, w] of pool) { x -= w; if (x < 0) return [{ id, num }]; }
  return [{ id: pool[0][0], num: pool[0][1] }];
}

// Apply a challenge result; returns point changes and the random reward.
function result(role, target, win) {
  const s = state(role);
  s.used++;
  s.seasonFights++;
  const before = s.integral;
  const oppBefore = integralOf(target.r);
  let gain = 0;
  if (win) {
    gain = Math.max(5, Math.min(50, Math.round(20 + (oppBefore - before) / 10)));
    s.integral += gain;
    const loss = Math.round(gain * 0.75);
    if (target.bot) target.bot.integral = Math.max(START / 2, target.bot.integral - loss);
    else if (target.r.arena) target.r.arena.integral = Math.max(START / 2, integralOf(target.r) - loss);
  }
  s.logs.unshift({ ms: Date.now(), head: target.r.headIcon || 10201, name: target.r.roleName, win, change: gain });
  s.logs = s.logs.slice(0, 20);
  refresh(role);
  return { before, after: s.integral, oppBefore, oppAfter: integralOf(target.bot ? { arena: { integral: target.bot.integral } } : target.r), reward: pickReward(win ? WIN_REWARD : LOSS_REWARD) };
}

const rewardsFor = (rank, season) => { const row = RANK_REWARDS.find(([a, b]) => rank >= a && rank <= b); return row ? parse(row[season ? 3 : 2]) : []; };

// Daily (21:00) and season rewards, sent by mail. Returns the new mails.
function settle(role, sendMail) {
  const s = state(role);
  const out = [];
  if (hour() >= 21 && s.rewardDay !== day()) {
    s.rewardDay = day();
    const rank = rankOf(role);
    const items = rewardsFor(rank, false);
    if (items.length) out.push(sendMail(role, { beanId: 1015, params: [String(rank)], title: "Récompense de Rang Quotidien de l'Arène",
      content: `Tu étais classé No. ${rank} dans l'Arène à 21h00.`, sender: 'Arène', items }));
  }
  if (Date.now() - s.seasonStart >= SEASON_MS) {
    const rank = rankOf(role);
    const items = rewardsFor(rank, true);
    if (items.length) out.push(sendMail(role, { beanId: 1016, params: [String(rank)], title: "Récompense de Rang de Saison de l'Arène",
      content: `Tu as terminé No. ${rank} dans l'Arène cette saison.`, sender: 'Arène', items }));
    s.seasonStart += SEASON_MS * Math.floor((Date.now() - s.seasonStart) / SEASON_MS);
    s.seasonFights = 0;
    s.boxes = [];
    s.integral = Math.max(START, Math.round(s.integral * 0.7));
    for (const b of s.bots) b.integral = Math.max(START, Math.round(b.integral * 0.7));
  }
  return out;
}

function adore(role, roleId) {
  const s = state(role);
  if (s.adored.includes(roleId)) return { error: 'already adored' };
  if (!topThree(role).some((r) => r.roleId === roleId)) return { error: 'unknown player' };
  s.adored.push(roleId);
  return { reward: ADORE_REWARD };
}

// Season chests (t_reward_numBean): box i opens after t_num challenges in
// the season, once per season.
const BOXES = [[10, '101008+5'], [20, '101002+1'], [35, '101002+1'], [50, '101005+1'], [70, '101005+1'], [90, '101003+1'], [120, '101003+1']];
function openBox(role, boxId) {
  const s = state(role);
  if (!s.boxes) s.boxes = [];
  const row = BOXES[boxId];
  if (!row) return { error: 'unknown chest' };
  if (s.boxes.includes(boxId)) return { error: 'chest already opened' };
  if ((s.seasonFights || 0) < row[0]) return { error: 'not enough challenges' };
  s.boxes.push(boxId);
  return { reward: parse(row[1]) };
}

const rankEntries = (role) => state(role).bots.map((b) => ({ roleId: b.roleId, roleName: b.name, level: role.level, headIcon: headOf(b), headFrame: 101, vipLevel: 0, arena: { integral: b.integral } }));

module.exports = { state, fightList, topThree, refresh, find, costOf, result, settle, adore, openBox, rankOf, rankEntries, botRole, headOf, SEASON_MS, FREE };
