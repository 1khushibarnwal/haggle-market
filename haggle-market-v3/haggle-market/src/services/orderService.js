const db = require('../db');
const { PLANS } = require('../config');
const notify = require('./notify');

// A haggled deal can only be turned into an order within this many hours of the haggle starting.
const DEAL_VALID_HOURS = 24;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Creates an UNPAID order and reserves stock. One transaction: if anything fails, nothing is saved.
const placeOrder = db.transaction((buyerId, items, address, method, couponCode) => {
  const lines = [];
  let total = 0;
  for (const it of items) {
    const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    const p = db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').get(it.product_id);
    if (!p) throw new HttpError(404, 'A product in your cart is no longer available');
    if (p.stock < qty) throw new HttpError(400, `Not enough stock for "${p.title}"`);
    let unitPrice = p.price, haggleId = null;
    if (it.haggle_id) {
      const h = db.prepare("SELECT *, created_at < datetime('now', ?) AS expired FROM haggles WHERE id = ?")
        .get(`-${DEAL_VALID_HOURS} hours`, it.haggle_id);
      if (!(h && h.status === 'accepted' && h.buyer_id === buyerId && h.product_id === p.id && qty === 1)) {
        throw new HttpError(400, `The haggled deal for "${p.title}" is invalid or already used`);
      }
      if (h.expired) {
        throw new HttpError(400, `Your haggled deal for "${p.title}" has expired. Please haggle again.`);
      }
      if (h.agreed_price < p.min_price) { // the seller raised their lowest price after the deal was struck
        throw new HttpError(400, `The seller has changed the price of "${p.title}", so your haggled deal is no longer valid. Please haggle again.`);
      }
      unitPrice = h.agreed_price;
      haggleId = h.id;
      db.prepare("UPDATE haggles SET status='used' WHERE id=?").run(h.id);
    }
    db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(qty, p.id);
    const line = unitPrice * qty;
    total += line;
    const rate = PLANS[db.prepare('SELECT plan FROM users WHERE id = ?').get(p.seller_id).plan].commission;
    lines.push({ product_id: p.id, seller_id: p.seller_id, qty, unitPrice, haggleId, commission: Math.round(line * rate) });
  }
  let discount = 0, code = null;
  if (couponCode) { // platform-funded discount: sellers still earn their full price
    const c = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(String(couponCode).trim().toUpperCase());
    if (!c || (c.max_uses && c.uses >= c.max_uses)) throw new HttpError(400, 'That coupon is not valid');
    discount = Math.round((total * c.percent) / 100);
    code = c.code;
    db.prepare('UPDATE coupons SET uses = uses + 1 WHERE id = ?').run(c.id);
  }
  const order = db.prepare("INSERT INTO orders (buyer_id, total, address, payment_method, discount, coupon_code, payment_status) VALUES (?, ?, ?, ?, ?, ?, 'pending')")
    .run(buyerId, total - discount, address, method, discount, code);
  for (const l of lines) {
    db.prepare('INSERT INTO order_items (order_id, product_id, seller_id, quantity, unit_price, commission, haggle_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(order.lastInsertRowid, l.product_id, l.seller_id, l.qty, l.unitPrice, l.commission, l.haggleId);
  }
  return { order_id: Number(order.lastInsertRowid), total: total - discount, discount };
});

// Payment confirmed: unlock the order for sellers and notify everyone. Safe to call twice.
function markPaid(orderId, paymentId) {
  const info = db.prepare("UPDATE orders SET payment_status='paid', payment_id=? WHERE id=? AND payment_status='pending'").run(paymentId, orderId);
  if (!info.changes) return false;
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  notify(o.buyer_id, `Payment received for order #${orderId} (\u20b9${o.total}). The sellers have been notified.`);
  const items = db.prepare('SELECT oi.*, p.title FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?').all(orderId);
  for (const it of items) notify(it.seller_id, `New order #${orderId}: ${it.quantity} x "${it.title}" at \u20b9${it.unit_price}`);
  return true;
}

// Cancel/expire/refund: puts stock back, frees the coupon use, and (for unpaid orders) re-opens the haggled deal.
const releaseOrder = db.transaction((orderId, status, restoreHaggle) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!o || !['pending', 'paid'].includes(o.payment_status)) return false;
  for (const it of db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId)) {
    db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.quantity, it.product_id);
    if (restoreHaggle && it.haggle_id) db.prepare("UPDATE haggles SET status='accepted' WHERE id = ? AND status='used'").run(it.haggle_id);
  }
  if (o.coupon_code) db.prepare('UPDATE coupons SET uses = MAX(0, uses - 1) WHERE code = ?').run(o.coupon_code);
  db.prepare('UPDATE orders SET payment_status = ? WHERE id = ?').run(status, orderId);
  return true;
});

// Unpaid orders older than 15 minutes are released so stock isn't held forever
function expireUnpaid() {
  for (const o of db.prepare("SELECT id FROM orders WHERE payment_status = 'pending' AND created_at < datetime('now', '-15 minutes')").all()) {
    releaseOrder(o.id, 'expired', true);
  }
}

module.exports = { HttpError, placeOrder, markPaid, releaseOrder, expireUnpaid };