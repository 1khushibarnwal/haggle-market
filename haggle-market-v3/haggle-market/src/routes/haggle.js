const express = require('express');
const db = require('../db');
const { requireAuth, requireRole, wrap } = require('../middleware/auth');
const { botSay, randomPersona } = require('../services/haggleBot');

const router = express.Router();
const MAX_ROUNDS = 5;
const getProduct = (id) => db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').get(id);
const getOwn = (id, buyerId) => db.prepare('SELECT * FROM haggles WHERE id = ? AND buyer_id = ?').get(id, buyerId);

router.post('/start', requireAuth, requireRole('buyer'), wrap(async (req, res) => {
  const product = getProduct(req.body.product_id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  if (!product.haggle_enabled || product.stock < 1) return res.status(400).json({ error: 'This product is not open for haggling' });
  const persona = randomPersona();
  const info = db.prepare('INSERT INTO haggles (product_id, buyer_id, persona, last_counter) VALUES (?, ?, ?, ?)')
    .run(product.id, req.user.id, persona, product.price);
  const message = await botSay({ persona, situation: 'greeting', product });
  res.status(201).json({ haggle_id: Number(info.lastInsertRowid), persona, listed_price: product.price, rounds_left: MAX_ROUNDS, message });
}));

router.post('/:id/offer', requireAuth, requireRole('buyer'), wrap(async (req, res) => {
  const haggle = getOwn(req.params.id, req.user.id);
  if (!haggle) return res.status(404).json({ error: 'Haggle not found' });
  if (haggle.status !== 'open') return res.status(400).json({ error: `This haggle is already ${haggle.status}` });
  const offer = Math.round(Number(req.body.offer));
  if (!(offer > 0)) return res.status(400).json({ error: 'Enter a valid offer' });

  const product = getProduct(haggle.product_id);
  const rounds = haggle.rounds + 1;
  const base = { persona: haggle.persona, product, offer };

  if (offer >= product.min_price) { // good enough: deal
    const agreed = Math.min(offer, product.price);
    db.prepare("UPDATE haggles SET status='accepted', rounds=?, agreed_price=? WHERE id=?").run(rounds, agreed, haggle.id);
    return res.json({ status: 'accepted', agreed_price: agreed, message: await botSay({ ...base, situation: 'accepted', agreed }) });
  }
  if (rounds >= MAX_ROUNDS) { // out of rounds: walk away
    db.prepare("UPDATE haggles SET status='rejected', rounds=? WHERE id=?").run(rounds, haggle.id);
    return res.json({ status: 'rejected', message: await botSay({ ...base, situation: 'rejected' }) });
  }
  const insulting = offer < product.price * 0.5;
  let counter = haggle.last_counter;
  if (!insulting) {
    const gap = haggle.last_counter - product.min_price;
    const floor = product.min_price + Math.ceil(product.min_price * 0.02);
    counter = Math.min(haggle.last_counter, Math.max(floor, haggle.last_counter - Math.ceil(gap * 0.4)));
  }
  db.prepare('UPDATE haggles SET rounds=?, last_counter=? WHERE id=?').run(rounds, counter, haggle.id);
  const message = await botSay({ ...base, situation: insulting ? 'insulted' : 'counter', counter });
  res.json({ status: 'open', counter, rounds_left: MAX_ROUNDS - rounds, message });
}));

router.post('/:id/accept', requireAuth, requireRole('buyer'), wrap(async (req, res) => {
  const haggle = getOwn(req.params.id, req.user.id);
  if (!haggle) return res.status(404).json({ error: 'Haggle not found' });
  if (haggle.status !== 'open') return res.status(400).json({ error: `This haggle is already ${haggle.status}` });
  const product = getProduct(haggle.product_id);
  db.prepare("UPDATE haggles SET status='accepted', agreed_price=? WHERE id=?").run(haggle.last_counter, haggle.id);
  const message = await botSay({ persona: haggle.persona, product, situation: 'accepted', agreed: haggle.last_counter });
  res.json({ status: 'accepted', agreed_price: haggle.last_counter, message });
}));

module.exports = router;
