const express = require('express');
const db = require('../db');
const payments = require('../services/payments');
const notify = require('../services/notify');
const { releaseOrder } = require('../services/orderService');
const { requireAuth, requireRole, wrap } = require('../middleware/auth');

const router = express.Router();

router.get('/mine', requireAuth, requireRole('buyer'), (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE buyer_id = ? ORDER BY id DESC').all(req.user.id);
  const stmt = db.prepare('SELECT oi.*, p.title FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?');
  res.json(orders.map((o) => ({ ...o, items: stmt.all(o.id) })));
});

// Sellers only ever see PAID orders
const SELLER_ROWS = `FROM order_items oi JOIN products p ON p.id = oi.product_id
  JOIN orders o ON o.id = oi.order_id JOIN users u ON u.id = o.buyer_id
  WHERE oi.seller_id = ? AND o.payment_status = 'paid'`;

router.get('/seller', requireAuth, requireRole('seller'), (req, res) => {
  res.json(db.prepare(`SELECT oi.*, p.title, o.address, u.name AS buyer_name, o.created_at ${SELLER_ROWS} ORDER BY oi.id DESC`).all(req.user.id));
});

router.get('/seller.csv', requireAuth, requireRole('seller'), (req, res) => {
  const rows = db.prepare(`SELECT oi.id, o.created_at, p.title, oi.quantity, oi.unit_price, oi.commission, oi.status, u.name AS buyer, o.address ${SELLER_ROWS} ORDER BY oi.id DESC`).all(req.user.id);
  // quote every cell, and defuse spreadsheet formulas (=, +, -, @)
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = ['Item', 'Date', 'Product', 'Qty', 'Unit price', 'Commission', 'Status', 'Buyer', 'Address'];
  const lines = [head.map(cell).join(',')].concat(rows.map((r) => Object.values(r).map(cell).join(',')));
  res.type('text/csv').attachment('orders.csv').send(lines.join('\n'));
});

router.patch('/items/:id/ship', requireAuth, requireRole('seller'), (req, res) => {
  const info = db.prepare(`UPDATE order_items SET status='shipped' WHERE id = ? AND seller_id = ? AND status='placed'
    AND order_id IN (SELECT id FROM orders WHERE payment_status = 'paid')`).run(req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Item not found or already shipped' });
  const it = db.prepare('SELECT p.title, o.buyer_id FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN orders o ON o.id = oi.order_id WHERE oi.id = ?').get(req.params.id);
  notify(it.buyer_id, `Your item "${it.title}" has been shipped.`);
  res.json({ ok: true });
});

router.patch('/items/:id/deliver', requireAuth, requireRole('buyer'), (req, res) => {
  const info = db.prepare(`UPDATE order_items SET status='delivered' WHERE id = ? AND status='shipped'
    AND order_id IN (SELECT id FROM orders WHERE buyer_id = ?)`).run(req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Item not found or not shipped yet' });
  res.json({ ok: true });
});

// Cancel: unpaid orders just release stock. Paid orders are refunded, but only before anything ships.
router.post('/:id/cancel', requireAuth, requireRole('buyer'), wrap(async (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ? AND buyer_id = ?').get(req.params.id, req.user.id);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (!['pending', 'paid'].includes(o.payment_status)) return res.status(400).json({ error: 'This order cannot be cancelled' });
  if (db.prepare("SELECT COUNT(*) n FROM order_items WHERE order_id = ? AND status != 'placed'").get(o.id).n) {
    return res.status(400).json({ error: 'Part of this order has already shipped, so it can no longer be cancelled' });
  }
  if (o.payment_status === 'pending') {
    releaseOrder(o.id, 'cancelled', true);
    return res.json({ message: 'Order cancelled. You were not charged.' });
  }
  try {
    if (o.payment_id && !o.payment_id.startsWith('mock_')) await payments.refund(o.payment_id, o.total * 100);
  } catch (e) {
    return res.status(502).json({ error: 'The refund failed, so the order was not cancelled: ' + e.message });
  }
  const items = db.prepare('SELECT oi.seller_id, p.title FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?').all(o.id);
  releaseOrder(o.id, 'refunded', false);
  notify(o.buyer_id, `Order #${o.id} was cancelled. A refund of \u20b9${o.total} is on its way to your original payment method.`);
  for (const it of items) notify(it.seller_id, `Order #${o.id} was cancelled: "${it.title}" is back in stock.`);
  res.json({ message: `Order cancelled. \u20b9${o.total} will be refunded to your original payment method.` });
}));

module.exports = router;
