const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const payments = require('../services/payments');
const { placeOrder, markPaid, releaseOrder, expireUnpaid } = require('../services/orderService');
const { requireAuth, requireRole, wrap } = require('../middleware/auth');

const router = express.Router();

router.get('/config', (req, res) => res.json({ mode: payments.mode() }));

// Step 1: validate the cart, reserve stock, create the order (unpaid) and the Razorpay order
router.post('/create', requireAuth, requireRole('buyer'), wrap(async (req, res) => {
  const { items, address, coupon_code } = req.body;
  if (!Array.isArray(items) || !items.length || items.length > 50) return res.status(400).json({ error: 'Your cart is empty' });
  if (!address || !String(address).trim()) return res.status(400).json({ error: 'Please enter a delivery address' });
  expireUnpaid();
  for (const o of db.prepare("SELECT id FROM orders WHERE buyer_id = ? AND payment_status = 'pending'").all(req.user.id)) {
    releaseOrder(o.id, 'expired', true); // drop this buyer's earlier abandoned attempts
  }
  const mode = payments.mode();
  const r = placeOrder(req.user.id, items, String(address).trim(), mode, coupon_code);
  if (mode === 'mock') return res.status(201).json({ ...r, mode });
  try {
    const rz = await payments.createOrder(r.total * 100, `order_${r.order_id}`);
    db.prepare('UPDATE orders SET razorpay_order_id = ? WHERE id = ?').run(rz.id, r.order_id);
    res.status(201).json({ ...r, mode, key_id: process.env.RAZORPAY_KEY_ID, razorpay_order_id: rz.id, amount: r.total * 100 });
  } catch (e) {
    releaseOrder(r.order_id, 'expired', true);
    res.status(502).json({ error: 'Payment provider error: ' + e.message });
  }
}));

// Step 2: confirm the payment (signature check in Razorpay mode, instant in demo mode)
router.post('/verify', requireAuth, requireRole('buyer'), (req, res) => {
  const { order_id, razorpay_payment_id, razorpay_signature } = req.body;
  const o = db.prepare('SELECT * FROM orders WHERE id = ? AND buyer_id = ?').get(order_id, req.user.id);
  if (!o) return res.status(404).json({ error: 'Order not found' });
  if (o.payment_status === 'paid') return res.json({ ok: true, order_id: o.id });
  if (o.payment_status !== 'pending') return res.status(400).json({ error: 'This order has expired. Please check out again.' });
  let paymentId;
  if (payments.mode() === 'mock') {
    paymentId = 'mock_' + crypto.randomBytes(6).toString('hex');
  } else {
    if (!payments.verifySignature(o.razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
      return res.status(400).json({ error: 'Payment could not be verified' });
    }
    paymentId = razorpay_payment_id;
  }
  markPaid(o.id, paymentId);
  res.json({ ok: true, order_id: o.id });
});

module.exports = router;
