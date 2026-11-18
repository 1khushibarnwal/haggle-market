const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

// Seller earnings (after commission) for the last 14 days, plus top products
router.get('/seller', requireAuth, requireRole('seller'), (req, res) => {
  const rows = db.prepare(`SELECT substr(o.created_at, 1, 10) AS d, SUM(oi.unit_price * oi.quantity - oi.commission) AS r
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE oi.seller_id = ? AND o.payment_status = 'paid' AND o.created_at >= datetime('now', '-14 days') GROUP BY d`).all(req.user.id);
  const byDay = Object.fromEntries(rows.map((x) => [x.d, x.r]));
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const date = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
    days.push({ date, revenue: byDay[date] || 0 });
  }
  const top = db.prepare(`SELECT p.title, SUM(oi.quantity) AS units, SUM(oi.unit_price * oi.quantity) AS revenue
    FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN orders o ON o.id = oi.order_id
    WHERE oi.seller_id = ? AND o.payment_status = 'paid'
    GROUP BY p.id ORDER BY revenue DESC LIMIT 3`).all(req.user.id);
  res.json({ days, top });
});
module.exports = router;
