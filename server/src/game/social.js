// Courrier (Mail), Amis (Friend) and Classement (Rank).
// Friends and rankings use the other roles saved on this server.
const store = require('../services/role-store');

const DAY_MS = 86400000;
const MAIL_DAYS = 30; // t_mailBean.t_overdue
const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });

// --- Courrier ---
function mails(role) {
  if (!Array.isArray(role.mails)) role.mails = [];
  const now = Date.now();
  role.mails = role.mails.filter((m) => m.expireMs > now);
  if (!role.welcomeMail) {
    role.welcomeMail = true;
    send(role, { title: 'Bienvenue sur le serveur', sender: 'Serveur',
      content: 'Bienvenue Capitaine ! Voici un petit cadeau pour bien commencer ton aventure.',
      items: parse('-2+1000;-1+500000;101009+200;101007+10') });
  }
  return role.mails;
}

function send(role, { beanId = 0, params = [], title = '', content = '', sender = '', items = [] }) {
  if (!Array.isArray(role.mails)) role.mails = [];
  const id = Math.max(role.nextMailId || 1, ...role.mails.map((m) => m.mailID + 1));
  role.nextMailId = id + 1;
  const m = { mailID: id, beanId, params: params.map(String), title, content, sender, items, isRead: false, isGet: !items.length,
    sendMs: Date.now(), expireMs: Date.now() + MAIL_DAYS * DAY_MS };
  role.mails.push(m);
  return m;
}

const mailInfo = (m, toTicks) => ({
  mailID: m.mailID, beanId: m.beanId, paramsList: m.params || [], paramsList2: [], isRead: m.isRead, isGet: m.isGet,
  sendTime: toTicks(m.sendMs), expireTime: toTicks(m.expireMs), items: (m.items || []).map((i) => ({ id: i.id, num: i.num })),
  title: m.title || '', content: m.content || '', sender: m.sender || '', msgs: '',
});

function collect(role, ids) {
  const got = [];
  const done = [];
  for (const m of mails(role)) {
    if (!ids.includes(m.mailID) || m.isGet) continue;
    got.push(...m.items);
    m.isGet = true;
    m.isRead = true;
    done.push(m.mailID);
  }
  return { items: got, ids: done };
}

function markRead(role, ids) {
  const done = [];
  for (const m of mails(role)) if (ids.includes(m.mailID)) { m.isRead = true; done.push(m.mailID); }
  return done;
}

function remove(role, ids) {
  // Mails with items not collected stay.
  const done = mails(role).filter((m) => ids.includes(m.mailID) && m.isGet).map((m) => m.mailID);
  role.mails = role.mails.filter((m) => !done.includes(m.mailID));
  return done;
}

// --- Amis ---
const players = () => store.all().filter((r) => r && r.roleId && r.roleName);
const friendInfo = (r, toTicks) => ({
  roleId: r.roleId, roleName: r.roleName, guild: (r.guild && r.guild.name) || '', strength: r.fightPower || 0,
  offlineTime: r.onlineNow ? 0 : toTicks(r.offlineTick || Date.now()), vip: r.vipLevel || 0, lv: r.level || 1,
  headId: r.headIcon || 0, frameID: r.headFrame || 101,
});

const DAILY_GIFT_POINTS = 10; // -8 Points d'Amitié per gift received

function friends(role) {
  if (!role.friends) role.friends = { list: [], day: '', sent: [], received: [] };
  const f = role.friends;
  const today = new Date().toISOString().slice(0, 10);
  if (f.day !== today) { f.day = today; f.sent = []; f.received = []; }
  f.list = f.list.filter((id) => store.byId(id));
  return f;
}

function friendData(role, toTicks) {
  const f = friends(role);
  // Gifts sent to this role today by its friends, not yet collected.
  const toReceive = f.list.filter((id) => { const o = store.byId(id); return o && friends(o).sent.includes(role.roleId) && !f.received.includes(id); });
  return {
    friends: f.list.map((id) => friendInfo(store.byId(id), toTicks)), blackList: [], applyList: [],
    sendGiftList: f.sent, recieveGiftList: f.received, toRecieveGiftList: toReceive,
  };
}

function search(role, name) {
  const q = String(name || '').toLowerCase();
  return players().filter((r) => r.roleId !== role.roleId && (!q || r.roleName.toLowerCase().includes(q) || String(r.roleId) === q)).slice(0, 20);
}

function add(role, ids) {
  const f = friends(role);
  const added = [];
  for (const id of ids) {
    const o = store.byId(id);
    if (!o || o.roleId === role.roleId || f.list.includes(id)) continue;
    f.list.push(id);
    const of = friends(o);
    if (!of.list.includes(role.roleId)) of.list.push(role.roleId);
    added.push(o);
  }
  return added;
}

function removeFriends(role, ids) {
  const f = friends(role);
  f.list = f.list.filter((id) => !ids.includes(id));
  for (const id of ids) { const o = store.byId(id); if (o) friends(o).list = friends(o).list.filter((x) => x !== role.roleId); }
  return ids;
}

// send=true: send a gift to these friends; false: collect their gifts.
function gifts(role, ids, sendGift) {
  const f = friends(role);
  const done = [];
  let points = 0;
  for (const id of ids) {
    if (!f.list.includes(id)) continue;
    if (sendGift) { if (!f.sent.includes(id)) { f.sent.push(id); done.push(id); } continue; }
    const o = store.byId(id);
    if (o && friends(o).sent.includes(role.roleId) && !f.received.includes(id)) { f.received.push(id); done.push(id); points += DAILY_GIFT_POINTS; }
  }
  return { ids: done, items: points ? [{ id: -8, num: points }] : [] };
}

// --- Classement ---
// Types (client RankType): 1 puissance, 2 aventure, 3 prison, 4 arène, 5 sans fin.
const RANK_VALUE = {
  1: (r) => r.fightPower || 0,
  2: (r) => Math.max(0, (r.curDungeon || 1) - 1),
  3: (r) => (r.prison && r.prison.cardId) || 0,
  4: (r) => (r.arena && r.arena.integral) || 0,
  5: (r) => (r.endless && r.endless.maxCard) || 0,
};

function ranking(type, extra = []) {
  const value = RANK_VALUE[type] || RANK_VALUE[1];
  return [...players(), ...extra].map((r) => ({ r, v: value(r) })).filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v || a.r.roleId - b.r.roleId);
}

const rankInfo = (r, v) => ({ roleId: r.roleId, roleName: r.roleName, vip: r.vipLevel || 0, lv: r.level || 1, headId: r.headIcon || 0,
  frameId: r.headFrame || 101, value: v, value2: 0, serverId: 50008 });

function rankList(role, type, extra = []) {
  const list = ranking(type, extra);
  const me = list.findIndex((x) => x.r.roleId === role.roleId);
  return { type, rankList: list.slice(0, 50).map((x) => rankInfo(x.r, x.v)), myRank: me + 1, myValue: (RANK_VALUE[type] || RANK_VALUE[1])(role), myValue2: 0 };
}

module.exports = { mails, send, mailInfo, collect, markRead, remove, players, friendInfo, friends, friendData, search, add, removeFriends, gifts, rankList, ranking, rankInfo, RANK_VALUE };
