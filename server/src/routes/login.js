const { Router } = require('express');
const crypto = require('crypto');
const { getDb } = require('../services/database');

const router = Router();

router.post('/', (req, res) => {
  const { username, password, Country, versionName } = req.body;
  const db = getDb();

  if (!username || !password) {
    return res.json({ ret: -1, error: 'Missing username or password' });
  }

  const hash = crypto.createHash('md5').update(password).digest('hex');
  let account = db.prepare('SELECT * FROM accounts WHERE username = ?').get(username);

  if (!account) {
    db.prepare('INSERT INTO accounts (username, password_hash) VALUES (?, ?)').run(username, hash);
    account = db.prepare('SELECT * FROM accounts WHERE username = ?').get(username);
    console.log(`[LOGIN] New account created: ${username}`);
  } else if (account.password_hash !== hash) {
    return res.json({ ret: -1, error: 'Wrong password' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('UPDATE accounts SET token = ?, last_login = ? WHERE id = ?').run(token, Math.floor(Date.now() / 1000), account.id);

  console.log(`[LOGIN] ${username} logged in`);

  res.json({
    ret: 0,
    error: 'Success.',
    data: {
      uid: account.id,
      token,
      username: account.username,
      loginTime: Math.floor(Date.now() / 1000)
    }
  });
});

router.post('/guest', (req, res) => {
  const db = getDb();
  const guestId = `guest_${crypto.randomBytes(8).toString('hex')}`;
  const hash = crypto.createHash('md5').update(guestId).digest('hex');

  db.prepare('INSERT INTO accounts (username, password_hash) VALUES (?, ?)').run(guestId, hash);
  const account = db.prepare('SELECT * FROM accounts WHERE username = ?').get(guestId);

  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('UPDATE accounts SET token = ? WHERE id = ?').run(token, account.id);

  console.log(`[LOGIN] Guest account created: ${guestId}`);

  res.json({
    ret: 0,
    error: 'Success.',
    data: {
      uid: account.id,
      token,
      username: guestId,
      loginTime: Math.floor(Date.now() / 1000)
    }
  });
});

router.get('/query_state', (req, res) => {
  const { serverId, groupId, data } = req.query;
  res.json({
    ret: 0,
    state: 'normal',
    serverId: parseInt(serverId) || 1,
    groupId: parseInt(groupId) || 1
  });
});

module.exports = router;
