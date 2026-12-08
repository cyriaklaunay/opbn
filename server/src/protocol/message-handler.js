const { XWriter, XReader } = require('./xbuffer');
const schema = require('./schema');

// Real message ids, taken from the client's GetMsgId() implementations.
const MSG = {
  REQ_LOGIN: 103201,
  RES_LOGIN: 103101,
  SERVER_HEARTBEAT: 105104,
  CLIENT_HEARTBEAT: 105202,
  REQ_CHECK_RES_CODE: 105203,
  RES_CHECK_RES_CODE: 105102,
  RES_UNLOCK_SCREEN: 105119,
  REQ_BAG_DATA: 101202,
  REQ_ITEM_USE: 101203,
  REQ_ITEM_COMPOSE: 101205,
  RES_BAG_DATA: 101102,
  REQ_PET_INFO: 107201,
  REQ_FIELD_GUIDE: 126201,
  REQ_FIELD_GUIDE_REWARD: 126202,
  RES_FIELD_GUIDE: 126101,
  RES_FIELD_GUIDE_REWARD: 126102,
  RES_FIELD_GUIDE_UNLOCK: 126103,
  RES_PET_INFO: 107101,
  REQ_PET_CHANGE_STATION: 107250,
  REQ_CHAPTER_INFO: 104101,
  REQ_FIGHT_DUNGEON: 104102,
  RES_FIGHT_DUNGEON: 104202,
  RES_BAG_UPDATE: 101101,
  RES_PET_CHANGE_STATION: 107150,
  REQ_OFF_REWARD: 104103,
  REQ_OFF_REWARD_CONFIRM: 104104,
  REQ_FAST_FIGHT: 104105,
  RES_CHAPTER_INFO: 104201,
  RES_OFF_REWARD: 104203,
  REQ_PET_LEVEL_UP: 107202,
  REQ_PET_CHANGE_SKIN: 107217,
  RES_PET_CHANGE_SKIN: 107114,
  REQ_ROLE_DETAIL_OTHER: 129202,
  REQ_TOUCH_GOLD: 129220,
  REQ_TOUCH_GOLD_STATE: 129221,
  RES_TOUCH_GOLD: 129121,
  RES_TOUCH_GOLD_STATE: 129120,
  RES_ROLE_DETAIL_OTHER: 129105,
  REQ_PET_ONE_KEY_LEVEL_UP: 107207,
  RES_PET_UPDATE: 107110,
  REQ_PET_STAR_UP: 107203,
  REQ_PET_EQUIP: 107209,
  REQ_LOCK_PET: 107208,
  REQ_PET_QUALITY_UP: 107204,
  RES_PET_EQUIP: 107109,
  REQ_EQUIP_COMPOSE: 101206,
  RES_FIGHT_POWER_CHANGE: 105105,
  RES_PET_DELETE: 107111,
  RES_LEVEL_UP: 105107,
  REQ_LOTTERY_INFO: 127201,
  REQ_LOTTERY: 127202,
  REQ_CAMP_LOTTERY: 127209,
  RES_CAMP_LOTTERY: 127110,
  RES_LOTTERY_INFO: 127101,
  RES_LOTTERY: 127102,
  RES_NEW_PETS: 107113,
  RES_UPDATE_FREE_DRAW: 127111,
  REQ_SHOP_INFO: 110201,
  REQ_BUY_ITEM: 110203,
  REQ_SHOP_REFRESH: 110202, // ReqUpdateShopTag {shopId, free}: refresh button
  REQ_SHOP_TIMER: 110204, // ReqUpdateRefersh {shopId}: timer ran out
  RES_SHOP_INFO: 110101,
  RES_UPDATE_SHOP_TAG: 110102,
  RES_UPDATE_SHOP_ITEM: 110103,
  REQ_TASK_DATA: 117201,
  REQ_TASK_BOUNS: 117202,
  REQ_ACTIVE_BOUNS: 117203,
  RES_TASK_DATA: 117101,
  RES_UPDATE_TASK: 117102,
  RES_ACTIVE_BOUNS: 117103,
  REQ_SIGN_DATA: 134201,
  REQ_SIGN_IN: 134202,
  REQ_SIGN_AGAIN: 134203,
  RES_SIGN_DATA: 134101,
  RES_SIGN_IN: 134102,
  RES_SIGN_AGAIN: 134103,
  REQ_EIGHT_DATA: 135201,
  REQ_EIGHT_SIGN: 135202,
  REQ_EIGHT_HAVE_AWARD: 135203,
  RES_EIGHT_DATA: 135101,
  RES_EIGHT_SIGN: 135102,
  RES_EIGHT_HAVE_AWARD: 135103,
  REQ_VOYAGE: 108201,
  REQ_VOYAGE_TAKE: 108202,
  REQ_VOYAGE_QUICK: 108203,
  REQ_VOYAGE_REWARD: 108204,
  REQ_VOYAGE_REFRESH: 108205,
  RES_VOYAGE: 108101,
  RES_VOYAGE_UPDATE: 108102,
  RES_VOYAGE_DELETE: 108103,
  REQ_SEND_CHAT: 130202,
  RES_CHAT_MSG: 130102,
  REQ_INIT_FUNC_LIST: 105206,
  RES_FUNC_LIST: 105152,
};

// Functions (t_functionBean) open for the role: condition "1+L" = role
// level L, "2+D" = stage D cleared. Unknown conditions stay locked.
// Functions (FuncEnum) the server implements. The others stay closed so
// the client shows them locked instead of opening a screen the server cannot
// answer (empty data there leaves the client stuck or crashing).
const IMPLEMENTED_FUNCS = new Set([
  1, // EMail: Courrier
  2, // Arena: Arène
  4, // Friend: Amis
  5, // RolePet: heroes
  6, // DailyCopy: Donjon Quotidien
  8, // Trial: Prison du Fond Marin (Impel Down)
  7, // Shop
  9, // Task: daily / weekly missions, achievements
  11, // Chapter: adventure
  19, // DrawItem: Taverne
  23, // RoleDetail
  20, // Rank: Classement
  29, // EightSignIn
  32, // ChatSystem
  35, // FieldGuide
  40, // SignIn
  15, // Guild: Guilde
  12, // Voyage (Traversée)
  14, // Dock (starter ship and upgrades)
  55, // GodEquipWear: Reliques (Équipement Divin)
  56, // YuRenDao: Île des Hommes-Poissons
  57, // GodEquipDraw: divination (Cabane de Shyarly)
  61, // Warship: Flotte (bâtiment à droite de la Taverne, niveau 30)
  45, // CrossArena: Tournoi Inter-Serveurs (solo vs bots, game/cross-arena.js)
  43, // Championship: Championnat (solo vs bots, game/championship.js)
  54, // CrossRank: Match classé (solo vs bots, game/rank-match.js)
  63, // Awake: "Éveil" tab of the hero screen (role level 50, t_funcBean)
]);

// French text of refusals, shown in game (ResPrompt).
const REFUSALS = {
  'replay lost': 'Données de combat perdues.',
  'bet is zero': 'La mise ne peut pas être de 0 !',
  'not betting time': "Ce n'est pas la phase des Paris actuellement.",
  'no match to bet on': 'Aucun concurrent, impossible de placer un pari.',
  'already bet': 'Vous avez déjà parié pour ce tour.',
  'bet on yourself': 'Vous ne pouvez parier que sur vous-même lorsque vous participez à la compétition.',
  'not enough bet coins': 'Pièces de Pari insuffisantes.',
  'no adore left': "Vénérations épuisées pour aujourd'hui.",
  'invalid guild name': 'Nom de guilde invalide (2 à 14 caractères).',
  'guild name taken': 'Ce nom de guilde est déjà pris.',
  'already in guild': 'Tu es déjà dans une guilde.',
  'not in guild': "Tu n'es dans aucune guilde.",
  'not guild leader': 'Réservé au capitaine de la guilde.',
  'unknown guild': 'Guilde introuvable.',
  'guild full': 'Cette guilde est complète.',
  'guild requirements not met': "Tu ne remplis pas les conditions d'entrée de cette guilde.",
  'already donated today': "Tu as déjà fait ton don aujourd'hui.",
  'chest not ready': "Pas encore assez de dons aujourd'hui pour ce coffre.",
  'chest already opened': 'Coffre déjà ouvert.',
  'skill max level': 'Compétence au niveau maximum.',
  'skill not learned': 'Compétence pas encore apprise.',
  'impeach not available': "Impossible de destituer le capitaine.",
  'not enough items': 'Objets insuffisants.',
  'not enough currency': 'Monnaie insuffisante.',
  'not enough diamonds': 'Diamants insuffisants.',
  'hero in cabin': "Ce héros est dans une cabine de la Flotte : retire-le pour le faire monter de niveau.",
  'fleet locked': 'Les 5 capitaines de flotte doivent être niveau 280.',
  'fleet level cap': 'Niveau max de flotte atteint (+3 par héros 11★ différent).',
  'same hero in fleet': 'Ce héros (ou un du même nom) est déjà dans la Flotte.',
  'cabin cooling down': 'Cette cabine est indisponible pendant 24 h.',
  'cabin occupied': 'Cette cabine est déjà occupée.',
  'all cabins unlocked': 'Toutes les cabines sont débloquées.',
  'no entries left': "Plus d'entrées disponibles aujourd'hui.",
  'no purchases left': "Plus d'achats possibles aujourd'hui.",
  'floor locked': "Termine d'abord l'étage précédent.",
  'nothing to collect': 'Rien à récupérer.',
  'no player added': 'Joueur introuvable ou déjà ami.',
  'gift already sent': "Cadeau déjà envoyé aujourd'hui.",
  'no gift to collect': 'Aucun cadeau à récupérer.',
  'unknown player': 'Joueur introuvable.',
  'already adored': "Déjà vénéré aujourd'hui.",
  'unknown chest': 'Coffre inconnu.',
  'rank match teams missing': 'Deploie tes 2 equipes du Match classe avant de defier.',
  'not enough rank match tickets': "Il faut 2 Tickets de Defi d'Arene par defi (achat possible avec des diamants).",
  'buy limit reached': "Limite d'achats atteinte aujourd'hui.",
  'no weekly reward': 'Pas de recompense hebdomadaire a collecter.',
  'reward not available': 'Recompense non disponible.',
  'chest already opened': 'Ce coffre a déjà été ouvert cette saison.',
  'not enough challenges': "Pas encore assez de défis dans l'Arène cette saison pour ce coffre.",
  'not enough materials': 'Matériaux insuffisants.',
  'not enough fragments': 'Fragments insuffisants.',
  'max star': 'Étoiles au maximum.',
  'max quality': 'Avancement au maximum.',
  'material in team': 'Ce héros est dans ton équipe : retire-le avant de le sacrifier.',
  'material locked or on voyage': 'Ce héros est verrouillé ou en Traversée.',
  'hero on voyage': 'Ce héros est en Traversée.',
  'activate awakening first': "Active d'abord l'éveil de ce héros.",
  'already awakened': 'Ce héros est déjà éveillé.',
  'awakening requires eight stars and a supported hero': "L'éveil demande un héros 8 étoiles ou plus.",
  'awakening star gate': "Il faut plus d'étoiles au héros pour ce rang d'éveil.",
  'awakening requires same hero material': "Il faut un exemplaire du même héros (bonnes étoiles) comme matériau.",
  'incorrect awakening material stars': "Les héros sacrifiés n'ont pas le bon nombre ou les bonnes étoiles.",
  'protected awakening material': 'Un héros choisi est protégé (équipe, verrou, Traversée, éveillé ou avec du Haki).',
  'max awakening level': "Niveau d'éveil maximum atteint.",
  'invalid awakening level': "Niveau d'éveil invalide.",
  'skill locked': "Compétence pas encore débloquée : monte le rang d'éveil (rang 1 à 4 = SP I des compétences 1 à 4).",
  'max SP skill': 'Cette compétence est déjà au SP maximum.',
  'not enough awakening points': "Pas assez de points d'éveil : chaque rang d'éveil à partir du 5e en donne 1 (ou utilise des cristaux d'éveil).",
  'free fast fights exhausted': 'Plus de combats rapides gratuits aujourd’hui.',
  'purchase limit': 'Limite d’achat atteinte.',
  'refresh limit': 'Limite de rafraîchissement atteinte.',
  'level cap': 'Niveau maximum pour ces étoiles.',
  'nothing to equip': 'Rien à équiper.',
  'cannot forge': 'Cette pièce ne peut pas être forgée.',
  'stage unavailable': 'Étape indisponible.',
  'dock locked': 'Quai verrouillé.',
  'no sweeps left': "Plus de balayages aujourd'hui.",
  'no stage cleared': "Gagne d'abord un combat de l'île.",
  'not enough luck points': 'Pas assez de points de chance.',
  'relic worn or locked': 'Relique équipée ou verrouillée.',
  'max relic level': 'Relique au niveau maximum.',
};
const R_ACT = (id) => relics.R.mermaidAct[String(id)];
const SILENT_REFUSALS = new Set(['event action not implemented', 'ship feature not available yet']);

function refusalText(msg) {
  const m = /^incorrect awakening material stars: (.*)$/.exec(msg);
  if (m) return `Mauvais héros sacrifiés (${m[1]}).`;
  return REFUSALS[msg] || `Action refusée (${msg}).`;
}

function openFunctions(role) {
  const out = [];
  for (const [id, f] of Object.entries(fight.T.func)) {
    if (!f.open || !IMPLEMENTED_FUNCS.has(Number(id))) continue;
    // Private server: chat opens at level 14 and the hero awakening tab
    // (63, level 50 originally) at once: awakening itself still needs an
    // 8-star hero. Match classé (54, stage 75 originally) the Championnat (43, stage
    // 60) and the Tournoi Inter-Serveurs (45, stage 80) open at level 30.
    // Other gates retain their original conditions.
    const cond = { 32: '1+14', 43: '1+30', 45: '1+30', 54: '1+30', 63: '1+1' }[id] || f.cond || '1+1';
    const [kind, value] = cond.split('+').map(Number);
    const ok = kind === 1 ? role.level >= value : kind === 2 ? role.curDungeon > value : false;
    if (ok) out.push(Number(id));
  }
  return out;
}

const ROLE_EXP_ITEM = -5; // "EXP d'Équipe"
const ERR_FAIL = 100001;
// UR heroes (t_petBean.t_ur): 203-213 need the patched APK (Kaido and
// Weevil rows were missing from the client; 205-213 are UR versions).
const UR_HEROES = [200, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213];
const { skinsOfPet } = require('../game/skins');
const tasks = require('../game/tasks');
const signin = require('../game/signin');
const voyage = require('../game/voyage');
const { firstClearGear } = require('../game/adventure-loot');
const { presentPet } = require('../game/pet-presentation');
const touchGold = require('../game/touch-gold');
const dockRules = require('../gamedata/dock-rune-rules.json');
const relics = require('../game/relics');
const island = require('../game/fishman-island');
const fleet = require('../game/fleet');
const dungeons = require('../game/dungeons');
const social = require('../game/social');
const arena = require('../game/arena');
const rankMatch = require('../game/rank-match');
const championship = require('../game/championship');
const crossArena = require('../game/cross-arena');
const replays = require('../game/replays');
const guild = require('../game/guild');
const campSkill = require('../game/camp-skill');
const runeState = require('../game/runes');
const promotion = require('../game/promotion');
const awakening = require('../game/awakening');
const rankBots = require('../game/rank-bots');
const fieldGuide = require('../game/field-guide');
const bag = require('../game/bag');
const { nextHeroInstance, returnedGear } = require('../game/hero-inventory');
const HERO_NAMES = {
  200: 'Big Mom', 201: 'Zoro Enma', 202: 'Zephyr', 203: 'Edward Weevil', 204: 'Kaido',
  205: 'Crocodile - Roi du Desert', 206: 'Shanks - Le Roux', 207: 'Barbe Blanche - Homme le plus fort',
  208: 'Barbe Noire - Empereur', 209: 'Mihawk - Meilleur Sabreur', 210: 'Jinbei - Paladin des Mers',
  211: 'Kizaru - Amiral', 212: 'Akainu - Amiral en chef', 213: 'Ace - Poing Ardent',
};

// Thrown by handlers to answer ResUnlockScreen with an error code.
class GameError extends Error {
  constructor(msg, code = ERR_FAIL) { super(msg); this.code = code; }
}

// Idle rewards: t_produce of the last cleared stage, per minute.
const OFFLINE_MAX_MIN = 12 * 60;
const FAST_FIGHT_MIN = 120;
const FAST_FIGHT_FREE = 3;

function idleRewards(role, minutes) {
  const cleared = Math.max(1, role.curDungeon - 1);
  const per = fight.parseItems(fight.T.checkpoint[String(cleared)]?.t_produce);
  return per.map((it) => ({ id: it.id, num: it.num * minutes })).filter((it) => it.num > 0);
}

function offlineMinutes(role) {
  return Math.max(0, Math.min(OFFLINE_MAX_MIN, Math.floor((Date.now() - role.offlineTick) / 60000)));
}

function chapterInfo(role) {
  const today = dayKey();
  // Preserve today's quota when migrating the old server-date representation.
  if (role.fastFightDay === new Date().toDateString()) role.fastFightDay = today;
  if (role.fastFightDay !== today) { role.fastFightDay = today; role.fastFightNum = 0; }
  return {
    curChapter: fight.chapterOf(role.curDungeon),
    curDungeon: role.curDungeon,
    offlineRewardTick: toTicks(role.offlineTick),
    fastFightNum: Math.max(0, FAST_FIGHT_FREE - role.fastFightNum),
  };
}

// Requests that must not be followed by ResUnlockScreen.
const NO_UNLOCK = new Set([MSG.REQ_LOGIN, MSG.CLIENT_HEARTBEAT]);

const store = require('../services/role-store');
const fight = require('../game/fight');
const { toTicks, spanTicks, nextMidnight, dayKey } = require('../util/time');
const eco = require('../game/economy');
const { canonicalHeroId } = require('../game/hero-aliases');

function getOrCreateRole(userName) {
  let role = store.get(userName);
  if (!role) {
    role = {
      roleId: store.nextRoleId(),
      roleName: `Pirate${String(userName).slice(-4)}`,
      level: 1,
      vipLevel: 0,
      fightPower: 100,
      // Defaults from t_globalBean (1150001 head, 1150002 model) and t_frameBean.
      headIcon: 11201,
      headFrame: 101,
      showModel: 11211,
      // Currencies are bag items with negative ids (t_itemBean): -1 berries, -2 diamonds.
      items: [
        { id: -1, num: 10000000 },
        { id: -2, num: 100000 },
      ],
      // Starter crew (t_petBean ids, initial stars).
      pets: [
        [112, 4], [110, 4], [109, 4], [113, 3], [111, 4], [115, 3],
      ].map(([petId, star], i) => ({ instanceId: i + 1, petId, star, level: 1 })),
      gender: 0,
      danLevel: 0,
      isGM: false,
      createdAt: Date.now(),
      isNew: true,
    };
    store.set(userName, role);
  }
  // Fill fields added after the role was first saved.
  if (!role.stations) {
    // Default adventure team: formation 1 (t_formationBean) has 5 slots.
    role.stations = [{ stationType: 1, station: 1, artifact: 0, gridList: role.pets.slice(0, 5).map((p) => p.instanceId) }];
    store.save();
  }
  // The hero screens index equipList by slot (t_equipBean.t_type 1-4)
  // without checking its length: every hero needs 4 entries (0 = empty).
  for (const pet of role.pets) {
    if (!Array.isArray(pet.equipList) || pet.equipList.length < 4) {
      pet.equipList = [0, 0, 0, 0].map((v, i) => (pet.equipList && pet.equipList[i]) || v);
    }
  }
  // Migrate playable special aliases in place; keep the prior template ID
  // for audit/rollback and preserve all player progression and instance IDs.
  let normalized = false;
  for (const pet of role.pets) {
    const id = canonicalHeroId(pet.petId);
    if (id !== pet.petId) {
      if (pet.originalTemplateId == null) pet.originalTemplateId = pet.petId;
      pet.petId = id;
      normalized = true;
    }
  }
  if (normalized) store.save();
  // Costumes (t_fashionBean, quality 4) are earned, not given: v2 drops
  // the ones handed out for free by the first version.
  if (role.skinsVersion !== 2) {
    role.skins = [];
    role.skinsVersion = 2;
    for (const pet of role.pets) pet.skinId = 0;
  }
  for (const pet of role.pets) {
    pet.skinList = skinsOfPet(role, pet.petId);
    if (pet.skinId == null) pet.skinId = 0;
  }
  // Import currently owned heroes on the first login after this update.
  if (fieldGuide.sync(role).length) store.save();
  runeState.normalize(role);
  relics.state(role);
  for(const pet of role.pets) {
    if(!Array.isArray(pet.talentList))pet.talentList=[0,0];
    else if(pet.talentList.length<2)pet.talentList=[pet.talentList[0]||0,0];
  }
  if (!role.curDungeon) role.curDungeon = 1;
  if (!role.offlineTick) role.offlineTick = Date.now();
  if (role.fastFightNum == null) role.fastFightNum = 0;
  return role;
}

// Non-empty values for some default responses, keyed by response msgId.
const RESPONSE_DEFAULTS = {
  // ResChapterInfo: start at chapter 1, first dungeon (t_dungeonBean / t_checkpointBean).
  104201: (role) => chapterInfo(role),
  // ResRankRole: the player alone in the ranking.
  128102: (role) => ({
    rankList: [{ roleId: role.roleId, roleName: role.roleName, vip: role.vipLevel, lv: role.level, headId: role.headIcon, frameId: role.headFrame, value: role.fightPower, serverId: 50008 }],
    myRank: 1,
    myValue: role.fightPower,
  }),
};

class MessageHandler {
  constructor(db) {
    this.db = db;
    this.handlers = new Map([
      [MSG.REQ_LOGIN, (client, uniId, r) => this.onLogin(client, uniId, r)],
      // The client only echoes the server heartbeat; nothing to answer.
      [MSG.CLIENT_HEARTBEAT, () => []],
      [MSG.REQ_BAG_DATA, (client, uniId) => {
        const role = this.role(client);
        this.syncBasicRunes(role);
        bag.take(role); // the full bag replaces any pending delta
        role.pendingRelics=[];
        return this.reply(MSG.RES_BAG_DATA, uniId, { items: role.items, runes:role.runes, godEquips:relics.state(role), runeComposeValue:role.runeComposeValue||0, ...(role.relicRecast?{recastCacheGodEquip:role.relicRecast}:{}) });
      }],
      [107210, (client, uniId) => this.onPetRune(client, uniId)],
      [118201, (client, uniId) => this.onMail(client, uniId, 'data')],
      [118202, (client, uniId) => this.onMail(client, uniId, 'get')],
      [118203, (client, uniId) => this.onMail(client, uniId, 'read')],
      [118204, (client, uniId) => this.onMail(client, uniId, 'delete')],
      [120201, (client, uniId) => this.onFriend(client, uniId, 'data')],
      [120208, (client, uniId) => this.onFriend(client, uniId, 'data')],
      [120202, (client, uniId) => this.onFriend(client, uniId, 'gift')],
      [120204, (client, uniId) => this.onFriend(client, uniId, 'remove')],
      [120205, (client, uniId) => this.onFriend(client, uniId, 'add')],
      [120206, (client, uniId) => this.onFriend(client, uniId, 'search')],
      [120207, (client, uniId) => this.onFriend(client, uniId, 'pk')],
      [151201, (client, uniId) => this.onCampSkill(client, uniId, 151201)],
      [151202, (client, uniId) => this.onCampSkill(client, uniId, 151202)],
      [122201, (client, uniId) => this.onGuild(client, uniId, 122201)],
      [122202, (client, uniId) => this.onGuild(client, uniId, 122202)],
      [122203, (client, uniId) => this.onGuild(client, uniId, 122203)],
      [122204, (client, uniId) => this.onGuild(client, uniId, 122204)],
      [122205, (client, uniId) => this.onGuild(client, uniId, 122205)],
      [122206, (client, uniId) => this.onGuild(client, uniId, 122206)],
      [122207, (client, uniId) => this.onGuild(client, uniId, 122207)],
      [122208, (client, uniId) => this.onGuild(client, uniId, 122208)],
      [122209, (client, uniId) => this.onGuild(client, uniId, 122209)],
      [122210, (client, uniId) => this.onGuild(client, uniId, 122210)],
      [122211, (client, uniId) => this.onGuild(client, uniId, 122211)],
      [122212, (client, uniId) => this.onGuild(client, uniId, 122212)],
      [122213, (client, uniId) => this.onGuild(client, uniId, 122213)],
      [122214, (client, uniId) => this.onGuild(client, uniId, 122214)],
      [122215, (client, uniId) => this.onGuild(client, uniId, 122215)],
      [122216, (client, uniId) => this.onGuild(client, uniId, 122216)],
      [122217, (client, uniId) => this.onGuild(client, uniId, 122217)],
      [122218, (client, uniId) => this.onGuild(client, uniId, 122218)],
      [122219, (client, uniId) => this.onGuild(client, uniId, 122219)],
      [128201, (client, uniId) => this.onRank(client, uniId, 'main')],
      [107213, (client, uniId) => this.onRoleTeamInfo(client, uniId)],
      [128202, (client, uniId) => this.onRank(client, uniId, 'list')],
      [109201, (client, uniId) => this.onDailyCopy(client, uniId, 'data')],
      [109202, (client, uniId) => this.onDailyCopy(client, uniId, 'fight')],
      [192203, (client, uniId) => this.onDailyCopy(client, uniId, 'oneKey')],
      [114201, (client, uniId) => this.onPrison(client, uniId, 'data')],
      [114202, (client, uniId) => this.onPrison(client, uniId, 'sweep')],
      [114203, (client, uniId) => this.onPrison(client, uniId, 'buy')],
      [114204, (client, uniId) => this.onPrison(client, uniId, 'honor')],
      [114205, (client, uniId) => this.onPrison(client, uniId, 'fight')],
      [114206, (client, uniId) => this.onPrison(client, uniId, 'bonus')],
      [156201, (client, uniId) => this.onFleet(client, uniId, 'data')],
      [156202, (client, uniId) => this.onFleet(client, uniId, 'unlock')],
      [156203, (client, uniId) => this.onFleet(client, uniId, 'up')],
      [156204, (client, uniId) => this.onFleet(client, uniId, 'down')],
      [156205, (client, uniId) => this.onFleet(client, uniId, 'cd')],
      [156206, (client, uniId) => this.onFleet(client, uniId, 'lvup')],
      [156207, (client, uniId) => this.onFleet(client, uniId, 'tips')],
      [153201, (client, uniId) => this.onIsland(client, uniId, 'data')],
      [153202, (client, uniId) => this.onIsland(client, uniId, 'box')],
      [153203, (client, uniId) => this.onIsland(client, uniId, 'sweep')],
      [153204, (client, uniId) => this.onIsland(client, uniId, 'fight')],
      [153205, (client, uniId) => this.onIsland(client, uniId, 'allBoxes')],
      [152201, (client, uniId) => this.onDivination(client, uniId, 'data')],
      [152202, (client, uniId) => this.onDivination(client, uniId, 'bonus')],
      [152203, (client, uniId) => this.onDivination(client, uniId, 'draw')],
      [152204, (client, uniId) => this.onDivination(client, uniId, 'suits')],
      [107211, (client, uniId) => this.onRelic(client, uniId, 'wear')],
      [107212, (client, uniId) => this.onRelic(client, uniId, 'undress')],
      [101230, (client, uniId) => this.onRelic(client, uniId, 'decompose')],
      [101232, (client, uniId) => this.onRelic(client, uniId, 'strengthen')],
      [101233, (client, uniId) => this.onRelic(client, uniId, 'recast')],
      [101234, (client, uniId) => this.onRelic(client, uniId, 'confirm')],
      [101209, (client, uniId) => this.onRuneCompose(client, uniId)],
      [101207, (client, uniId) => this.onRuneRecast(client, uniId, false)],
      [101208, (client, uniId) => this.onRuneRecast(client, uniId, true)],
      [107219, (client, uniId) => this.onAwakening(client, uniId, 'activate')],
      [107220, (client, uniId) => this.onAwakening(client, uniId, 'star')],
      [107222, (client, uniId) => this.onAwakening(client, uniId, 'skill')],
      [107221, (client, uniId) => this.onAwakening(client, uniId, 'level')],
      [107205, (client, uniId) => this.onLearnTalent(client, uniId)],
      [111201, (client, uniId) => this.onDock(client, uniId, 'data')],
      [111202, (client, uniId) => this.onDock(client, uniId, 'level')],
      [111203, (client, uniId) => this.onDock(client, uniId, 'rank')],
      [111205, (client, uniId) => this.onDock(client, uniId, 'cannon')],
      [111206, (client, uniId) => this.onDock(client, uniId, 'flag')],
      [111207, (client, uniId) => this.onDock(client, uniId, 'reward')],
      [111208, (client, uniId) => this.onDock(client, uniId, 'select')],
      [MSG.REQ_ITEM_COMPOSE, (client, uniId) => this.onItemCompose(client, uniId)],
      [MSG.REQ_ITEM_USE, (client, uniId) => this.onItemUse(client, uniId)],
      ...[140201, 140202, 140203, 140204, 140205, 140206, 140207, 140208, 140209, 140210, 140211].map((id) => [id, (client, uniId) => this.onChampionship(client, uniId, id)]),
      [106202, (client, uniId) => this.onFightRecord(client, uniId)],
      ...[147201, 147202, 147203, 147204, 147205, 147206, 147207, 147208, 147209, 147210, 147211, 147214, 147215].map((id) => [id, (client, uniId) => this.onCrossArena(client, uniId, id)]),
      [154201, (client, uniId) => this.onRankMatch(client, uniId, 154201)],
      [154202, (client, uniId) => this.onRankMatch(client, uniId, 154202)],
      [154203, (client, uniId) => this.onRankMatch(client, uniId, 154203)],
      [154204, (client, uniId) => this.onRankMatch(client, uniId, 154204)],
      [154205, (client, uniId) => this.onRankMatch(client, uniId, 154205)],
      [154206, (client, uniId) => this.onRankMatch(client, uniId, 154206)],
      [154207, (client, uniId) => this.onRankMatch(client, uniId, 154207)],
      [154208, (client, uniId) => this.onRankMatch(client, uniId, 154208)],
      [154209, (client, uniId) => this.onRankMatch(client, uniId, 154209)],
      [154210, (client, uniId) => this.onRankMatch(client, uniId, 154210)],
      [154211, (client, uniId) => this.onRankMatch(client, uniId, 154211)],
      [154212, (client, uniId) => this.onRankMatch(client, uniId, 154212)],
      [119201, (client, uniId) => this.onTrainingArena(client, uniId, 'data')],
      [119205, (client, uniId) => this.onTrainingArena(client, uniId, 'refresh')],
      [119206, (client, uniId) => this.onTrainingArena(client, uniId, 'log')],
      [119207, (client, uniId) => this.onTrainingArena(client, uniId, 'read')],
      [119204, (client, uniId) => this.onTrainingArena(client, uniId, 'fight')],
      [119202, (client, uniId) => this.onTrainingArena(client, uniId, 'adore')],
      [119203, (client, uniId) => this.onTrainingArena(client, uniId, 'box')],
      [MSG.REQ_PET_INFO, (client, uniId) => this.petInfoReply(this.role(client), uniId)],
      [MSG.REQ_FIELD_GUIDE, (client, uniId) => this.reply(MSG.RES_FIELD_GUIDE, uniId, { cards: fieldGuide.cards(this.role(client)) })],
      [MSG.REQ_FIELD_GUIDE_REWARD, (client, uniId) => this.onFieldGuideReward(client, uniId)],
      [MSG.REQ_CHAPTER_INFO, (client, uniId) => this.reply(MSG.RES_CHAPTER_INFO, uniId, chapterInfo(this.role(client)))],
      [MSG.REQ_FIGHT_DUNGEON, (client, uniId) => this.onFightDungeon(client, uniId)],
      [MSG.REQ_PET_CHANGE_STATION, (client, uniId) => this.onChangeStation(client, uniId)],
      [MSG.REQ_OFF_REWARD, (client, uniId) => this.onOffReward(client, uniId, false)],
      [MSG.REQ_OFF_REWARD_CONFIRM, (client, uniId) => this.onOffReward(client, uniId, true)],
      [MSG.REQ_FAST_FIGHT, (client, uniId) => this.onFastFight(client, uniId)],
      [MSG.REQ_INIT_FUNC_LIST, (client, uniId) => {
        const role = this.role(client);
        const list = openFunctions(role);
        console.log(`[FUNC] Client ${client.id} level ${role.level} open: ${list.join(',')}`);
        return this.reply(MSG.RES_FUNC_LIST, uniId, { funcList: list });
      }],
      [MSG.REQ_LOTTERY_INFO, (client, uniId) => this.reply(MSG.RES_LOTTERY_INFO, uniId, { value: this.role(client).lotteryValue || 0, freeList: this.freeList(this.role(client)) })],
      [MSG.REQ_LOTTERY, (client, uniId) => this.onLottery(client, uniId)],
      [MSG.REQ_CAMP_LOTTERY, (client, uniId) => this.onCampLottery(client, uniId)],
      [MSG.REQ_SHOP_INFO, (client, uniId) => this.onShopInfo(client, uniId)],
      [MSG.REQ_BUY_ITEM, (client, uniId) => this.onBuyItem(client, uniId)],
      [MSG.REQ_SHOP_REFRESH, (client, uniId) => this.onShopRefresh(client, uniId)],
      [MSG.REQ_SHOP_TIMER, (client, uniId) => this.onShopTimer(client, uniId)],
      [MSG.REQ_SEND_CHAT, (client, uniId) => this.onChat(client, uniId)],
      [MSG.REQ_TASK_DATA, (client, uniId) => this.onTaskData(client, uniId)],
      [MSG.REQ_VOYAGE, (client, uniId) => this.voyageData(client, uniId)],
      [MSG.REQ_VOYAGE_TAKE, (client, uniId) => this.onVoyage(client, uniId, 'take')],
      [MSG.REQ_VOYAGE_QUICK, (client, uniId) => this.onVoyage(client, uniId, 'quick')],
      [MSG.REQ_VOYAGE_REWARD, (client, uniId) => this.onVoyage(client, uniId, 'reward')],
      [MSG.REQ_VOYAGE_REFRESH, (client, uniId) => this.onVoyage(client, uniId, 'refresh')],
      [MSG.REQ_SIGN_DATA, (client, uniId) => this.reply(MSG.RES_SIGN_DATA, uniId, { roleSignInInfo: signin.monthInfo(this.role(client)) })],
      [MSG.REQ_SIGN_IN, (client, uniId) => this.onSignIn(client, uniId, false)],
      [MSG.REQ_SIGN_AGAIN, (client, uniId) => this.onSignIn(client, uniId, true)],
      [MSG.REQ_EIGHT_DATA, (client, uniId) => this.reply(MSG.RES_EIGHT_DATA, uniId, { roleSignInInfo: signin.eightInfo(this.role(client)) })],
      [MSG.REQ_EIGHT_SIGN, (client, uniId) => this.onEightSign(client, uniId)],
      [MSG.REQ_EIGHT_HAVE_AWARD, (client, uniId) => this.reply(MSG.RES_EIGHT_HAVE_AWARD, uniId, signin.eightPending(this.role(client)))],
      [MSG.REQ_TASK_BOUNS, (client, uniId) => this.onTaskBouns(client, uniId)],
      [MSG.REQ_ACTIVE_BOUNS, (client, uniId) => this.onActiveBouns(client, uniId)],
      [MSG.REQ_PET_CHANGE_SKIN, (client, uniId) => this.onChangeSkin(client, uniId)],
      [MSG.REQ_PET_STAR_UP, (client, uniId) => this.onPetStarUp(client, uniId)],
      [MSG.REQ_PET_EQUIP, (client, uniId) => this.onPetEquip(client, uniId)],
      [MSG.REQ_LOCK_PET, (client, uniId) => this.onLockPet(client, uniId)],
      [MSG.REQ_PET_QUALITY_UP, (client, uniId) => this.onPetQualityUp(client, uniId)],
      [MSG.REQ_EQUIP_COMPOSE, (client, uniId) => this.onEquipCompose(client, uniId)],
      [MSG.REQ_TOUCH_GOLD_STATE, (client, uniId) => this.onTouchGoldState(client, uniId)],
      [MSG.REQ_TOUCH_GOLD, (client, uniId) => this.onTouchGold(client, uniId)],
      [MSG.REQ_ROLE_DETAIL_OTHER, (client, uniId) => this.profileCosmetics(this.role(client), uniId)],
      [129203, (client, uniId) => this.onModifyProfileIcon(client, uniId)],
      [MSG.REQ_PET_LEVEL_UP, (client, uniId) => this.onPetLevelUp(client, uniId, false)],
      [107215, (client, uniId) => this.onPetRestart(client, uniId)],
      [MSG.REQ_PET_ONE_KEY_LEVEL_UP, (client, uniId) => this.onPetLevelUp(client, uniId, true)],
      [MSG.REQ_CHECK_RES_CODE, (client, uniId) => [{
        msgId: MSG.RES_CHECK_RES_CODE,
        body: schema.buildMessage(schema.byId.get(MSG.RES_CHECK_RES_CODE), uniId, { isMatch: true, tick: toTicks() }),
      }]],
    ]);
  }

  // Returns an array of { msgId, body } responses (possibly empty).
  handle(client, msgId, body) {
    const r = new XReader(body);
    const uniId = r.int();
    this.lastReader = r;
    const fn = this.handlers.get(msgId);
    let out;
    let err = 0;
    const before = client.roleId && client.taskSnap ? client.taskSnap : null;
    const knownHeroes = client.roleId && msgId !== MSG.REQ_LOGIN ? new Set(this.role(client).fieldGuide.unlocked) : null;
    try {
      out = fn ? (fn(client, uniId, r) || []) : this.defaultResponse(client, msgId, uniId, body);
    } catch (e) {
      if (!(e instanceof GameError)) {
        // A bug in a handler must not leave the client waiting for an answer.
        if (!client.roleId) throw e;
        console.error(`[MSG] Client ${client.id} ${msgId} crashed:`, e.stack || e);
        e = new GameError(`erreur serveur ${msgId}: ${e.message}`);
      } else console.log(`[MSG] Client ${client.id} ${msgId} refused: ${e.message}`);
      // ResPrompt type 1 with lanId 0 shows `content` as a tip. Refusals of
      // requests the client sends on its own stay silent.
      out = SILENT_REFUSALS.has(e.message) ? [] : this.reply(105103, 0, { type: 1, lanId: 0, content: refusalText(e.message) });
      err = e.code;
    }
    // Push discoveries only after the new hero messages from the handler.
    if (knownHeroes && client.roleId) {
      const role = this.role(client);
      for (const petID of role.fieldGuide.unlocked) {
        if (!knownHeroes.has(petID)) out.push(...this.reply(MSG.RES_FIELD_GUIDE_UNLOCK, 0, { petID }));
      }
    }
    // Role EXP gained by this request may level the role up.
    if (client.roleId) out.push(...this.checkRoleLevel(this.role(client)));
    // Item changes not sent by the handler itself.
    if (client.roleId) out.push(...this.bagUpdate(this.role(client)));
    // Team power (shown on the main screen) after this request.
    if (client.roleId) out.push(...this.powerUpdate(this.role(client)));
    // Missions whose progress changed during this request.
    if (client.roleId && before) out.push(...this.taskUpdates(client));
    // The client awaits every request (MsgWaiter, 10 s timeout) until a
    // ResUnlockScreen with the same UniId arrives; errCode 100001 = failure.
    if (!NO_UNLOCK.has(msgId)) out.push(this.unlock(uniId, err));
    return out;
  }

  onTouchGoldState(client, uniId) {
    const role=this.role(client);
    const info=touchGold.info(role);
    store.save();
    return this.reply(MSG.RES_TOUCH_GOLD_STATE,uniId,info);
  }
  onTouchGold(client,uniId) {
    const role=this.role(client);
    const req=schema.parseMessage(schema.byId.get(MSG.REQ_TOUCH_GOLD),this.lastReader);
    const result=touchGold.claim(role,req.type);
    if(result.error) throw new GameError(result.error);
    this.addItems(role,result.reward);
    store.save();
    return [...this.reply(MSG.RES_TOUCH_GOLD,uniId,result.info),...this.bagUpdate(role,null,true)];
  }

  onFieldGuideReward(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_FIELD_GUIDE_REWARD), this.lastReader);
    const result = fieldGuide.claim(role, req.petID);
    if (result.error) throw new GameError(result.error);
    this.addItems(role, result.reward);
    store.save();
    return [
      ...this.reply(MSG.RES_FIELD_GUIDE_REWARD, uniId, {}),
      ...this.bagUpdate(role, null, true),
      ...this.reply(MSG.RES_FIELD_GUIDE, 0, { cards: fieldGuide.cards(role) }),
    ];
  }

  // Adventure stage fight: simulate, grant first-clear rewards, advance progress.
  onFightDungeon(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_FIGHT_DUNGEON), this.lastReader);
    const dungeon = req.curDungeon || role.curDungeon;
    const cp = fight.T.checkpoint[String(dungeon)];
    if (!Number.isSafeInteger(dungeon) || !cp || dungeon > role.curDungeon) {
      throw new GameError('stage unavailable');
    }
    const friends = fight.petTeam(role);
    const enemies = fight.monsterTeam(dungeon);
    if (!friends.length || !enemies.length) throw new GameError('missing combat team');
    const previousDungeon = role.curDungeon;
    const { win, replay } = fight.simulate(role, friends, enemies, 1);
    let rewards = [];
    if (win) {
      // First clear: t_first_award and unlock the next stage; replays of a
      // cleared stage give the regular drop (t_produce) every time.
      const firstClear = dungeon === role.curDungeon && !(role.completedAdventureStages || []).includes(dungeon);
      rewards = fight.parseItems(firstClear ? cp.t_first_award : cp.t_produce);
      // Provisional basic loot only; never grant it again on a replay.
      if (firstClear && process.env.ADVENTURE_BASIC_LOOT !== '0') rewards.push(...firstClearGear(dungeon));
      this.addItems(role, rewards);
      if (firstClear) {
        if (fight.nextCheckpoint(dungeon) === dungeon) {
          role.completedAdventureStages = [...(role.completedAdventureStages || []), dungeon];
        }
        role.curDungeon = fight.nextCheckpoint(dungeon);
      }
      store.save();
    }
    console.log(`[FIGHT] Client ${client.id} dungeon ${dungeon} win=${win} hands=${replay.fightList[0].handList.length} next=${role.curDungeon}`);
    const out = this.reply(MSG.RES_FIGHT_DUNGEON, uniId, { curDungeon: role.curDungeon, replay, rewardList: rewards });
    if (rewards.length) out.push(...this.bagUpdate(role, rewards));
    // Send the authoritative chapter state after a new clear, in addition to
    // the replay's stage field, so the adventure screen can resynchronize.
    if (role.curDungeon !== previousDungeon) {
      out.push(...this.reply(MSG.RES_CHAPTER_INFO, 0, chapterInfo(role)));
    }
    if (win) out.push(...this.reply(MSG.RES_FUNC_LIST, 0, { funcList: openFunctions(role) }));
    return out;
  }

  // Preview (confirm=false) or claim the rewards accumulated since the last claim.
  onOffReward(client, uniId, confirm) {
    const role = this.role(client);
    const minutes = offlineMinutes(role);
    const rewards = idleRewards(role, minutes);
    const out = this.reply(MSG.RES_OFF_REWARD, uniId, { rewardList: rewards, timeSpanTick: spanTicks(minutes * 60000) });
    console.log(`[IDLE] Client ${client.id} ${confirm ? 'claim' : 'preview'} ${minutes} min ${JSON.stringify(rewards)}`);
    if (!confirm) return out;
    this.addItems(role, rewards);
    role.offlineTick = Date.now();
    store.save();
    out.push(...this.bagUpdate(role, rewards, true), ...this.reply(MSG.RES_CHAPTER_INFO, 0, chapterInfo(role)));
    return out;
  }

  // Fast fight: instantly grants FAST_FIGHT_MIN minutes of idle rewards.
  onFastFight(client, uniId) {
    const role = this.role(client);
    chapterInfo(role); // daily reset
    // Enforce the existing free quota. Paid runs need the original price table.
    if (role.fastFightNum >= FAST_FIGHT_FREE) throw new GameError('free fast fights exhausted');
    role.fastFightNum++;
    tasks.add(role, tasks.COND.FAST_FIGHT);
    const rewards = idleRewards(role, FAST_FIGHT_MIN);
    this.addItems(role, rewards);
    store.save();
    console.log(`[IDLE] Client ${client.id} fast fight #${role.fastFightNum} ${JSON.stringify(rewards)}`);
    return [
      ...this.reply(MSG.RES_OFF_REWARD, uniId, { rewardList: rewards, timeSpanTick: spanTicks(FAST_FIGHT_MIN * 60000) }),
      ...this.bagUpdate(role, rewards, true),
      ...this.reply(MSG.RES_CHAPTER_INFO, 0, chapterInfo(role)),
    ];
  }

  // Hero level up: t_lv_growBean[level].t_lvup_item per level, capped by
  // t_star_growBean[star].t_lv_max.
  // Three free resets per server day (provisional reset cadence).
  restartUsed(role) {
    return role.petRestart?.day === dayKey() ? (role.petRestart.used || 0) : 0;
  }

  petInfoReply(role, uniId) {
    // Migrate old awakening states and expose eligible heroes to the client.
    if(!Array.isArray(role.awakeEquips))role.awakeEquips=[];
    for(const pet of role.pets){
      let e=role.awakeEquips.find(x=>x.petInsId===pet.instanceId);
      if(!e){
        const result=awakening.activate(pet);
        if(result.equip){e=result.equip;role.awakeEquips.push(e);}
      }
      // The client shows the awakening panel as soon as the hero is
      // eligible: awakening is enabled automatically (8 stars).
      if(e&&!e.enable&&!awakening.activate(pet).error)e.enable=true;
      if(e)awakening.syncRankSkills(pet,e);
    }
    store.save();
    return this.reply(MSG.RES_PET_INFO, uniId, {
      petList: role.pets, stationList: role.stations,
      awakeEquips: role.awakeEquips || [], isAutoResolve: !!role.isAutoResolve,
      freeRestartNum: this.restartUsed(role),
    }).concat(role.level >= 30 ? this.fleetData(role, 0) : []);
  }

  onPetRestart(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(107215), this.lastReader);
    const pet = role.pets.find(p => p.instanceId === Number(req.petInstanceID));
    if (!pet) throw new GameError('unknown hero');
    const quality = pet.quality || 0;
    if (!Number.isSafeInteger(pet.level) || pet.level < 1 || pet.level > 280 ||
        !Number.isSafeInteger(quality) || quality < 0 || quality > 6) throw new GameError('invalid hero progression');
    if (pet.level === 1 && quality === 0) throw new GameError('hero already reset');
    if ((role.voyage?.tasks || []).some(t => t.endMs && (t.petList || []).includes(pet.instanceId))) throw new GameError('hero on voyage');
    const used = this.restartUsed(role);
    if (used >= 3) throw new GameError('no free restarts remaining');
    const totals = new Map();
    const addCost = (row) => {
      if (!row) throw new GameError('missing progression refund table');
      for (const {id,num} of fight.parseItems(row)) {
        if (!Number.isSafeInteger(id) || !Number.isSafeInteger(num) || num <= 0) throw new GameError('invalid refund table');
        totals.set(id,(totals.get(id)||0)+num);
      }
    };
    for(let lv=1;lv<pet.level;lv++) addCost(fight.T.lvGrow[String(lv)]);
    for(let q=0;q<quality;q++) addCost(fight.T.proGrow[String(q)]?.cost);
    const rewards = [...totals].map(([id,num])=>({id,num}));
    pet.level=1;
    pet.quality=0;
    role.petRestart={day:dayKey(),used:used+1};
    this.addItems(role,rewards);
    store.save();
    return [
      ...this.reply(MSG.RES_PET_UPDATE,uniId,{pet}),
      ...this.bagUpdate(role,rewards,true),
      ...this.petInfoReply(role,0),
    ];
  }

  onPetLevelUp(client, uniId, oneKey) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(oneKey ? MSG.REQ_PET_ONE_KEY_LEVEL_UP : MSG.REQ_PET_LEVEL_UP), this.lastReader);
    const pet = role.pets.find((p) => p.instanceId === req.instanceId);
    if (!pet) throw new GameError(`no pet ${req.instanceId}`);
    if (fleet.inTrench(role, pet.instanceId)) throw new GameError('hero in cabin');
    const cap = fight.T.starGrow[String(pet.star)] || 30;
    let target = pet.level + 1;
    if (oneKey && req.level) target = req.level > pet.level ? req.level : pet.level + req.level;
    target = Math.min(target, cap);
    const spent = [];
    while (pet.level < target) {
      const cost = fight.parseItems(fight.T.lvGrow[String(pet.level)]);
      if (!cost.every((c) => this.count(role, c.id) >= c.num)) break;
      this.addItems(role, cost.map((c) => ({ id: c.id, num: -c.num })));
      cost.forEach((c) => spent.push(c));
      pet.level++;
    }
    if (!spent.length) throw new GameError(pet.level >= cap ? 'level cap' : 'not enough items');
    store.save();
    console.log(`[PET] Client ${client.id} pet ${pet.petId} -> lv ${pet.level}`);
    return [...this.reply(MSG.RES_PET_UPDATE, uniId, { pet }), ...this.bagUpdate(role, spent)];
  }

  // Direct faction fragment rewards supply complete 30/50-fragment lots.
  // Infer recipes only for matching concrete hero cards; exclude generic
  // faction fragments and conflicting quantities.
  // Arène (see game/arena.js).
  onTrainingArena(client, uniId, action) {
    const role = this.role(client);
    const s = arena.state(role);
    const mails = arena.settle(role, social.send);
    const ids = { fight: 119204, adore: 119202, box: 119203 };
    const req = ids[action] ? schema.parseMessage(schema.byId.get(ids[action]), this.lastReader) : {};
    const data = () => ({
      topThreeInfo: arena.topThree(role), fightList: arena.fightList(role), countDown: toTicks(s.seasonStart + arena.SEASON_MS),
      adore: 0, integral: s.integral, rank: arena.rankOf(role), fightNum: s.used, totalFightNum: s.seasonFights,
      adoreList: s.adored, recieveBoxList: s.boxes || [], curStrength: this.teamPower(role),
    });
    let out;
    if (action === 'data') out = this.reply(119101, uniId, data());
    else if (action === 'refresh') { arena.refresh(role); out = this.reply(119105, uniId, { roleInfo: arena.fightList(role) }); }
    else if (action === 'log') out = this.reply(119106, uniId, { fightLogList: s.logs.map((l) => ({
      timeTick: toTicks(l.ms), enemyHeadId: l.head, enemyName: l.name, isChallenge: true, integralChange: l.win ? l.change : 0, cdnPath: '' })) });
    else if (action === 'read') out = [];
    else if (action === 'box') {
      const r = arena.openBox(role, Number(req.boxId));
      if (r.error) throw new GameError(r.error);
      this.addItems(role, r.reward);
      out = [...this.bagUpdate(role, r.reward, true), ...this.reply(119103, uniId, { boxId: s.boxes })];
    }
    else if (action === 'adore') {
      const r = arena.adore(role, Number(req.roleId));
      if (r.error) throw new GameError(r.error);
      this.addItems(role, r.reward);
      out = [...this.bagUpdate(role, r.reward, true), ...this.reply(119102, uniId, { roleId: Number(req.roleId) })];
    } else {
      const target = arena.find(role, Number(req.roleId));
      if (!target) throw new GameError('unknown player');
      const cost = arena.costOf(role, (id) => this.count(role, id));
      if (!cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough diamonds');
      const friends = fight.petTeam(role, 1, 1);
      const enemies = fight.petTeam(target.r, 1, 2);
      if (!friends.length || !enemies.length) throw new GameError('missing combat team');
      if (cost.length) this.addItems(role, cost.map((c) => ({ id: c.id, num: -c.num })));
      const { win, replay } = fight.simulate(role, friends, enemies, 5, { opponent: target.r });
      const res = arena.result(role, target, win);
      this.addItems(role, res.reward);
      tasks.add(role, 4); // missions "défier dans l'Arène"
      const teamInfo = (r, entities) => ({
        roleId: r.roleId, roleName: r.roleName, level: r.level, headId: r.headIcon, frameId: r.headFrame || 101, vip: r.vipLevel || 0,
        fightPower: entities.reduce((n, e) => n + fight.powerOf(e), 0),
        petList: entities.map((e) => ({ petId: e.templateId, attId: fight.T.pet[String(e.templateId)]?.t_att || 0, star: e.star, level: e.level, skinId: e.model, gridId: e.grid })),
      });
      console.log(`[ARENA] Client ${client.id} vs ${target.r.roleName} ${win ? 'win' : 'loss'} ${res.before} -> ${res.after}`);
      out = [...this.bagUpdate(role), ...this.reply(119104, uniId, {
        fightData: { replay, myInfo: teamInfo(role, friends), enemyInfo: teamInfo(target.r, enemies),
          myOrgIntegral: res.before, myIntegral: res.after, roleOrgIntegral: res.oppBefore, roleIntegral: res.oppAfter },
        items: res.reward,
      }), ...this.reply(119107, 0, { integral: s.integral, rank: arena.rankOf(role) })];
    }
    store.save();
    return [...out, ...this.mailPush(role, mails)];
  }

  // Match classé (see game/rank-match.js), messages Message.RankMatch.
  onRankMatch(client, uniId, msgId) {
    const role = this.role(client);
    const s = rankMatch.state(role);
    const req = [154202, 154205, 154206, 154209, 154211].includes(msgId) ? schema.parseMessage(schema.byId.get(msgId), this.lastReader) : {};
    const station = (r, type) => { const st = (r.stations || []).find((x) => x.stationType === type); return st ? { stationType: st.stationType, station: st.station || 1, artifact: st.artifact || 0, gridList: st.gridList || [] } : { stationType: type, station: 1, artifact: 0, gridList: [] }; };
    const look = (r, type) => {
      const st = (r.stations || []).find((x) => x.stationType === type);
      if (!st) return [];
      return (st.gridList || []).map((insId, grid) => {
        const p = insId && (r.pets || []).find((x) => x.instanceId === insId);
        if (!p) return null;
        return { petId: p.petId, instanceId: p.instanceId, attId: fight.T.pet[String(p.petId)]?.t_att || 0, star: p.star, level: p.level,
          quality: p.quality || 0, skinId: p.skinId || 0, gridId: grid, awakeEquip: (r.awakeEquips || []).find((e) => e.petInsId === p.instanceId) || undefined,
          talentList: p.talentList || [], equipList: p.equipList || [0, 0, 0, 0],
          runeList: (p.runeList || []).map((rid) => rid && (r.runes || []).find((x) => x.instanceId === rid)).filter(Boolean), extraList: [], godEquipList: [] };
      }).filter(Boolean);
    };
    const power = (r, type) => (rankMatch.hasTeam(r, type) ? fight.petTeam(r, type, 2).reduce((n, e) => n + fight.powerOf(e), 0) : 0);
    const teamInfo = (r, extra = {}) => ({ roleId: r.roleId, roleName: r.roleName, guidlName: (!r.isBot && guild.of(r) && r.guild.name) || '', level: r.level || 1,
      headId: r.headIcon || 10201, frameId: r.headFrame || 101, vip: r.vipLevel || 0, fightPower1: Math.round(power(r, 24)), fightPower2: Math.round(power(r, 25)),
      petList1: look(r, 24), petList2: look(r, 25), shipAddLevel1: 0, shipAddLevel2: 0,
      guildSkillLvlList: [1, 2, 3].map((t) => ((r.guildSkills || {})[t] || 0) % 10000), serverId: 50008, oldScore: 0, changeScore: 0, oldRank: 0, nowRank: 0,
      showModel: r.showModel || 0, ...extra });
    const tickets = () => Math.floor(this.count(role, 101007) / 2);
    const rank = () => rankMatch.rankOf(role);
    const selfInfo = () => ({ roleID: role.roleId, roleName: role.roleName, headID: role.headIcon, frameID: role.headFrame || 101, modelID: role.showModel || 0,
      score: s.score, danID: rankMatch.gradeOf(s.score, rank()), team1: station(role, 24), team2: station(role, 25) });
    const selfUpdate = () => this.reply(154111, 0, { ranking: rank(), score: s.score, weekAward: s.weekAward, lastWeekRank: s.lastWeekRank });
    const firstList = () => {
      const g = rankMatch.gradeOf(s.score, rank());
      if (g < s.best) s.best = g;
      return { topRank: s.best <= 7 ? s.best : 0, gotList: s.got };
    };
    let out;
    switch (msgId) {
      case 154201: firstList(); out = this.reply(154101, uniId, { selfInfo: selfInfo(), challengeNum: tickets(), boughtNum: s.bought, lastWeekRank: s.lastWeekRank,
        weekAward: s.weekAward, state: 2, weekChallengeNum: s.fights }); break;
      case 154202: {
        const owned = new Set(role.pets.map((p) => p.instanceId));
        const t = [req.team1, req.team2];
        const ids = t.flatMap((x) => ((x && x.gridList) || []).filter(Boolean));
        const petIds = ids.map((id) => (role.pets.find((p) => p.instanceId === id) || {}).petId);
        if (ids.some((id) => !owned.has(id)) || new Set(ids).size !== ids.length || new Set(petIds).size !== petIds.length) throw new GameError('invalid formation heroes');
        t.forEach((x, i) => { if (!x) return; const type = rankMatch.STATIONS[i];
          role.stations = role.stations.filter((st) => st.stationType !== type).concat({ stationType: type, station: x.station || 1, artifact: x.artifact || 0, gridList: x.gridList || [] }); });
        out = this.reply(154101, uniId, { selfInfo: selfInfo(), challengeNum: tickets(), boughtNum: s.bought, lastWeekRank: s.lastWeekRank,
          weekAward: s.weekAward, state: 2, weekChallengeNum: s.fights });
        break;
      }
      case 154205: case 154203: {
        let pre = [];
        if (msgId === 154205) {
          const plan = rankMatch.buyPlan(role);
          if (plan.error) throw new GameError(plan.error);
          if (!plan.cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough diamonds');
          this.addItems(role, [...plan.cost.map((c) => ({ id: c.id, num: -c.num })), ...plan.gain]);
          plan.apply();
          pre = [...this.bagUpdate(role), ...this.reply(154104, msgId === 154205 && !req.andDoFight ? uniId : 0, { num: tickets(), boughtNum: s.bought })];
          if (!req.andDoFight) { out = pre; break; }
        }
        if (!rankMatch.hasTeam(role, 24) || !rankMatch.hasTeam(role, 25)) throw new GameError('rank match teams missing');
        if (!rankMatch.COST.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough rank match tickets');
        this.addItems(role, rankMatch.COST.map((c) => ({ id: c.id, num: -c.num })));
        const bot = rankMatch.match(role);
        const opp = rankMatch.botRole(role, bot);
        const t = Math.max(0, Math.min(1, (bot.score - 1000) / 1500));
        const { win, replay } = fight.simulateRolling(role, rankMatch.teams(role, 1), rankMatch.teams(opp, 2), rankMatch.FIGHT_TYPE, { opponent: opp, botLevel: t });
        const oldScore = s.score, oldRank = rank();
        const change = rankMatch.scoreChange(role, bot.score, win);
        s.score = Math.max(1000, s.score + change);
        s.fights++;
        const nowRank = rank();
        const rewards = rankMatch.parse(win ? rankMatch.WIN_REWARD : rankMatch.LOSS_REWARD);
        this.addItems(role, rewards);
        firstList();
        const myInfo = teamInfo(role, { oldScore, changeScore: s.score - oldScore, oldRank, nowRank });
        const enemyInfo = teamInfo(opp, { oldScore: bot.score, changeScore: 0, oldRank: 0, nowRank: 0 });
        s.logs.unshift({ win, change: s.score - oldScore, opp: bot.roleId, oppScore: bot.score, enemyInfo, selfInfo: myInfo });
        s.logs = s.logs.slice(0, 20);
        console.log(`[RANKMATCH] Client ${client.id} vs ${bot.name} ${win ? 'win' : 'loss'} ${oldScore} -> ${s.score}`);
        out = [...pre, ...this.bagUpdate(role), ...this.reply(154102, msgId === 154203 ? uniId : 0, { matchResult: true, failReason: 0, promotion: false,
          battleResult: { replay, myInfo, enemyInfo, addition: 0, rewards } }), ...selfUpdate()];
        break;
      }
      case 154204: out = this.reply(154103, uniId, { selfServerID: 50008, serverList: [{ serverID: 50008, serverName: 'OPBN', fightPower: this.teamPower(role) }] }); break;
      case 154206: {
        const list = rankMatch.ranking(role);
        const row = (x, i) => ({ roleID: x.roleId, headID: x.self ? role.headIcon : (pool0(x.bot) || 10201), frameID: 101, vip: x.self ? role.vipLevel || 0 : 0,
          fightPower: x.self ? this.teamPower(role) : 0, level: role.level, score: x.score, ranking: i + 1, roleName: x.name, serverName: 'OPBN' });
        const pool0 = (b) => b && rankMatch.botRole(role, b).headIcon;
        const start = Math.max(0, Number(req.start) || 0), range = Math.min(100, Math.max(1, Number(req.range) || 50));
        const me = list.findIndex((x) => x.self);
        out = this.reply(154105, uniId, { self: row(list[me], me), list: list.slice(start, start + range).map((x, i) => row(x, start + i)), old: !!req.old });
        break;
      }
      case 154207: {
        if (!s.weekAward) throw new GameError('no weekly reward');
        const items = rankMatch.parse(rankMatch.grade(s.weekAward)[2]);
        s.weekAward = 0;
        this.addItems(role, items);
        out = [...this.bagUpdate(role, items, true), ...this.reply(154109, uniId, {}), ...selfUpdate()];
        break;
      }
      case 154208: out = this.reply(154106, uniId, firstList()); break;
      case 154209: {
        const g = Number(req.rank);
        const f = firstList();
        if (!(g >= 1 && g <= 7) || g < s.best || s.got.includes(g)) throw new GameError('reward not available');
        const items = rankMatch.parse(rankMatch.grade(g)[4]);
        s.got.push(g);
        this.addItems(role, items);
        out = [...this.bagUpdate(role, items, true), ...this.reply(154106, uniId, f)];
        break;
      }
      case 154210: out = this.reply(154108, uniId, { fightLogList: s.logs.map((l) => ({ enemyInfo: l.enemyInfo, selfInfo: l.selfInfo, isChllange: true, cdnPath: '',
        addition: 0, winRoleID: l.win ? role.roleId : l.opp })) }); break;
      case 154211: {
        const id = Number(req.roleId);
        const b = rankMatch.bots(role).find((x) => x.roleId === id);
        out = this.reply(154110, uniId, { teamInfo: b ? teamInfo(rankMatch.botRole(role, b)) : teamInfo(role) });
        break;
      }
      default: out = [];
    }
    store.save();
    return out;
  }

  // Replay fetched by path (Message.Fight.ReqFightRecord), kept by
  // game/replays.js; the data is a ReplayInfo object.
  onFightRecord(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(106202), this.lastReader);
    const replay = replays.get(req.path);
    console.log(`[REPLAY] Client ${client.id} ${req.path} type ${req.fightType} ${replay ? 'found' : 'missing'}`);
    if (!replay) throw new GameError('replay lost');
    // Championnat: a ReplayInfo object; Arène inter-serveurs: a whole
    // ResFightReplay message (CrossArenaService.OnResFightRecord).
    const data = req.fightType === crossArena.FIGHT_TYPE ? schema.buildMessage(schema.byId.get(106101), 0, { replay })
      : schema.encodeObject('ReplayInfo', replay, 'Message.Fight');
    return this.reply(106102, uniId, { path: req.path, roleId: req.roleId || 0, fightType: req.fightType || 0, data });
  }

  // CacheStationInfo sent by the client: PetStationInfo object then the
  // subclass object (petList, skipped).
  readCacheStation(r) {
    try {
      if (!r.fieldMask()) return null;
      r.byte();
      const start = r.pos, len = r.int();
      const n = r.fieldMask();
      const st = { stationType: 0, station: 1, artifact: 0, gridList: [] };
      if (n > 0) st.stationType = r.int();
      if (n > 1) st.station = r.int();
      if (n > 2) st.artifact = r.int();
      if (n > 3) { const k = r.short(); for (let i = 0; i < k; i++) st.gridList.push(Number(r.long())); }
      r.pos = start + len;
      return st;
    } catch (e) { return null; }
  }

  // Look of a team (LookPetInfo list) from a station.
  lookPets(r, st) {
    if (!st) return [];
    return (st.gridList || []).map((insId, grid) => {
      const p = insId && (r.pets || []).find((x) => x.instanceId === insId);
      if (!p) return null;
      return { petId: p.petId, instanceId: p.instanceId, attId: fight.T.pet[String(p.petId)]?.t_att || 0, star: p.star, level: p.level,
        quality: p.quality || 0, skinId: p.skinId || 0, gridId: grid, awakeEquip: (r.awakeEquips || []).find((e) => e.petInsId === p.instanceId) || undefined,
        talentList: p.talentList || [], equipList: p.equipList || [0, 0, 0, 0],
        runeList: (p.runeList || []).map((rid) => rid && (r.runes || []).find((x) => x.instanceId === rid)).filter(Boolean), extraList: [], godEquipList: [] };
    }).filter(Boolean);
  }

  // List<CacheStationInfo> sent by the client (ReqCrossArenaSaveTeam).
  readCacheStations(r) {
    const out = [];
    try {
      const n = r.fieldMask();
      if (n > 0) r.long();
      if (n < 2) return out;
      const k = r.short();
      for (let i = 0; i < k; i++) {
        r.byte();
        const start = r.pos, len = r.int();
        const m = r.fieldMask();
        const st = { stationType: 0, station: 1, artifact: 0, gridList: [] };
        if (m > 0) st.stationType = r.int();
        if (m > 1) st.station = r.int();
        if (m > 2) st.artifact = r.int();
        if (m > 3) { const c = r.short(); for (let j = 0; j < c; j++) st.gridList.push(Number(r.long())); }
        r.pos = start + len;
        const start2 = r.pos, len2 = r.int();
        r.pos = start2 + len2;
        out.push(st);
      }
    } catch (e) { return null; }
    return out;
  }

  // Arène inter-serveurs (see game/cross-arena.js), Message.CrossArena.
  onCrossArena(client, uniId, msgId) {
    const role = this.role(client);
    const req = [147206, 147207, 147208, 147209, 147211, 147215].includes(msgId) ? schema.parseMessage(schema.byId.get(msgId), this.lastReader) : {};
    const saved = msgId === 147214 ? this.readCacheStations(this.lastReader) : null;
    const mails = crossArena.advance(role, Date.now(), social.send);
    const s = crossArena.state(role);
    const ph = crossArena.phase(s);
    const fr = (id) => crossArena.roleOf(role, s, id);
    const stations = (id) => { const r = fr(id); return [0, 1, 2].map((i) => {
      const st = (r.stations || []).find((x) => x.stationType === i + 1) || { station: 1, artifact: 0, gridList: [] };
      return { stationType: i + 1, station: st.station || 1, artifact: st.artifact || 0, gridList: this.lookPets(r, st) }; }); };
    const myCache = () => { const r = fr(role.roleId); return [0, 1, 2].map((i) => {
      const st = (r.stations || []).find((x) => x.stationType === i + 1) || { station: 1, artifact: 0, gridList: [] };
      const type = (s.teams && s.teams[i] && s.teams[i].stationType) || i + 1;
      return { stationType: type, station: st.station || 1, artifact: st.artifact || 0, gridList: st.gridList || [], petList: this.lookPets(r, st) }; }); };
    const base = (id) => { if (!id) return { roleId: 0, roleName: '' }; const r = fr(id);
      return { roleId: id, roleName: r.roleName, level: r.level || 1, headId: r.headIcon || 10201, frameId: r.headFrame || 101, vip: r.vipLevel || 0,
        guildId: 0, guidlName: (!r.isBot && guild.of(role) && role.guild.name) || '', modelId: r.showModel || 0, serverId: 50008, upNum: s.adored.includes(id) ? 1 : 0 }; };
    const done = (m) => s.matches.find((x) => x.index === m.index && x.a === m.a && x.b === m.b);
    // Battle data of a pair, the given side on the left.
    const battleData = (m, leftId) => {
      const flip = leftId && m.b === leftId;
      const a = flip ? m.b : m.a, b = flip ? m.a : m.b;
      const d = done(m);
      const res = d ? d.results.map((w) => (flip ? !w : w)) : [];
      return { leftRoleInfo: base(a), leftteamList: stations(a), rightRoleInfo: base(b), rightteamList: stations(b), battleResultList: res,
        role1Score: (crossArena.player(s, a) || {}).score || 0, role2Score: (crossArena.player(s, b) || {}).score || 0, cdnPathList: d ? d.keys : [],
        battleUniqueId: crossArena.uid(s, m), win: d ? d.winner === a : false, CurDayNum: m.index <= crossArena.QUAL ? 1 : 2,
        CurRound: m.index <= crossArena.QUAL ? m.index : m.index - crossArena.QUAL };
    };
    const top3 = () => (s.over ? s.lastTop3 : []).map(base);
    const isJoin = true;
    let out;
    switch (msgId) {
      case 147201: out = this.reply(147101, uniId, { worshipList: s.adored, countDown: toTicks(s.start), selfWorshlp: s.adored.length, historyRank: s.best || 0,
        listLastTop3: top3(), gameState: ph.gameState, isJoin, isOver: ph.over }); break;
      case 147202: out = this.reply(147102, uniId, { gameState: ph.gameState, gameRound: ph.round, gameRoundState: ph.roundState, isJoin,
        countDown: ph.stageEnd ? toTicks(ph.stageEnd) : 0n, selfWorshlp: s.adored.length, historyRank: s.best || 0, listLastTop3: top3(), petList: myCache(), isOver: ph.over }); break;
      case 147203: {
        const idx = ph.index || 1;
        const m = crossArena.myPair(s, role, idx);
        out = this.reply(147103, uniId, { battleMatchInfo: m ? battleData(m, role.roleId) : battleData({ index: idx, a: role.roleId, b: 0 }, role.roleId), isWeekout: !m && idx > crossArena.QUAL });
        break;
      }
      case 147204: {
        const idx = ph.index || 1;
        const m = crossArena.betPair(s, role, idx);
        const isBet = !!(s.bet && s.bet.index === idx);
        out = this.reply(147104, uniId, { battleMatchInfo: m ? battleData(m) : battleData({ index: idx, a: role.roleId, b: 0 }), supportLeft: m ? 40 + (m.a % 21) : 0,
          supportRight: m ? 40 + (m.b % 21) : 0, BetItemNum: s.hold, isBet });
        break;
      }
      case 147205: {
        // 32 contestants, group by group (8 each); before the knockout,
        // the provisional groups from the points.
        let groups = s.groups && s.groups.length ? s.groups : null;
        if (!groups) {
          const top = s.players.slice().sort((x, y) => y.score - x.score || x.id - y.id);
          const g = [[], [], [], []];
          top.forEach((p, i) => { const k = Math.floor(i / 4) % 2 ? 3 - (i % 4) : i % 4; g[k].push(p.id); });
          groups = g.map((x) => [x[0], x[7], x[3], x[4], x[1], x[6], x[2], x[5]]);
        }
        const list = groups.flat().map((id) => {
          const ko = s.matches.filter((m) => m.index > crossArena.QUAL && (m.a === id || m.b === id)).sort((x, y) => x.index - y.index);
          return { battleResultList: ko.map((m) => m.winner === id), battleIdList: ko.map((m) => m.id), roleData: { roleBaseData: base(id), teamList: stations(id) } };
        });
        out = this.reply(147105, uniId, { listRoleData: list });
        break;
      }
      case 147206: {
        const r = crossArena.bet(role, Number(req.betRoleId), Number(req.betNum));
        if (r.error) throw new GameError(r.error);
        out = this.reply(147106, uniId, {});
        break;
      }
      case 147207: {
        const id = Number(req.roleId);
        const r = crossArena.adore(role, id);
        if (r.error) throw new GameError(r.error);
        this.addItems(role, r.reward);
        out = [...this.bagUpdate(role, r.reward, true), ...this.reply(147107, uniId, { roleId: id })];
        break;
      }
      case 147208: {
        const id = Number(req.roleId) || role.roleId;
        const list = s.matches.filter((m) => m.a === id || m.b === id).sort((x, y) => y.index - x.index).map((m) => battleData(m, id));
        out = this.reply(147108, uniId, { battleRecodeList: list });
        break;
      }
      case 147209: out = this.reply(147109, uniId, { battleRecodeList: s.bets.map((b) => {
        const m = s.matches.find((x) => x.id === b.id);
        return { battleData: m ? battleData(m) : {}, betRoleId: b.roleId, betNum: b.change > 0 ? b.change : b.change };
      }) }); break;
      case 147210: out = this.reply(147110, uniId, { rankList: crossArena.ranking(s).map((p, i) => ({ roleBaseData: base(p.id), score: p.score, rank: i + 1 })) }); break;
      case 147211: out = this.reply(147111, uniId, { listRoleData: (req.listRole || []).map((id) => base(Number(id))) }); break;
      case 147214: {
        if (!saved || saved.length !== 3) throw new GameError('invalid formation heroes');
        const owned = new Set(role.pets.map((p) => p.instanceId));
        const ids = saved.flatMap((t) => t.gridList.filter(Boolean));
        if (saved.some((t) => !t.gridList.some(Boolean)) || ids.some((id) => !owned.has(id)) || new Set(ids).size !== ids.length) throw new GameError('invalid formation heroes');
        s.teams = saved;
        out = this.reply(147114, uniId, {});
        break;
      }
      case 147215: {
        const m = s.matches.find((x) => x.id === Number(req.battleId));
        if (!m || !m.keys.some(Boolean)) throw new GameError('replay lost');
        out = this.reply(147115, uniId, { battleReplayList: m.keys });
        break;
      }
      default: out = [];
    }
    if (![147202, 147203, 147204].includes(msgId)) console.log(`[CROSSARENA] Client ${client.id} msg ${msgId} state ${ph.gameState} round ${ph.round}/${ph.roundState}`);
    store.save();
    return [...out, ...this.mailPush(role, mails)];
  }

  // Championnat (see game/championship.js), messages Message.Championship.
  onChampionship(client, uniId, msgId) {
    const role = this.role(client);
    const req = [140206, 140208, 140209, 140210].includes(msgId) ? schema.parseMessage(schema.byId.get(msgId), this.lastReader) : {};
    const station = msgId === 140211 ? this.readCacheStation(this.lastReader) : null;
    const mails = championship.advance(role, Date.now(), social.send);
    const s = championship.state(role);
    const ph = championship.phase(s);
    const fr = (id) => championship.roleOf(role, s, id);
    const st1 = (r) => (r.stations || []).find((x) => x.stationType === 1) || { stationType: 1, station: 1, artifact: 0, gridList: [] };
    const cacheStation = (id) => { const r = fr(id); const st = st1(r);
      return { stationType: st.stationType, station: st.station || 1, artifact: st.artifact || 0, gridList: st.gridList || [], petList: this.lookPets(r, st) }; };
    const info = (id) => {
      if (!id) return { roleId: 0, roleName: '', integral: 0, strength: 0, ranking: 0, bigRanking: 0 };
      const p = championship.player(s, id) || {};
      const r = fr(id);
      const rank = championship.rankOf(s, id);
      return { roleId: id, modelId: r.showModel || 0, roleName: r.roleName, headID: r.headIcon || 10201, frameID: r.headFrame || 101, vip: r.vipLevel || 0,
        lv: r.level || 1, integral: p.integral || 0, strength: championship.powerOf(r), adore: 0, ranking: rank, bigRanking: rank };
    };
    const lookTeam = (id) => { const r = fr(id);
      return { roleId: id, roleName: r.roleName, level: r.level || 1, headId: r.headIcon || 10201, frameId: r.headFrame || 101, vip: r.vipLevel || 0,
        guildId: 0, guidlName: (!r.isBot && guild.of(role) && role.guild.name) || '', fightPower: championship.powerOf(r), crossDanRanking: '',
        petList: this.lookPets(r, st1(r)), shipAddLevel: 0, guildSkillLvlList: [1, 2, 3].map((t) => ((r.guildSkills || {})[t] || 0) % 10000) }; };
    const record = (m) => ({ myInfo: lookTeam(role.roleId), enemyInfo: lookTeam(m.enemy), myWin: m.win, gameProcess: m.round <= 6 ? 1 : m.round <= 9 ? 2 : 3,
      round: m.round, integral: m.gain, cdnPath: m.key || '' });
    const guessData = (g) => ({ changeMoney: g.change, gameProcess: g.round <= 6 ? 1 : g.round <= 9 ? 2 : 3, round: g.round, leftWin: g.leftWin,
      myInfo: lookTeam(g.left), enemyInfo: lookTeam(g.right), cdnPath: g.key || '' });
    const isJoin = s.players.some((p) => p.me);
    const myStation = () => { const r = fr(role.roleId); const st = st1(r);
      return { stationType: (s.station && s.station.stationType) || 1, station: st.station || 1, artifact: st.artifact || 0, gridList: st.gridList || [], petList: this.lookPets(r, st) }; };
    const tick = (ms) => (ms ? toTicks(ms) : 0n);
    let out;
    switch (msgId) {
      case 140201: out = this.reply(140101, uniId, { adoreList: s.adored, countDown: tick(s.start), adore: s.adored.length, petStation: myStation() }); break;
      case 140202: {
        const top = (s.over ? s.lastTop3 : []).map(info);
        out = this.reply(140102, uniId, { gameState: ph.gameState, isJoin, topThreeInfo: top, myCurRank: ph.gameState ? championship.rankOf(s, role.roleId) : 0,
          historyRank: s.best || 0 });
        break;
      }
      case 140203: {
        const m = ph.round ? championship.myMatch(s, role, ph.round) : null;
        const enemy = m ? (m.a === role.roleId ? m.b : m.a) : 0;
        out = this.reply(140103, uniId, { gameState: ph.gameState, enemyInfo: info(enemy), stationInfo: enemy ? cacheStation(enemy) : { petList: [] },
          round: ph.round, stage: ph.stage, stageEndTime: tick(ph.stageEnd), matchRecord: s.mine[0] ? record(s.mine[0]) : {} });
        break;
      }
      case 140204: out = this.reply(140104, uniId, { matchRecords: s.mine.map(record) }); break;
      case 140205: {
        const gm = ph.round ? championship.guessMatch(s, role, ph.round) : null;
        const sup = gm ? 0.3 + 0.4 * ((gm.a * 7 + gm.b * 13 + ph.round) % 100) / 100 : 0.5;
        out = this.reply(140105, uniId, { gameState: ph.gameState, leftRole: info(gm && gm.a), leftStation: gm ? cacheStation(gm.a) : { petList: [] },
          rightRole: info(gm && gm.b), rightStation: gm ? cacheStation(gm.b) : { petList: [] }, supportLeft: sup, holdMoney: s.hold,
          round: ph.round, stage: ph.stage, stageEndTime: tick(ph.stageEnd), guessRecord: s.guesses[0] ? guessData(s.guesses[0]) : {} });
        // The round's bet, read by the client from guessRoundAndRoleID.
        if (s.bet && s.bet.round === ph.round) out.push(...this.reply(140106, 0, { holdMoney: s.hold, supportLeft: sup, guessRoundAndRoleID: `${s.bet.round}+${s.bet.roleId}` }));
        break;
      }
      case 140206: {
        const r = championship.bet(role, Number(req.roleID), Number(req.betNum));
        if (r.error) throw new GameError(r.error);
        out = this.reply(140106, uniId, { holdMoney: s.hold, supportLeft: 0.5, guessRoundAndRoleID: `${s.bet.round}+${s.bet.roleId}` });
        break;
      }
      case 140207: out = this.reply(140107, uniId, { guessRecordList: s.guesses.map(guessData) }); break;
      case 140208: {
        const champ = !!req.isChampionship;
        const area = champ ? 5 : Math.max(1, Math.min(4, Number(req.area) || 1));
        const players = champ ? (s.finalists || []) : ((s.groups || [])[area - 1] || []);
        const combats = (s.bracket || []).filter((m) => m.area === area).sort((x, y) => x.idx - y.idx)
          .map((m) => ({ id: m.key, area, gameProcess: champ ? 3 : 2, round: m.round, aRoleID: m.a, bRoleID: m.b }));
        out = this.reply(140108, uniId, { players: players.map(info), combatInfo: combats, canDisplayMaxRanking: championship.displayMax(s) });
        break;
      }
      case 140209: {
        if (!replays.get(req.pkID)) throw new GameError('replay lost');
        out = this.reply(140109, uniId, { cdnPath: req.pkID });
        break;
      }
      case 140210: {
        const id = Number(req.roleId);
        const r = championship.adore(role, id);
        if (r.error) throw new GameError(r.error);
        this.addItems(role, r.reward);
        out = [...this.bagUpdate(role, r.reward, true), ...this.reply(140110, uniId, { roleId: id })];
        break;
      }
      case 140211: {
        if (!station) throw new GameError('invalid formation heroes');
        const owned = new Set(role.pets.map((p) => p.instanceId));
        const ids = station.gridList.filter(Boolean);
        if (!ids.length || ids.some((id) => !owned.has(id)) || new Set(ids).size !== ids.length) throw new GameError('invalid formation heroes');
        s.station = station;
        out = this.reply(140111, uniId, { petStation: myStation() });
        break;
      }
      default: out = [];
    }
    if (msgId !== 140203 && msgId !== 140205) console.log(`[CHAMPIONSHIP] Client ${client.id} msg ${msgId} state ${ph.gameState} round ${ph.round} stage ${ph.stage}`);
    store.save();
    return [...out, ...this.mailPush(role, mails)];
  }

  // Starter dock: ship configuration is extracted; later ship unlock tasks
  // and combat ship skills are not implemented yet.
  onDock(client, uniId, action) {
    const role=this.role(client);
    if(role.level < dockRules.ships[1001].unlock) throw new GameError('dock locked');
    const dock=role.dock || (role.dock={useWarshipId:1001,ships:[{
      warshipId:1001,level:1,quality:1,artillery:0,flag:0,unlockLevel:4,taskList:[]
    }]});
    this.syncShipTasks(role);
    if(action==='data') {
      store.save();
      return this.reply(111101,uniId,{useWarshipId:dock.useWarshipId,warshipList:dock.ships});
    }
    const ids={level:111202,rank:111203,cannon:111205,flag:111206,select:111208,reward:111207};
    if(action==='reward') {
      const req=schema.parseMessage(schema.byId.get(111207),this.lastReader);
      const ship=dock.ships.find(s=>s.warshipId===req.warshipId);
      if(!ship||!ship.taskList.includes(req.taskId))throw new GameError('ship task unavailable');
      const r=tasks.claim(role,req.taskId);
      if(r.error)throw new GameError(r.error);
      const got=this.grant(role,r.reward);
      this.syncShipTasks(role);
      console.log(`[DOCK] Client ${client.id} ship ${ship.warshipId} task ${req.taskId}, ships ${dock.ships.map(s=>s.warshipId)}`);
      store.save();
      return [...this.reply(111107,uniId,{warshipId:ship.warshipId,taskId:req.taskId,success:true}),
        ...this.rewardReply(role,r.reward,got),
        ...this.reply(111108,0,{warshipList:dock.ships})];
    }
    const req=schema.parseMessage(schema.byId.get(ids[action]),this.lastReader);
    const ship=dock.ships.find(s=>s.warshipId===req.warshipId);
    if(!ship) throw new GameError('ship not unlocked');
    if(action==='select') {
      dock.useWarshipId=req.isGoOut?ship.warshipId:0;
      store.save();
      return this.reply(111109,uniId,{warshipId:ship.warshipId,success:true});
    }
    const charge=(row)=>{
      if(!row?.cost) return false;
      const costs=fight.parseItems(row.cost);
      if(!costs.length||costs.some(x=>!Number.isSafeInteger(x.num)||x.num<=0||this.count(role,x.id)<x.num))return false;
      this.addItems(role,costs.map(x=>({id:x.id,num:-x.num})));
      return true;
    };
    let changed=false;
    const rank=dockRules.ranks[ship.quality];
    if(action==='level') {
      const cap=rank?.cap||1993;
      for(let i=0;i<(req.isOneKey?100:1)&&ship.level<cap;i++){
        if(!dockRules.levels[ship.level+1]||!charge(dockRules.levels[ship.level]))break;
        ship.level++; changed=true;
      }
    } else if(action==='rank') {
      if(rank?.cap && ship.level>=rank.cap && dockRules.ranks[ship.quality+1]&&charge(rank)){ship.quality++;changed=true;}
    } else if(action==='cannon') {
      if(dockRules.cannons[ship.artillery+1]&&charge(dockRules.cannons[ship.artillery])){ship.artillery++;changed=true;}
    } else if(action==='flag') {
      if(ship.flag<(rank?.flagCap||0)&&dockRules.flags[ship.flag+1]&&charge(dockRules.flags[ship.flag])){ship.flag++;changed=true;}
    }
    if(!changed)throw new GameError('ship upgrade unavailable or insufficient materials');
    store.save();
    return [...this.reply(111108,uniId,{warshipList:dock.ships}),...this.bagUpdate(role)];
  }

  // Each ship lists its unclaimed missions (t_shipBean t_task); claiming
  // all of them unlocks the ship whose t_next is this one.
  syncShipTasks(role) {
    const dock=role.dock, done=tasks.state(role).done;
    for(let grew=true;grew;){
      grew=false;
      for(const ship of dock.ships){
        ship.taskList=(dockRules.ships[ship.warshipId]?.tasks||[]).filter(id=>!done.includes(id));
        if(ship.taskList.length)continue;
        const next=Object.entries(dockRules.ships).find(([,x])=>x.previous===ship.warshipId);
        if(next&&role.level>=next[1].unlock&&!dock.ships.some(s=>s.warshipId===Number(next[0]))){
          dock.ships.push({warshipId:Number(next[0]),level:1,quality:1,artillery:0,flag:0,unlockLevel:next[1].unlock,taskList:[]});
          grew=true;
        }
      }
    }
  }

  onItemUse(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_ITEM_USE), this.lastReader);
    if (!Number.isSafeInteger(req.itemId) || !Number.isSafeInteger(req.num) || req.num < 1 || req.num > 1000) throw new GameError('invalid item use');
    if (this.count(role, req.itemId) < req.num) throw new GameError('not enough items');
    // Confirmed client description: eight hours of base berry income, no VIP bonus.
    // Configure the exact item ID only after identifying it in the request log.
    const berry8hId = Number(process.env.BERRY_8H_ITEM_ID || 0);
    if (berry8hId > 0 && Number.isSafeInteger(berry8hId) && req.itemId === berry8hId) {
      const reward = idleRewards(role, 480 * req.num).find(it => it.id === -1);
      const balance = this.count(role, -1);
      if (!reward || !Number.isSafeInteger(reward.num) || reward.num <= 0 ||
          !Number.isSafeInteger(balance + reward.num)) throw new GameError('invalid berry reward');
      this.addItems(role, [{id:req.itemId,num:-req.num}, reward]);
      store.save();
      console.log(`[ITEM_USE] berry booster item=${req.itemId} quantity=${req.num} reward=${reward.num}`);
      return [...this.reply(101104,uniId,{result:0,items:[reward]}), ...this.bagUpdate(role,null,true)];
    }
    console.log(`[ITEM_USE] unsupported recipe item=${req.itemId} quantity=${req.num}`);
    throw new GameError('item reward recipe unavailable');
  }

  onItemCompose(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_ITEM_COMPOSE), this.lastReader);
    const id = req.itemId;
    // Fragments de Relique 1-3 ★ (521001-521003): 30 make a random relic of that star.
    if (id >= 521001 && id <= 521003) {
      const num = req.num;
      if (!Number.isSafeInteger(num) || num < 1 || num > 100) throw new GameError('invalid compose quantity');
      if (this.count(role, id) < num * 30) throw new GameError('not enough fragments');
      const star = id - 521000;
      const pool = Object.entries(relics.R.relic).filter(([, r]) => r.t_star === star).map(([rid]) => Number(rid));
      this.addItems(role, [{ id, num: -num * 30 }]);
      this.addItems(role, Array.from({ length: num }, () => ({ id: pool[Math.floor(Math.random() * pool.length)], num: 1 })));
      store.save();
      return this.bagUpdate(role, null, true);
    }
    const card = id + 400000;
    const petId = eco.T.petByCard[String(card)];
    const cfg = eco.T.pet[String(petId)];
    const quantities = new Set();
    if (Number.isSafeInteger(id) && id >= 301100 && id < 302000 && cfg) {
      for (const [key, row] of Object.entries(eco.T.cardStar)) {
        if (!/^500[1-4][45]$/.test(key)) continue;
        for (const part of String(row).split(';')) {
          const [item, qty, weight] = part.split('+').map(Number);
          if (item === id && weight > 0 && (qty === 30 || qty === 50)) quantities.add(qty);
        }
      }
      if (id === 301109) quantities.add(30);
    }
    if (quantities.size !== 1) throw new GameError('fragment recipe unavailable');
    const num = req.num;
    if (!Number.isSafeInteger(num) || num < 1 || num > 100) throw new GameError('invalid compose quantity');
    const cost = num * [...quantities][0];
    if (this.count(role, id) < cost) throw new GameError('not enough fragments');
    const got = this.grant(role, [{ id: card, num }]);
    this.addItems(role, [{ id, num: -cost }]);
    store.save();
    return [
      ...this.reply(MSG.RES_NEW_PETS, 0, { petList: got.pets }),
      ...this.bagUpdate(role, null, true, got.pets.map(p => p.instanceId)),
    ];
  }

  // Summon (Taverne). Costs are paid when the role has them, otherwise the
  // summon is free (private server).
  onLottery(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_LOTTERY), this.lastReader);
    const drawId = eco.findDraw(req.type);
    if (!drawId) throw new GameError(`unknown draw type ${req.type}`);
    const d = eco.T.draw[String(drawId)];
    const num = req.num >= 10 ? 10 : 1;
    // Price "ticket+n;-2+diamonds" lists alternatives: the first one the role
    // can afford is paid. One free single draw per day where t_free = 1.
    const free = num === 1 && this.freeDrawsLeft(role, drawId) > 0;
    let paid = [];
    if (!free) {
      const options = eco.parseItems(num === 10 ? d.t_ten_price : d.t_one_price);
      const pick = options.find((c) => this.count(role, c.id) >= c.num);
      if (!pick) throw new GameError('not enough currency');
      paid = [pick];
    }
    // Resolve every card before charging or changing the role. Some special
    // draw pools are absent from the extracted client tables.
    const cards = [];
    for (let i = 0; i < num; i++) {
      const c = eco.drawCard(drawId);
      const petId = c && eco.T.petByCard[String(c)];
      if (!petId || !eco.T.pet[String(petId)]) {
        throw new GameError(`draw ${drawId} has incomplete card data`);
      }
      cards.push(c);
    }
    this.addItems(role, paid.map((c) => ({ id: c.id, num: -c.num })));
    if (free) this.useFreeDraw(role, drawId);
    const extra = eco.parseItems(d.t_card_extra).map((it) => ({ id: it.id, num: it.num * num }));
    role.lotteryValue = (role.lotteryValue || 0) + num;
    // Missions: any recruitment, plus the kind of draw (t_drawitemBean id).
    tasks.add(role, tasks.COND.RECRUIT, num);
    const kind = { 101: tasks.COND.NORMAL_RECRUIT, 102: tasks.COND.FRIEND_RECRUIT, 103: tasks.COND.ADVANCED_RECRUIT, 104: tasks.COND.FACTION_RECRUIT }[drawId];
    if (kind) tasks.add(role, kind, num);
    const got = this.grant(role, cards.map((id) => ({ id, num: 1 })).concat(extra));
    store.save();
    console.log(`[LOTTERY] Client ${client.id} draw ${drawId} x${num} cards=${cards.join(',')} paid=${JSON.stringify(paid)}`);
    return [
      ...(got.pets.length ? this.reply(MSG.RES_NEW_PETS, 0, { petList: got.pets }) : []),
      ...this.bagUpdate(role, null, false, got.pets.map((p) => p.instanceId)),
      // Card item ids: the summon window reads the card (t_itemBean), then the
      // hero from its t_script_id.
      ...(free ? this.freeDrawUpdates(role, drawId) : []),
      ...this.reply(MSG.RES_LOTTERY, uniId, { value: role.lotteryValue, getItem: cards }),
    ];
  }

  // Camp recruitment uses the original direct fragment rows and an in-game
  // ticket only. No real-money payments or substitute diamond costs.
  onCampLottery(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_CAMP_LOTTERY), this.lastReader);
    const id = eco.campDrawId(req.campType);
    if (!id) throw new GameError('unknown faction');
    const d = eco.T.draw[id];
    const cost = eco.parseItems(d.t_one_price);
    if (!cost.length || !cost.every(c => c.id > 0 && c.num > 0 && this.count(role,c.id) >= c.num)) throw new GameError('not enough faction tickets');
    const reward = eco.campReward(id);
    if (!reward) throw new GameError('missing faction data');
    const items = [reward,...eco.parseItems(d.t_card_extra)];
    this.addItems(role,cost.map(c=>({id:c.id,num:-c.num})));
    const got = this.grant(role,items);
    role.campDrawCounts = role.campDrawCounts || {};
    const count = role.campDrawCounts[id] = (role.campDrawCounts[id] || 0) + 1;
    tasks.add(role,tasks.COND.RECRUIT);
    tasks.add(role,tasks.COND.FACTION_RECRUIT);
    store.save();
    return [
      ...this.rewardReply(role,items,got),
      ...this.reply(MSG.RES_CAMP_LOTTERY,uniId,{type:req.campType,Count:count,itemInfo:items}),
    ];
  }

  // Free draws: t_drawitemBean.t_free per day. The client keeps, per
  // t_card_type, the number of free draws already used today and offers a
  // free draw while it is below t_free (LotteryServices.CheckFreeRefersh).
  freeDrawsUsed(role, drawId) {
    const day = tasks.state(role).day || '';
    return (role.freeDraws && role.freeDraws.day === day && role.freeDraws.used[drawId]) || 0;
  }

  freeDrawsLeft(role, drawId) {
    const d = eco.T.draw[String(drawId)];
    if (!d || !d.t_free) return 0;
    return Math.max(0, d.t_free - this.freeDrawsUsed(role, drawId));
  }

  useFreeDraw(role, drawId) {
    tasks.rollDay(role);
    const day = tasks.state(role).day;
    if (!role.freeDraws || role.freeDraws.day !== day) role.freeDraws = { day, used: {} };
    role.freeDraws.used[drawId] = (role.freeDraws.used[drawId] || 0) + 1;
  }

  freeList(role) {
    tasks.rollDay(role);
    const out = [];
    for (const [id, d] of Object.entries(eco.T.draw)) {
      if (d.t_free) out.push(d.t_card_type, this.freeDrawsUsed(role, Number(id)));
    }
    return out;
  }

  freeDrawUpdates(role, drawId) {
    const d = eco.T.draw[String(drawId)];
    return this.reply(MSG.RES_UPDATE_FREE_DRAW, 0, { drawType: d.t_card_type, count: this.freeDrawsUsed(role, drawId) });
  }

  // Missions: full lists on request, then ResUpdateTask diffs after every
  // request (see handle). A new day empties activity points (item -14).
  onTaskData(client, uniId) {
    const role = this.role(client);
    const reset = tasks.rollDay(role);
    store.save();
    client.taskSnap = tasks.snapshot(role);
    const s = tasks.state(role);
    return [
      ...(reset ? this.bagUpdate(role, [{ id: -14 }, { id: -29 }]) : []),
      // One message: the client clears its task list on every ResTaskData.
      ...this.reply(MSG.RES_TASK_DATA, uniId, {
        taskType: tasks.DAILY,
        taskInfoList: [...tasks.visible(role, tasks.DAILY), ...tasks.visible(role, tasks.WEEKLY), ...tasks.visible(role, tasks.ACHIEVEMENT), ...tasks.visible(role, tasks.SHIP)],
        activeBounsList: s.active,
      }),
    ];
  }

  taskUpdates(client) {
    const role = this.role(client);
    const before = client.taskSnap;
    const after = tasks.snapshot(role);
    client.taskSnap = after;
    const changed = tasks.diff(before, after);
    return changed.length ? this.reply(MSG.RES_UPDATE_TASK, 0, { taskInfoList: changed }) : [];
  }

  onTaskBouns(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_TASK_BOUNS), this.lastReader);
    const role = this.role(client);
    const r = tasks.claim(role, req.taskId);
    if (r.error) throw new GameError(r.error);
    const got = this.grant(role, r.reward);
    store.save();
    console.log(`[TASK] Client ${client.id} task ${req.taskId} -> ${JSON.stringify(r.reward)}`);
    return this.rewardReply(role, r.reward, got);
  }

  onActiveBouns(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_ACTIVE_BOUNS), this.lastReader);
    const role = this.role(client);
    const r = tasks.claimBox(role, Number(req.itemID));
    if (r.error) throw new GameError(r.error);
    const got = this.grant(role, r.reward);
    store.save();
    console.log(`[TASK] Client ${client.id} chest ${r.box.id} -> ${r.box.reward}`);
    return [
      ...this.rewardReply(role, r.reward, got),
      ...this.reply(MSG.RES_ACTIVE_BOUNS, uniId, { activeBounsList: tasks.state(role).active }),
    ];
  }

  // Traversée (Voyage).
  voyageData(client, uniId) {
    const role = this.role(client);
    const v = voyage.state(role);
    store.save();
    return this.reply(MSG.RES_VOYAGE, uniId, {
      todayRefreshNum: v.refreshUsed, taskList: v.tasks.map((t) => voyage.info(t, toTicks)), normalActive: false, costlyActive: false,
    });
  }

  onVoyage(client, uniId, action) {
    const role = this.role(client);
    const ids = { take: MSG.REQ_VOYAGE_TAKE, quick: MSG.REQ_VOYAGE_QUICK, reward: MSG.REQ_VOYAGE_REWARD, refresh: MSG.REQ_VOYAGE_REFRESH };
    const req = schema.parseMessage(schema.byId.get(ids[action]), this.lastReader);
    if (action === 'take' || action === 'quick') {
      const r = action === 'take' ? voyage.start(role, Number(req.id), req.petList || []) : voyage.quickFinish(role, Number(req.id));
      if (r.error) throw new GameError(r.error);
      if (action === 'take' && r.cost) {
        this.addItems(role, [{id:r.cost.id,num:-r.cost.num}]);
        console.log(`[VOYAGE] start points item=${r.cost.id} cost=${r.cost.num} remaining=${this.count(role,r.cost.id)}`);
      }
      store.save();
      console.log(`[VOYAGE] Client ${client.id} ${action} quest ${r.task.beanId}`);
      return [...this.reply(MSG.RES_VOYAGE_UPDATE, uniId, { task: voyage.info(r.task, toTicks) }), ...this.bagUpdate(role)];
    }
    if (action === 'reward') {
      const r = voyage.collect(role, (req.idList || []).map(Number));
      if (r.error) throw new GameError(r.error);
      tasks.add(role, 10, r.count); // missions "Traversée"
      const got = this.grant(role, r.reward);
      store.save();
      console.log(`[VOYAGE] Client ${client.id} collected ${r.count} -> ${JSON.stringify(r.reward)}`);
      return [
        ...this.rewardReply(role, r.reward, got),
        ...this.reply(MSG.RES_VOYAGE_DELETE, 0, { taskList: r.removed }),
        ...this.voyageData(client, uniId),
      ];
    }
    // refresh: free ones first, then diamonds
    const v = voyage.state(role);
    const paid = v.refreshUsed >= 3;
    if (paid && !voyage.REFRESH_COST.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough diamonds');
    const r = voyage.refresh(role);
    this.addItems(role, r.cost.map((c) => ({ id: c.id, num: -c.num })));
    tasks.add(role, 75); // missions "rafraîchir une Quête de Traversée"
    store.save();
    return [...(r.cost.length ? this.bagUpdate(role, r.cost) : []), ...this.voyageData(client, uniId)];
  }

  // "S'inscrire": 30-day login cycle (t_newsignBean).
  onSignIn(client, uniId, again) {
    const req = schema.parseMessage(schema.byId.get(again ? MSG.REQ_SIGN_AGAIN : MSG.REQ_SIGN_IN), this.lastReader);
    const role = this.role(client);
    const r = signin.signMonth(role, Number(req.index), again);
    if (r.error) throw new GameError(r.error);
    if (!r.cost.every((c) => this.count(role, c.id) >= c.num)) { role.signIn.claimed.pop(); throw new GameError('not enough diamonds'); }
    this.addItems(role, r.cost.map((c) => ({ id: c.id, num: -c.num })));
    const got = this.grant(role, r.reward);
    store.save();
    console.log(`[SIGN] Client ${client.id} day ${req.index}${again ? ' (again)' : ''} -> ${JSON.stringify(r.reward)}`);
    return [
      ...(r.cost.length ? this.bagUpdate(role, r.cost) : []),
      ...this.rewardReply(role, r.reward, got),
      ...this.reply(again ? MSG.RES_SIGN_AGAIN : MSG.RES_SIGN_IN, uniId, { roleSignInInfo: r.info }),
      ...this.reply(MSG.RES_SIGN_DATA, 0, { roleSignInInfo: signin.monthInfo(role) }),
    ];
  }

  onEightSign(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_EIGHT_SIGN), this.lastReader);
    const role = this.role(client);
    const r = signin.signEight(role, Number(req.date));
    if (r.error) throw new GameError(r.error);
    const got = this.grant(role, r.reward);
    store.save();
    console.log(`[SIGN8] Client ${client.id} day ${req.date} -> ${JSON.stringify(r.reward)}`);
    return [
      ...this.rewardReply(role, r.reward, got),
      ...this.reply(MSG.RES_EIGHT_SIGN, uniId, { days: signin.eightInfo(role).days }),
    ];
  }

  // Bag update (with new heroes) for a granted reward list.
  rewardReply(role, reward, got) {
    return [
      ...(got.pets.length ? this.reply(MSG.RES_NEW_PETS, 0, { petList: got.pets }) : []),
      ...this.bagUpdate(role, null, true, got.pets.map((p) => p.instanceId)),
    ];
  }

  // Chat: echoes the message; lines starting with "/" are admin commands
  // (private server: the only player is the owner).
  onChat(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_SEND_CHAT), this.lastReader);
    const role = this.role(client);
    const text = String(req.msg || '').trim();
    const chat = (msg, from) => this.reply(MSG.RES_CHAT_MSG, 0, {
      chatMsg: {
        // Trial: use the plain-text discriminator and the client's clock format.
        channelType: req.channelType ?? 1, textType: 1, sendTime: toTicks(), msg, languageId: 0, paramList: [],
        chatRoleInfo: from || { znoeID: 0, roleID: 0, name: 'Serveur', icon: 20401, frame: 101, lv: 999, vip: 0, gender: 0 },
      },
    });
    const me = { znoeID: 0, roleID: role.roleId, name: role.roleName, icon: role.headIcon, frame: role.headFrame || 101, lv: role.level, vip: role.vipLevel || 0, gender: 0 };
    const out = [...chat(text, me)];
    if (!text.startsWith('/')) return out;
    const [cmd, ...args] = text.slice(1).split(/\s+/);
    // Private test server only: retain the existing owner's commands, not
    // unrestricted grants for newly registered roles.
    const testOwner = Number(process.env.TEST_RESOURCE_ROLE_ID || '10000001');
    if (!role.isGM && role.roleId !== testOwner) return [...out, ...chat('Commandes de test reservees a l administrateur.')];
    console.log(`[ADMIN] Client ${client.id} ${text}`);
    const giveHeroes = (ids, star = null) => {
      const pets = ids.map((id) => this.newPet(role, id));
      if (star !== null) for (const pet of pets) pet.star = star;
      store.save();
      return [
        ...this.reply(MSG.RES_NEW_PETS, 0, { petList: pets }),
        ...this.bagUpdate(role, null, false, pets.map((p) => p.instanceId)),
      ];
    };
    const giveItem = (id, n) => {
      this.addItems(role, [{ id, num: n }]);
      store.save();
      return this.bagUpdate(role, [{ id }]);
    };
    const num = (v, def) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? Math.min(n, 1e9) : def; };
    switch ((cmd || '').toLowerCase()) {
      case 'ur': {
        const owned = new Set(role.pets.map((p) => p.petId));
        const ids = UR_HEROES.filter((id) => !owned.has(id));
        if (!ids.length) return [...out, ...chat('Tu as deja tous les UR.')];
        return [...out, ...giveHeroes(ids), ...chat(`UR ajoutes : ${ids.map((id) => HERO_NAMES[id] || id).join(', ')}.`)];
      }
      case 'heros': case 'hero': {
        const id = canonicalHeroId(Number(args[0]));
        const cfg = eco.T.pet[String(id)];
        const count = args[1] === undefined ? 1 : Number(args[1]);
        const star = args[2] === undefined ? (cfg?.t_ini_star || 3) : Number(args[2]);
        if (!Number.isSafeInteger(id) || !cfg) return [...out, ...chat('Heros inconnu. Exemple : /heros 204 5 8')];
        if (!Number.isSafeInteger(count) || count < 1 || count > 50 || role.pets.length + count > 5000) return [...out, ...chat('Quantite invalide (1 a 50), ou inventaire plein.')];
        if (!Number.isSafeInteger(star) || star < cfg.t_ini_star || star > cfg.t_lim_star) {
          const ok = Object.entries(eco.T.pet).filter(([pid, p]) => star >= p.t_ini_star && star <= p.t_lim_star && Number(pid) < 1000 && HERO_NAMES[pid]).slice(0, 8).map(([pid]) => `${pid} ${HERO_NAMES[pid]}`);
          return [...out, ...chat(`${HERO_NAMES[id] || id} : etoiles ${cfg.t_ini_star} a ${cfg.t_lim_star} seulement.${ok.length ? ` Heros possibles en ${star} etoiles : ${ok.join(', ')}.` : ''}`)];
        }
        return [...out, ...giveHeroes(Array(count).fill(id),star), ...chat(`${count} x ${HERO_NAMES[id] || id}, ${star} etoiles, ajoute(s).`)];
      }
      case 'rune': {
        const n=args[0]===undefined?1:Number(args[0]);
        if(!Number.isSafeInteger(n)||n<1||n>50||role.runes.length+n>1000)return [...out,...chat('Quantite invalide ou inventaire de runes plein.')];
        const runes=runeState.createBasic(role,n);
        store.save();
        return [...out,...this.reply(MSG.RES_BAG_UPDATE,0,{runes}),...chat('Runes de base ajoutees.')];
      }
      case 'livres': case 'cailloux': case 'gemmeslivre': return [...out, ...giveItem(-11, num(args[0], 10000)), ...chat('Monnaie de la boutique de competences ajoutee.')];
      case 'diamants': case 'diamant': return [...out, ...giveItem(-2, num(args[0], 10000)), ...chat('Diamants ajoutes.')];
      case 'gemmes': case 'pierres': case 'avancement': return [...out, ...giveItem(101009, num(args[0], 1000)), ...chat('Pierres d avancement ajoutees.')];
      case 'exp': case 'xp': return [...out, ...giveItem(-6, num(args[0], 1000000)), ...chat('EXP de heros ajoutee.')];
      case 'berrys': case 'berry': case 'or': return [...out, ...giveItem(-1, num(args[0], 1000000)), ...chat('Berrys ajoutes.')];
      case 'plans': case 'plan': return [...out, ...giveItem(101012, num(args[0], 100)), ...chat("Plans d'Avancement ajoutes.")];
      case 'bateau': case 'bateaux': case 'navire': {
        const n = num(args[0], 1);
        this.addItems(role, [{ id: 101012, num: 100 * n }, { id: 101011, num: 500 * n }, { id: 101013, num: 20000 * n }, { id: 101015, num: 50 * n }, { id: 101046, num: 5000 * n }, { id: -1, num: 5000000 * n }]);
        store.save();
        return [...out, ...this.bagUpdate(role, null, true), ...chat(`Pack navire x${n} : ${100 * n} Plans d'Avancement, ${500 * n} Bois, ${20000 * n} Outils de Forgeage, ${50 * n} Badges, ${5000 * n} Tickets de flotte, ${5 * n}M Berrys.`)];
      }
      case 'puissance': case 'power': case 'stats': {
        // Server stats of each hero of the main team, to compare with the hero screen.
        const team = fight.petTeam(role);
        const pct = (e, id) => `${Math.round((e.p[id] || 0) / 100)}%`;
        const lines = team.map((e) => `${HERO_NAMES[e.templateId] || e.templateId} niv ${e.level} : puissance ${Math.round(fight.powerOf(e))}, ATQ ${e.atk}, PV ${e.maxHp}, DEF ${e.def}, VIT ${e.speed}, Taux CRIT ${pct(e, 20)}, DEG CRIT ${pct(e, 5)}, Bonus DEG ${pct(e, 28)}, Vol de vie ${pct(e, 6)}`);
        for (const l of lines) console.log('[STATS] ' + l);
        return [...out, ...chat(`Puissance serveur : ${this.teamPower(role)}`), ...lines.flatMap((l) => chat(l))];
      }
      case 'degats': case 'dmg': case 'degat': {
        // Damage multiplier of the player's heroes (1 = original formula).
        if (args[0] === undefined) return [...out, ...chat(`Multiplicateur de degats de tes heros : x${role.dmgMul || 1}. Exemple : /degats 10 (1 = jeu original, max 1000).`)];
        const m = Number(args[0]);
        if (!(m >= 1 && m <= 1000)) return [...out, ...chat('Exemple : /degats 10 (entre 1 et 1000, 1 = jeu original).')];
        role.dmgMul = m === 1 ? undefined : m;
        store.save();
        return [...out, ...chat(`Degats de tes heros : x${m}. Valable pour tous les combats (campagne, arene, donjons...).`)];
      }
      case 'pv': case 'vie': case 'tank': {
        // Extra HP multiplier of every hero in the player's fights (both sides).
        if (args[0] === undefined) return [...out, ...chat(`PV des heros en combat : x${role.hpMul || 1}. Exemple : /pv 3 (1 = normal, max 100).`)];
        const m = Number(args[0]);
        if (!(m >= 1 && m <= 100)) return [...out, ...chat('Exemple : /pv 3 (entre 1 et 100, 1 = normal).')];
        role.hpMul = m === 1 ? undefined : m;
        store.save();
        return [...out, ...chat(`PV de tous les heros en combat (les tiens et ceux d'en face) : x${m}, en plus de /degats.`)];
      }
      case 'vip': {
        // VIP level 0-15 (t_vipBean), pushed with ResVipChange.
        const lv = args[0] === undefined ? 15 : Number(args[0]);
        if (!Number.isInteger(lv) || lv < 0 || lv > 15) return [...out, ...chat('Exemple : /vip 15 (niveau 0 a 15).')];
        role.vipLevel = lv;
        store.save();
        return [...out, ...this.reply(105108, 0, { vipLevel: lv }), ...chat(`Niveau VIP : ${lv}. Si un menu reste bloque, deconnecte-toi puis reconnecte-toi.`)];
      }
      case 'guilde': case 'competencesguilde': {
        // Guild skills of the 3 hero types (t_guild_skillBean): PV/ATQ %, Taux CRIT, DEG CRIT, Bonus DEG, VIT...
        const lv = args[0] === undefined ? 240 : Number(args[0]);
        if (!Number.isInteger(lv) || lv < 0 || lv > 240) return [...out, ...chat('Exemple : /guilde 240 (niveau 0 a 240 pour les 3 types de heros).')];
        const gs = guild.skills(role);
        for (const t of [1, 2, 3]) gs[t] = lv ? t * 10000 + lv : 0;
        store.save();
        return [...out, ...this.reply(122113, 0, { skillIdList: guild.skillList(role) }), ...this.petInfoReply(role, 0), ...this.powerUpdate(role),
          ...chat(`Competences de guilde niveau ${lv} pour les 3 types de heros (stats speciales : Taux CRIT, DEG CRIT, Bonus DEG...).`)];
      }
      case 'combat': case 'dernier': {
        const f = fight.lastFight(role);
        if (!f) return [...out, ...chat('Aucun combat depuis la derniere connexion du serveur.')];
        const lines = f.rows.filter((r) => r.camp === 1).map((r) => `${HERO_NAMES[r.id] || r.id} : ${r.actions} actions (${Object.entries(r.skills).map(([k, n]) => `${k === '1234' ? 'normale' : k} x${n}`).join(', ')}), combos ${r.combo}, contres ${r.counter}, crits ${r.crit}/${r.hits}, esquives subies ${r.miss}, tours perdus ${r.lost}${r.haki.length ? `, haki ${r.haki.join('+')}` : ''}`);
        return [...out, ...chat(`Dernier combat : ${f.win ? 'victoire' : 'defaite'} en ${f.turn} tours.`), ...lines.flatMap((l) => chat(l))];
      }
      case 'ame': case 'faction': case 'ames': {
        // Faction soul of the 4 factions: base level 1-100, stage 0-9 (needs level 10 x stage).
        const lv = args[0] === undefined ? campSkill.R.maxLevel : Number(args[0]);
        const st = args[1] === undefined ? Math.min(campSkill.R.maxStage, Math.floor(lv / 10)) : Number(args[1]);
        if (!Number.isInteger(lv) || lv < 0 || lv > campSkill.R.maxLevel || !Number.isInteger(st) || st < 0 || st > campSkill.R.maxStage || st * 10 > lv)
          return [...out, ...chat(`Exemple : /ame 100 9 (niveau 0-${campSkill.R.maxLevel}, palier 0-${campSkill.R.maxStage}, palier max = niveau / 10).`)];
        for (const c of campSkill.CAMPS) Object.assign(campSkill.state(role)[c], { baseLv: lv, stageLv: st });
        store.save();
        return [...out, ...this.reply(151101, 0, { campList: campSkill.list(role) }), ...this.petInfoReply(role, 0), ...this.powerUpdate(role),
          ...chat(`Ame de faction : niveau ${lv}, palier ${st} pour les 4 factions.`)];
      }
      case 'haki': {
        // Haki books 601001-601039, 601046: level 1 = 1 book, level 2 = +3 books
        // and 10000 cailloux, level 3 = +5 books and 30000 (max level 3).
        const n = num(args[0], 1);
        let lv = args[1] === undefined ? 3 : Number(args[1]);
        if (!Number.isInteger(lv) || lv < 1) return [...out, ...chat('Exemple : /haki 2 3 (2 heros, niveau 3).')];
        const capped = lv > 3; lv = Math.min(lv, 3);
        const books = [1, 4, 9][lv - 1] * n;
        const stones = [0, 10000, 40000][lv - 1] * n;
        const ids = [...Array(39)].map((_, i) => 601001 + i).concat(601046);
        this.addItems(role, [...ids.map((id) => ({ id, num: books })), ...(stones ? [{ id: -11, num: stones }] : [])]);
        store.save();
        return [...out, ...this.bagUpdate(role, null, true), ...chat(`${books} livre(s) de chaque Haki (${ids.length} sortes)${stones ? ` et ${stones} cailloux` : ''} ajoutes : de quoi monter ${n} heros au niveau ${lv}.${capped ? ' Le Haki s arrete au niveau 3 dans le jeu.' : ''}`)];
      }
      case 'runes': {
        const n = args[0] === undefined ? 1 : Number(args[0]);
        const rang = args[1] === undefined ? 5 : Number(args[1]);
        if (!Number.isSafeInteger(n) || n < 1 || n > 200 || role.runes.length + n > 1000) return [...out, ...chat('Quantite invalide (1 a 200) ou inventaire de runes plein (1000).')];
        if (!Number.isInteger(rang) || rang < 1 || rang > 5) return [...out, ...chat('Rang 1 a 5 (le jeu n a pas de rang 6). Exemple : /runes 10 5')];
        const runes = runeState.createRune(role, n, 401000 + rang);
        store.save();
        return [...out, ...this.reply(MSG.RES_BAG_UPDATE, 0, { runes }), ...chat(`${n} rune(s) de rang ${rang} ajoutee(s).`)];
      }
      case 'equipement': case 'equip': case 'stuff': {
        // t_equipBean: 4 pieces per level 1-17 (base ids 201001 + 17*slot + lv-1); levels 12+ also exist per
        // faction (id*10+camp), the base piece is given.
        const n = num(args[0], 1);
        const lv = args[1] === undefined ? 17 : Number(args[1]);
        const pieces = Object.entries(fight.T.equip).filter(([id]) => Number(id) < 1000000 && (Number(id) - 201001) % 17 + 1 === lv).map(([id]) => Number(id));
        if (!pieces.length) return [...out, ...chat('Niveau 1 a 17. Exemple : /equipement 5 17')];
        if (n > 10000) return [...out, ...chat('Maximum 10000 par piece.')];
        this.addItems(role, pieces.map((id) => ({ id, num: n })));
        store.save();
        return [...out, ...this.bagUpdate(role, null, true), ...chat(`${n} x ${pieces.length} pieces d equipement niveau ${lv} ajoutees.`)];
      }
      default:
        return [...out, ...chat('Commandes : /ur (tous les UR), /heros <id> [quantite] [etoiles], /livres <n>, /rune <n>, /diamants <n>, /gemmes <n> (pierres), /exp <n>, /berrys <n>, /bateau [n] (plans, bois, outils, badges, tickets de flotte), /plans <n>, /haki <heros> [niveau 1-3], /runes <n> [rang 1-5], /equipement <n> [niveau 1-17], /ame [niveau 0-100] [palier 0-9], /vip [0-15], /guilde [niveau 0-240] (competences de guilde : stats speciales), /degats [x] (multiplicateur de degats de tes heros), /pv [x] (PV des heros en combat), /combat (detail du dernier combat), /puissance')];
    }
  }

  // Star up ("Promo."): the client picks the material heroes following
  // t_star_consumeBean; the server checks they exist, are distinct from the
  // target and not in the team, then consumes them and the item cost.
  onPetStarUp(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_PET_STAR_UP), this.lastReader);
    const role = this.role(client);
    console.log(`[STAR] Client ${client.id} request pet=${req.instanceId} materials=${(req.costIdList || []).join(',')} replace=${JSON.stringify(req.replacePetItem || [])}`);
    const pet = role.pets.find((p) => p.instanceId === Number(req.instanceId));
    if (!pet) throw new GameError('unknown pet');
    const cfg = fight.T.pet[String(pet.petId)] || {};
    if (pet.star >= 11 || (cfg.t_lim_star && pet.star >= cfg.t_lim_star)) throw new GameError('max star');
    if(!Array.isArray(req.costIdList)||req.costIdList.some(id=>!Number.isSafeInteger(id)||id<=0)||new Set(req.costIdList).size!==req.costIdList.length)throw new GameError('invalid promotion materials');
    const ids = req.costIdList;
    const team = new Set(role.stations.flatMap((st) => (st.gridList || []).map(Number)));
    const mats = ids.map((id) => role.pets.find((p) => p.instanceId === id));
    if (mats.some((m) => !m || m.instanceId === pet.instanceId)) throw new GameError('bad material');
    if (mats.some((m) => team.has(m.instanceId))) throw new GameError('material in team');
    const away = new Set((role.voyage?.tasks || []).filter(t => t.endMs).flatMap(t => t.petList || []));
    if (mats.some((m) => m.isLocked || away.has(m.instanceId))) throw new GameError('material locked or on voyage');
    if(cfg.t_ur) {
      const problem=promotion.validateUR(pet,mats);
      if(problem)throw new GameError(problem);
    } else if(!mats.length)throw new GameError('promotion materials missing');
    // t_star_consumeBean row = current star (cost of going to star + 1), as
    // the client's PanelPetStarUp reads it.
    const items = fight.parseItems(fight.T.starConsume[String(pet.star)]);
    if (!items.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough items');
    this.addItems(role, items.map((c) => ({ id: c.id, num: -c.num })));
    // Preserve equipment when material heroes are consumed.
    this.addItems(role, returnedGear(mats));
    // Return individually owned runes before consuming material heroes.
    const returnedRunes=(role.runes||[]).filter(r=>ids.includes(r.equipedPetId));
    for(const rune of returnedRunes)rune.equipedPetId=0;
    role.pets = role.pets.filter((p) => !ids.includes(p.instanceId));
    pet.star++;
    store.save();
    console.log(`[STAR] Client ${client.id} pet ${pet.petId} -> ${pet.star} stars, used ${ids.length} heroes`);
    return [
      ...(ids.length ? this.reply(MSG.RES_PET_DELETE, 0, { petList: ids }) : []),
      ...(returnedRunes.length?this.reply(MSG.RES_BAG_UPDATE,0,{runes:returnedRunes}):[]),
      ...this.bagUpdate(role, items),
      ...this.reply(MSG.RES_PET_UPDATE, uniId, { pet }),
    ];
  }

  // Advancement ("Avancement"): t_pro_growBean[quality].t_step_item, up to 6.
  // Permanent base portraits follow acquired hero templates (t_petBean.t_icon).
  // Keep the original frame and any already unlocked cosmetic frames.
  profileHeadIcons(role) {
    const ids = new Set([11201, role.headIcon || 11201]);
    for (const id of [...role.pets.map(p=>p.petId), ...(role.fieldGuide?.unlocked || [])]) {
      const petId = canonicalHeroId(Number(id));
      if (petId >= 101 && petId <= 213 && eco.T.pet[String(petId)]) ids.add(petId*100+1);
    }
    return [...ids].sort((a,b)=>a-b);
  }

  profileFrames(role) {
    return [...new Set([101,role.headFrame || 101,...(role.unlockedHeadFrames || [])])]
      .filter(id=>Number.isSafeInteger(id) && id>=101 && id<=117)
      .map(itemId=>({itemId,isActivate:true,endTime:0}));
  }

  profileModels(role) {
    const ids = new Set([11211,role.showModel || 11211]);
    for (const icon of this.profileHeadIcons(role)) {
      const petId = Math.floor(icon/100);
      const cfg = eco.T.pet[String(petId)];
      if (cfg?.t_prefab) ids.add(cfg.t_prefab);
      // The patched client has a distinct Shanks UR prefab, verified in
      // t_prefabBean; its server combat template still aliases normal Shanks.
      if (petId === 206) ids.add(20611);
    }
    for (const id of role.skins || []) if(Number.isSafeInteger(id) && id>0) ids.add(id);
    return [...ids];
  }

  profileCosmetics(role, uniId) {
    return this.reply(MSG.RES_ROLE_DETAIL_OTHER, uniId, {
      headIcons:this.profileHeadIcons(role),
      headFrames:this.profileFrames(role),
      petSkins:this.profileModels(role).map(itemId=>({itemId,isActivate:true,endTime:0})),
    });
  }

  onModifyProfileIcon(client, uniId) {
    const role=this.role(client);
    const req=schema.parseMessage(schema.byId.get(129203),this.lastReader);
    const id=req.itemId;
    // IDs have disjoint ranges for portraits and frames. Preserve the client
    // discriminator in the response; do not unlock an unowned cosmetic.
    if (!Number.isSafeInteger(id)) throw new GameError('invalid cosmetic ID');
    if(this.profileHeadIcons(role).includes(id)) {
      role.headIcon=id;
      const petId=Math.floor(id/100);
      const cfg=eco.T.pet[String(petId)];
      if(cfg?.t_prefab) role.showModel=petId===206?20611:cfg.t_prefab;
    } else if(this.profileFrames(role).some(f=>f.itemId===id)) role.headFrame=id;
    else if(this.profileModels(role).includes(id)) role.showModel=id;
    else throw new GameError('cosmetic not unlocked');
    store.save();
    return this.reply(129102,uniId,{itemId:id,types:req.types});
  }

  onPetQualityUp(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_PET_QUALITY_UP), this.lastReader);
    const role = this.role(client);
    const pet = role.pets.find((p) => p.instanceId === Number(req.instanceId));
    if (!pet) throw new GameError(`no pet ${req.instanceId}`);
    const row = fight.T.proGrow[String(pet.quality || 0)];
    if (!row || !row.cost) throw new GameError('max quality');
    const cost = fight.parseItems(row.cost);
    if (!cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough items');
    this.addItems(role, cost.map((c) => ({ id: c.id, num: -c.num })));
    pet.quality = (pet.quality || 0) + 1;
    store.save();
    console.log(`[QUALITY] Client ${client.id} pet ${pet.petId} -> ${pet.quality}`);
    return [...this.reply(MSG.RES_PET_UPDATE, uniId, { pet }), ...this.bagUpdate(role)];
  }

  onLockPet(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_LOCK_PET), this.lastReader);
    const role = this.role(client);
    const pet = role.pets.find(p => p.instanceId === req.instanceId);
    if (!pet || typeof req.locked !== 'boolean') throw new GameError('invalid hero lock request');
    pet.isLocked = req.locked;
    store.save();
    return this.reply(MSG.RES_PET_UPDATE, uniId, { pet });
  }

  // Equipment: pet.equipList[pos] (pos 0-3 = t_equipBean.t_type - 1) holds
  // an equipment item id; wearing takes it from the bag, the replaced or
  // removed piece goes back to the bag. equipId 0 removes.
  onPetEquip(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_PET_EQUIP), this.lastReader);
    const role = this.role(client);
    const infos = this.readEquipInfos(req);
    const done = [];
    for (const info of infos) {
      const pet = role.pets.find((p) => p.instanceId === Number(info.instanceId || req.instanceId));
      if (!pet) continue;
      const equipId = Number(info.equipId) || 0;
      const def = equipId && fight.T.equip[String(equipId)];
      const pos = def ? def.type - 1 : Number(info.pos);
      if (!Number.isInteger(pos) || pos < 0 || pos > 3) continue;
      if (equipId && (!def || this.count(role, equipId) < 1)) continue;
      const old = pet.equipList[pos] || 0;
      if (old === equipId) continue;
      if (old) this.addItems(role, [{ id: old, num: 1 }]);
      if (equipId) this.addItems(role, [{ id: equipId, num: -1 }]);
      pet.equipList[pos] = equipId;
      done.push({ pos, equipId, instanceId: pet.instanceId });
    }
    if (!done.length) throw new GameError('nothing to equip');
    store.save();
    console.log(`[EQUIP] Client ${client.id} ${JSON.stringify(done)}`);
    return [...this.bagUpdate(role), ...this.reply(MSG.RES_PET_EQUIP, uniId, { equipInfos: done })];
  }

  // List<EquipInfo> is not decoded by the generic parser: read it by hand.
  readEquipInfos(req) {
    if (Array.isArray(req.equipInfos)) return req.equipInfos;
    const r = this.lastReader;
    const out = [];
    try {
      const n = r.short();
      for (let i = 0; i < n; i++) {
        if (!r.byte()) continue;
        r.int(); // block length
        const count = r.fieldMask();
        const e = {};
        if (count > 0) e.pos = r.int();
        if (count > 1) e.equipId = r.int();
        if (count > 2) e.instanceId = Number(r.long());
        out.push(e);
      }
    } catch (e) { /* truncated */ }
    return out;
  }

  // Forge: t_equipBean[target].t_lvup_item pieces + t_lvup_gold make one
  // target piece; oneKey makes as many as possible.
  onEquipCompose(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_EQUIP_COMPOSE), this.lastReader);
    const role = this.role(client);
    let def = fight.T.equip[String(req.equipId)];
    let target = Number(req.equipId);
    // The client may send the source piece: find the piece made from it.
    if (!def || !def.item) {
      const up = Object.entries(fight.T.equip).find(([, e]) => String(e.item).split('+')[0] === String(req.equipId));
      if (!up) throw new GameError('cannot forge');
      target = Number(up[0]); def = up[1];
    }
    const cost = [...fight.parseItems(def.item), ...fight.parseItems(def.gold)];
    const can = Math.min(...cost.map((c) => Math.floor(this.count(role, c.id) / c.num)));
    const n = Math.min(can, req.oneKey ? 999 : Math.max(1, req.num || 1));
    if (n < 1) throw new GameError('not enough materials');
    this.addItems(role, cost.map((c) => ({ id: c.id, num: -c.num * n })));
    this.addItems(role, [{ id: target, num: n }]);
    tasks.add(role, 12, n); // missions "Forger un équipement"
    store.save();
    console.log(`[FORGE] Client ${client.id} ${n} x ${target}`);
    return this.bagUpdate(role, null, true);
  }

  // Equips a costume (modelId = t_fashionBean id, 0 or the x11 default to
  // remove it) on one hero, or on every copy of that hero when isAll.
  onChangeSkin(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_PET_CHANGE_SKIN), this.lastReader);
    const role = this.role(client);
    const pet = role.pets.find((p) => p.instanceId === Number(req.petInsId));
    if (!pet) throw new GameError('unknown pet');
    const modelId = Number(req.modelId) || 0;
    const cfg = fight.T.pet[String(pet.petId)];
    const isDefault = modelId === 0 || modelId === (cfg && cfg.t_prefab);
    if (!isDefault && !skinsOfPet(role, pet.petId).includes(modelId)) throw new GameError('skin not owned');
    const targets = req.isAll ? role.pets.filter((p) => p.petId === pet.petId) : [pet];
    for (const p of targets) p.skinId = isDefault ? 0 : modelId;
    store.save();
    console.log(`[SKIN] Client ${client.id} pet ${pet.petId} -> ${modelId}`);
    return this.reply(MSG.RES_PET_CHANGE_SKIN, uniId, { petList: targets });
  }

  // Gives items; hero cards (t_complete_card) become heroes.
  grant(role, items) {
    const pets = [];
    const itemIds = new Set();
    for (const it of items) {
      const petId = eco.T.petByCard[String(it.id)];
      if (petId) {
        for (let k = 0; k < it.num; k++) pets.push(this.newPet(role, petId));
      } else {
        this.addItems(role, [it]);
        itemIds.add(it.id);
      }
    }
    return { pets, itemIds };
  }

  newPet(role, petId) {
    petId = canonicalHeroId(petId);
    const cfg = eco.T.pet[String(petId)] || {};
    const instanceId = nextHeroInstance(role);
    const pet = { instanceId, petId, star: cfg.t_ini_star || 3, level: 1, equipList: [0, 0, 0, 0], skinId: 0, runeList:[0,0], talentList:[0,0], skinList: skinsOfPet(role, petId) };
    role.pets.push(pet);
    fieldGuide.sync(role);
    return pet;
  }

  // Shops restock every day at midnight (game time zone). freeCount is the
  // number of free refreshes already used today (the client offers a free
  // refresh while it is below t_free_num); refershCount counts all of them.
  shopState(role, shop) {
    const st = eco.ensureShop(role, shop);
    const day = dayKey();
    if (st.day !== day) {
      if (st.day) st.items = eco.rollItems(shop).map((id, i) => ({ insId: i + 1, id, costCount: 0 }));
      st.day = day;
      st.refresh = 0;
      st.freeUsed = 0;
    }
    return st;
  }

  shopTag(role, shop) {
    const st = this.shopState(role, shop);
    const reset = toTicks(nextMidnight());
    return {
      shopId: shop.id, refershCount: st.refresh, freeCount: st.freeUsed || 0,
      refreshTimeTick: reset, freeRecoverTimeTick: reset,
      shopItems: st.items.map((it) => ({ insId: it.insId, id: it.id, costCount: it.costCount, lastTick: 0 })),
      version: shop.t_version || 2,
    };
  }

  // Timer update: restocks if the day changed, never charges.
  onShopTimer(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_SHOP_TIMER), this.lastReader);
    const shop = eco.shopsFor(role).find((s) => s.id === req.shopId);
    if (!shop) throw new GameError(`shop ${req.shopId} closed`);
    const tag = this.shopTag(role, shop);
    store.save();
    return this.reply(MSG.RES_UPDATE_SHOP_TAG, uniId, { shopTag: tag });
  }

  onShopInfo(client, uniId) {
    const role = this.role(client);
    const tags = eco.shopsFor(role).map((shop) => this.shopTag(role, shop));
    store.save();
    console.log(`[SHOP] Client ${client.id} shops ${tags.map((t) => `${t.shopId}(${t.shopItems.length})`).join(' ')}`);
    return this.reply(MSG.RES_SHOP_INFO, uniId, { shopTagList: tags });
  }

  onBuyItem(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_BUY_ITEM), this.lastReader);
    const shop = eco.shopsFor(role).find((s) => s.id === req.shopId);
    if (!shop) throw new GameError(`shop ${req.shopId} closed`);
    const previousDay = role.shops?.[shop.id]?.day;
    const st = this.shopState(role, shop);
    // A row ID from yesterday may refer to a different item today. Refresh
    // the UI without charging, rather than selling an unintended item.
    if (previousDay !== st.day) {
      store.save();
      return this.reply(MSG.RES_UPDATE_SHOP_TAG, uniId, { shopTag: this.shopTag(role, shop) });
    }
    const it = st.items.find((x) => x.insId === req.insId);
    const def = it && eco.T.shopItem[String(it.id)];
    if (!def) throw new GameError(`no item ${req.insId} in shop ${req.shopId}`);
    const num = req.num == null ? 1 : req.num;
    if (!Number.isSafeInteger(num) || num < 1 || num > 1000) throw new GameError('invalid purchase quantity');
    if (def.limit && it.costCount + num > def.limit) throw new GameError('purchase limit');
    const cost = eco.parseItems(def.price).map((c) => ({ id: c.id, num: c.num * num }));
    if (!cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough currency');
    this.addItems(role, cost.map((c) => ({ id: c.id, num: -c.num })));
    it.costCount += num;
    tasks.add(role, tasks.COND.BLACK_MARKET_BUY, num);
    const gain = eco.parseItems(def.item).map((g) => ({ id: g.id, num: g.num * num }));
    const got = this.grant(role, gain);
    store.save();
    console.log(`[SHOP] Client ${client.id} bought ${JSON.stringify(gain)} for ${JSON.stringify(cost)}`);
    return [
      ...(got.pets.length ? this.reply(MSG.RES_NEW_PETS, 0, { petList: got.pets }) : []),
      ...this.bagUpdate(role, null, true, got.pets.map((p) => p.instanceId)),
      ...this.reply(MSG.RES_UPDATE_SHOP_ITEM, uniId, { shopId: shop.id, item: { insId: it.insId, id: it.id, costCount: it.costCount, lastTick: 0 } }),
    ];
  }

  onShopRefresh(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_SHOP_REFRESH), this.lastReader);
    const shop = eco.shopsFor(role).find((s) => s.id === req.shopId);
    if (!shop) throw new GameError(`shop ${req.shopId} closed`);
    const st = this.shopState(role, shop);
    if (shop.t_refresh_limit && st.refresh >= shop.t_refresh_limit) throw new GameError('refresh limit');
    const free = (st.freeUsed || 0) < (shop.t_free_num || 0);
    const cost = free ? [] : eco.parseItems(shop.t_refresh_consume);
    if (!cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough currency');
    this.addItems(role, cost.map((c) => ({ id: c.id, num: -c.num })));
    if (free) st.freeUsed = (st.freeUsed || 0) + 1;
    st.refresh++;
    tasks.add(role, tasks.COND.BLACK_MARKET_REFRESH);
    st.items = eco.rollItems(shop).map((id, i) => ({ insId: i + 1, id, costCount: 0 }));
    store.save();
    console.log(`[SHOP] Client ${client.id} refresh shop ${shop.id} ${free ? 'free' : JSON.stringify(cost)}`);
    return [...(cost.length ? this.bagUpdate(role, cost) : []), ...this.reply(MSG.RES_UPDATE_SHOP_TAG, uniId, { shopTag: this.shopTag(role, shop) })];
  }


  // Converts accumulated team EXP into role levels (t_role_level_upBean).
  checkRoleLevel(role) {
    const out = [];
    let need = fight.T.roleLevel[String(role.level)];
    while (need && this.count(role, ROLE_EXP_ITEM) >= need) {
      this.addItems(role, [{ id: ROLE_EXP_ITEM, num: -need }]);
      role.level++;
      out.push(...this.reply(MSG.RES_LEVEL_UP, 0, { level: role.level }));
      need = fight.T.roleLevel[String(role.level)];
    }
    if (out.length) {
      console.log(`[ROLE] ${role.roleName} -> level ${role.level}`);
      store.save();
      out.unshift(...this.bagUpdate(role, [{ id: ROLE_EXP_ITEM }]));
      out.push(...this.reply(MSG.RES_FUNC_LIST, 0, { funcList: openFunctions(role) }));
    }
    return out;
  }

  // Power of the main team, recomputed with the fight stats.
  teamPower(role) {
    try {
      return fight.petTeam(role).reduce((sum, e) => sum + fight.powerOf(e), 0);
    } catch (e) {
      return role.fightPower || 0;
    }
  }

  powerUpdate(role) {
    const power = this.teamPower(role);
    if (power === role.fightPower) return [];
    role.fightPower = power;
    store.save();
    return this.reply(MSG.RES_FIGHT_POWER_CHANGE, 0, { fightPower: power, guildPower: 0 });
  }

  count(role, id) {
    const it = role.items.find((x) => x.id === id);
    return it ? it.num : 0;
  }

  addItems(role, items) {
    for (const it of items) {
      // Relics are instances (GodEquipInfo), not stackable items.
      if (relics.isRelic(it.id) && it.num > 0) {
        const made = relics.create(role, it.id, it.num);
        role.pendingRelics = [...(role.pendingRelics || []), ...made.map((g) => g.instanceId)];
        continue;
      }
      if (it.id === -2 && it.num > 0) {
        const from = (new Error().stack.split('\n')[2] || '').trim();
        console.log(`[GEMS] +${it.num} ${from}`);
      }
      const cur = role.items.find((x) => x.id === it.id);
      if (cur) cur.num += it.num; else role.items.push({ id: it.id, num: it.num });
      bag.change(role, it.id, it.num);
    }
  }

  // Pushes the new totals of the given item ids.
  // notify = true makes the client show the "items obtained" popup.
  // Sends every item change since the last update, as deltas (see bag.js).
  // The second argument is kept for readability at call sites.
  syncBasicRunes(role) {
    runeState.normalize(role);
    const n=Math.min(100,Math.max(0,1000-role.runes.length),this.count(role,runeState.BASIC));
    if(!Number.isSafeInteger(n)||n<=0)return [];
    const runes=runeState.createBasic(role,n);
    this.addItems(role,[{id:runeState.BASIC,num:-n}]);
    store.save();
    return runes;
  }

  bagUpdate(role, _changed, notify = false, addPets = []) {
    const runes=this.syncBasicRunes(role);
    const items = bag.take(role);
    const addGodEquipList = (role.pendingRelics || []).map((id) => (role.godEquips || []).find((g) => g.instanceId === id)).filter(Boolean);
    role.pendingRelics = [];
    if (!items.length && !addPets.length && !runes.length && !addGodEquipList.length) return [];
    return this.reply(MSG.RES_BAG_UPDATE, 0, { items, runes, addGodEquipList, addPets, notity: notify });
  }

  // Courrier (see game/social.js).
  onMail(client, uniId, action) {
    const role = this.role(client);
    const ids = { get: 118202, read: 118203, delete: 118204 };
    const req = ids[action] ? schema.parseMessage(schema.byId.get(ids[action]), this.lastReader) : {};
    const list = (req.mailList || []).map(Number);
    let out;
    if (action === 'data') out = this.reply(118101, uniId, { mails: social.mails(role).map((m) => social.mailInfo(m, toTicks)) });
    else if (action === 'read') out = this.reply(118103, uniId, { mailList: social.markRead(role, list) });
    else if (action === 'delete') out = this.reply(118104, uniId, { mailList: social.remove(role, list) });
    else {
      const r = social.collect(role, list.length ? list : social.mails(role).map((m) => m.mailID));
      if (!r.ids.length) throw new GameError('nothing to collect');
      this.addItems(role, r.items);
      out = [...this.bagUpdate(role, r.items, true), ...this.reply(118102, uniId, { mailList: r.ids })];
    }
    store.save();
    return out;
  }

  // New mails pushed to the client (arena rank rewards, etc.).
  mailPush(role, mails) {
    return mails.length ? this.reply(118105, 0, { mails: mails.map((m) => social.mailInfo(m, toTicks)) }) : [];
  }

  // Amis (see game/social.js): other roles of this server.
  onFriend(client, uniId, action) {
    const role = this.role(client);
    const ids = { gift: 120202, remove: 120204, add: 120205, search: 120206, pk: 120207 };
    const req = ids[action] ? schema.parseMessage(schema.byId.get(ids[action]), this.lastReader) : {};
    let out;
    if (action === 'data') {
      const d = social.friendData(role, toTicks);
      out = [...this.reply(120101, uniId, d), ...this.reply(120109, 0, { addPlayers: d.friends })];
    } else if (action === 'search') {
      out = this.reply(120106, uniId, { searchPlayers: social.search(role, req.searchName).map((r) => social.friendInfo(r, toTicks)) });
    } else if (action === 'add') {
      const added = social.add(role, (req.addPlayers || []).map(Number));
      if (!added.length) throw new GameError('no player added');
      out = this.reply(120105, uniId, { addPlayers: added.map((r) => social.friendInfo(r, toTicks)), type: req.type || 0 });
    } else if (action === 'remove') {
      out = this.reply(120110, uniId, { removePlayer: social.removeFriends(role, (req.removePlayer || []).map(Number)), type: req.type || 0 });
    } else if (action === 'gift') {
      const r = social.gifts(role, (req.giftPlayers || []).map(Number), req.send);
      if (!r.ids.length) throw new GameError(req.send ? 'gift already sent' : 'no gift to collect');
      if (r.items.length) this.addItems(role, r.items);
      out = [...this.bagUpdate(role, r.items, true), ...this.reply(120102, uniId, { giftList: r.ids, type: req.send ? 1 : 2 })];
    } else {
      const other = store.byId(Number(req.roleId));
      if (!other) throw new GameError('unknown player');
      const friends = fight.petTeam(role, 1, 1);
      const enemies = fight.petTeam(other, 1, 2);
      if (!friends.length || !enemies.length) throw new GameError('missing combat team');
      const { replay } = fight.simulate(role, friends, enemies, 3, { opponent: other });
      out = this.reply(120107, uniId, { roleId: other.roleId, replay });
    }
    store.save();
    return out;
  }

  // Guilde (see game/guild.js).
  payPlan(role, plan) {
    if (plan.error) throw new GameError(plan.error);
    if (!plan.cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError(plan.cost.some((c) => c.id === -2) ? 'not enough diamonds' : 'not enough currency');
    this.addItems(role, plan.cost.map((c) => ({ id: c.id, num: -c.num })));
    return plan.apply();
  }

  guildPush(role) {
    return this.reply(105154, 0, { guildId: (role.guild && role.guild.id) || 0, guildName: (role.guild && role.guild.name) || '' });
  }

  // Faction soul (Message.CampSkill): data, base level and stage up.
  onCampSkill(client, uniId, id) {
    const role = this.role(client);
    if (id === 151201) return this.reply(151101, uniId, { campList: campSkill.list(role) });
    const req = schema.parseMessage(schema.byId.get(id), this.lastReader);
    const camp = Number(req.petRace), eventType = Number(req.eventType);
    const ids = Array.isArray(req.petInstanceList) ? req.petInstanceList.map(Number) : [];
    if (new Set(ids).size !== ids.length) throw new GameError('invalid heroes');
    const team = new Set(role.stations.flatMap((s) => s.gridList || []));
    const away = new Set((role.voyage?.tasks || []).filter((t) => t.endMs).flatMap((t) => t.petList || []));
    const mats = ids.map((iid) => role.pets.find((p) => p.instanceId === iid));
    if (mats.some((m) => !m || m.isLocked || team.has(m.instanceId) || away.has(m.instanceId))) throw new GameError('protected heroes');
    const plan = campSkill.levelPlan(role, camp, eventType, mats.map((m) => ({ instanceId: m.instanceId, star: m.star, camp: (fight.T.pet[String(m.petId)] || {}).t_camp })));
    if (plan.error) throw new GameError(plan.error);
    if (plan.items.some((x) => this.count(role, x.id) < x.num)) throw new GameError('not enough items');
    this.addItems(role, plan.items.map((x) => ({ id: x.id, num: -x.num })));
    const used = plan.pets;
    let returned = [];
    if (used.length) {
      const gone = role.pets.filter((p) => used.includes(p.instanceId));
      this.addItems(role, returnedGear(gone));
      returned = (role.runes || []).filter((r) => used.includes(r.equipedPetId));
      for (const r of returned) r.equipedPetId = 0;
      role.pets = role.pets.filter((p) => !used.includes(p.instanceId));
    }
    plan.apply();
    store.save();
    console.log(`[CAMP] Client ${client.id} faction ${camp} event ${eventType} -> ${JSON.stringify(campSkill.info(role, camp))}`);
    return [
      ...(used.length ? this.reply(MSG.RES_PET_DELETE, 0, { petList: used }) : []),
      ...(returned.length ? this.reply(MSG.RES_BAG_UPDATE, 0, { runes: returned }) : []),
      ...this.bagUpdate(role, plan.items),
      ...this.reply(151102, uniId, { eventType, petRace: camp, camp: campSkill.info(role, camp) }),
      ...this.petInfoReply(role, 0),
      ...this.powerUpdate(role),
    ];
  }

  onGuild(client, uniId, id) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(id), this.lastReader);
    const main = () => this.reply(122101, id === 122201 ? uniId : 0, guild.mainData(role, toTicks));
    const check = (r) => { if (r && r.error) throw new GameError(r.error); return r; };
    let out = [];
    switch (id) {
      case 122201: out = main(); break;
      case 122202: {
        const type = Number(req.type) || 1;
        if (type === 3) {
          check(guild.setNotice(role, req.guildName));
          out = this.reply(122102, uniId, { type, param: guild.of(role).notice });
        } else if (type === 2) {
          const plan = guild.renamePlan(role, req.guildName);
          this.payPlan(role, plan);
          out = [...this.bagUpdate(role, plan.cost), ...this.guildPush(role), ...this.reply(122102, uniId, { type, param: role.guild.name })];
        } else {
          const plan = guild.createPlan(role, req.guildName, req.limit);
          this.payPlan(role, plan);
          out = [...this.bagUpdate(role, plan.cost), ...this.guildPush(role), ...this.reply(122102, uniId, { type, param: role.guild.name }), ...main()];
        }
        break;
      }
      case 122203: out = this.reply(122104, uniId, { applyList: [] }); break;
      case 122204: {
        check(guild.join(role, Number(req.guildID)));
        out = [...this.reply(122107, uniId, { guildId: role.guild.id }), ...this.guildPush(role), ...main()];
        break;
      }
      case 122205: out = this.reply(122103, uniId, { guildList: guild.search(role, req.guildName).map(guild.guildInfo) }); break;
      case 122206: out = this.reply(122106, uniId, { removeList: (req.roleList || []).map(Number) }); break;
      case 122207: check(guild.setLimit(role, req.guildLimit)); out = this.reply(122110, uniId, { limit: guild.of(role).limit }); break;
      case 122208: {
        check(guild.setPost(role, Number(req.roleId), Number(req.rolePost)));
        out = [...this.reply(122111, uniId, { roleId: Number(req.roleId), pos: Number(req.rolePost) }), ...main()];
        break;
      }
      case 122209: check(guild.leave(role)); out = [...this.reply(122109, uniId, { members: [role.roleId] }), ...this.guildPush(role)]; break;
      case 122210: out = this.reply(122112, uniId, { success: false }); break;
      case 122211: out = this.reply(122113, uniId, { skillIdList: guild.skillList(role) }); break;
      case 122212: {
        const type = Number(req.type);
        const plan = guild.skillUpPlan(role, type);
        const skillId = this.payPlan(role, plan);
        out = [...this.bagUpdate(role, plan.cost), ...this.reply(122114, uniId, { type, skillId })];
        break;
      }
      case 122213: {
        const type = Number(req.type);
        const plan = guild.skillResetPlan(role, type);
        this.payPlan(role, plan);
        this.addItems(role, plan.refund);
        out = [...this.bagUpdate(role, plan.refund, true), ...this.reply(122114, uniId, { type, skillId: 0 })];
        break;
      }
      case 122214: {
        const type = Number(req.type);
        const plan = guild.donatePlan(role, type);
        const { g, reward } = this.payPlan(role, plan);
        this.addItems(role, reward);
        out = [...this.bagUpdate(role, [...plan.cost, ...reward], true),
          ...this.reply(122115, uniId, { buildRoleId: role.roleId, dailyDonateId: type, dailyAllDonate: g.dailyAll }),
          ...this.reply(122118, 0, { exp: g.exp, level: g.lv })];
        break;
      }
      case 122215: {
        const r = check(guild.chest(role, Number(req.value)));
        this.addItems(role, r.reward);
        out = [...this.bagUpdate(role, r.reward, true), ...this.reply(122117, uniId, { donateList: r.list })];
        break;
      }
      case 122216: out = this.reply(122116, uniId, guild.activeInfo(role)); break;
      case 122218: out = this.reply(122221, uniId, { members: guild.mainData(role, toTicks).members }); break;
      default: out = []; // 122217 red dots, 122219 recruitment post
    }
    store.save();
    return out;
  }

  // Classement (see game/social.js).
  onRank(client, uniId, action) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(action === 'main' ? 128201 : 128202), this.lastReader);
    const time = req.time || toTicks();
    role.fightPower = this.teamPower(role);
    const bots = rankBots.entries(role);
    const guildRanks = [...guild.all().map(guild.rankInfo), ...rankBots.guilds(role, bots)].sort((a, b) => b.power - a.power);
    if (action === 'main') {
      // One row per ranking type 1-5, by index (the client has no type field).
      const roleList = [1, 2, 3, 4, 5].map((t) => social.ranking(t, bots)[0]).map((x) => x ? social.rankInfo(x.r, x.v) : social.rankInfo(role, 0));
      return this.reply(128101, uniId, { roleList, guildList: guildRanks.slice(0, 1), time });
    }
    if (Number(req.type) === 6) {
      const mine = guild.of(role);
      const idx = mine ? guildRanks.findIndex((g) => g.guildId === mine.id) : -1;
      return this.reply(128103, uniId, { type: 6, time, rankList: guildRanks.slice(0, 50), myRank: idx + 1, myValue: idx >= 0 ? guildRanks[idx].power : 0 });
    }
    return this.reply(128102, uniId, { ...social.rankList(role, Number(req.type) || 1, bots), time });
  }

  // Player card (Pet.ReqRoleTeamInfo): a role or a bot, with its team.
  onRoleTeamInfo(client, uniId) {
    const role = this.role(client);
    const req = schema.parseMessage(schema.byId.get(107213), this.lastReader);
    const id = Number(req.roleId);
    const found = id === role.roleId ? { r: role } : (store.byId(id) ? { r: store.byId(id) } : rankBots.find(role, id));
    const r = (found && found.r) || role;
    const type = Number(req.stationType) || 1;
    const st = (r.stations || []).find((s) => s.stationType === type && s.station === 1) || (r.stations || [])[0] || { gridList: [] };
    const petList = [];
    (st.gridList || []).forEach((insId, grid) => {
      const p = insId && (r.pets || []).find((x) => x.instanceId === insId);
      if (!p) return;
      const aw = (r.awakeEquips || []).find((e) => e.petInsId === p.instanceId);
      petList.push({ petId: p.petId, instanceId: p.instanceId, attId: fight.T.pet[String(p.petId)]?.t_att || 0, star: p.star, level: p.level,
        quality: p.quality || 0, skinId: p.skinId || 0, gridId: grid, awakeEquip: aw || undefined,
        talentList: p.talentList || [], equipList: p.equipList || [0, 0, 0, 0],
        runeList: (p.runeList || []).map((rid) => rid && (r.runes || []).find((x) => x.instanceId === rid)).filter(Boolean),
        extraList: [], godEquipList: [] });
    });
    const g = r.isBot ? null : guild.of(r);
    let power = r.isBot ? 0 : (r === role ? this.teamPower(role) : r.fightPower || 0);
    if (r.isBot) power = rankBots.botPower(role, r.roleId, r);
    const skills = r.guildSkills || {};
    return this.reply(107112, uniId, { team: {
      roleId: r.roleId, roleName: r.roleName || '', level: r.level || 1, headId: r.headIcon || 10201, frameId: r.headFrame || 101, vip: r.vipLevel || 0,
      guildId: g ? g.id : 0, guidlName: g ? g.name : '', fightPower: power, crossDanRanking: '', petList,
      shipAddLevel: 0, guildSkillLvlList: [1, 2, 3].map((t) => (skills[t] || 0) % 10000),
    } });
  }

  // Donjon Quotidien (see game/dungeons.js).
  onDailyCopy(client, uniId, action) {
    const role = this.role(client);
    const req = action === 'data' ? {} : schema.parseMessage(schema.byId.get(action === 'fight' ? 109202 : 192203), this.lastReader);
    if (action === 'data') return this.reply(109101, uniId, { copyList: dungeons.dailyList(role) });
    const power = this.teamPower(role);
    const pay = (plan) => {
      if (!plan.cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough diamonds');
      if (plan.cost.length) this.addItems(role, plan.cost.map((c) => ({ id: c.id, num: -c.num })));
    };
    if (action === 'oneKey') {
      // Sweep every type on its last passed stage: free entries, paid ones too if asked.
      const rewards = [];
      let entries = 0;
      for (const { copyType: type } of dungeons.dailyList(role)) {
        const stage = dungeons.daily(role).passed[type];
        if (!stage) continue;
        for (;;) {
          const plan = dungeons.entryPlan(role, type);
          if (plan.error || (plan.cost.length && !req.cost)) break;
          if (!plan.cost.every((c) => this.count(role, c.id) >= c.num)) break;
          pay(plan);
          dungeons.dailyWin(role, type, stage);
          entries++;
          rewards.push(...dungeons.stageInfo(stage).reward);
        }
      }
      if (!rewards.length) throw new GameError('no entries left');
      this.addItems(role, rewards);
      tasks.add(role, tasks.COND.DAILY_COPY, entries);
      store.save();
      return [...this.bagUpdate(role, rewards, true), ...this.reply(109103, uniId, { copyList: dungeons.dailyList(role) })];
    }
    const type = req.copyType;
    const plan = dungeons.entryPlan(role, type);
    if (plan.error) throw new GameError(plan.error);
    const stage = dungeons.currentStage(role, type, power);
    const info = stage && dungeons.stageInfo(stage);
    if (!info) throw new GameError('stage unavailable');
    const friends = fight.petTeam(role);
    if (!friends.length) throw new GameError('missing combat team');
    const { win, replay } = fight.simulate(role, friends, fight.monsterList(info.monsters, info.formation), 2);
    let reward = [];
    if (win) {
      pay(plan);
      dungeons.dailyWin(role, type, stage);
      tasks.add(role, tasks.COND.DAILY_COPY);
      reward = info.reward;
      this.addItems(role, reward);
    }
    console.log(`[DAILY] Client ${client.id} type ${type} stage ${stage} ${win ? 'win' : 'loss'}`);
    store.save();
    return [...this.bagUpdate(role), ...this.reply(109102, uniId, {
      copyType: type, copyId: stage, fightNum: dungeons.daily(role).used[type] || 0, rewardList: reward, replay,
    }), ...this.reply(109103, 0, { copyList: dungeons.dailyList(role) })];
  }

  // Prison du Fond Marin (Impel Down, see game/dungeons.js).
  onPrison(client, uniId, action) {
    const role = this.role(client);
    const ids = { sweep: 114202, honor: 114204, fight: 114205, bonus: 114206 };
    const req = ids[action] ? schema.parseMessage(schema.byId.get(ids[action]), this.lastReader) : {};
    const s = dungeons.prison(role);
    let out;
    if (action === 'data') out = this.reply(114101, uniId, dungeons.prisonData(role));
    else if (action === 'honor') out = this.reply(114104, uniId, { honorListInfo: s.cardId ? [{
      roleId: role.roleId, roleName: role.roleName, fightPower: role.fightPower || 0, headIcon: role.headIcon, frameID: role.headFrame,
      roleLevel: role.level, vipLevel: role.vipLevel || 0, time: toTicks(Date.now()) }] : [] });
    else if (action === 'bonus') throw new GameError('no reward');
    else if (action === 'buy') {
      const plan = dungeons.prisonBuyPlan(role);
      if (plan.error) throw new GameError(plan.error);
      if (!plan.cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError('not enough diamonds');
      this.addItems(role, plan.cost.map((c) => ({ id: c.id, num: -c.num })));
      plan.apply();
      out = [...this.bagUpdate(role, plan.cost), ...this.reply(114103, uniId, { buyCount: s.buys })];
    } else if (action === 'sweep') {
      const r = dungeons.prisonSweep(role);
      if (r.error) throw new GameError(r.error);
      tasks.add(role, tasks.COND.PRISON);
      this.addItems(role, r.reward);
      out = [...this.bagUpdate(role, r.reward, true), ...this.reply(114106, uniId, { SaoDangCount: s.sweeps })];
    } else {
      const floor = req.cardId || s.cardId + 1;
      const f = dungeons.prisonFloor(role, floor);
      if (f.error) throw new GameError(f.error);
      const friends = fight.petTeam(role);
      if (!friends.length) throw new GameError('missing combat team');
      const { win, replay } = fight.simulate(role, friends, fight.monsterList(f.monsters, f.formation), 7);
      const reward = win ? dungeons.prisonWin(role, floor) : [];
      if (win) tasks.add(role, tasks.COND.PRISON);
      if (reward.length) this.addItems(role, reward);
      console.log(`[PRISON] Client ${client.id} floor ${floor} ${win ? 'win' : 'loss'}`);
      out = [...this.bagUpdate(role), ...this.reply(114102, uniId, { cardId: s.cardId, replay, items: reward }),
        ...this.reply(114101, 0, dungeons.prisonData(role))];
    }
    store.save();
    return out;
  }

  // Flotte (see game/fleet.js).
  fleetData(role, uniId) {
    return this.reply(156101, uniId, fleet.clientData(role, Date.now(), toTicks));
  }

  onFleet(client, uniId, action) {
    const role = this.role(client);
    const ids = { up: 156203, down: 156204, cd: 156205 };
    const req = ids[action] ? schema.parseMessage(schema.byId.get(ids[action]), this.lastReader) : {};
    const pay = (plan) => {
      if (plan.error) throw new GameError(plan.error);
      if (!plan.cost.every((c) => this.count(role, c.id) >= c.num)) throw new GameError(plan.cost.some((c) => c.id === -2) ? 'not enough diamonds' : 'not enough items');
      this.addItems(role, plan.cost.map((c) => ({ id: c.id, num: -c.num })));
      plan.apply();
      return this.bagUpdate(role, plan.cost);
    };
    const trenches = (u = uniId) => { const d = fleet.clientData(role, Date.now(), toTicks); return this.reply(156102, u, { trenchList: d.trenchList, tips: d.tips }); };
    const leadersMsg = () => this.reply(156104, 0, { leaderList: fleet.leaders(role).map((p) => p.instanceId) });
    let out;
    if (action === 'data') out = this.fleetData(role, uniId);
    else if (action === 'tips') { fleet.state(role).tips = fleet.state(role).tips ? 0 : 1; out = this.fleetData(role, uniId); }
    else if (action === 'unlock') out = [...pay(fleet.unlockPlan(role, (id) => this.count(role, id))), ...trenches()];
    else if (action === 'cd') out = [...pay(fleet.cdPlan(role, req.idx)), ...trenches()];
    else if (action === 'lvup') out = [...pay(fleet.lvUpPlan(role)), ...this.reply(156103, uniId, { warshipInfo: fleet.clientData(role).warshipInfo })];
    else if (action === 'up') {
      const r = fleet.up(role, req.idx, Number(req.petInsId));
      if (r.error) throw new GameError(r.error);
      out = [...trenches(0), ...leadersMsg(), ...this.reply(156105, uniId, { petInsId: Number(req.petInsId) })];
    } else {
      const r = fleet.down(role, req.idx);
      if (r.error) throw new GameError(r.error);
      out = [...trenches(), ...leadersMsg()];
    }
    console.log(`[FLEET] Client ${client.id} ${action} ${JSON.stringify(req)} lv ${fleet.state(role).warshipLv} cabins ${fleet.state(role).trenches.length}`);
    store.save();
    return out;
  }

  // Île des Hommes-Poissons (see game/fishman-island.js).
  onIsland(client, uniId, action) {
    const role = this.role(client);
    const ids = { box: 153202, sweep: 153203, fight: 153204, allBoxes: 153205 };
    const req = ids[action] ? schema.parseMessage(schema.byId.get(ids[action]), this.lastReader) : {};
    let out;
    if (action === 'data') out = this.reply(153101, uniId, island.mainData(role));
    else if (action === 'box' || action === 'allBoxes') {
      const c = island.mainData(role).chaperInfo.find((x) => x.chapterId === req.chapterId);
      const needs = action === 'box' ? [req.boxIStar] : (c ? c.boxInfos.filter((b) => !b.recived).map((b) => b.boxStar) : []);
      const got = [];
      const reward = [];
      for (const need of needs) {
        const r = island.box(role, req.chapterId, need);
        if (r.error) { if (action === 'box') throw new GameError(r.error); continue; }
        got.push(need); reward.push(...r.reward);
      }
      if (!got.length) throw new GameError('no chest to open');
      this.addItems(role, reward);
      out = [...this.bagUpdate(role, null, true),
        ...(action === 'box' ? this.reply(153102, uniId, { chapterId: req.chapterId, boxStar: got[0] })
          : this.reply(153106, uniId, { chapterId: req.chapterId, boxStars: got }))];
    } else if (action === 'sweep') {
      const r = island.sweep(role);
      if (r.error) throw new GameError(r.error);
      this.addItems(role, r.reward);
      out = [...this.bagUpdate(role, null, true), ...this.reply(153103, uniId, { challengeNum: island.state(role).sweeps })];
    } else {
      const act = R_ACT(req.levelID);
      if (!act || !island.canFight(role, req.levelID)) throw new GameError('stage unavailable');
      const friends = fight.petTeam(role);
      if (!friends.length) throw new GameError('missing combat team');
      const enemies = fight.monsterList(act.t_monster, act.t_formation);
      const { win, replay } = fight.simulate(role, friends, enemies, 18);
      let reward = [];
      let stars = [];
      if (win) {
        stars = String(act.t_star_condition).split(';').map((_, i) => i + 1);
        reward = island.win(role, req.levelID, stars);
        this.addItems(role, reward);
      }
      const d = island.mainData(role);
      const chapter = island.chapterOfAct(req.levelID);
      const info = island.chapterInfo(role, chapter);
      console.log(`[ISLAND] Client ${client.id} act ${req.levelID} ${win ? 'win' : 'loss'} -> ${JSON.stringify(reward)}`);
      out = [...this.bagUpdate(role), ...this.reply(153105, uniId, {
        challengeNum: d.challengeNum, chapterId: chapter.id, levelInfos: info.levelInfos, replay,
        curLevelId: d.curLevelId, curChapterId: d.curChapterId, curSaoDangID: d.curSaoDangID,
        rewardList: reward.map((r) => ({ id: r.id, num: r.num })), starID: stars, chaperInfo: info,
      })];
    }
    store.save();
    return out;
  }

  // Divination de la Cabane de Shyarly (EquipDraw): relics for Poussière de Divination.
  onDivination(client, uniId, action) {
    const role = this.role(client);
    const ids = { draw: 152203, suits: 152204 };
    const req = ids[action] ? schema.parseMessage(schema.byId.get(ids[action]), this.lastReader) : {};
    const d = island.drawState(role);
    let out;
    if (action === 'data') out = this.reply(152101, uniId, { count: d.count, value: d.value, suits: d.suits, diamondDraw: 0 });
    else if (action === 'suits') {
      const r = island.saveSuits(role, req.suits);
      if (r.error) throw new GameError(r.error);
      out = this.reply(152104, uniId, { suits: r.suits });
    } else if (action === 'bonus') {
      const r = island.valueBonus(role);
      if (r.error) throw new GameError(r.error);
      this.addItems(role, r.reward);
      out = [...this.bagUpdate(role, null, true), ...this.reply(152102, uniId, { value: d.value })];
    } else {
      const r = island.draw(role, req.drawCount);
      if (r.error) throw new GameError(r.error);
      if (r.cost.some((c) => this.count(role, c.id) < c.num)) throw new GameError('not enough items');
      this.addItems(role, r.cost.map((c) => ({ id: c.id, num: -c.num })));
      this.addItems(role, r.infos.map((x) => ({ id: x.itemId, num: x.num })));
      out = [...this.bagUpdate(role), ...this.reply(152103, uniId, { isSuccess: true, count: d.count, value: d.value, diamondDraw: 0, infos: r.infos })];
    }
    store.save();
    return out;
  }

  // Reliques (Équipement Divin): see game/relics.js.
  onRelic(client, uniId, action) {
    const role = this.role(client);
    const ids = { wear: 107211, undress: 107212, decompose: 101230, strengthen: 101232, recast: 101233, confirm: 101234 };
    const req = schema.parseMessage(schema.byId.get(ids[action]), this.lastReader);
    relics.state(role);
    const relicUpdate = (list) => this.reply(MSG.RES_BAG_UPDATE, 0, { addGodEquipList: list });
    const pay = (cost) => {
      if (cost.some((c) => this.count(role, c.id) < c.num)) throw new GameError('not enough items');
      this.addItems(role, cost.map((c) => ({ id: c.id, num: -c.num })));
    };
    let out;
    if (action === 'wear' || action === 'undress') {
      const r = action === 'wear' ? relics.wear(role, req.petInstanceId, req.gEquipInsID, req.isWear !== false)
        : relics.undressAll(role, req.petInstanceId, req.equipInsList);
      if (r.error) throw new GameError(r.error);
      out = [...relicUpdate(r.relics), ...r.pets.flatMap((pet) => this.reply(MSG.RES_PET_UPDATE, uniId, { pet }))];
    } else if (action === 'strengthen') {
      const plan = relics.strengthenPlan(role, req.instanceId);
      if (plan.error) throw new GameError(plan.error);
      pay(plan.cost);
      const g = relics.strengthen(plan);
      out = [...this.bagUpdate(role), ...relicUpdate([g]), ...this.reply(101130, uniId, { newEquipInfo: g })];
    } else if (action === 'recast') {
      const r = relics.recastPreview(role, req.instanceId);
      if (r.error) throw new GameError(r.error);
      pay(r.cost);
      role.relicRecast = r.preview;
      out = [...this.bagUpdate(role), ...this.reply(101131, uniId, { newEquipInfo: r.preview })];
    } else if (action === 'confirm') {
      const pending = role.relicRecast;
      const g = pending && role.godEquips.find((x) => x.instanceId === pending.instanceId);
      if (req.confirm && g) g.propertyList = pending.propertyList.slice();
      role.relicRecast = null;
      out = [...(g && req.confirm ? relicUpdate([g]) : []), ...this.reply(101132, uniId, { confirm: !!req.confirm, newEquipInfo: g || pending || undefined })];
    } else {
      const list = (req.insIDList || []).map((id) => role.godEquips.find((g) => g.instanceId === id));
      if (!list.length || list.some((g) => !g || g.equipedPetId || g.lockState)) throw new GameError('relic worn or locked');
      const back = list.flatMap((g) => relics.decomposeReturn(g));
      role.godEquips = role.godEquips.filter((g) => !list.includes(g));
      this.addItems(role, back);
      out = [...this.reply(MSG.RES_BAG_UPDATE, 0, { removeGodEquipList: list.map((g) => g.instanceId) }), ...this.bagUpdate(role, null, true)];
    }
    console.log(`[RELIC] Client ${client.id} ${action} ${JSON.stringify(req)}`);
    store.save();
    return out;
  }

  onRuneRecast(client,uniId,save) {
    const role=this.role(client);
    const req=schema.parseMessage(schema.byId.get(save?101208:101207),this.lastReader);
    const result=save?runeState.saveRecast(role,req.instanceId):runeState.previewRecast(role,req.instanceId,req.lockSkill1,req.lockSkill2);
    if(result.error)throw new GameError(result.error);
    store.save();
    return this.reply(MSG.RES_BAG_UPDATE,uniId,{runes:[result.rune]});
  }

  onAwakening(client,uniId,action) {
    const out=this.awakeningAction(client,uniId,action);
    return [...out,...this.awakeningMissions(client)];
  }

  // Awakening missions (t_taskBean type 5): rewards straight to the bag.
  awakeningMissions(client) {
    const role=this.role(client);
    const done=tasks.autoClaimAwakening(role);
    if(!done.length)return [];
    const reward=done.flatMap(d=>d.reward);
    const got=this.grant(role,reward);
    store.save();
    console.log(`[AWAKE] Client ${client.id} missions ${done.map(d=>d.id)} -> ${JSON.stringify(reward)}`);
    const names={101047:"Diamant d'éveil",[-2]:'diamants'};
    const text=reward.map(r=>`+${r.num} ${names[r.id]||('objet '+r.id)}`).join(', ');
    return [...this.rewardReply(role,reward,got),
      ...this.reply(105103,0,{type:1,lanId:0,content:`Mission d'éveil accomplie : ${text}`})];
  }

  awakeningAction(client,uniId,action) {
    const role=this.role(client);
    const req=schema.parseMessage(schema.byId.get({activate:107219,star:107220,skill:107222,level:107221}[action]),this.lastReader);
    const pet=role.pets.find(p=>p.instanceId===req.insId);
    if(!pet)throw new GameError('unknown awakening hero');
    if(!Array.isArray(role.awakeEquips))role.awakeEquips=[];
    let equip=role.awakeEquips.find(e=>e.petInsId===pet.instanceId);
    if(action==='activate') {
      // Already awakened: resend it (repairs a client that lost it).
      if(equip?.enable)return [...this.reply(107115,uniId,{opType:2,equipInfo:equip}),...this.petInfoReply(role,0)];
      const result=awakening.activate(pet);
      if(result.error)throw new GameError(result.error);
      equip=result.equip;
      role.awakeEquips=role.awakeEquips.filter(e=>e.petInsId!==pet.instanceId).concat(equip);
      store.save();
      return [...this.reply(107115,uniId,{opType:2,equipInfo:equip}),...this.petInfoReply(role,0)];
    }
    if(equip&&!equip.enable&&!awakening.activate(pet).error)equip.enable=true;
    if(!equip&&!awakening.activate(pet).error){equip=awakening.activate(pet).equip;role.awakeEquips.push(equip);}
    if(!equip?.enable)throw new GameError('activate awakening first');
    if(action==='skill') {
      awakening.syncRankSkills(pet,equip);
      const r=awakening.pick(pet,equip,req.index,this.count(role,awakening.CRYSTAL));
      if(r.error)throw new GameError(r.error);
      if(r.crystals)this.addItems(role,[{id:awakening.CRYSTAL,num:-r.crystals}]);
      console.log(`[SP] Client ${client.id} pet ${pet.petId} skill ${req.index + 1} -> SP ${equip.skillLevel[req.index]}${r.crystals ? ` (${r.crystals} cristal)` : ''}`);
      store.save();
      return [...this.reply(107115,uniId,{opType:2,equipInfo:equip}),...this.petInfoReply(role,0)];
    }
    const ids=req.petList;
    if(!Array.isArray(ids)||ids.some(id=>!Number.isSafeInteger(id)||id===pet.instanceId)||new Set(ids).size!==ids.length)throw new GameError('invalid awakening material list');
    const mats=ids.map(id=>role.pets.find(p=>p.instanceId===id));
    const team=new Set(role.stations.flatMap(s=>s.gridList||[]));
    const away=new Set((role.voyage?.tasks||[]).filter(t=>t.endMs).flatMap(t=>t.petList||[]));
    if(mats.some(m=>!m||m.isLocked||team.has(m.instanceId)||away.has(m.instanceId)||role.awakeEquips.some(e=>e.petInsId===m.instanceId&&e.enable)||(m.talentList||[]).some(Boolean)))throw new GameError('protected awakening material');
    console.log(`[AWAKE] Client ${client.id} ${action} pet ${pet.petId} rang ${equip.star} niveau ${equip.level||0} levelUp ${req.levelUp} mats ${mats.map(m=>m.petId+':'+m.star)}`);
    let plan=action==='level'?awakening.levelPlan(equip,req.levelUp,mats,fight.T):awakening.starPlan(pet,equip,mats);
    // levelUp may be the target level rather than a number of levels.
    if(action==='level'&&plan.error&&req.levelUp>(equip.level||0)){const alt=awakening.levelPlan(equip,req.levelUp-(equip.level||0),mats,fight.T);if(!alt.error)plan=alt;}
    if(plan.error)throw new GameError(plan.error);
    if(plan.items&&plan.items.some(x=>this.count(role,x.id)<x.num))throw new GameError('not enough items');
    if(plan.items)this.addItems(role,plan.items.map(x=>({id:x.id,num:-x.num})));
    this.addItems(role,returnedGear(mats));
    const returnedRunes=(role.runes||[]).filter(r=>ids.includes(r.equipedPetId));
    for(const rune of returnedRunes)rune.equipedPetId=0;
    role.pets=role.pets.filter(p=>!ids.includes(p.instanceId));
    if(action==='level')equip.level=plan.next;
    else{
      equip.star=plan.next;
      equip.skillPoint+=plan.skillPoint;
      equip.commonSkillPoint+=plan.commonSkillPoint;
    }
    console.log(`[AWAKE] Client ${client.id} pet ${pet.petId} ${action} -> rang ${equip.star} niveau ${equip.level||0}`);
    awakening.syncRankSkills(pet,equip);
    store.save();
    return [...this.reply(MSG.RES_PET_DELETE,0,{petList:ids}),...this.bagUpdate(role),
      ...(returnedRunes.length?this.reply(MSG.RES_BAG_UPDATE,0,{runes:returnedRunes}):[]),
      ...this.reply(action==='level'?107117:107116,uniId,{equipInfo:equip}),...this.petInfoReply(role,0)];
  }

  onRuneCompose(client,uniId) {
    const role=this.role(client);
    const req=schema.parseMessage(schema.byId.get(101209),this.lastReader);
    const plan=runeState.composePlan(role,req.runeList);
    if(plan.error)throw new GameError(plan.error);
    if(plan.costs.some(x=>this.count(role,x.id)<x.num))throw new GameError('not enough rune fusion materials');
    // Allocate before removing the source IDs; never reuse an instance.
    if(role.runes.length>=1000)throw new GameError('rune inventory full');
    const runes=runeState.createRune(role,1,plan.target);
    role.runes=role.runes.filter(x=>!plan.ids.includes(x.instanceId));
    this.addItems(role,plan.costs.map(x=>({id:x.id,num:-x.num})));
    role.runeComposeValue=(role.runeComposeValue||0)+plan.points;
    store.save();
    return [...this.reply(MSG.RES_BAG_UPDATE,0,{runes,removeRunes:plan.ids,items:bag.take(role),notity:true}),
      ...this.reply(101108,uniId,{success:true,value:role.runeComposeValue})];
  }

  onLearnTalent(client,uniId) {
    const role=this.role(client);
    const req=schema.parseMessage(schema.byId.get(107205),this.lastReader);
    const pet=role.pets.find(p=>p.instanceId===req.instanceId);
    const idx=req.index;
    const def=dockRules.talents[req.id];
    if(!pet||!Number.isSafeInteger(idx)||idx<0||idx>1||!def||!def.skill)throw new GameError('invalid Haki request');
    if(pet.star<(idx===0?6:10))throw new GameError('Haki slot locked');
    const talents=Array.isArray(pet.talentList)?[pet.talentList[0]||0,pet.talentList[1]||0]:[0,0];
    const current=talents[idx];
    if(current===req.id)throw new GameError('Haki already learned');
    const previous=Object.entries(dockRules.talents).find(([,x])=>x.next===req.id);
    if(previous&&current!==Number(previous[0]))throw new GameError('learn previous Haki level first');
    if(current&&dockRules.talents[current]?.next!==req.id)throw new GameError('occupied Haki slot');
    if(talents.some((id,i)=>i!==idx&&(id===req.id||id===Number(previous?.[0]))))throw new GameError('duplicate Haki');
    const costs=fight.parseItems(def.cost);
    if(!costs.length||costs.some(x=>!Number.isSafeInteger(x.num)||x.num<=0||this.count(role,x.id)<x.num))throw new GameError('not enough Haki books or fragments');
    this.addItems(role,costs.map(x=>({id:x.id,num:-x.num})));
    talents[idx]=req.id;pet.talentList=talents;
    store.save();
    return [...this.reply(MSG.RES_PET_UPDATE,uniId,{pet}),...this.bagUpdate(role)];
  }

  onPetRune(client,uniId) {
    const role=this.role(client);
    const req=schema.parseMessage(schema.byId.get(107210),this.lastReader);
    const result=runeState.equip(role,req.petInstanceId,req.oldPetInstanceId,req.runeInstanceId,req.runeIdx);
    if(result.error)throw new GameError(result.error);
    store.save();
    // Rune data first: the client recomputes the hero's stats on
    // ResPetUpdate from the runes it holds (BagService.GetRuneInfo).
    return [
      ...this.reply(MSG.RES_BAG_UPDATE,0,{runes:result.runes}),
      ...result.pets.flatMap((pet,i)=>this.reply(MSG.RES_PET_UPDATE,i===0?uniId:0,{pet})),
    ];
  }

  onChangeStation(client, uniId) {
    const req = schema.parseMessage(schema.byId.get(MSG.REQ_PET_CHANGE_STATION), this.lastReader);
    const role = this.role(client);
    const formation = fight.T.formation[String(req.station)];
    const list = req.petStation;
    if (!formation || !Number.isSafeInteger(req.stationType) || req.stationType <= 0 || !Array.isArray(list)) {
      throw new GameError('invalid formation');
    }
    const capacity = formation.t_formation.split('+').filter((n) => Number(n) >= 1).length;
    const occupied = list.filter((id) => id !== 0);
    const owned = new Set(role.pets.map((p) => p.instanceId));
    if (occupied.length > capacity || new Set(occupied).size !== occupied.length ||
        occupied.some((id) => !Number.isSafeInteger(id) || !owned.has(id))) {
      throw new GameError('invalid formation heroes');
    }
    const station = { stationType: req.stationType, station: req.station, artifact: req.artifact, gridList: list };
    role.stations = role.stations.filter((st) => st.stationType !== station.stationType).concat(station);
    store.save();
    console.log(`[MSG] Client ${client.id} team ${JSON.stringify(station)}`);
    return this.reply(MSG.RES_PET_CHANGE_STATION, uniId, { ...req, curStrength: this.teamPower(role) });
  }

  role(client) {
    return getOrCreateRole(client.accountId);
  }

  reply(msgId, uniId, values) {
    // Trial only for actual PetInfo responses; leave stored skin IDs alone.
    if (process.env.EXPLICIT_PET_PREFAB !== '0' && [MSG.RES_PET_INFO,MSG.RES_NEW_PETS,MSG.RES_PET_CHANGE_SKIN,MSG.RES_PET_UPDATE].includes(msgId)) {
      values = {...values};
      if (values.pet) values.pet = presentPet(values.pet,fight.T);
      if (Array.isArray(values.petList)) values.petList = values.petList.map(p=>presentPet(p,fight.T));
    }
    console.log(`[MSG] reply ${msgId} ${schema.byId.get(msgId).cls}`);
    return [{ msgId, body: schema.buildMessage(schema.byId.get(msgId), uniId, values) }];
  }

  unlock(uniId, errCode) {
    const w = new XWriter();
    w.int(uniId);
    w.fieldMask(1);
    w.int(errCode);
    return { msgId: MSG.RES_UNLOCK_SCREEN, body: w.toBuffer() };
  }

  // Server-initiated heartbeat carrying the server clock (ms); the client
  // sets its time from it and replies with ClientHeartBeat.
  heartbeat() {
    return {
      msgId: MSG.SERVER_HEARTBEAT,
      body: schema.buildMessage(schema.byId.get(MSG.SERVER_HEARTBEAT), 0, { time: toTicks() }),
    };
  }

  // Answers any request with its response message filled with default values
  // (zeros, empty strings, empty lists) so the client can keep going.
  defaultResponse(client, msgId, uniId, body) {
    const req = schema.byId.get(msgId);
    // These screens have no implemented server data yet. A successful empty
    // ship response can leave the client inside a half-initialized screen.
    // Refuse the request through the normal ResUnlockScreen error path.
    if (req && (req.ns === 'Message.Dock' || req.ns === 'Message.Warship')) {
      throw new GameError('ship feature not available yet');
    }
    // Never fabricate a success for an unimplemented purchase, claim or
    // event fight. Read-only initialization responses remain unchanged.
    const unavailableActions = new Set([148203,148204,148206,148207,148208,148209,148210,148211,148212,148213,148214,148220,148221,148231,148232,148241,148252,148262,148263,148264,148266,148271,148275,148276,144203,144204,144205,144206,144208,144209,144210,143202,141202,137202,137203,133202,133203,133204,133205,133206,133207,133209,127210]);
    if (unavailableActions.has(msgId)) throw new GameError('event action not implemented');
    const res = schema.responseFor(msgId);
    const reqName = req ? `${req.ns}.${req.cls}` : '?';
    if (!res) {
      console.log(`[MSG] Client ${client.id} UNHANDLED ${msgId} ${reqName} uniId ${uniId} body ${body.toString('hex').slice(0, 400)}`);
      return [];
    }
    // Echo request fields into same-named response fields (type, id, time...).
    const params = schema.parseMessage(req, new XReader(body, 4));
    const responseFields = new Set(res.fields.map((f) => f.name));
    const values = {};
    for (const [k, v] of Object.entries(params)) if (responseFields.has(k)) values[k] = v;
    const extra = RESPONSE_DEFAULTS[res.id];
    if (extra) Object.assign(values, extra(this.role(client), params));
    console.log(`[MSG] Client ${client.id} ${msgId} ${reqName} ${JSON.stringify(params)} -> default ${res.id} ${res.cls}`);
    return [{ msgId: res.id, body: schema.buildMessage(res, uniId, values) }];
  }

  onLogin(client, uniId, r) {
    const fields = r.fieldMask();
    const req = { userName: r.string(), serverId: r.int(), gateServerId: r.int(), channelId: r.string(), loginTime: r.long() };
    try {
      req.osVersion = r.opt(r.string);
      req.mobileRand = r.opt(r.string);
      req.mobileModel = r.opt(r.string);
    } catch (e) { /* optional tail, ignore */ }
    console.log(`[MSG] Client ${client.id} ReqLogin fields=${fields} user=${req.userName} server=${req.serverId} channel=${req.channelId} model=${req.mobileModel || '?'}`);

    const role = getOrCreateRole(req.userName);
    client.accountId = req.userName;
    client.roleId = role.roleId;
    client.serverId = req.serverId;
    client.taskSnap = null;
    // Mission "log in": counted once per day.
    tasks.rollDay(role);
    const ts = tasks.state(role);
    if (ts.loginDay !== ts.day) { ts.loginDay = ts.day; tasks.add(role, tasks.COND.LOGIN); store.save(); }
    if (signin.countLogin(role)) store.save();
    role.fightPower = this.teamPower(role);

    const now = Date.now();
    const w = new XWriter();
    w.int(uniId);
    w.fieldMask(5);
    w.int(1); // loginResult: 1 = success
    w.int(0); // failedReason
    w.string(req.userName);
    w.byte(1); // type tag preceding nested RoleInfo
    w.nested(18, (o) => {
      o.long(role.roleId);
      o.string(role.roleName);
      o.int(role.level);
      o.int(role.vipLevel);
      o.long(role.fightPower);
      o.long((guild.of(role) && role.guild.id) || 0); // guildId
      o.string((role.guild && role.guild.id && role.guild.name) || ''); // guildName
      o.int(30); // openServerDays
      o.int(100); // serverLevel
      o.int(role.headIcon);
      o.int(role.headFrame);
      o.int(role.showModel);
      o.string(''); // cdnPath
      o.long(toTicks(now)); // loginTick
      o.long(toTicks(role.createdAt)); // startTime
      o.int(role.gender);
      o.int(role.danLevel);
      o.bool(role.isGM);
    });
    w.bool(role.isNew); // isNewCreat
    role.isNew = false;
    store.save();

    return [{ msgId: MSG.RES_LOGIN, body: w.toBuffer() }];
  }
}

module.exports = { MessageHandler, MSG };
