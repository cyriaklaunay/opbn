const { Router } = require('express');

module.exports = function serverListRoutes(publicHost, tcpPort) {
  const router = Router();

  router.get('/server_list.json', (req, res) => {
    res.json({
      ret: 0,
      serverList: [
        {
          id: 1,
          name: "N1 - Grand Line",
          group: "N",
          groupId: 1,
          status: 1,
          isNew: 0,
          isHot: 1,
          ip: publicHost,
          port: tcpPort,
          openTime: "2024-01-01 00:00:00",
          maintainTime: "",
          recommend: 1
        },
        {
          id: 2,
          name: "N2 - New World",
          group: "N",
          groupId: 1,
          status: 1,
          isNew: 0,
          isHot: 0,
          ip: publicHost,
          port: tcpPort,
          openTime: "2024-01-15 00:00:00",
          maintainTime: "",
          recommend: 0
        },
        {
          id: 101,
          name: "A1 - East Blue",
          group: "A",
          groupId: 2,
          status: 1,
          isNew: 1,
          isHot: 1,
          ip: publicHost,
          port: tcpPort,
          openTime: "2024-06-01 00:00:00",
          maintainTime: "",
          recommend: 1
        }
      ]
    });
  });

  return router;
};
