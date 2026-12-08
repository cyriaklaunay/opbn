// Fight replays kept in memory for the screens that fetch them later by a
// path (Message.Fight.ReqFightRecord: Championnat, Arène inter-serveurs...).
// Lost on restart: the client then shows "Données de combat perdues".
const MAX = 600;
const store = new Map();

function put(key, replay) {
  store.delete(key);
  store.set(key, replay);
  while (store.size > MAX) store.delete(store.keys().next().value);
  return key;
}

const get = (key) => store.get(String(key || ''));

module.exports = { put, get };
