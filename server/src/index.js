const { lines: logLines } = require('./util/log-buffer');
const express = require('express');
const path = require('path');
const { TcpGameServer } = require('./protocol/tcp-server');
const configRoutes = require('./routes/config');
const loginRoutes = require('./routes/login');
const sdkRoutes = require('./routes/sdk');
const { initDatabase } = require('./services/database');

const HTTP_PORT = process.env.PORT || process.env.HTTP_PORT || 8080;
const TCP_PORT = process.env.TCP_PORT || 9100;
const SERVER_HOST = process.env.SERVER_HOST || '0.0.0.0';

const app = express();
app.set('trust proxy', true);
app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.originalUrl}`);
  next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(require('cors')());

app.use(configRoutes());
app.use('/config', configRoutes());
app.use('/login', loginRoutes);
app.use('/sdk', sdkRoutes);

app.use('/res', express.static(path.join(__dirname, '..', 'static', 'res')));
// Current APK patcher (same files as site/, served from here too).
app.use('/patch', express.static(path.join(__dirname, '..', 'static', 'patch')));
app.get('/patcher', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'static', 'patcher.html'));
});

app.get('/sdkInit.txt', (req, res) => {
  res.json({
    ret: 0,
    error: "Success.",
    data: {
      appId: 300150,
      sdkVersion: "1.0.0"
    }
  });
});

// Last server log lines (no packet dumps), newest last.
app.get('/logs', (req, res) => {
  res.type('text/plain; charset=utf-8').send(logLines.join('\n') || '(vide)');
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

process.on('uncaughtException', (err) => console.error('[FATAL] Uncaught exception:', err));
process.on('unhandledRejection', (err) => console.error('[FATAL] Unhandled rejection:', err));

async function main() {
  const db = await initDatabase();

  app.listen(HTTP_PORT, SERVER_HOST, () => {
    console.log(`[HTTP] Server listening on ${SERVER_HOST}:${HTTP_PORT}`);
  });

  const tcpServer = new TcpGameServer(TCP_PORT, SERVER_HOST, db);
  tcpServer.start(() => {
    console.log(`[TCP]  Game server listening on ${SERVER_HOST}:${TCP_PORT}`);
  });
}

main().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
