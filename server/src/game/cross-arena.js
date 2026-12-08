// Arène inter-serveurs / Tournoi Inter-Serveurs (FuncEnum 45,
// Message.CrossArena, FightType 14). Played alone on this server: the 31
// other contestants are generated pirates following the player's
// progression. Client rules (1260093):
// - 32 contestants, three 5v5 formations each; a match is three fights
//   (formation 1 vs 1, 2 vs 2, 3 vs 3), two won fights win the match;
// - qualifiers: 4 rounds against a random opponent; in round r the 1st,
//   2nd and 3rd won fights give 3+r, 2+r, 1+r points (t_crossarena_scoreBean);
// - knockout: 4 groups of 8 (rounds 1-3: 55, 220, 880 points), then the 4
//   group winners: semi-finals (3550) and final (14200);
// - each round: preparation, bets, fight (round state 1, 2, 3); a won bet
//   pays 1.5 times the stake; bet coins become Pièces de Championnat (-25);
// - rank rewards by mail (t_crossarenaBean); adoring the top 3 (-33+60).
// Originally Friday (qualifiers) and Saturday (knockout) from 21:10; here a
// tournament starts every day 2 minutes after the first visit, with
// 20-second stages (9 minutes in all). The client computes its countdowns
// from the original schedule, so they do not match.
const fight = require('./fight');
const replays = require('./replays');
const NAMES = require('../gamedata/names.json');

const FIGHT_TYPE = 14;
const SIZE = 32;
const QUAL = 4;
const KO = 5;
const STAGE_MS = Number(process.env.CROSS_STAGE_MS) || 20000;
const ROUND_MS = 3 * STAGE_MS;
const WAIT_MS = 2 * 60000;
const BOT_ID = 830000001;
const KO_POINTS = [55, 220, 880, 3550, 14200];
const START_CHIPS = 150;
const ADORE_REWARD = [{ id: -33, num: 60 }];
// t_crossarenaBean: [last rank of the band, reward]
const REWARDS = [[1, '-1+1000000;-25+5000;105010+1'], [2, '-1+900000;-25+4500;105011+1'], [4, '-1+800000;-25+4000;105012+1'],
  [10, '-1+700000;-25+3500'], [20, '-1+600000;-25+3000'], [32, '-1+500000;-25+2500']];
const TZ = process.env.GAME_TZ || 'Europe/Paris';
const TEAMS = 3;

const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });
const day = (ms = Date.now()) => new Date(ms).toLocaleDateString('fr-CA', { timeZone: TZ });
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

function state(role) {
  if (!role.cross) role.cross = { day: '', start: 0, seed: 0, players: [], done: 0, matches: [], bets: [], bet: null, hold: START_CHIPS,
    teams: null, adored: [], adoreDay: '', best: 0, lastTop3: [], over: false, rank: 0, groups: [], finalists: [] };
  const s = role.cross;
  if (s.adoreDay !== day()) { s.adoreDay = day(); s.adored = []; }
  return s;
}

function ensure(role, now = Date.now()) {
  const s = state(role);
  if (s.day === day(now) && s.players.length) return s;
  if (s.players.length && !s.over) return s;
  const seed = Math.floor(Math.random() * 1e9) + 1;
  const r = rng(seed);
  const players = [{ id: role.roleId, me: true, score: 0 }];
  for (let i = 0; i < SIZE - 1; i++) {
    // The 31 best of the arena: ~80 % to ~105 % of the player's heroes.
    const lv = 0.8 + Math.pow(r(), 1.5) * 0.25;
    players.push({ id: BOT_ID + i, name: `${NAMES.b[Math.floor(r() * NAMES.b.length)]} ${NAMES.a[Math.floor(r() * NAMES.a.length)]}`,
      seed: Math.floor(r() * 1e9), lv, score: 0 });
  }
  Object.assign(s, { day: day(now), start: now + WAIT_MS, seed, players, done: 0, matches: [], bets: [], bet: null, hold: START_CHIPS,
    over: false, rank: 0, groups: [], finalists: [], ranks: {} });
  return s;
}

// { gameState 0 not started / 1 qualifiers / 2 knockout, gameRound,
//   roundState 1-3, over }. Rounds 1-4 qualifiers, then knockout 1-5.
function phase(s, now = Date.now()) {
  if (now < s.start) return { gameState: 0, round: 0, roundState: 1, over: false, stageEnd: s.start, index: 0 };
  const index = Math.floor((now - s.start) / ROUND_MS) + 1;
  if (index > QUAL + KO) return { gameState: 2, round: KO, roundState: 3, over: true, stageEnd: 0, index: QUAL + KO };
  const roundState = 1 + Math.floor(((now - s.start) % ROUND_MS) / STAGE_MS);
  return { gameState: index <= QUAL ? 1 : 2, round: index <= QUAL ? index : index - QUAL, roundState, over: false, index,
    stageEnd: s.start + (index - 1) * ROUND_MS + roundState * STAGE_MS };
}
const fightStart = (s, index) => s.start + (index - 1) * ROUND_MS + 2 * STAGE_MS;
const player = (s, id) => s.players.find((p) => p.id === id);

// Hero pool of the pirates (as the arena: SSR and better).
let POOL = null;
const pool = () => (POOL ||= Object.entries(fight.T.pet).filter(([id, p]) => Number(id) < 1000 && p.t_att && p.t_lim_star >= 9).map(([id]) => Number(id)));

// Default formations of the player: the 15 best heroes, 5 by 5.
function defaultTeams(role) {
  const best = (role.pets || []).slice().sort((a, b) => b.level - a.level || b.star - a.star).slice(0, 15).map((p) => p.instanceId);
  return [0, 1, 2].map((i) => ({ stationType: i + 1, station: 1, artifact: 0, gridList: best.slice(i * 5, i * 5 + 5) }));
}

// A contestant as a role with three stations (types 1-3).
const cache = new Map();
function roleOf(role, s, id) {
  const p = player(s, id);
  if (!p || p.me) {
    const teams = (s.teams || defaultTeams(role)).map((t, i) => ({ ...t, stationType: i + 1 }));
    return { ...role, stations: teams };
  }
  const key = `${s.seed}:${id}`;
  if (cache.has(key)) return cache.get(key);
  if (cache.size > 200) cache.clear();
  const own = (role.pets || []).slice().sort((a, b) => b.level - a.level).slice(0, 15);
  const avg = (f, d) => (own.length ? own.reduce((n, x) => n + (f(x) || 0), 0) / own.length : d);
  const r = rng(p.seed);
  const list = pool();
  const ids = [];
  while (ids.length < 15 && ids.length < list.length) { const x = list[Math.floor(r() * list.length)]; if (!ids.includes(x)) ids.push(x); }
  const pets = ids.map((pid, j) => {
    const cfg = fight.T.pet[String(pid)];
    const src = own.length ? own[j % own.length] : {};
    return { instanceId: j + 1, petId: pid, star: Math.max(cfg.t_ini_star, Math.min(cfg.t_lim_star, Math.round(avg((x) => x.star, 5)))),
      level: Math.max(1, Math.min(280, Math.round(avg((x) => x.level, 1) * p.lv))), quality: Math.max(3, Math.round(avg((x) => x.quality, 0))),
      equipList: (src.equipList || [0, 0, 0, 0]).slice(), talentList: (src.talentList || []).slice(), skinId: 0 };
  });
  const b = { roleId: p.id, roleName: p.name, level: role.level, headIcon: ids[0] * 100 + 1, headFrame: 101, showModel: 0, vipLevel: 0, pets, isBot: true,
    arena: { integral: Math.round(700 + (p.lv - 0.7) / 0.6 * 1500) },
    stations: [0, 1, 2].map((i) => ({ stationType: i + 1, station: 1, artifact: 0, gridList: [1, 2, 3, 4, 5].map((k) => i * 5 + k) })),
    campSkill: role.campSkill ? JSON.parse(JSON.stringify(role.campSkill)) : undefined,
    guildSkills: role.guildSkills ? { ...role.guildSkills } : undefined };
  cache.set(key, b);
  return b;
}
const hasTeam = (r, i) => (r.stations || []).some((st) => st.stationType === i + 1 && (st.gridList || []).some(Boolean));
const team = (r, i, camp) => (hasTeam(r, i) ? fight.petTeam(r, i + 1, camp) : []);
const powerOf = (r) => Math.round([0, 1, 2].reduce((n, i) => n + team(r, i, 2).reduce((m, e) => m + fight.powerOf(e), 0), 0));

// A match: three fights; returns { winner, results [left won?], keys }.
function play(role, s, a, b, index) {
  const ra = roleOf(role, s, a), rb = roleOf(role, s, b);
  const pa = player(s, a), pb = player(s, b);
  const results = [], keys = [];
  const audit = process.env.FIGHT_AUDIT;
  try {
    if (!pa.me && !pb.me) process.env.FIGHT_AUDIT = '0';
    for (let i = 0; i < TEAMS; i++) {
      const ta = team(ra, i, 1), tb = team(rb, i, 2);
      if (!ta.length || !tb.length) { results.push(!!ta.length); keys.push(''); continue; }
      let win, replay;
      if (pb.me) {
        ({ win, replay } = fight.simulate(role, team(rb, i, 1), team(ra, i, 2), FIGHT_TYPE, { opponent: ra }));
        win = !win;
      } else ({ win, replay } = fight.simulate(pa.me ? role : ra, ta, tb, FIGHT_TYPE, { opponent: pa.me ? rb : { ...rb, isBot: false } }));
      results.push(win);
      keys.push(replays.put(`ca${role.roleId}_${s.seed}_${index}_${a}_${b}_${i}`, replay));
    }
  } finally { if (audit === undefined) delete process.env.FIGHT_AUDIT; else process.env.FIGHT_AUDIT = audit; }
  return { winner: results.filter(Boolean).length >= 2 ? a : b, results, keys };
}

// Quick result between pirates nobody watches.
function quick(s, a, b, r) {
  const results = [0, 1, 2].map(() => { const fa = Math.pow(player(s, a).lv, 6), fb = Math.pow(player(s, b).lv, 6); return r() < fa / (fa + fb); });
  return { winner: results.filter(Boolean).length >= 2 ? a : b, results, keys: ['', '', ''] };
}

function pairsOf(s, index) {
  if (index <= QUAL) {
    const r = rng(s.seed + index * 7919);
    const ids = s.players.map((p) => p.id).sort(() => r() - 0.5);
    const out = [];
    for (let i = 0; i < ids.length; i += 2) out.push({ index, group: 0, a: ids[i], b: ids[i + 1] });
    return out;
  }
  const k = index - QUAL;
  if (k <= 3) {
    const out = [];
    s.groups.forEach((g, gi) => {
      const alive = k === 1 ? g : s.matches.filter((m) => m.index === index - 1 && m.group === gi + 1).map((m) => m.winner);
      for (let i = 0; i < alive.length; i += 2) out.push({ index, group: gi + 1, a: alive[i], b: alive[i + 1] });
    });
    return out;
  }
  if (k === 4) return [{ index, group: 5, a: s.finalists[0], b: s.finalists[1] }, { index, group: 5, a: s.finalists[2], b: s.finalists[3] }];
  const semis = s.matches.filter((m) => m.index === index - 1);
  return semis.length === 2 ? [{ index, group: 5, a: semis[0].winner, b: semis[1].winner }] : [];
}
const myPair = (s, role, index) => pairsOf(s, index).find((m) => m.a === role.roleId || m.b === role.roleId);
function betPair(s, role, index) {
  const list = pairsOf(s, index).filter((m) => m.a !== role.roleId && m.b !== role.roleId);
  if (!list.length) return null;
  return list[Math.floor(rng(s.seed + index * 104729)() * list.length)];
}
const uid = (s, m) => (s.seed % 1000000) * 1000 + m.index * 50 + ((m.group || 0) * 10) + Math.max(0, pairsOf(s, m.index).findIndex((x) => x.a === m.a && x.b === m.b) % 10);

function advance(role, now = Date.now(), sendMail = null) {
  const s = ensure(role, now);
  const mails = [];
  while (s.done < QUAL + KO && now >= fightStart(s, s.done + 1)) {
    const index = s.done + 1;
    const bp = betPair(s, role, index);
    const r = rng(s.seed + index * 31);
    for (const m of pairsOf(s, index)) {
      const watched = index > QUAL || m.a === role.roleId || m.b === role.roleId || (bp && bp.a === m.a && bp.b === m.b);
      const res = watched ? play(role, s, m.a, m.b, index) : quick(s, m.a, m.b, r);
      const rec = { ...m, ...res, id: uid(s, m), watched };
      if (index <= QUAL) {
        let k = 0;
        res.results.forEach((w) => { if (w) player(s, m.a).score += [3, 2, 1][k++] + index; });
        k = 0;
        res.results.forEach((w) => { if (!w) player(s, m.b).score += [3, 2, 1][k++] + index; });
      } else player(s, res.winner).score += KO_POINTS[index - QUAL - 1];
      rec.scoreA = player(s, m.a).score; rec.scoreB = player(s, m.b).score;
      s.matches.push(rec);
      if (s.bet && s.bet.index === index && bp && bp.a === m.a && bp.b === m.b) {
        const won = res.winner === s.bet.roleId;
        const change = won ? Math.floor(s.bet.num * 0.5) : -s.bet.num;
        s.hold = Math.max(0, s.hold + (won ? s.bet.num + change : 0));
        s.bets.unshift({ id: rec.id, roleId: s.bet.roleId, num: s.bet.num, change });
        s.bet = null;
      }
    }
    // Keep only the matches the screens show.
    s.matches = s.matches.filter((m) => m.watched || m.index > QUAL);
    if (index === QUAL) {
      const top = s.players.slice().sort((x, y) => y.score - x.score || x.id - y.id);
      const groups = [[], [], [], []];
      top.forEach((p, i) => { const k = Math.floor(i / 4) % 2 ? 3 - (i % 4) : i % 4; groups[k].push(p.id); });
      s.groups = groups.map((g) => [g[0], g[7], g[3], g[4], g[1], g[6], g[2], g[5]]);
    }
    const k = index - QUAL;
    if (k >= 1 && k <= 3) for (const m of s.matches.filter((x) => x.index === index)) s.ranks[m.a === m.winner ? m.b : m.a] = { 1: 17, 2: 9, 3: 5 }[k];
    if (k === 3) s.finalists = [1, 2, 3, 4].map((g) => s.matches.find((m) => m.index === index && m.group === g).winner);
    if (k === 4) s.matches.filter((m) => m.index === index).forEach((m, i) => { s.ranks[m.a === m.winner ? m.b : m.a] = 3 + i; });
    if (k === 5) { const m = s.matches.find((x) => x.index === index); s.ranks[m.winner] = 1; s.ranks[m.a === m.winner ? m.b : m.a] = 2; }
    s.done = index;
  }
  if (s.done >= QUAL + KO && !s.over) {
    s.over = true;
    s.rank = rankOf(s, role.roleId);
    if (!s.best || s.rank < s.best) s.best = s.rank;
    s.lastTop3 = [1, 2, 3].map((k) => Number(Object.keys(s.ranks).find((id) => s.ranks[id] === k))).filter(Boolean);
    const items = parse((REWARDS.find(([max]) => s.rank <= max) || REWARDS[REWARDS.length - 1])[1]);
    if (s.hold > 0) items.push({ id: -25, num: s.hold });
    if (sendMail) mails.push(sendMail(role, { title: 'Récompense du Tournoi Inter-Serveurs', sender: 'Tournoi Inter-Serveurs', items,
      content: `Tu as terminé No. ${s.rank} du Tournoi Inter-Serveurs. Tes ${s.hold} Jetons de Pari ont été convertis en Pièces de Championnat.` }));
  }
  return mails;
}

// Rank: decided places first, then points.
function ranking(s) {
  return s.players.slice().sort((x, y) => ((s.ranks[x.id] || 99) - (s.ranks[y.id] || 99)) || y.score - x.score || x.id - y.id);
}
const rankOf = (s, id) => ranking(s).findIndex((p) => p.id === id) + 1;

function bet(role, roleId, num) {
  const s = state(role);
  const ph = phase(s);
  if (ph.roundState !== 2 || !ph.index) return { error: 'not betting time' };
  const bp = betPair(s, role, ph.index);
  if (!bp || ![bp.a, bp.b].includes(roleId)) return { error: 'no match to bet on' };
  if (s.bet && s.bet.index === ph.index) return { error: 'already bet' };
  if (!(num > 0)) return { error: 'bet is zero' };
  if (num > s.hold) return { error: 'not enough bet coins' };
  s.hold -= num;
  s.bet = { index: ph.index, roleId, num };
  return { ok: true };
}

function adore(role, roleId) {
  const s = state(role);
  if (s.adored.includes(roleId)) return { error: 'already adored' };
  s.adored.push(roleId);
  return { reward: ADORE_REWARD.map((x) => ({ ...x })) };
}

module.exports = { state, ensure, phase, advance, roleOf, team, hasTeam, powerOf, player, pairsOf, myPair, betPair, uid, ranking, rankOf, bet, adore,
  defaultTeams, FIGHT_TYPE, QUAL, KO, TEAMS };
