const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/:productId', (req, res) => {
  res.json(db.prepare(`SELECT r.id, r.rating, r.comment, r.created_at, u.name AS buyer_name
    FROM reviews r JOIN users u ON u.id = r.buyer_id WHERE r.product_id = ? ORDER BY r.id DESC`).all(req.params.productId));
});

// Only buyers whose order for this product was delivered can review, once per product.
router.post('/', requireAuth, requireRole('buyer'), (req, res) => {
  const { product_id, comment } = req.body;
  const rating = Math.round(Number(req.body.rating));
  if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'Choose a rating from 1 to 5' });
  const bought = db.prepare(`SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.buyer_id = ? AND oi.product_id = ? AND oi.status = 'delivered'`).get(req.user.id, product_id);
  if (!bought) return res.status(403).json({ error: 'You can review a product once it has been delivered to you' });
  try {
    db.prepare('INSERT INTO reviews (product_id, buyer_id, rating, comment) VALUES (?, ?, ?, ?)')
      .run(product_id, req.user.id, rating, String(comment || '').slice(0, 500));
    res.status(201).json({ ok: true });
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'You already reviewed this product' });
    throw e;
  }
});

module.exports = router;
