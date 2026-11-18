const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

router.post('/check', requireAuth, requireRole('buyer'), (req, res) => {
  const c = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(String(req.body.code || '').trim().toUpperCase());
  if (!c || (c.max_uses && c.uses >= c.max_uses)) return res.status(400).json({ error: 'That coupon is not valid' });
  res.json({ code: c.code, percent: c.percent });
});
module.exports = router;
