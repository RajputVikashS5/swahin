const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { requireUser } = require('../middleware/auth');
const {
  buildOrderQuote, commitOrder, persistUserContact,
  reserveStockForQuote
} = require('../services/orderService');
const { enqueueOutboxEvent } = require('../utils/outboxEvent');
const Order = require('../models/Order');
const PendingPayment = require('../models/PendingPayment');
const InventoryReservation = require('../models/InventoryReservation');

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
const dbReady = () => mongoose.connection.readyState === 1;

// Reservation TTL in milliseconds (15 minutes)
const RESERVATION_TTL_MS = 15 * 60 * 1000;

router.get('/api/payments/razorpay/config', (req, res) => res.json({
  enabled: razorpayReady(),
  keyId: razorpayReady() ? process.env.RAZORPAY_KEY_ID : ''
}));

router.post('/api/payments/razorpay/order', requireUser, async (req, res) => {
  if (!razorpayReady()) return res.status(503).json({ error: 'Online payment is not configured. Add Razorpay test/live keys in .env.' });
  if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

  try {
    const quote = await buildOrderQuote(req.body?.items, req.body?.customer, req.body?.coupon);
    const amount = Math.round(quote.total * 100);
    if (amount < 100) return res.status(400).json({ error: 'Razorpay payments must be at least ₹1.' });

    const receipt = 'swah_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const rr = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, currency: 'INR', receipt, notes: { store: 'SWAH.IN' } })
    });
    const data = await rr.json().catch(() => ({}));
    if (!rr.ok) throw new Error(data.error?.description || 'Razorpay could not create the payment order. Check your API keys.');

    const internalId = 'SW' + Date.now().toString().slice(-8) + crypto.randomBytes(3).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + RESERVATION_TTL_MS);

    // Reserve stock atomically so concurrent checkouts cannot oversell
    const reservedOk = await reserveStockForQuote(quote.items, internalId, expiresAt);
    if (!reservedOk) {
      return res.status(409).json({ error: 'One or more items in your order are out of stock. Please adjust your cart.' });
    }

    // Persist the pending payment in MongoDB (replaces payment-pending.json)
    await PendingPayment.create({
      razorpayOrderId: data.id,
      internalId,
      userId: req.user?.id || null,
      quote,
      status: 'pending',
      expiresAt
    });

    await persistUserContact(req.user?.id || null, quote.customer);

    res.json({
      ok: true,
      keyId: process.env.RAZORPAY_KEY_ID,
      razorpayOrderId: data.id,
      amount: data.amount,
      currency: data.currency,
      storeOrderId: internalId,
      reserved: reservedOk,
      quote: {
        subtotal: quote.subtotal,
        shipping: quote.shipping,
        discount: quote.discount,
        total: quote.total
      }
    });
  } catch (e) {
    res.status(e.statusCode || 502).json({ error: e.message || 'Could not start Razorpay checkout' });
  }
});

router.post('/api/payments/razorpay/verify', requireUser, async (req, res) => {
  if (!razorpayReady()) return res.status(503).json({ error: 'Razorpay is not configured on this server.' });
  if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

  try {
    const orderId = String(req.body?.razorpay_order_id || '');
    const paymentId = String(req.body?.razorpay_payment_id || '');
    const signature = String(req.body?.razorpay_signature || '');
    if (!orderId || !paymentId || !signature) return res.status(400).json({ error: 'Payment verification details are incomplete.' });

    // Idempotency guard: if a paid order already exists for this Razorpay order, return it
    const existing = await Order.findOne({ razorpayOrderId: orderId, paymentStatus: 'Paid' });
    if (existing) return res.json({ ok: true, orderId: existing.id, total: existing.total, paymentStatus: 'Paid' });

    // Load the pending payment from MongoDB
    const draft = await PendingPayment.findOne({ razorpayOrderId: orderId, status: 'pending' });
    if (!draft) return res.status(404).json({ error: 'Payment order not found or it has expired. Please contact support before retrying.' });
    if (draft.userId && String(draft.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Not authorized to verify this payment session.' });
    }

    const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`).digest('hex');
    if (!secureEqualsHex(expected, signature)) {
      return res.status(400).json({ error: 'Payment signature could not be verified. The order has not been confirmed.' });
    }

    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const pr = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${auth}` }
    });
    const payment = await pr.json().catch(() => ({}));
    if (!pr.ok || payment.order_id !== orderId) {
      return res.status(400).json({ error: 'Payment details could not be confirmed with Razorpay.' });
    }
    if (payment.status !== 'captured') {
      return res.status(409).json({ error: 'Payment is not captured yet. Please do not place the order again; contact support if money was debited.' });
    }

    // Commit the order (converts reserved stock to confirmed sale atomically)
    const order = await commitOrder(draft.quote, {
      paymentMethod: 'Razorpay',
      paymentStatus: 'Paid',
      status: 'New',
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      allowOversell: true,
      reserved: true,
      orderId: draft.internalId,
      userId: draft.userId || req.user?.id || null
    });

    // Mark pending payment completed and confirm the reservation record with confirmedOrderId
    await PendingPayment.updateOne({ _id: draft._id }, { $set: { status: 'completed' } });
    await InventoryReservation.updateMany(
      { cartId: draft.internalId, status: 'active' },
      { $set: { status: 'confirmed', confirmedOrderId: order.id } }
    );

    // Queue notification emails (outbox pattern — reliable delivery + retry).
    // The legacy verify path didn't enqueue order.placed before, so do it here
    // with the same dedupe keys as the new checkout flow to prevent duplicates.
    await enqueueOutboxEvent('order.placed', `order.placed:${order.id}:Razorpay`, {
      orderId: order.id,
      userId: draft.userId || req.user?.id || null,
      customer: draft.quote.customer,
      total: order.total,
      paymentMethod: 'Razorpay'
    });
    await enqueueOutboxEvent('admin.new_order', `admin.new_order:${order.id}:Razorpay`, {
      orderId: order.id,
      userId: draft.userId || req.user?.id || null,
      customer: draft.quote.customer,
      total: order.total,
      paymentMethod: 'Razorpay'
    });
    await enqueueOutboxEvent('payment.success', `payment.success:${orderId}`, {
      orderId: order.id,
      userId: draft.userId || req.user?.id || null,
      customer: draft.quote.customer,
      total: order.total,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      paymentMethod: 'Razorpay'
    });

    res.json({ ok: true, orderId: order.id, total: order.total, paymentStatus: 'Paid' });
  } catch (e) {
    res.status(e.statusCode || 502).json({ error: e.message || 'Payment verification failed' });
  }
});

module.exports = router;