const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();
router.use(requireAuth, requireRole('buyer'));

router.get('/', (req, res) => {
  res.json(db.prepare(`SELECT p.id, p.title, p.price, p.image_url FROM wishlist w
    JOIN products p ON p.id = w.product_id WHERE w.user_id = ? AND p.is_active = 1 ORDER BY w.rowid DESC`).all(req.user.id));
});
// Toggle: saves the product, or removes it if already saved
router.post('/:productId', (req, res) => {
  const p = db.prepare('SELECT id FROM products WHERE id = ? AND is_active = 1').get(req.params.productId);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  const del = db.prepare('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?').run(req.user.id, p.id);
  if (del.changes) return res.json({ saved: false });
  db.prepare('INSERT INTO wishlist (user_id, product_id) VALUES (?, ?)').run(req.user.id, p.id);
  res.json({ saved: true });
});
module.exports = router;
