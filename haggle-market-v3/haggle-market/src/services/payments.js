const crypto = require('crypto');

// "razorpay" when both keys are in .env, otherwise "mock" (demo mode, no money moves)
const mode = () => (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? 'razorpay' : 'mock');

// Razorpay signs "order_id|payment_id" with your secret; we recompute it to prove the payment is genuine.
function verifySignature(orderId, paymentId, signature, secret = process.env.RAZORPAY_KEY_SECRET) {
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex'));
  const given = Buffer.from(String(signature || ''));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

async function api(path, body) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const r = await fetch('https://api.razorpay.com/v1' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Basic ' + auth },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error?.description || `Razorpay error ${r.status}`);
  return d;
}

module.exports = {
  mode,
  verifySignature,
  createOrder: (amountPaise, receipt) => api('/orders', { amount: amountPaise, currency: 'INR', receipt }),
  refund: (paymentId, amountPaise) => api(`/payments/${paymentId}/refund`, { amount: amountPaise }),
};
