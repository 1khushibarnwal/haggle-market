const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const notify = require('../services/notify');
const makeToken = (u) => jwt.sign({ id: u.id, role: u.role, name: u.name }, process.env.JWT_SECRET, { expiresIn: '7d' });

// Request bodies are JSON, so a field can arrive as a number, array or object. Only plain text is accepted.
const isText = (v) => typeof v === 'string';
// bcrypt only reads the first 72 bytes of a password, so longer ones are refused instead of silently cut.
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 72;

router.post('/register', (req, res) => {
  const { name, email, password, role } = req.body;
  const cleanName = isText(name) ? name.trim() : '';
  if (
    !cleanName || cleanName.length > 100 ||
    !isText(email) || email.length > 254 || !/^\S+@\S+$/.test(email) ||
    !isText(password) || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX
  ) {
    return res.status(400).json({ error: 'Name, a valid email and a password of 6 to 72 characters are required' });
  }
  const safeRole = role === 'seller' ? 'seller' : 'buyer'; // nobody can self-register as admin
  const approved = safeRole === 'seller' ? 0 : 1; // sellers wait for admin approval
  try {
    const info = db
      .prepare('INSERT INTO users (name, email, password_hash, role, approved) VALUES (?, ?, ?, ?, ?)')
      .run(cleanName, email.toLowerCase(), bcrypt.hashSync(password, 10), safeRole, approved);
    const user = { id: Number(info.lastInsertRowid), name: cleanName, role: safeRole, approved };
    notify(user.id, 'Welcome to Haggle Market! Your account is ready.');
    res.status(201).json({ token: makeToken(user), user });
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'That email is already registered' });
    throw e;
  }
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  // A missing or non-text value is treated like an empty one, so the answer stays the same "Wrong email or password".
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get((isText(email) ? email : '').toLowerCase());
  if (!u || !bcrypt.compareSync(isText(password) ? password : '', u.password_hash)) return res.status(401).json({ error: 'Wrong email or password' });
  res.json({ token: makeToken(u), user: { id: u.id, name: u.name, role: u.role, approved: u.approved } });
});

router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT id, name, role, approved, email_notifications FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(401).json({ error: 'Account not found' });
  res.json({ user });
});

router.post('/prefs', requireAuth, (req, res) => {
  db.prepare('UPDATE users SET email_notifications = ? WHERE id = ?').run(req.body.email_notifications ? 1 : 0, req.user.id);
  res.json({ ok: true });
});

router.post('/password', requireAuth, (req, res) => {
  const { current, next } = req.body;
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!u || !bcrypt.compareSync(isText(current) ? current : '', u.password_hash)) return res.status(400).json({ error: 'Current password is wrong' });
  if (!isText(next) || next.length < PASSWORD_MIN || next.length > PASSWORD_MAX) {
    return res.status(400).json({ error: 'New password must be 6 to 72 characters' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(next, 10), u.id);
  res.json({ ok: true });
});

module.exports = router;