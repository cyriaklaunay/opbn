// Championnat (FuncEnum 43, Message.Championship, FightType 12). Played
// alone on this server: the 127 other contestants are generated pirates
// whose teams follow the player's progression. Client rules (1120043):
// - 128 contestants; 6 qualifying rounds against a random opponent (a win
//   gives points, a loss nothing); the 32 best enter the "Compétition au
//   Sommet": 4 groups of 8 in direct elimination (rounds 7-9); the 4 group
//   winners play the "Championnat" (semi-finals round 10, final round 11);
// - each round: preparation, bets, fight (stage 1, 2, 3);
// - one match a round can be bet on (only your own one when you play it);
//   a won bet doubles the stake;
// - rank rewards by mail at the end (t_championBean); 3 "vénérations" a day
//   (global 1120018, reward 1120015).
// Originally Tuesday and Thursday from 21:00 with long stages; here a
// tournament starts every day 2 minutes after the first visit, with
// 20-second stages (11 minutes in all).
const fight = require('./fight');
const arena = require('./arena');
const replays = require('./replays');
const NAMES = require('../gamedata/names.json');

const FIGHT_TYPE = 12;
const SIZE = 128;
const QUAL_ROUNDS = 6;
const LAST_ROUND = 11;
const STAGE_MS = Number(process.env.CHAMP_STAGE_MS) || 20000;
const ROUND_MS = 3 * STAGE_MS;
const WAIT_MS = 2 * 60000;
const WIN_POINTS = 50;
const BOT_ID = 820000001;
const BET_STEPS = [20, 30, 40, 50, 60, 70, 80, 100, 200, 500, 1000];
const START_CHIPS = 200;
const ADORE_MAX = 3;
const ADORE_REWARD = [{ id: -12, num: 60 }];
// t_championBean: [best rank of the band, reward]
const REWARDS = [[1, '-1+240000;-13+6000'], [2, '-1+200000;-13+5000'], [3, '-1+180000;-13+4500'], [4, '-1+160000;-13+4000'],
  [8, '-1+140000;-13+3500'], [16, '-1+120000;-13+3000'], [32, '-1+100000;-13+2500'], [128, '-1+80000;-13+2000']];
const TZ = process.env.GAME_TZ || 'Europe/Paris';

const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });
const day = (ms = Date.now()) => new Date(ms).toLocaleDateString('fr-CA', { timeZone: TZ });
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
const process_ = (round) => (round <= QUAL_ROUNDS ? 1 : round <= 9 ? 2 : 3);

function state(role) {
  if (!role.champ) role.champ = { day: '', start: 0, seed: 0, players: [], done: 0, mine: [], guesses: [], bet: null, hold: START_CHIPS,
    station: null, adored: [], adoreDay: '', best: 0, lastTop3: [], over: false, rank: 0, bracket: [], qual: [] };
  const s = role.champ;
  if (s.adoreDay !== day()) { s.adoreDay = day(); s.adored = []; }
  return s;
}

// A new tournament on the first visit of the day, once the last one is over.
function ensure(role, now = Date.now()) {
  const s = state(role);
  if (s.day === day(now) && s.players.length) return s;
  if (s.players.length && !s.over) return s;
  const seed = Math.floor(Math.random() * 1e9) + 1;
  const r = rng(seed);
  const myRank = Math.max(1, Math.min(SIZE, arena.rankOf(role) || SIZE));
  const order = Array.from({ length: SIZE }, (_, i) => i + 1).filter((x) => x !== myRank).sort(() => r() - 0.5);
  const players = [{ id: role.roleId, me: true, integral: 1000 - 5 * (myRank - 1) }];
  for (let i = 0; i < SIZE - 1; i++) {
    const rank = order[i];
    // Level from ~75 % (bottom) to ~110 % (top) of the player's heroes.
    const lv = 0.75 + Math.pow((SIZE - rank) / (SIZE - 1), 1.4) * 0.35;
    players.push({ id: BOT_ID + i, name: `${NAMES.b[Math.floor(r() * NAMES.b.length)]} ${NAMES.a[Math.floor(r() * NAMES.a.length)]}`,
      seed: Math.floor(r() * 1e9), lv, integral: 1000 - 5 * (rank - 1) });
  }
  Object.assign(s, { day: day(now), start: now + WAIT_MS, seed, players, done: 0, mine: [], guesses: [], bet: null, hold: START_CHIPS,
    over: false, rank: 0, bracket: [], qual: [], groups: [], finalists: [], ranks: {} });
  return s;
}

// Phase at a time: { gameState 0-4, round, stage 0-3, stageEnd (ms) }.
function phase(s, now = Date.now()) {
  if (now < s.start) return { gameState: 0, round: 0, stage: 0, stageEnd: s.start };
  const round = Math.floor((now - s.start) / ROUND_MS) + 1;
  if (round > LAST_ROUND) return { gameState: 4, round: LAST_ROUND, stage: 0, stageEnd: 0 };
  const stage = 1 + Math.floor(((now - s.start) % ROUND_MS) / STAGE_MS);
  return { gameState: process_(round), round, stage, stageEnd: s.start + (round - 1) * ROUND_MS + stage * STAGE_MS };
}
const fightStart = (s, round) => s.start + (round - 1) * ROUND_MS + 2 * STAGE_MS;

const player = (s, id) => s.players.find((p) => p.id === id);

// Contestant as a role able to fight (the player, or a generated pirate).
const cache = new Map();
function roleOf(role, s, id) {
  const p = player(s, id);
  if (!p || p.me) {
    const st = s.station && (s.station.gridList || []).some(Boolean) ? s.station : (role.stations || []).find((x) => x.stationType === 1);
    return { ...role, stations: st ? [{ ...st, stationType: 1 }] : role.stations };
  }
  const key = `${s.seed}:${id}`;
  if (!cache.has(key)) {
    if (cache.size > 400) cache.clear();
    // arena.botRole: level 70 % + (integral - 700) / 1500 * 60 %.
    cache.set(key, arena.botRole(role, { roleId: p.id, name: p.name, seed: p.seed, integral: Math.round(700 + (p.lv - 0.7) / 0.6 * 1500) }));
  }
  return cache.get(key);
}
const team = (r, camp) => fight.petTeam(r, 1, camp);
const powerOf = (r) => Math.round(team(r, 2).reduce((n, e) => n + fight.powerOf(e), 0));

// Real fight between two contestants; the replay is kept for the screens.
function battle(role, s, a, b, round) {
  const ra = roleOf(role, s, a), rb = roleOf(role, s, b);
  const pa = player(s, a), pb = player(s, b);
  let win, replay;
  const audit = process.env.FIGHT_AUDIT;
  try {
    if (!pa.me && !pb.me) process.env.FIGHT_AUDIT = '0';
    if (pb.me) {
      ({ win, replay } = fight.simulate(role, team(rb, 1), team(ra, 2), FIGHT_TYPE, { opponent: ra }));
      win = !win;
    } else ({ win, replay } = fight.simulate(pa.me ? role : ra, team(ra, 1), team(rb, 2), FIGHT_TYPE, { opponent: pa.me ? rb : { ...rb, isBot: false } }));
  } finally { if (audit === undefined) delete process.env.FIGHT_AUDIT; else process.env.FIGHT_AUDIT = audit; }
  const key = replays.put(`ch${role.roleId}_${s.seed}_${round}_${a}_${b}`, replay);
  return { winner: win ? a : b, key };
}

// Quick result between two pirates (matches nobody watches).
function quick(s, a, b, r) {
  const fa = Math.pow(player(s, a).lv || 1, 6), fb = Math.pow(player(s, b).lv || 1, 6);
  return r() < fa / (fa + fb) ? a : b;
}

// Pairs of a qualifying round (random, fixed by the seed).
function qualPairs(s, round) {
  const r = rng(s.seed + round * 7919);
  const ids = s.players.map((p) => p.id).sort(() => r() - 0.5);
  const out = [];
  for (let i = 0; i < ids.length; i += 2) out.push([ids[i], ids[i + 1]]);
  return out;
}

// Matches of an elimination round: { area 1-5, idx, a, b } (idx = place of
// the match on the group's board: 0-3, 4-5, 6; final board 0-1, 2).
function bracketMatches(s, round) {
  if (round <= QUAL_ROUNDS) return [];
  if (round <= 9) {
    const out = [];
    s.groups.forEach((g, gi) => {
      const alive = round === 7 ? g : s.bracket.filter((m) => m.round === round - 1 && m.area === gi + 1).sort((x, y) => x.idx - y.idx).map((m) => m.winner);
      const base = round === 7 ? 0 : round === 8 ? 4 : 6;
      for (let i = 0; i < alive.length; i += 2) out.push({ round, area: gi + 1, idx: base + i / 2, a: alive[i], b: alive[i + 1] });
    });
    return out;
  }
  if (round === 10) return [{ round, area: 5, idx: 0, a: s.finalists[0], b: s.finalists[1] }, { round, area: 5, idx: 1, a: s.finalists[2], b: s.finalists[3] }];
  const semis = s.bracket.filter((m) => m.round === 10).sort((x, y) => x.idx - y.idx);
  return semis.length === 2 ? [{ round, area: 5, idx: 2, a: semis[0].winner, b: semis[1].winner }] : [];
}

const matchesOf = (s, round) => (round <= QUAL_ROUNDS ? qualPairs(s, round).map(([a, b], idx) => ({ round, area: 0, idx, a, b })) : bracketMatches(s, round));
const myMatch = (s, role, round) => matchesOf(s, round).find((m) => m.a === role.roleId || m.b === role.roleId);

// The match offered to bets in a round: your own one, else a random one.
function guessMatch(s, role, round) {
  const mine = myMatch(s, role, round);
  if (mine) return mine;
  const list = matchesOf(s, round);
  if (!list.length) return null;
  return list[Math.floor(rng(s.seed + round * 104729)() * list.length)];
}

// Resolves every round whose fight has started. Returns mails to send.
function advance(role, now = Date.now(), sendMail = null) {
  const s = ensure(role, now);
  const mails = [];
  while (s.done < LAST_ROUND && now >= fightStart(s, s.done + 1)) {
    const round = s.done + 1;
    const gm = guessMatch(s, role, round);
    const results = [];
    const r = rng(s.seed + round * 31);
    for (const m of matchesOf(s, round)) {
      const watched = m.round > QUAL_ROUNDS || m.a === role.roleId || m.b === role.roleId || (gm && gm.a === m.a && gm.b === m.b);
      const res = watched ? battle(role, s, m.a, m.b, round) : { winner: quick(s, m.a, m.b, r), key: '' };
      results.push({ ...m, ...res });
    }
    if (round <= QUAL_ROUNDS) {
      for (const m of results) player(s, m.winner).integral += WIN_POINTS;
      s.qual.push(results.filter((m) => m.key).map((m) => ({ a: m.a, b: m.b, winner: m.winner, key: m.key })));
    } else s.bracket.push(...results);
    // My match record.
    const mine = results.find((m) => m.a === role.roleId || m.b === role.roleId);
    if (mine) s.mine.unshift({ round, win: mine.winner === role.roleId, enemy: mine.a === role.roleId ? mine.b : mine.a,
      gain: round <= QUAL_ROUNDS && mine.winner === role.roleId ? WIN_POINTS : 0, key: mine.key });
    // Bet.
    if (s.bet && s.bet.round === round && gm) {
      const m = results.find((x) => x.a === gm.a && x.b === gm.b);
      const won = m && m.winner === s.bet.roleId;
      const change = won ? s.bet.num : -s.bet.num;
      s.hold = Math.max(0, s.hold + change);
      s.guesses.unshift({ round, change, left: gm.a, right: gm.b, leftWin: m && m.winner === gm.a, key: m ? m.key : '' });
      s.bet = null;
    }
    if (round === QUAL_ROUNDS) {
      const top = s.players.slice().sort((x, y) => y.integral - x.integral || x.id - y.id);
      top.forEach((p, i) => { if (i >= 32) s.ranks[p.id] = i + 1; });
      // Snake seeding into 4 groups, then 1-8 / 4-5 / 2-7 / 3-6 placings.
      const groups = [[], [], [], []];
      top.slice(0, 32).forEach((p, i) => { const k = Math.floor(i / 4) % 2 ? 3 - (i % 4) : i % 4; groups[k].push(p.id); });
      s.groups = groups.map((g) => [g[0], g[7], g[3], g[4], g[1], g[6], g[2], g[5]]);
    }
    if (round > QUAL_ROUNDS && round <= 9) for (const m of results) s.ranks[m.a === m.winner ? m.b : m.a] = { 7: 17, 8: 9, 9: 5 }[round];
    if (round === 9) s.finalists = [1, 2, 3, 4].map((a) => results.find((m) => m.area === a).winner);
    if (round === 10) {
      const losers = results.map((m) => (m.a === m.winner ? m.b : m.a)).sort((x, y) => player(s, y).integral - player(s, x).integral);
      s.ranks[losers[0]] = 3; s.ranks[losers[1]] = 4;
    }
    if (round === 11) {
      const m = results[0];
      s.ranks[m.winner] = 1; s.ranks[m.a === m.winner ? m.b : m.a] = 2;
    }
    s.done = round;
  }
  if (s.done >= LAST_ROUND && !s.over) {
    s.over = true;
    s.rank = rankOf(s, role.roleId);
    if (!s.best || s.rank < s.best) s.best = s.rank;
    s.lastTop3 = [1, 2, 3].map((k) => Object.keys(s.ranks).find((id) => s.ranks[id] === k)).filter(Boolean).map(Number);
    const items = parse((REWARDS.find(([max]) => s.rank <= max) || REWARDS[REWARDS.length - 1])[1]);
    if (s.hold > 0) items.push({ id: -13, num: s.hold });
    if (sendMail) mails.push(sendMail(role, { title: 'Récompense du Championnat', sender: 'Championnat', items,
      content: `Tu as terminé No. ${s.rank} du Championnat. Tes ${s.hold} Pièces de Pari ont été converties en Pièces d'Honneur.` }));
  }
  return mails;
}

// Current rank of a contestant (provisional during the tournament).
function rankOf(s, id) {
  if (s.ranks && typeof s.ranks[id] === 'number') return s.ranks[id];
  if (s.done < QUAL_ROUNDS) return s.players.slice().sort((x, y) => y.integral - x.integral || x.id - y.id).findIndex((p) => p.id === id) + 1;
  return s.done >= 9 ? 4 : s.done >= 8 ? 8 : s.done >= 7 ? 16 : 32;
}
// Lowest rank already decided on the boards.
const displayMax = (s) => (s.done >= 11 ? 1 : s.done >= 10 ? 2 : s.done >= 9 ? 4 : s.done >= 8 ? 8 : s.done >= 7 ? 16 : 32);

function bet(role, roleId, num) {
  const s = state(role);
  const ph = phase(s);
  if (ph.stage !== 2) return { error: 'not betting time' };
  const gm = guessMatch(s, role, ph.round);
  if (!gm) return { error: 'no match to bet on' };
  if (s.bet && s.bet.round === ph.round) return { error: 'already bet' };
  if (![gm.a, gm.b].includes(roleId)) return { error: 'no match to bet on' };
  if ((gm.a === role.roleId || gm.b === role.roleId) && roleId !== role.roleId) return { error: 'bet on yourself' };
  if (!BET_STEPS.includes(num) || num > s.hold) return { error: 'not enough bet coins' };
  s.bet = { round: ph.round, roleId, num };
  return { ok: true };
}

function adore(role, roleId) {
  const s = state(role);
  if (s.adored.length >= ADORE_MAX) return { error: 'no adore left' };
  if (s.adored.includes(roleId)) return { error: 'already adored' };
  s.adored.push(roleId);
  return { reward: ADORE_REWARD.map((x) => ({ ...x })) };
}

module.exports = { state, ensure, phase, advance, roleOf, team, powerOf, player, matchesOf, myMatch, guessMatch, rankOf, displayMax, bet, adore,
  FIGHT_TYPE, QUAL_ROUNDS, LAST_ROUND, BET_STEPS, BOT_ID };
