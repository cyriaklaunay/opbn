// Keeps the last server log lines in memory for the /logs page, so the
// player can show what the server did without a log viewer on the phone.
// Raw packet dumps are left out.
const MAX = 400;
const lines = [];
const SKIP = /^\[(TCP|HTTP)\]|^\[MSG\] reply /;

function capture(level) {
  const orig = console[level].bind(console);
  console[level] = (...args) => {
    orig(...args);
    const text = args.map((a) => (typeof a === 'string' ? a : (a && a.stack) || JSON.stringify(a))).join(' ');
    if (SKIP.test(text)) return;
    lines.push(`${new Date().toISOString().slice(11, 19)} ${text}`);
    if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  };
}

capture('log');
capture('error');

module.exports = { lines };
