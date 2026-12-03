// Costumes from t_fashionBean (quality 4). The fashion id is also the
// t_prefabBean id of the costume's battle model.
const SKINS = { 105: 10512, 135: 13512, 147: 14712, 189: 18912, 192: 19212 };
// t_fashionBean.t_att "1+12+250;2+12+250": property + 12 (ratio, 1/10000)
// + value, i.e. +2.5% HP and +2.5% ATK while the costume is owned.
const SKIN_BONUS = { hp: 0.025, atk: 0.025 };

function skinsOfPet(role, petId) {
  const own = role.skins || [];
  return own.filter((id) => Math.floor(id / 100) === petId);
}

module.exports = { SKINS, SKIN_BONUS, skinsOfPet };
