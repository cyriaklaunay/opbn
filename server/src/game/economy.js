// Summons (Taverne) and shops, driven by the client tables.
const T = require('../gamedata/tables.json');
const { parseItems } = require('./fight');

// "id+weight;id+weight" -> one id, picked by weight.
function weighted(str) {
  const opts = String(str || '').split(';').filter(Boolean).map((s) => s.split('+').map(Number));
  const total = opts.reduce((a, [, w]) => a + (w || 0), 0);
  if (!opts.length || !total) return null;
  let r = Math.random() * total;
  for (const [id, w] of opts) { r -= w; if (r < 0) return id; }
  return opts[opts.length - 1][0];
}

// ---------- summons ----------
// t_drawitemBean.t_star_power -> t_card_arrayBean (faction) -> t_card_starBean
// (card item). A card item is a hero's t_complete_card.
function drawCard(drawId) {
  const d = T.draw[String(drawId)];
  if (!d) return null;
  const arr = weighted(d.t_star_power);
  const star = weighted(T.cardArray[String(arr)]);
  return weighted(T.cardStar[String(star)]);
}

function findDraw(type) {
  if (T.draw[String(type)]) return Number(type);
  const hit = Object.entries(T.draw).find(([, d]) => d.t_card_type === type);
  return hit ? Number(hit[0]) : null;
}

// The faction fragment tables use direct cardStar rows, with
// item+quantity+weight rather than the regular cardArray/cardStar chain.
function campDrawId(type) {
  const id = type >= 1 && type <= 4 ? 500 + type : type;
  return Number.isInteger(id) && id >= 501 && id <= 504 && T.draw[id] ? id : null;
}
function campReward(id) {
  const d = T.draw[id];
  if (!d || id < 501 || id > 504) return null;
  const row = T.cardStar[weighted(d.t_star_power)];
  if (!row) return null;
  const items = row.split(';').map(s => s.split('+').map(Number));
  if (!items.length || items.some(([item,num,w])=>!Number.isSafeInteger(item)||!Number.isSafeInteger(num)||num<=0||!Number.isFinite(w)||w<=0)) return null;
  const index = weighted(items.map(([, ,w],i)=>i+'+'+w).join(';'));
  const [item,num] = items[index] || [];
  return item ? {id:item,num} : null;
}

// ---------- shops ----------
function condMet(role, cond) {
  if (!cond) return true;
  const [kind, value] = cond.split('+').map(Number);
  if (kind === 1) return role.level >= value;
  if (kind === 2) return role.curDungeon > value;
  return true;
}

// Level-ranged variants (t_level "min+max") of the same shop type: keep the
// one matching the role level.
function shopsFor(role) {
  return Object.entries(T.shop).filter(([, s]) => {
    if (!condMet(role, s.t_shop_open)) return false;
    if (!s.t_level) return true;
    const [min, max] = s.t_level.split('+').map(Number);
    return role.level >= min && role.level <= max;
  }).map(([id, s]) => ({ id: Number(id), ...s }));
}

// Item list of a shop: "a+b+c" is fixed, "a+w;b+w" is a weighted draw of
// t_num items; ids found in t_random_shopBean are themselves weighted lists.
function rollItems(shop) {
  const list = shop.t_shop_list || '';
  let ids;
  if (list.includes(';')) {
    const pool = list.split(';').filter(Boolean);
    ids = [];
    const n = Math.min(shop.t_num || pool.length, pool.length);
    while (ids.length < n) {
      const id = weighted(pool.join(';'));
      if (id == null) break;
      ids.push(id);
      pool.splice(pool.findIndex((p) => Number(p.split('+')[0]) === id), 1);
    }
  } else {
    ids = list.split('+').filter(Boolean).map(Number);
  }
  return ids.map((id) => (T.randomShop[String(id)] ? weighted(T.randomShop[String(id)]) : id))
    .filter((id) => T.shopItem[String(id)]);
}

function ensureShop(role, shop) {
  role.shops = role.shops || {};
  let st = role.shops[shop.id];
  if (!st || !st.items.length) {
    st = { refresh: 0, items: rollItems(shop).map((id, i) => ({ insId: i + 1, id, costCount: 0 })) };
    role.shops[shop.id] = st;
  }
  return st;
}

module.exports = { weighted, drawCard, findDraw, campDrawId, campReward, shopsFor, ensureShop, rollItems, parseItems, T };
