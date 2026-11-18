const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const notify = require('../services/notify');
router.use(requireAuth, requireRole('admin'));

router.get('/stats', (req, res) => {
  const one = (sql) => db.prepare(sql).get().n;
  res.json({
    users: one("SELECT COUNT(*) n FROM users WHERE role != 'admin'"),
    products: one('SELECT COUNT(*) n FROM products WHERE is_active = 1'),
    orders: one("SELECT COUNT(*) n FROM orders WHERE payment_status = 'paid'"),
    sales: one("SELECT COALESCE(SUM(total), 0) n FROM orders WHERE payment_status = 'paid'"),
    commission: one("SELECT COALESCE(SUM(oi.commission), 0) n FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.payment_status = 'paid'"),
    discounts: one("SELECT COALESCE(SUM(discount), 0) n FROM orders WHERE payment_status = 'paid'"),
    refunds: one("SELECT COALESCE(SUM(total), 0) n FROM orders WHERE payment_status = 'refunded'"),
  });
});

router.get('/sellers', (req, res) => {
  res.json(db.prepare("SELECT id, name, email, approved FROM users WHERE role = 'seller' ORDER BY approved, id DESC").all());
});

router.post('/sellers/:id/approve', (req, res) => {
  const info = db.prepare("UPDATE users SET approved = 1 WHERE id = ? AND role = 'seller'").run(req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'Seller not found' });
  notify(Number(req.params.id), 'Your seller account was approved. You can now list products.');
  res.json({ ok: true });
});

router.get('/products', (req, res) => {
  res.json(db.prepare(`SELECT p.id, p.title, p.price, p.stock, u.name AS seller_name FROM products p
    JOIN users u ON u.id = p.seller_id WHERE p.is_active = 1 ORDER BY p.id DESC`).all());
});

router.delete('/products/:id', (req, res) => {
  db.prepare('UPDATE products SET is_active = 0 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

router.get('/orders', (req, res) => {
  res.json(db.prepare(`SELECT o.*, u.name AS buyer_name FROM orders o JOIN users u ON u.id = o.buyer_id ORDER BY o.id DESC LIMIT 50`).all());
});

router.get('/coupons', (req, res) => res.json(db.prepare('SELECT * FROM coupons ORDER BY id DESC').all()));
router.post('/coupons', (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  const percent = Math.round(Number(req.body.percent));
  const max = Math.max(0, Math.round(Number(req.body.max_uses) || 0));
  if (!/^[A-Z0-9]{3,20}$/.test(code) || !(percent >= 1 && percent <= 90)) {
    return res.status(400).json({ error: 'Use a code of 3-20 letters or numbers and a discount of 1-90 percent' });
  }
  try {
    db.prepare('INSERT INTO coupons (code, percent, max_uses) VALUES (?, ?, ?)').run(code, percent, max);
    res.status(201).json({ ok: true });
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'That code already exists' });
    throw e;
  }
});
router.delete('/coupons/:id', (req, res) => {
  db.prepare('UPDATE coupons SET active = 0 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

router.get('/emails', (req, res) => {
  res.json(db.prepare('SELECT id, to_email, subject, status, created_at FROM emails ORDER BY id DESC LIMIT 15').all());
});

module.exports = router;
