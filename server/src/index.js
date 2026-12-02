const express = require('express');
const path = require('path');
const { TcpGameServer } = require('./protocol/tcp-server');
const configRoutes = require('./routes/config');
const loginRoutes = require('./routes/login');
const serverListRoutes = require('./routes/server-list');
const noticeRoutes = require('./routes/notice');
const sdkRoutes = require('./routes/sdk');
const { initDatabase } = require('./services/database');

const HTTP_PORT = process.env.HTTP_PORT || 8080;
const TCP_PORT = process.env.TCP_PORT || 9100;
const SERVER_HOST = process.env.SERVER_HOST || '0.0.0.0';
const PUBLIC_HOST = process.env.PUBLIC_HOST || '127.0.0.1';

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(require('cors')());

app.use('/config', configRoutes(PUBLIC_HOST, HTTP_PORT));
app.use('/login', loginRoutes);
app.use('/server', serverListRoutes(PUBLIC_HOST, TCP_PORT));
app.use('/notice', noticeRoutes);
app.use('/sdk', sdkRoutes);

app.use('/res', express.static(path.join(__dirname, '..', 'static', 'res')));

app.get('/version_config.json', (req, res) => {
  const baseUrl = `http://${PUBLIC_HOST}:${HTTP_PORT}`;
  res.json({
    app: "1.0.0",
    forceApp: "1.0.0",
    appStore: "",
    forceRes: "1.0.0",
    tipForceRes: "",
    force: "",
    ForceRes: "1.0.0",
    backDownloadType: 0,
    battleRes: "1.0.0",
    serverList: `${baseUrl}/server/server_list.json`,
    forceCheckForce: "",
    backRes: "1.0.0",
    notice: `${baseUrl}/notice/notice.json`,
    logmark: "",
    Detail: "",
    ipMarkCheck: "",
    multiLanguage: 1,
    maintain: 0,
    repair: 0,
    isRecord: 0,
    recordUrl: "",
    underMark: "",
    Language: "en",
    gsArr: "",
    byteCode: "",
    countryGroup: "global",
    group: "1",
    appUrl: baseUrl,
    backResUrl: `${baseUrl}/res/`,
    forceResUrl: `${baseUrl}/res/`,
    backDownloadUrl: `${baseUrl}/res/`,
    forceDownloadUrl: `${baseUrl}/res/`,
    serverListUrl: `${baseUrl}/server/server_list.json`,
    noticeUrl: `${baseUrl}/notice/notice.json`,
    loginUrl: `${baseUrl}/login`,
    markUrl: `${baseUrl}/mark`
  });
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

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

async function main() {
  const db = await initDatabase();

  app.listen(HTTP_PORT, SERVER_HOST, () => {
    console.log(`[HTTP] Server listening on ${SERVER_HOST}:${HTTP_PORT}`);
    console.log(`[HTTP] Public URL: http://${PUBLIC_HOST}:${HTTP_PORT}`);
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
