require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing. Check that your .env file exists in the project root.');
  process.exit(1);
}
require('./db'); // creates tables on startup

const app = express();
app.use(helmet({ contentSecurityPolicy: false })); // security headers
app.use(cors());
app.use(express.json({ limit: '4mb' }));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use(express.static(path.join(__dirname, '../public')));

app.get('/api/health', (req, res) => res.json({ ok: true }));
// Rate limits: slow down password guessing and bot spam
const limiter = (limit) => rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a few minutes and try again.' } });
app.use('/api/auth/login', limiter(30));
app.use('/api/auth/register', limiter(30));
app.use('/api/haggle', limiter(300));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/haggle', require('./routes/haggle'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/upload', require('./routes/upload'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/wishlist', require('./routes/wishlist'));
app.use('/api/plans', require('./routes/plans'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/coupons', require('./routes/coupons'));
app.use('/api/payments', limiter(100), require('./routes/payments'));
app.use('/api/chat', limiter(300), require('./routes/chat'));
setInterval(require('./services/orderService').expireUnpaid, 60 * 1000); // release abandoned checkouts
app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));

app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Haggle Market running at http://localhost:${port}`));
