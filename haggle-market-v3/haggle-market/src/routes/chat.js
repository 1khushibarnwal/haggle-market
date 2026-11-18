const express = require('express');
const db = require('../db');
const notify = require('../services/notify');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

// Buyer opens (or re-opens) a conversation with the seller of a product
router.post('/start', requireRole('buyer'), (req, res) => {
  const p = db.prepare('SELECT id, seller_id FROM products WHERE id = ? AND is_active = 1').get(req.body.product_id);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  let c = db.prepare('SELECT id FROM conversations WHERE product_id = ? AND buyer_id = ?').get(p.id, req.user.id);
  if (!c) {
    const i = db.prepare('INSERT INTO conversations (product_id, buyer_id, seller_id) VALUES (?, ?, ?)').run(p.id, req.user.id, p.seller_id);
    c = { id: Number(i.lastInsertRowid) };
  }
  res.json({ id: c.id });
});

router.get('/', (req, res) => {
  const me = req.user.id;
  res.json(db.prepare(`SELECT c.id, p.title AS product_title,
    CASE WHEN c.buyer_id = @me THEN s.name ELSE b.name END AS other_name,
    (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
    (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != @me AND m.is_read = 0) AS unread
    FROM conversations c JOIN products p ON p.id = c.product_id
    JOIN users b ON b.id = c.buyer_id JOIN users s ON s.id = c.seller_id
    WHERE c.buyer_id = @me OR c.seller_id = @me
    ORDER BY (SELECT MAX(id) FROM messages m WHERE m.conversation_id = c.id) DESC, c.id DESC`).all({ me }));
});

const getConv = (id, me) => db.prepare(`SELECT c.*, p.title AS product_title, b.name AS buyer_name, s.name AS seller_name
  FROM conversations c JOIN products p ON p.id = c.product_id JOIN users b ON b.id = c.buyer_id JOIN users s ON s.id = c.seller_id
  WHERE c.id = ? AND (c.buyer_id = ? OR c.seller_id = ?)`).get(id, me, me);

router.get('/:id', (req, res) => {
  const c = getConv(req.params.id, req.user.id);
  if (!c) return res.status(404).json({ error: 'Conversation not found' });
  db.prepare('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?').run(c.id, req.user.id);
  const messages = db.prepare('SELECT id, sender_id, body, created_at FROM messages WHERE conversation_id = ? ORDER BY id').all(c.id)
    .map((m) => ({ id: m.id, body: m.body, created_at: m.created_at, mine: m.sender_id === req.user.id }));
  res.json({ product_id: c.product_id, product_title: c.product_title, other_name: c.buyer_id === req.user.id ? c.seller_name : c.buyer_name, messages });
});

router.post('/:id', (req, res) => {
  const c = getConv(req.params.id, req.user.id);
  if (!c) return res.status(404).json({ error: 'Conversation not found' });
  const body = String(req.body.body || '').trim().slice(0, 1000);
  if (!body) return res.status(400).json({ error: 'Type a message first' });
  db.prepare('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)').run(c.id, req.user.id, body);
  const other = c.buyer_id === req.user.id ? c.seller_id : c.buyer_id;
  notify(other, `New message from ${req.user.name} about "${c.product_title}"`, { email: false });
  res.status(201).json({ ok: true });
});

module.exports = router;
