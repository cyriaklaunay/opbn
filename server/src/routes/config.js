const { Router } = require('express');

function baseUrlFrom(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
  const proto = (req.get('x-forwarded-proto') || req.protocol).split(',')[0].trim();
  const host = (req.get('x-forwarded-host') || req.get('host')).split(',')[0].trim();
  return `${proto}://${host}`;
}

function tcpEndpoint(req) {
  return {
    ip: process.env.TCP_PUBLIC_HOST || req.hostname,
    port: Number(process.env.TCP_PUBLIC_PORT || process.env.TCP_PORT || 9100),
  };
}

// Field names and value formats mirror the defaults bundled in the APK (assets/month3),
// plus the extra keys the Unity client reads. soRes must stay 0 so the Java launcher
// does not try to download a native so_patch.
function versionConfig(req) {
  const base = baseUrlFrom(req);
  return {
    app: '1',
    appStore: 'true',
    debug: 'false',
    appUrl: base,
    auditing: 'false',
    backDownloadType: 'notice',
    backDownloadUrl: '/res/{0}/{1}/back/',
    backResUrl: '/res/{0}/{1}/backRes.json',
    cdnUrl: '{0}{1}.byte',
    codeKey: '99.The secret of success is constancy of purpose;Keep going without asking why.200',
    forceApp: 'false',
    forceCheckForce: '-1',
    forceDownloadUrl: '/res/{0}/{1}/force/',
    forceForceRes: 'false',
    forceRes: '106',
    forceResUrl: '/res/{0}/{1}/config/forceRes_{2}.json',
    loginUrl: `${base}/history/logic?command={0}&userName={1}&roleId={2}&data={3}`,
    notice: 1,
    noticeUrl: '/res/{0}/{1}/config/notice.json',
    serverList: 1,
    serverListUrl: '/res/{0}/{1}/config/server_list.json',
    soRes: 0,
    tipForceRes: 'false',
    byteCode: '2020.game',
    underMark: 'false',
    underMarkLanguage: 'english',
    maintain: 0,
    repair: 0,
    multiLanguage: 1,
    Language: 'en',
    countryGroup: 'global',
    group: '1',
  };
}

function serverList(req) {
  const { ip, port } = tcpEndpoint(req);
  return {
    closeDesc: 'Serveur en maintenance, reessaie plus tard',
    servers: [
      {
        groupId: 103,
        groupName: '1-10',
        servers: [
          { id: 50008, name: 'OPBN', ip, port, state: 1, random: 0, isShow: 1, _id: 0 },
        ],
      },
    ],
  };
}

function notice() {
  const entry = [{ content: 'Bienvenue sur le serveur prive OPBN !', sign: '0' }];
  return { mr: { en: entry, ch: entry, kr: entry, de: entry, fr: entry, tw: entry } };
}

module.exports = function configRoutes() {
  const router = Router();

  router.get(['/version_config.json', '/version_config_fake.json'], (req, res) => res.json(versionConfig(req)));
  router.get(['/res/:platform/:channel/config/version_config.json'], (req, res) => res.json(versionConfig(req)));

  router.get(['/res/:platform/:channel/config/server_list.json', '/server/server_list.json'],
    (req, res) => res.json(serverList(req)));
  router.get(['/res/:platform/:channel/config/notice.json', '/notice/notice.json'],
    (req, res) => res.json(notice()));

  router.get('/history/logic', (req, res) => res.json({ ret: 0 }));

  return router;
};
