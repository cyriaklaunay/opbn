const { XWriter, XReader } = require('./xbuffer');

// Real message ids, taken from the client's GetMsgId() implementations.
const MSG = {
  REQ_LOGIN: 103201,
  RES_LOGIN: 103101,
};

// Roles live in memory for now (Railway storage is ephemeral anyway).
const roles = new Map();
let nextRoleId = 10000001;

function getOrCreateRole(userName) {
  let role = roles.get(userName);
  if (!role) {
    role = {
      roleId: nextRoleId++,
      roleName: `Pirate${String(userName).slice(-4)}`,
      level: 1,
      vipLevel: 0,
      fightPower: 100,
      headIcon: 0,
      headFrame: 0,
      showModel: 0,
      gender: 0,
      danLevel: 0,
      isGM: false,
      createdAt: Date.now(),
      isNew: true,
    };
    roles.set(userName, role);
  }
  return role;
}

class MessageHandler {
  constructor(db) {
    this.db = db;
    this.handlers = new Map([
      [MSG.REQ_LOGIN, (client, uniId, r) => this.onLogin(client, uniId, r)],
    ]);
  }

  // Returns an array of { msgId, body } responses (possibly empty).
  handle(client, msgId, body) {
    const r = new XReader(body);
    const uniId = r.int();
    const fn = this.handlers.get(msgId);
    if (!fn) {
      console.log(`[MSG] Client ${client.id} unhandled msgId ${msgId} uniId ${uniId} body ${body.toString('hex').slice(0, 400)}`);
      return [];
    }
    return fn(client, uniId, r) || [];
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
      o.long(0); // guildId
      o.string(''); // guildName
      o.int(30); // openServerDays
      o.int(100); // serverLevel
      o.int(role.headIcon);
      o.int(role.headFrame);
      o.int(role.showModel);
      o.string(''); // cdnPath
      o.long(now); // loginTick
      o.long(role.createdAt); // startTime
      o.int(role.gender);
      o.int(role.danLevel);
      o.bool(role.isGM);
    });
    w.bool(role.isNew); // isNewCreat
    role.isNew = false;

    return [{ msgId: MSG.RES_LOGIN, body: w.toBuffer() }];
  }
}

module.exports = { MessageHandler, MSG };
