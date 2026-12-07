// Persists player roles as JSON. Point DATA_DIR at a Railway volume
// (e.g. /data) so accounts survive redeploys.
const fs = require('fs');
const path = require('path');

const dataDir = process.env.DATA_DIR
  || (fs.existsSync('/data') ? '/data' : path.join(__dirname, '..', '..', 'data'));
const file = path.join(dataDir, 'roles.json');

let state = { nextRoleId: 10000001, roles: {} };
try {
  state = JSON.parse(fs.readFileSync(file, 'utf8'));
  console.log(`[STORE] Loaded ${Object.keys(state.roles).length} role(s) from ${file}`);
} catch (e) {
  console.log(`[STORE] No saved roles at ${file}, starting fresh`);
}

let timer = null;
function save() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(state));
      fs.renameSync(file + '.tmp', file);
    } catch (e) {
      console.error('[STORE] Save failed:', e.message);
    }
  }, 500);
}

module.exports = {
  get: (userName) => state.roles[userName],
  all: () => Object.values(state.roles),
  byId: (roleId) => Object.values(state.roles).find((r) => r.roleId === roleId),
  set: (userName, role) => { state.roles[userName] = role; save(); },
  // Server-wide data saved with the roles (guilds, ...).
  shared: (key, init) => { if (!state.shared) state.shared = {}; if (!state.shared[key]) state.shared[key] = init(); return state.shared[key]; },
  nextRoleId: () => { const id = state.nextRoleId++; save(); return id; },
  save,
};
