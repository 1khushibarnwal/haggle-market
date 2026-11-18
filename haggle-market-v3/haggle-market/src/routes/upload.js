const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const dir = path.join(__dirname, '../../uploads');
fs.mkdirSync(dir, { recursive: true });

// body: { data: "data:image/png;base64,...." }  (PNG, JPG or WEBP, up to 2 MB)
router.post('/', requireAuth, requireRole('seller'), (req, res) => {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(req.body.data || '');
  if (!m) return res.status(400).json({ error: 'Upload a PNG, JPG or WEBP image' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 2 * 1024 * 1024) return res.status(400).json({ error: 'Image must be under 2 MB' });
  const name = crypto.randomBytes(8).toString('hex') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  fs.writeFileSync(path.join(dir, name), buf);
  res.json({ url: '/uploads/' + name });
});

module.exports = router;
