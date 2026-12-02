const { ByteBuffer } = require('./byte-buffer');

const MSG = {
  REQ_LOGIN: 1001,
  RES_LOGIN: 1002,
  REQ_SERVER_LIST: 1003,
  RES_SERVER_LIST: 1004,
  REQ_ROLE_INFO: 1005,
  RES_ROLE_INFO: 1006,
  REQ_ENTER_GAME: 1007,
  RES_ENTER_GAME: 1008,
  REQ_HEARTBEAT: 1,
  RES_HEARTBEAT: 2,
  REQ_CHAT: 2001,
  RES_CHAT: 2002,
  RES_CHAT_PUSH: 2003,
  REQ_BAG_INFO: 3001,
  RES_BAG_INFO: 3002,
  REQ_PET_LIST: 4001,
  RES_PET_LIST: 4002,
  REQ_STATION_LIST: 4003,
  RES_STATION_LIST: 4004,
  REQ_TASK_LIST: 5001,
  RES_TASK_LIST: 5002,
  REQ_MAIL_LIST: 6001,
  RES_MAIL_LIST: 6002,
  REQ_FRIEND_LIST: 7001,
  RES_FRIEND_LIST: 7002,
  REQ_GUILD_INFO: 8001,
  RES_GUILD_INFO: 8002,
  REQ_SHOP_LIST: 9001,
  RES_SHOP_LIST: 9002,
  REQ_RANK_LIST: 10001,
  RES_RANK_LIST: 10002,
  REQ_ARENA_INFO: 11001,
  RES_ARENA_INFO: 11002,
  REQ_DRAW: 12001,
  RES_DRAW: 12002,
  SERVER_KICK: 99999,
};

class MessageHandler {
  constructor(db) {
    this.db = db;
    this.handlers = new Map();
    this.registerHandlers();
  }

  registerHandlers() {
    this.handlers.set(MSG.REQ_HEARTBEAT, (client, body) => this.onHeartbeat(client, body));
    this.handlers.set(MSG.REQ_LOGIN, (client, body) => this.onLogin(client, body));
    this.handlers.set(MSG.REQ_ENTER_GAME, (client, body) => this.onEnterGame(client, body));
    this.handlers.set(MSG.REQ_ROLE_INFO, (client, body) => this.onRoleInfo(client, body));
    this.handlers.set(MSG.REQ_BAG_INFO, (client, body) => this.onBagInfo(client, body));
    this.handlers.set(MSG.REQ_PET_LIST, (client, body) => this.onPetList(client, body));
    this.handlers.set(MSG.REQ_STATION_LIST, (client, body) => this.onStationList(client, body));
    this.handlers.set(MSG.REQ_TASK_LIST, (client, body) => this.onTaskList(client, body));
    this.handlers.set(MSG.REQ_MAIL_LIST, (client, body) => this.onMailList(client, body));
    this.handlers.set(MSG.REQ_FRIEND_LIST, (client, body) => this.onFriendList(client, body));
    this.handlers.set(MSG.REQ_GUILD_INFO, (client, body) => this.onGuildInfo(client, body));
    this.handlers.set(MSG.REQ_SHOP_LIST, (client, body) => this.onShopList(client, body));
    this.handlers.set(MSG.REQ_RANK_LIST, (client, body) => this.onRankList(client, body));
    this.handlers.set(MSG.REQ_ARENA_INFO, (client, body) => this.onArenaInfo(client, body));
    this.handlers.set(MSG.REQ_DRAW, (client, body) => this.onDraw(client, body));
    this.handlers.set(MSG.REQ_CHAT, (client, body) => this.onChat(client, body));
  }

  handle(client, msgId, body) {
    const handler = this.handlers.get(msgId);
    if (handler) {
      return handler(client, body);
    }
    console.log(`[MSG] Unhandled message: ${msgId}`);
    return null;
  }

  onHeartbeat(client) {
    return { msgId: MSG.RES_HEARTBEAT, data: { time: Math.floor(Date.now() / 1000) } };
  }

  onLogin(client, body) {
    const buf = new ByteBuffer(body);
    let token, serverId;
    try {
      token = buf.readString();
      serverId = buf.readInt32();
    } catch {
      token = '';
      serverId = 1;
    }

    const account = this.db.prepare('SELECT * FROM accounts WHERE token = ?').get(token);
    if (!account) {
      return { msgId: MSG.RES_LOGIN, data: { ret: -1, error: 'Invalid token' } };
    }

    client.accountId = account.id;
    client.serverId = serverId;

    let role = this.db.prepare('SELECT * FROM roles WHERE account_id = ? AND server_id = ?').get(account.id, serverId);
    if (!role) {
      this.db.prepare('INSERT INTO roles (account_id, server_id, name) VALUES (?, ?, ?)').run(account.id, serverId, `Player_${account.id}`);
      role = this.db.prepare('SELECT * FROM roles WHERE account_id = ? AND server_id = ?').get(account.id, serverId);

      this.grantStarterPets(role.id);
      this.sendWelcomeMail(role.id);
    }

    client.roleId = role.id;
    this.db.prepare('UPDATE roles SET last_login = ? WHERE id = ?').run(Math.floor(Date.now() / 1000), role.id);

    return {
      msgId: MSG.RES_LOGIN,
      data: {
        ret: 0,
        roleId: role.id,
        name: role.name,
        level: role.level,
        vipLevel: role.vip_level,
        power: role.power,
        gold: role.gold,
        diamond: role.diamond,
        stamina: role.stamina,
        exp: role.exp,
        avatarId: role.avatar_id,
        headFrameId: role.head_frame_id,
        guildId: role.guild_id,
        serverId
      }
    };
  }

  onEnterGame(client) {
    if (!client.roleId) return { msgId: MSG.RES_ENTER_GAME, data: { ret: -1 } };
    return {
      msgId: MSG.RES_ENTER_GAME,
      data: {
        ret: 0,
        serverTime: Math.floor(Date.now() / 1000),
        dailyResetTime: this.getDailyResetTime(client.serverId)
      }
    };
  }

  onRoleInfo(client) {
    if (!client.roleId) return null;
    const role = this.db.prepare('SELECT * FROM roles WHERE id = ?').get(client.roleId);
    return {
      msgId: MSG.RES_ROLE_INFO,
      data: {
        ret: 0,
        roleId: role.id,
        name: role.name,
        level: role.level,
        vipLevel: role.vip_level,
        power: role.power,
        gold: role.gold,
        diamond: role.diamond,
        stamina: role.stamina,
        exp: role.exp,
        avatarId: role.avatar_id,
        headFrameId: role.head_frame_id,
        guildId: role.guild_id
      }
    };
  }

  onBagInfo(client) {
    if (!client.roleId) return null;
    const role = this.db.prepare('SELECT bag_data FROM roles WHERE id = ?').get(client.roleId);
    return {
      msgId: MSG.RES_BAG_INFO,
      data: { ret: 0, bags: JSON.parse(role.bag_data || '{}') }
    };
  }

  onPetList(client) {
    if (!client.roleId) return null;
    const pets = this.db.prepare('SELECT * FROM pets WHERE role_id = ?').all(client.roleId);
    return {
      msgId: MSG.RES_PET_LIST,
      data: {
        ret: 0,
        pets: pets.map(p => ({
          id: p.id,
          petId: p.pet_id,
          star: p.star,
          level: p.level,
          exp: p.exp,
          awakeLevel: p.awake_level,
          skillLevels: JSON.parse(p.skill_levels),
          equipIds: JSON.parse(p.equip_ids),
          runeIds: JSON.parse(p.rune_ids)
        }))
      }
    };
  }

  onStationList(client) {
    if (!client.roleId) return null;
    const role = this.db.prepare('SELECT team_data FROM roles WHERE id = ?').get(client.roleId);
    return {
      msgId: MSG.RES_STATION_LIST,
      data: { ret: 0, stations: JSON.parse(role.team_data || '{}') }
    };
  }

  onTaskList(client) {
    if (!client.roleId) return null;
    const role = this.db.prepare('SELECT task_data FROM roles WHERE id = ?').get(client.roleId);
    return {
      msgId: MSG.RES_TASK_LIST,
      data: { ret: 0, tasks: JSON.parse(role.task_data || '{}') }
    };
  }

  onMailList(client) {
    if (!client.roleId) return null;
    const mails = this.db.prepare('SELECT * FROM mail WHERE role_id = ? ORDER BY created_at DESC LIMIT 50').all(client.roleId);
    return {
      msgId: MSG.RES_MAIL_LIST,
      data: {
        ret: 0,
        mails: mails.map(m => ({
          id: m.id,
          title: m.title,
          content: m.content,
          attachments: JSON.parse(m.attachments),
          isRead: m.is_read,
          createdAt: m.created_at
        }))
      }
    };
  }

  onFriendList(client) {
    if (!client.roleId) return null;
    return { msgId: MSG.RES_FRIEND_LIST, data: { ret: 0, friends: [], blackList: [] } };
  }

  onGuildInfo(client) {
    if (!client.roleId) return null;
    const role = this.db.prepare('SELECT guild_id FROM roles WHERE id = ?').get(client.roleId);
    if (!role.guild_id) {
      return { msgId: MSG.RES_GUILD_INFO, data: { ret: 0, guild: null } };
    }
    const guild = this.db.prepare('SELECT * FROM guilds WHERE id = ?').get(role.guild_id);
    return {
      msgId: MSG.RES_GUILD_INFO,
      data: { ret: 0, guild: guild || null }
    };
  }

  onShopList(client) {
    return {
      msgId: MSG.RES_SHOP_LIST,
      data: { ret: 0, shops: [], shopTags: [] }
    };
  }

  onRankList(client) {
    if (!client.roleId) return null;
    const roles = this.db.prepare(
      'SELECT id, name, level, power, avatar_id FROM roles WHERE server_id = ? ORDER BY power DESC LIMIT 100'
    ).all(client.serverId);
    return {
      msgId: MSG.RES_RANK_LIST,
      data: {
        ret: 0,
        ranks: roles.map((r, i) => ({ rank: i + 1, roleId: r.id, name: r.name, level: r.level, power: r.power, avatarId: r.avatar_id }))
      }
    };
  }

  onArenaInfo(client) {
    return {
      msgId: MSG.RES_ARENA_INFO,
      data: { ret: 0, rank: 0, challengeCount: 5, challengeMax: 5, awards: [] }
    };
  }

  onDraw(client, body) {
    if (!client.roleId) return null;
    const petPool = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    const drawn = petPool[Math.floor(Math.random() * petPool.length)];

    const existing = this.db.prepare('SELECT id FROM pets WHERE role_id = ? AND pet_id = ?').get(client.roleId, drawn);
    if (!existing) {
      this.db.prepare('INSERT INTO pets (role_id, pet_id) VALUES (?, ?)').run(client.roleId, drawn);
    } else {
      this.db.prepare('UPDATE pets SET star = MIN(star + 1, 7) WHERE id = ?').run(existing.id);
    }

    return {
      msgId: MSG.RES_DRAW,
      data: { ret: 0, petId: drawn, isNew: !existing }
    };
  }

  onChat(client, body) {
    if (!client.roleId) return null;
    const buf = new ByteBuffer(body);
    let channel, content;
    try {
      channel = buf.readString();
      content = buf.readString();
    } catch {
      return null;
    }
    const role = this.db.prepare('SELECT name FROM roles WHERE id = ?').get(client.roleId);
    this.db.prepare('INSERT INTO chat_messages (server_id, channel, role_id, role_name, content) VALUES (?, ?, ?, ?, ?)')
      .run(client.serverId, channel, client.roleId, role.name, content);

    return {
      msgId: MSG.RES_CHAT,
      data: { ret: 0, channel, roleId: client.roleId, roleName: role.name, content, time: Math.floor(Date.now() / 1000) }
    };
  }

  grantStarterPets(roleId) {
    const starterPets = [1, 2, 3, 4, 5];
    for (const petId of starterPets) {
      this.db.prepare('INSERT INTO pets (role_id, pet_id) VALUES (?, ?)').run(roleId, petId);
    }
  }

  sendWelcomeMail(roleId) {
    this.db.prepare(
      'INSERT INTO mail (role_id, title, content, attachments) VALUES (?, ?, ?, ?)'
    ).run(
      roleId,
      'Bienvenue sur OP: Bataille Navale !',
      'Bienvenue, capitaine ! Voici des ressources pour commencer votre aventure.',
      JSON.stringify([
        { type: 'gold', amount: 50000 },
        { type: 'diamond', amount: 500 },
        { type: 'stamina', amount: 60 }
      ])
    );
  }

  getDailyResetTime(serverId) {
    if (serverId <= 100) return 5 * 3600;
    return 0;
  }
}

module.exports = { MessageHandler, MSG };
