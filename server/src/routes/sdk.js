const { Router } = require('express');
const router = Router();

router.get('/init', (req, res) => {
  res.json({
    ret: 0,
    error: 'Success.',
    data: {
      appId: 300150,
      sdkVersion: '1.0.0',
      loginType: ['guest', 'account'],
      payEnabled: false
    }
  });
});

router.post('/init', (req, res) => {
  res.json({
    ret: 0,
    error: 'Success.',
    data: {
      appId: 300150,
      sdkVersion: '1.0.0',
      loginType: ['guest', 'account'],
      payEnabled: false
    }
  });
});

module.exports = router;
