const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

let db;
let rawDb;
const dbPath = path.join(__dirname, '..', '..', 'data', 'opbn.db');

class DbWrapper {
  constructor(sqlJsDb) {
    this.raw = sqlJsDb;
  }

  prepare(sql) {
    const self = this;
    return {
      get(...params) {
        const stmt = self.raw.prepare(sql);
        stmt.bind(params);
        let result = null;
        if (stmt.step()) {
          result = stmt.getAsObject();
        }
        stmt.free();
        return result;
      },
      all(...params) {
        const results = [];
        const stmt = self.raw.prepare(sql);
        stmt.bind(params);
        while (stmt.step()) {
          results.push(stmt.getAsObject());
        }
        stmt.free();
        return results;
      },
      run(...params) {
        self.raw.run(sql, params);
        self.save();
        return { changes: self.raw.getRowsModified() };
      }
    };
  }

  exec(sql) {
    this.raw.exec(sql);
    this.save();
  }

  save() {
    const data = this.raw.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
  }
}

async function initDatabase() {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const SQL = await initSqlJs();

  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    rawDb = new SQL.Database(buffer);
  } else {
    rawDb = new SQL.Database();
  }

  db = new DbWrapper(rawDb);

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      token TEXT,
      created_at INTEGER DEFAULT (strftime('%s','now')),
      last_login INTEGER
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      server_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      level INTEGER DEFAULT 1,
      vip_level INTEGER DEFAULT 0,
      power INTEGER DEFAULT 0,
      gold INTEGER DEFAULT 10000,
      diamond INTEGER DEFAULT 1000,
      stamina INTEGER DEFAULT 120,
      exp INTEGER DEFAULT 0,
      avatar_id INTEGER DEFAULT 1,
      head_frame_id INTEGER DEFAULT 0,
      guild_id INTEGER DEFAULT 0,
      team_data TEXT DEFAULT '{}',
      bag_data TEXT DEFAULT '{}',
      task_data TEXT DEFAULT '{}',
      created_at INTEGER DEFAULT (strftime('%s','now')),
      last_login INTEGER,
      FOREIGN KEY (account_id) REFERENCES accounts(id),
      UNIQUE(account_id, server_id)
    );

    CREATE TABLE IF NOT EXISTS pets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_id INTEGER NOT NULL,
      pet_id INTEGER NOT NULL,
      star INTEGER DEFAULT 1,
      level INTEGER DEFAULT 1,
      exp INTEGER DEFAULT 0,
      awake_level INTEGER DEFAULT 0,
      skill_levels TEXT DEFAULT '[]',
      equip_ids TEXT DEFAULT '[]',
      rune_ids TEXT DEFAULT '[]',
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );

    CREATE TABLE IF NOT EXISTS guilds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      leader_id INTEGER NOT NULL,
      level INTEGER DEFAULT 1,
      notice TEXT DEFAULT '',
      member_count INTEGER DEFAULT 1,
      created_at INTEGER DEFAULT (strftime('%s','now'))
    );

    CREATE TABLE IF NOT EXISTS mail (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      attachments TEXT DEFAULT '[]',
      is_read INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (strftime('%s','now')),
      expire_at INTEGER,
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL,
      channel TEXT NOT NULL,
      role_id INTEGER NOT NULL,
      role_name TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER DEFAULT (strftime('%s','now'))
    );
  `);

  return db;
}

function getDb() {
  return db;
}

module.exports = { initDatabase, getDb };
