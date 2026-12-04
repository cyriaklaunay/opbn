// Temporary low-tier equipment rewards until the original random-drop table
// can be recovered. Every third first clear yields one basic equipment piece.
// No bonus on repeat clears, no changes to original checkpoint rewards.
const BASE_GEAR = [201001,201018,201035,201052];
function firstClearGear(stage) {
  if (!Number.isSafeInteger(stage) || stage <= 0 || stage % 3 !== 0) return [];
  return [{id:BASE_GEAR[(stage/3-1)%BASE_GEAR.length],num:1}];
}
module.exports = { firstClearGear };
