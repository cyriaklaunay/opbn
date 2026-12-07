// Île des Hommes-Poissons (YuRenDao, t_mermaid_*): 30 chapters of 5
// fights, first-win rewards, star chests and daily sweeps; and the
// Cabane de Shyarly divination (EquipDraw) that gives relics.
const { R, pick } = require('./relics');

const DAILY_SWEEPS = 5; // t_mermaidBean 1320001
const DRAW_COST = 101044; // Poussière de Divination, 1 per draw (1320003/1320004)
const SUIT_SLOTS = 4; // chosen sets (1320008)
const VALUE_BONUS = 200; // luck points for a bonus 3-star relic (1320010)
const TZ = process.env.GAME_TZ || 'Europe/Paris';
const today = () => new Date().toLocaleDateString('fr-CA', { timeZone: TZ });

const chapters = () => Object.entries(R.mermaidDungeon).map(([id, c]) => ({
  id: Number(id), acts: c.t_act_id.split('+').map(Number), open: c.t_open, boxes: c.t_dungeon_box,
})).sort((a, b) => a.id - b.id);
const chapterOfAct = (act) => chapters().find((c) => c.acts.includes(act));
const parse = (s) => String(s || '').split(';').filter(Boolean).map((p) => { const [id, num] = p.split('+').map(Number); return { id, num }; });

function state(role) {
  if (!role.island) role.island = { day: '', sweeps: DAILY_SWEEPS, stars: {}, boxes: {} };
  const s = role.island;
  if (s.day !== today()) { s.day = today(); s.sweeps = DAILY_SWEEPS; }
  return s;
}

// Next act to fight: the first act without a win, in chapter order.
function current(role) {
  const s = state(role);
  for (const c of chapters()) for (const a of c.acts) if (!s.stars[a]) return { act: a, chapter: c.id };
  const last = chapters().pop();
  return { act: last.acts[last.acts.length - 1], chapter: last.id };
}

function bestCleared(role) {
  const s = state(role);
  let best = 0;
  for (const c of chapters()) for (const a of c.acts) if (s.stars[a]) best = a;
  return best;
}

function chapterInfo(role, c) {
  const s = state(role);
  const stars = c.acts.reduce((n, a) => n + (s.stars[a] || []).length, 0);
  return {
    chapterId: c.id,
    levelInfos: c.acts.filter((a) => s.stars[a]).map((a) => ({ levelId: a, starID: s.stars[a], firstReward: true })),
    boxInfos: String(c.boxes).split(';').filter(Boolean).map((b) => {
      const need = Number(b.split('+')[0]);
      return { boxStar: need, recived: (s.boxes[c.id] || []).includes(need) };
    }).filter((b) => stars >= b.boxStar || b.recived),
  };
}

function mainData(role) {
  const s = state(role);
  const cur = current(role);
  return {
    challengeNum: s.sweeps, curLevelId: cur.act, curChapterId: cur.chapter, curSaoDangID: bestCleared(role),
    chaperInfo: chapters().filter((c) => c.id <= cur.chapter).map((c) => chapterInfo(role, c)),
  };
}

// A fight is allowed on the current act or on an act already won.
function canFight(role, act) {
  const a = R.mermaidAct[String(act)];
  if (!a) return false;
  return Boolean(state(role).stars[act]) || current(role).act === act;
}

// Record a win: stars (win, fast, no loss as given), first-win reward.
function win(role, act, starIds) {
  const s = state(role);
  const first = !s.stars[act];
  const prev = s.stars[act] || [];
  s.stars[act] = [...new Set([...prev, ...starIds])].sort();
  return first ? parse(R.mermaidAct[String(act)].t_first_reward) : [];
}

function box(role, chapterId, need) {
  const s = state(role);
  const c = chapters().find((x) => x.id === chapterId);
  if (!c) return { error: 'unknown chapter' };
  const entry = String(c.boxes).split(';').map((b) => b.split('+').map(Number)).find(([n]) => n === need);
  if (!entry) return { error: 'unknown chest' };
  const stars = c.acts.reduce((n, a) => n + (s.stars[a] || []).length, 0);
  if (stars < need) return { error: 'not enough stars' };
  if ((s.boxes[c.id] || []).includes(need)) return { error: 'already claimed' };
  s.boxes[c.id] = [...(s.boxes[c.id] || []), need];
  return { reward: [{ id: entry[1], num: entry[2] }] };
}

function sweep(role) {
  const s = state(role);
  const best = bestCleared(role);
  if (!best) return { error: 'no stage cleared' };
  if (s.sweeps <= 0) return { error: 'no sweeps left' };
  s.sweeps--;
  return { reward: parse(R.mermaidAct[String(best)].t_sweep_reward) };
}

// Divination (Cabane de Shyarly).
function drawState(role) {
  if (!role.relicDraw) role.relicDraw = { day: '', count: 0, value: 0, suits: Object.keys(R.mermaidDraw).slice(0, SUIT_SLOTS).map(Number) };
  const d = role.relicDraw;
  if (d.day !== today()) { d.day = today(); d.count = 0; }
  return d;
}

function drawOne(suits, rnd = Math.random) {
  const suit = R.mermaidDraw[String(suits[Math.floor(rnd() * suits.length)])];
  // "item+num+weight"; entries without a weight are not drawn.
  const pool = suit.t_item.split(';').map((p) => p.split('+').map(Number)).filter((p) => p.length === 3);
  const idx = pick(pool.map(([, , w], i) => `${i}+${w}`).join(';'), rnd);
  const [itemId, num] = pool[idx] || pool[0];
  return { itemId, num };
}

function draw(role, n, rnd = Math.random) {
  const d = drawState(role);
  if (![1, 10].includes(n)) return { error: 'invalid draw count' };
  const infos = [];
  for (let i = 0; i < n; i++) infos.push(drawOne(d.suits, rnd));
  d.count += n;
  d.value += n;
  return { cost: [{ id: DRAW_COST, num: n }], infos };
}

function valueBonus(role, rnd = Math.random) {
  const d = drawState(role);
  if (d.value < VALUE_BONUS) return { error: 'not enough luck points' };
  d.value -= VALUE_BONUS;
  const lib = R.mermaidLib['2'].t_library.split(';').map((p) => p.split('+').map(Number));
  return { reward: [{ id: pick(lib.map(([i, , w]) => `${i}+${w}`).join(';'), rnd), num: 1 }] };
}

function saveSuits(role, suits) {
  const d = drawState(role);
  const list = [...new Set((suits || []).map(Number))].filter((id) => R.mermaidDraw[String(id)]);
  if (!list.length || list.length > SUIT_SLOTS) return { error: 'invalid sets' };
  d.suits = list;
  return { suits: list };
}

module.exports = { state, mainData, canFight, win, box, sweep, chapterInfo, chapterOfAct, current, bestCleared, drawState, draw, valueBonus, saveSuits, DAILY_SWEEPS };
