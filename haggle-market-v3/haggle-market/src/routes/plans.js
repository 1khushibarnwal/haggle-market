const express = require('express');
const db = require('../db');
const { PLANS } = require('../config');
const notify = require('../services/notify');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();
router.use(requireAuth, requireRole('seller'));

function info(id) {
  const plan = db.prepare('SELECT plan FROM users WHERE id = ?').get(id).plan;
  const listings = db.prepare('SELECT COUNT(*) n FROM products WHERE seller_id = ? AND is_active = 1').get(id).n;
  const p = PLANS[plan];
  return { plan, listings, limit: p.limit, commission_pct: Math.round(p.commission * 100), price: p.price };
}
router.get('/me', (req, res) => res.json(info(req.user.id)));

// Test mode: switching plans takes no real payment
router.post('/upgrade', (req, res) => {
  const plan = req.body.plan;
  if (!PLANS[plan]) return res.status(400).json({ error: 'Unknown plan' });
  const cur = info(req.user.id);
  if (PLANS[plan].limit !== null && cur.listings > PLANS[plan].limit) {
    return res.status(400).json({ error: `Delete listings down to ${PLANS[plan].limit} before moving to the Free plan` });
  }
  db.prepare('UPDATE users SET plan = ? WHERE id = ?').run(plan, req.user.id);
  notify(req.user.id, `Your shop is now on the ${plan === 'pro' ? 'Pro' : 'Free'} plan.`);
  res.json(info(req.user.id));
});
module.exports = router;
