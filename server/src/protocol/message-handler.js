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
      // The client only echoes the server heartbeat; nothing to answer.
      [MSG.CLIENT_HEARTBEAT, () => []],
      [MSG.REQ_CHECK_RES_CODE, (client, uniId) => [{
        msgId: MSG.RES_CHECK_RES_CODE,
        body: schema.buildMessage(schema.byId.get(MSG.RES_CHECK_RES_CODE), uniId, { isMatch: true, tick: Date.now() }),
      }]],
    ]);
  }

  // Returns an array of { msgId, body } responses (possibly empty).
  handle(client, msgId, body) {
    const r = new XReader(body);
    const uniId = r.int();
    const fn = this.handlers.get(msgId);
    if (!fn) return this.defaultResponse(client, msgId, uniId, body);
    return fn(client, uniId, r) || [];
  }

  // Server-initiated heartbeat carrying the server clock (ms); the client
  // sets its time from it and replies with ClientHeartBeat.
  heartbeat() {
    return {
      msgId: MSG.SERVER_HEARTBEAT,
      body: schema.buildMessage(schema.byId.get(MSG.SERVER_HEARTBEAT), 0, { time: Date.now() }),
    };
  }

  // Answers any request with its response message filled with default values
  // (zeros, empty strings, empty lists) so the client can keep going.
  defaultResponse(client, msgId, uniId, body) {
    const req = schema.byId.get(msgId);
    const res = schema.responseFor(msgId);
    const reqName = req ? `${req.ns}.${req.cls}` : '?';
    if (!res) {
      console.log(`[MSG] Client ${client.id} UNHANDLED ${msgId} ${reqName} uniId ${uniId} body ${body.toString('hex').slice(0, 400)}`);
      return [];
    }
    console.log(`[MSG] Client ${client.id} ${msgId} ${reqName} -> default ${res.id} ${res.cls}`);
    return [{ msgId: res.id, body: schema.buildMessage(res, uniId) }];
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
