// The client keeps time as .NET DateTime ticks (100 ns since 0001-01-01) of
// the local wall clock: TimeUtils.setServerTime(ticks) and
// currentMilliseconds() = (ticks - localEpochTicks) / 10000. Every *Tick /
// time field the server sends is in that unit.
const EPOCH_TICKS = 621355968000000000n;
const TIME_ZONE = process.env.GAME_TZ || 'Europe/Paris';

// Offset (ms) of TIME_ZONE from UTC at the given instant.
function tzOffsetMs(ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms));
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  const asUtc = Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

// Unix ms -> local .NET ticks (BigInt, written as a long).
function toTicks(ms = Date.now()) {
  return BigInt(Math.round(ms + tzOffsetMs(ms))) * 10000n + EPOCH_TICKS;
}

// Duration in ms -> TimeSpan ticks.
function spanTicks(ms) {
  return BigInt(Math.round(ms)) * 10000n;
}

// Unix ms of the next local midnight (daily resets).
function nextMidnight(ms = Date.now()) {
  const local = ms + tzOffsetMs(ms);
  const d = new Date(local);
  const midnightLocal = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  let midnight = midnightLocal - tzOffsetMs(ms);
  for (let i=0;i<3;i++) midnight = midnightLocal - tzOffsetMs(midnight);
  return midnight;
}

function dayKey(ms = Date.now()) {
  const local = new Date(ms + tzOffsetMs(ms));
  return local.toISOString().slice(0,10);
}
module.exports = { toTicks, spanTicks, nextMidnight, dayKey };
