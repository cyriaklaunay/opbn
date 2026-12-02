const { Router } = require('express');
const router = Router();

router.get('/notice.json', (req, res) => {
  res.json({
    ret: 0,
    notices: [
      {
        id: 1,
        title: "Bienvenue sur le serveur prive OPBN !",
        content: "Le serveur est en cours de developpement. Profitez du jeu et signalez les bugs.",
        time: new Date().toISOString().slice(0, 19).replace('T', ' '),
        endTime: "2099-12-31 23:59:59",
        day: 0
      }
    ]
  });
});

module.exports = router;
