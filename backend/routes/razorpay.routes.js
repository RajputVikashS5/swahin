const express = require('express');
const crypto = require('crypto');
const { requireUser } = require('../middleware/auth');
const { buildOrderQuote, commitOrder, persistUserContact } = require('../services/orderService');
const { sendOrderConfirmation } = require('../utils/emailService');
const { read, save } = require('../utils/catalog');
const Order = require('../models/Order');

const router = express.Router();

function secureEqualsHex(a, b) {
  try {
    const aa = Buffer.from(String(a), 'hex'), bb = Buffer.from(String(b), 'hex');
    return aa.length === bb.length && aa.length > 0 && crypto.timingSafeEqual(aa, bb);
  } catch {
    return false;
  }
}

const razorpayReady = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

router.get('/api/payments/razorpay/config', (req, res) => res.json({ enabled: razorpayReady(), keyId: razorpayReady() ? process.env.RAZORPAY_KEY_ID : '' }));

router.post('/api/payments/razorpay/order', requireUser, async (req, res) => {
  if (!razorpayReady()) return res.status(503).json({ error: 'Online payment is not configured. Add Razorpay test/live keys in .env.' });
  try {
    const quote = buildOrderQuote(req.body?.items, req.body?.customer, req.body?.coupon);
    const amount = Math.round(quote.total * 100); if (amount < 100) return res.status(400).json({ error: 'Razorpay payments must be at least ₹1.' });
    const receipt = 'swah_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const rr = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ amount, currency: 'INR', receipt, notes: { store: 'SWAH.IN' } }) });
    const data = await rr.json().catch(() => ({})); if (!rr.ok) throw new Error(data.error?.description || 'Razorpay could not create the payment order. Check your API keys.');
    const pending = read('payment-pending.json', []); const internalId = 'SW' + Date.now().toString().slice(-8);
    pending.unshift({ id: internalId, razorpayOrderId: data.id, userId: req.user?.id || null, createdAt: new Date().toISOString(), quote }); save('payment-pending.json', pending);
    await persistUserContact(req.user?.id || null, quote.customer);
    res.json({ ok: true, keyId: process.env.RAZORPAY_KEY_ID, razorpayOrderId: data.id, amount: data.amount, currency: data.currency, storeOrderId: internalId, quote: { subtotal: quote.subtotal, shipping: quote.shipping, discount: quote.discount, total: quote.total } });
  } catch (e) { res.status(e.statusCode || 502).json({ error: e.message || 'Could not start Razorpay checkout' }); }
});

router.post('/api/payments/razorpay/verify', requireUser, async (req, res) => {
  if (!razorpayReady()) return res.status(503).json({ error: 'Razorpay is not configured on this server.' });
  try {
    const orderId = String(req.body?.razorpay_order_id || ''), paymentId = String(req.body?.razorpay_payment_id || ''), signature = String(req.body?.razorpay_signature || '');
    if (!orderId || !paymentId || !signature) return res.status(400).json({ error: 'Payment verification details are incomplete.' });
    const existing = await Order.findOne({ razorpayOrderId: orderId, paymentStatus: 'Paid' });
    if (existing) return res.json({ ok: true, orderId: existing.id, total: existing.total, paymentStatus: 'Paid' });
    const pending = read('payment-pending.json', []); const draft = pending.find(x => x.razorpayOrderId === orderId);
    if (!draft) return res.status(404).json({ error: 'Payment order not found or it has expired. Please contact support before retrying.' });
    const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
    if (!secureEqualsHex(expected, signature)) return res.status(400).json({ error: 'Payment signature could not be verified. The order has not been confirmed.' });
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const pr = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, { headers: { Authorization: `Basic ${auth}` } });
    const payment = await pr.json().catch(() => ({}));
    if (!pr.ok || payment.order_id !== orderId) return res.status(400).json({ error: 'Payment details could not be confirmed with Razorpay.' });
    if (payment.status !== 'captured') return res.status(409).json({ error: 'Payment is not captured yet. Please do not place the order again; contact support if money was debited.' });
    const order = await commitOrder(draft.quote, { paymentMethod: 'Razorpay', paymentStatus: 'Paid', status: 'New', razorpayOrderId: orderId, razorpayPaymentId: paymentId, allowOversell: true, orderId: draft.id, userId: draft.userId || req.user?.id || null });
    save('payment-pending.json', pending.filter(x => x.razorpayOrderId !== orderId));
    // Send prepaid order confirmation email (non-blocking)
    sendOrderConfirmation(order).catch(err => console.error('Email failed but order succeeded:', err.message));
    res.json({ ok: true, orderId: order.id, total: order.total, paymentStatus: 'Paid' });
  } catch (e) { res.status(e.statusCode || 502).json({ error: e.message || 'Payment verification failed' }); }
});

module.exports = router;
