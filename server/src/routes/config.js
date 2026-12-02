const { Router } = require('express');

module.exports = function configRoutes(publicHost, httpPort) {
  const router = Router();
  const baseUrl = `http://${publicHost}:${httpPort}`;

  router.get('/version_config.json', (req, res) => {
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
      Language: "fr",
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

  router.get('/LocalConfig.json', (req, res) => {
    res.json({
      LC_URL_ADREE_Key: `${baseUrl}/version_config.json`,
      formalapp: "1.0.0",
      Ver: "1.0.0",
      forceResVer: "1.0.0",
      channelUrl: baseUrl
    });
  });

  return router;
};
