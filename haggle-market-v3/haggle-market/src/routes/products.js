const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const { PLANS } = require('../config');

const BASE = `SELECT p.*, u.name AS seller_name,
  (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.product_id = p.id) AS avg_rating,
  (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id) AS review_count
  FROM products p JOIN users u ON u.id = p.seller_id WHERE p.is_active = 1`;

const publicProduct = ({ min_price, ...rest }) => rest; // never leak the secret minimum

function requireApproved(req, res, next) {
  const me = db.prepare('SELECT approved FROM users WHERE id = ?').get(req.user.id);
  if (!me || !me.approved) return res.status(403).json({ error: 'Your seller account is waiting for admin approval' });
  next();
}

router.get('/', (req, res) => {
  const { q, category } = req.query;
  let sql = BASE + ' AND p.stock > 0';
  const params = [];
  if (q) { sql += ' AND (p.title LIKE ? OR p.description LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
  if (category) { sql += ' AND p.category = ?'; params.push(category); }
  res.json(db.prepare(sql + ' ORDER BY p.id DESC LIMIT 100').all(...params).map(publicProduct));
});

router.get('/mine', requireAuth, requireRole('seller'), (req, res) => {
  res.json(db.prepare('SELECT * FROM products WHERE seller_id = ? AND is_active = 1 ORDER BY id DESC').all(req.user.id));
});

router.get('/:id', (req, res) => {
  const p = db.prepare(BASE + ' AND p.id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  res.json(publicProduct(p));
});

router.post('/', requireAuth, requireRole('seller'), requireApproved, (req, res) => {
  const { title, description, category, price, min_price, stock, image_url, haggle_enabled } = req.body;
  const plan = db.prepare('SELECT plan FROM users WHERE id = ?').get(req.user.id).plan;
  const lim = PLANS[plan].limit;
  if (lim !== null && db.prepare('SELECT COUNT(*) n FROM products WHERE seller_id = ? AND is_active = 1').get(req.user.id).n >= lim) {
    return res.status(403).json({ error: `The Free plan allows ${lim} listings. Upgrade to Pro for unlimited listings.` });
  }
  const priceNum = Number(price);
  if (!title || !(priceNum > 0)) return res.status(400).json({ error: 'A title and a positive price are required' });
  const minNum = min_price ? Number(min_price) : Math.round(priceNum * 0.7);
  if (!(minNum > 0) || minNum > priceNum) return res.status(400).json({ error: 'Minimum price must be between 1 and the price' });
  const info = db.prepare(`INSERT INTO products
    (seller_id, title, description, category, price, min_price, stock, image_url, haggle_enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    req.user.id, title, description || '', category || 'general', priceNum, minNum,
    Math.max(1, Number(stock) || 1),
    image_url || `https://picsum.photos/seed/${Date.now()}/600/400`,
    haggle_enabled === false ? 0 : 1
  );
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

router.put('/:id', requireAuth, requireRole('seller'), (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ? AND seller_id = ? AND is_active = 1').get(req.params.id, req.user.id);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  const n = { ...p, ...req.body };
  const price = Number(n.price), min = Number(n.min_price);
  if (!(price > 0) || !(min > 0) || min > price || !(Number(n.stock) >= 0)) return res.status(400).json({ error: 'Invalid price, minimum price or stock' });
  db.prepare(`UPDATE products SET title=?, description=?, category=?, price=?, min_price=?, stock=?, image_url=?, haggle_enabled=? WHERE id=?`)
    .run(n.title, n.description, n.category, price, min, Number(n.stock), n.image_url, n.haggle_enabled ? 1 : 0, p.id);
  res.json({ ok: true });
});

router.delete('/:id', requireAuth, requireRole('seller'), (req, res) => {
  const info = db.prepare('UPDATE products SET is_active = 0 WHERE id = ? AND seller_id = ?').run(req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Product not found' });
  res.json({ ok: true });
});

module.exports = router;
