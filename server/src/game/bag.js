// The client applies ResBagUpdate items as deltas: it adds each num to the
// count it already has (BagService.OnResBagUpdate) and drops items that
// reach 0. Every change to role.items is recorded here and sent once as a
// delta; ResBagData at login carries the totals.
const pending = new WeakMap();

function change(role, id, delta) {
  if (!delta) return;
  let m = pending.get(role);
  if (!m) { m = new Map(); pending.set(role, m); }
  m.set(id, (m.get(id) || 0) + delta);
}

// Pending deltas, cleared.
function take(role) {
  const m = pending.get(role);
  pending.delete(role);
  return m ? [...m].filter(([, n]) => n !== 0).map(([id, num]) => ({ id, num })) : [];
}

module.exports = { change, take };
