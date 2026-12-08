// Guilde (func 15, Message.Guild). Guilds are shared by every role of this
// server and saved with them (role-store shared state). A player can create
// one alone: creating costs global 1050001, joining is accepted at once while
// the guild has room (t_guildBean.t_crew_num).
//
// Daily donation (t_buildBean): one per role per day; gives t_award
// (-3 contribution, -4 guild coins) and t_exp_add guild experience, capped at
// global 1050004 a day for the guild. The guild's donation total of the day
// opens the chests of global 1050015 (1000/2000/3000), rewards 1050016-18.
//
// Guild skills (t_guild_skillBean): one track per hero type (t_petBean.t_type
// 1-3), ids type*10000+level. t_pro_add is the total bonus at that level,
// applied to every hero of that type. Reset: global 1050020, refunds the
// contribution and half of the Berrys spent.
const R = require('../gamedata/guild-rules.json');
const store = require('../services/role-store');
const { dayKey } = require('../util/time');
const { canonicalHeroId } = require('./hero-aliases');

const G = R.global;
const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });
const CHAIRMAN = 1;
const MEMBER = 4;
const MAX_LV = Math.max(...Object.keys(R.levels).map(Number));
const DAILY_EXP_CAP = G['1050004'];
const CHESTS = String(G['1050015']).split('+').map(Number);
const [NAME_MIN, NAME_MAX] = String(G['1050003']).split('+').map(Number);
const SKILL_TYPES = [1, 2, 3];
const PETS = require('../gamedata/tables.json').pet;

function db() {
  const s = store.shared('guilds', () => ({ nextId: 1001, list: {} }));
  return s;
}

const all = () => Object.values(db().list);
const byId = (id) => db().list[String(id)];

// Guild of a role (drops a stale link).
function of(role) {
  const id = role.guild && role.guild.id;
  const g = id && byId(id);
  if (!g || !g.members.some((m) => m.roleId === role.roleId)) {
    if (role.guild && role.guild.id) role.guild = { id: 0, name: '' };
    return null;
  }
  role.guild.name = g.name;
  daily(g);
  return g;
}

function daily(g) {
  if (g.day !== dayKey()) { g.day = dayKey(); g.dailyAll = 0; g.dailyExp = 0; g.donations = {}; g.claimed = {}; }
  return g;
}

const maxMembers = (g) => (R.levels[String(g.lv)] || R.levels['1']).crew;

function addExp(g, exp) {
  g.exp += exp;
  while (g.lv < MAX_LV && g.exp >= R.levels[String(g.lv)].exp) { g.exp -= R.levels[String(g.lv)].exp; g.lv++; }
}

const power = (g) => g.members.reduce((s, m) => s + ((store.byId(m.roleId) || {}).fightPower || 0), 0);

function memberInfo(g, m, toTicks) {
  const r = store.byId(m.roleId) || {};
  return {
    roleId: m.roleId, roleName: r.roleName || '', rolePost: m.post, dailyDonate: (g.donations || {})[m.roleId] || 0,
    strength: r.fightPower || 0, offlineTime: r.onlineNow ? 0 : toTicks(r.offlineTick || Date.now()), vip: r.vipLevel || 0,
    lv: r.level || 1, headId: r.headIcon || 0, farmeId: r.headFrame || 101,
  };
}

function mainData(role, toTicks) {
  const g = of(role);
  if (!g) return { guildID: 0, guildLv: 0, exp: 0, guildStrength: 0, dailyDonateId: 0, dailyAllDonate: 0, donateList: [], notice: '', guildLimit: '', members: [] };
  return {
    guildID: g.id, guildLv: g.lv, exp: g.exp, guildStrength: power(g), dailyDonateId: g.donations[role.roleId] || 0,
    dailyAllDonate: g.dailyAll, donateList: g.claimed[role.roleId] || [], notice: g.notice || '', guildLimit: g.limit || '',
    members: g.members.map((m) => memberInfo(g, m, toTicks)),
  };
}

function guildInfo(g) {
  const chair = g.members.find((m) => m.post === CHAIRMAN);
  return { guildID: g.id, guildName: g.name, chairmanName: ((chair && store.byId(chair.roleId)) || {}).roleName || '',
    guildNum: g.members.length, guildLv: g.lv, fightPower: power(g), guildLimit: g.limit || '' };
}

function checkName(name) {
  const n = String(name || '').trim();
  if (n.length < NAME_MIN || n.length > NAME_MAX) return { error: 'invalid guild name' };
  if (all().some((g) => g.name.toLowerCase() === n.toLowerCase())) return { error: 'guild name taken' };
  return { name: n };
}

function createPlan(role, name, limit) {
  if (of(role)) return { error: 'already in guild' };
  const c = checkName(name);
  if (c.error) return c;
  return { cost: parse(G['1050001']), apply: () => {
    const s = db();
    const g = { id: s.nextId++, name: c.name, notice: '', limit: limit || '', lv: 1, exp: 0, members: [{ roleId: role.roleId, post: CHAIRMAN }] };
    s.list[String(g.id)] = g;
    role.guild = { id: g.id, name: g.name };
    daily(g);
    store.save();
    return g;
  } };
}

function renamePlan(role, name) {
  const g = of(role);
  if (!g) return { error: 'not in guild' };
  if (postOf(g, role) !== CHAIRMAN) return { error: 'not guild leader' };
  const c = checkName(name);
  if (c.error) return c;
  return { cost: parse(G['1050008']), apply: () => { g.name = c.name; role.guild.name = c.name; store.save(); } };
}

const postOf = (g, role) => (g.members.find((m) => m.roleId === role.roleId) || {}).post;

function setNotice(role, text) {
  const g = of(role);
  if (!g) return { error: 'not in guild' };
  if (postOf(g, role) > 2) return { error: 'not guild leader' };
  g.notice = String(text || '').slice(0, 200);
  return { g };
}

function setLimit(role, limit) {
  const g = of(role);
  if (!g) return { error: 'not in guild' };
  if (postOf(g, role) > 2) return { error: 'not guild leader' };
  g.limit = String(limit || '');
  return { g };
}

// Join limit: "level+power" (empty or 0 = none).
function meetsLimit(g, role) {
  const [lv, pw] = String(g.limit || '').split('+').map(Number);
  return (!lv || role.level >= lv) && (!pw || (role.fightPower || 0) >= pw);
}

function search(role, name) {
  const q = String(name || '').toLowerCase();
  return all().filter((g) => !q || g.name.toLowerCase().includes(q) || String(g.id) === q)
    .sort((a, b) => b.lv - a.lv || b.members.length - a.members.length).slice(0, 20);
}

function join(role, guildId) {
  if (of(role)) return { error: 'already in guild' };
  const g = byId(guildId);
  if (!g) return { error: 'unknown guild' };
  daily(g);
  if (g.members.length >= maxMembers(g)) return { error: 'guild full' };
  if (!meetsLimit(g, role)) return { error: 'guild requirements not met' };
  g.members.push({ roleId: role.roleId, post: MEMBER });
  role.guild = { id: g.id, name: g.name };
  store.save();
  return { g };
}

function leave(role) {
  const g = of(role);
  if (!g) return { error: 'not in guild' };
  const wasChair = postOf(g, role) === CHAIRMAN;
  g.members = g.members.filter((m) => m.roleId !== role.roleId);
  role.guild = { id: 0, name: '' };
  if (!g.members.length) delete db().list[String(g.id)];
  else if (wasChair) {
    const next = [...g.members].sort((a, b) => a.post - b.post)[0];
    next.post = CHAIRMAN;
  }
  store.save();
  return { g };
}

function setPost(role, targetId, post) {
  const g = of(role);
  if (!g) return { error: 'not in guild' };
  if (postOf(g, role) !== CHAIRMAN) return { error: 'not guild leader' };
  const m = g.members.find((x) => x.roleId === targetId);
  if (!m || m.roleId === role.roleId || post < 1 || post > MEMBER) return { error: 'unknown member' };
  if (post === CHAIRMAN) g.members.find((x) => x.roleId === role.roleId).post = MEMBER;
  m.post = post;
  return { g };
}

function donatePlan(role, type) {
  const g = of(role);
  if (!g) return { error: 'not in guild' };
  const b = R.build[String(type)];
  if (!b) return { error: 'unknown donation' };
  if (g.donations[role.roleId]) return { error: 'already donated today' };
  return { cost: parse(b.cost), apply: () => {
    g.donations[role.roleId] = type;
    const exp = Math.max(0, Math.min(b.exp, DAILY_EXP_CAP - g.dailyExp));
    g.dailyExp += exp;
    g.dailyAll += b.exp;
    addExp(g, exp);
    store.save();
    return { g, reward: parse(b.award) };
  } };
}

function chest(role, value) {
  const g = of(role);
  if (!g) return { error: 'not in guild' };
  const idx = CHESTS.indexOf(value);
  if (idx < 0) return { error: 'unknown chest' };
  const got = g.claimed[role.roleId] || (g.claimed[role.roleId] = []);
  if (got.includes(value)) return { error: 'chest already opened' };
  if (g.dailyAll < value) return { error: 'chest not ready' };
  got.push(value);
  store.save();
  return { list: got, reward: parse(G[String(1050016 + idx)]) };
}

// Guild skills (per role, kept when leaving the guild).
function skills(role) {
  if (!role.guildSkills) role.guildSkills = {};
  return role.guildSkills;
}

const skillList = (role) => SKILL_TYPES.flatMap((t) => [t, skills(role)[t] || 0]);

function skillUpPlan(role, type) {
  if (!of(role)) return { error: 'not in guild' };
  if (!SKILL_TYPES.includes(type)) return { error: 'unknown skill' };
  const cur = skills(role)[type] || 0;
  const next = cur ? cur + 1 : type * 10000 + 1;
  const row = R.skills[String(next)];
  if (!row) return { error: 'skill max level' };
  return { cost: parse(row.cost), apply: () => { skills(role)[type] = next; return next; } };
}

function skillResetPlan(role, type) {
  const cur = skills(role)[type] || 0;
  if (!cur) return { error: 'skill not learned' };
  const spent = {};
  for (let id = type * 10000 + 1; id <= cur; id++) for (const c of parse((R.skills[String(id)] || {}).cost)) spent[c.id] = (spent[c.id] || 0) + c.num;
  const refund = Object.entries(spent).map(([id, num]) => ({ id: Number(id), num: Number(id) === -1 ? Math.floor(num / 2) : num }));
  return { cost: parse(G['1050020']), refund, apply: () => { skills(role)[type] = 0; } };
}

// Bonus of the guild skills for a hero (t_pro_add strings).
function attributes(role, pet) {
  if (!role || !role.guildSkills || !pet) return [];
  // Hero type (t_petBean.t_type); newer heroes (203-213) are only in t_petBean.
  const cfg = PETS[String(pet.petId)] || PETS[String(canonicalHeroId(pet.petId))];
  const type = R.petType[String(pet.petId)] || R.petType[String(canonicalHeroId(pet.petId))] || (cfg && cfg.t_type);
  const id = type && role.guildSkills[type];
  const row = id && R.skills[String(id)];
  return row ? [row.pro] : [];
}

// Ranking row (Message.Rank.RankGuildInfo).
function rankInfo(g) {
  const chair = g.members.find((m) => m.post === CHAIRMAN) || g.members[0];
  const r = (chair && store.byId(chair.roleId)) || {};
  return { guildId: g.id, guildName: g.name, guildLv: g.lv, chairMan: r.roleName || '', chairManId: r.roleId || 0, headId: r.headIcon || 0,
    frameId: r.headFrame || 101, lv: r.level || 1, vipLv: r.vipLevel || 0, memNum: g.members.length, power: power(g), serverId: 50008 };
}

// Guild activity (t_guild_activityBean): the client lists the points;
// the activity value is the guild's donations of the day.
function activeInfo(role) {
  const g = of(role);
  const value = g ? Object.keys(g.donations).length * R.activity['1'].point : 0;
  return { activeValue: value, activeLevel: 1, guildActiveList: g && g.donations[role.roleId] ? [{ id: 1, num: 1 }] : [] };
}

module.exports = {
  all, rankInfo, of, byId, mainData, guildInfo, memberInfo, createPlan, renamePlan, setNotice, setLimit, search, join, leave, setPost,
  donatePlan, chest, skills, skillList, skillUpPlan, skillResetPlan, attributes, activeInfo, maxMembers,
};
