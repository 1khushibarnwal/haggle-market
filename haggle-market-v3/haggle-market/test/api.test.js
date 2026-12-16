// Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Must be set BEFORE the app is loaded: a throwaway database, a fixed secret, and demo payments.
// (Empty strings stop dotenv from filling these in from your real .env file.)
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'haggle-test-'));
process.env.DB_FILE = path.join(tmpDir, 'test.db');
process.env.JWT_SECRET = 'test-secret';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';

const app = require('../src/server');
let server;
let base;

// Small helper: call the API and return { status, body }
async function api(method, url, body, token) {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  server = app.listen(0); // port 0 = any free port, so tests never clash with `npm run dev`
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('health check responds ok', async () => {
  const r = await api('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
});

test('unknown API route returns a JSON 404', async () => {
  const r = await api('GET', '/api/does-not-exist');
  assert.equal(r.status, 404);
  assert.equal(r.body.error, 'Route not found');
});

test('payments run in demo mode during tests', async () => {
  const r = await api('GET', '/api/payments/config');
  assert.equal(r.body.mode, 'mock');
});

test('buyer can register, log in, and see their profile', async () => {
  const reg = await api('POST', '/api/auth/register', { name: 'Test Buyer', email: 'Test@Example.com', password: 'secret1' });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.user.role, 'buyer');
  assert.ok(reg.body.token);

  const login = await api('POST', '/api/auth/login', { email: 'test@example.com', password: 'secret1' });
  assert.equal(login.status, 200);

  const me = await api('GET', '/api/auth/me', undefined, login.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.user.name, 'Test Buyer');
});

test('registering the same email twice is rejected', async () => {
  const r = await api('POST', '/api/auth/register', { name: 'Again', email: 'test@example.com', password: 'secret1' });
  assert.equal(r.status, 409);
});

test('registration rejects a short password', async () => {
  const r = await api('POST', '/api/auth/register', { name: 'Shorty', email: 'short@example.com', password: '123' });
  assert.equal(r.status, 400);
});

test('nobody can self-register as admin', async () => {
  const r = await api('POST', '/api/auth/register', { name: 'Sneaky', email: 'sneaky@example.com', password: 'secret1', role: 'admin' });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, 'buyer');
});

test('wrong password is rejected', async () => {
  const r = await api('POST', '/api/auth/login', { email: 'test@example.com', password: 'wrong-password' });
  assert.equal(r.status, 401);
});

test('protected route without a token is rejected', async () => {
  const r = await api('GET', '/api/auth/me');
  assert.equal(r.status, 401);
});

test('product list is public and returns an array', async () => {
  const r = await api('GET', '/api/products');
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body));
});

// ---- Input validation (fixed in src/routes/auth.js) ----

test('registration trims the name', async () => {
  const r = await api('POST', '/api/auth/register', { name: '  Ann  ', email: 'ann@example.com', password: 'secret1' });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.name, 'Ann');
});

test('registration rejects a name made only of spaces', async () => {
  const r = await api('POST', '/api/auth/register', { name: '   ', email: 'blank@example.com', password: 'secret1' });
  assert.equal(r.status, 400);
});

test('registration with a non-text name returns 400', async () => {
  const r = await api('POST', '/api/auth/register', { name: 5, email: 'num@example.com', password: 'secret1' });
  assert.equal(r.status, 400);
});

test('registration with a non-text email returns 400', async () => {
  const r = await api('POST', '/api/auth/register', { name: 'List Email', email: ['list@example.com'], password: 'secret1' });
  assert.equal(r.status, 400);
});

test('registration enforces the 72-character password limit', async () => {
  const tooLong = await api('POST', '/api/auth/register', { name: 'Long', email: 'long1@example.com', password: 'a'.repeat(73) });
  assert.equal(tooLong.status, 400);
  const maxOk = await api('POST', '/api/auth/register', { name: 'Long', email: 'long2@example.com', password: 'a'.repeat(72) });
  assert.equal(maxOk.status, 201);
});

test('login with a non-text email returns 401', async () => {
  const r = await api('POST', '/api/auth/login', { email: 5, password: 'secret1' });
  assert.equal(r.status, 401);
});

test('login with a non-text password returns 401', async () => {
  const r = await api('POST', '/api/auth/login', { email: 'test@example.com', password: {} });
  assert.equal(r.status, 401);
});

test('login with an empty body returns 401', async () => {
  const r = await api('POST', '/api/auth/login', {});
  assert.equal(r.status, 401);
});

// ---- Changing a password ----

test('password change: bad input is rejected, a valid change works', async () => {
  const login = await api('POST', '/api/auth/login', { email: 'ann@example.com', password: 'secret1' });
  const token = login.body.token;

  const wrongCurrent = await api('POST', '/api/auth/password', { current: 'nope-nope', next: 'newpass1' }, token);
  assert.equal(wrongCurrent.status, 400);

  const numericCurrent = await api('POST', '/api/auth/password', { current: 5, next: 'newpass1' }, token);
  assert.equal(numericCurrent.status, 400);

  const numericNext = await api('POST', '/api/auth/password', { current: 'secret1', next: 123456 }, token);
  assert.equal(numericNext.status, 400);

  const shortNext = await api('POST', '/api/auth/password', { current: 'secret1', next: '123' }, token);
  assert.equal(shortNext.status, 400);

  const ok = await api('POST', '/api/auth/password', { current: 'secret1', next: 'newpass1' }, token);
  assert.equal(ok.status, 200);

  const oldPw = await api('POST', '/api/auth/login', { email: 'ann@example.com', password: 'secret1' });
  assert.equal(oldPw.status, 401);
  const newPw = await api('POST', '/api/auth/login', { email: 'ann@example.com', password: 'newpass1' });
  assert.equal(newPw.status, 200);
});

test('password change requires a token', async () => {
  const r = await api('POST', '/api/auth/password', { current: 'secret1', next: 'newpass1' });
  assert.equal(r.status, 401);
});