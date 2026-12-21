const express = require('express');
const mongoose = require('mongoose');
const crypto = require('crypto');
const { requireUser } = require('../middleware/auth');
const checkoutService = require('../services/checkoutService');
const { releaseStockReservation } = require('../services/orderService');
const { enqueueOutboxEvent } = require('../utils/outboxEvent');
const PendingPayment = require('../models/PendingPayment');
const Order = require('../models/Order');
const InventoryReservation = require('../models/InventoryReservation');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

function secureEqualsHex(a, b) {
  try {
    const aa = Buffer.from(String(a), 'hex'), bb = Buffer.from(String(b), 'hex');
    return aa.length === bb.length && aa.length > 0 && crypto.timingSafeEqual(aa, bb);
  } catch {
    return false;
  }
}

/**
 * POST /api/checkout/validate
 * Validate the cart before starting a checkout session
 */
router.post('/validate', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const { address, coupon, paymentMethod = 'COD' } = req.body || {};
    if (!address || !address.name || !address.pin) {
      return res.status(400).json({ error: 'Delivery address with name and PIN code is required.' });
    }

    const { quote } = await checkoutService.validateCheckout(req, { address, coupon, paymentMethod });

    res.json({
      ok: true,
      quote: {
        subtotal: quote.subtotal,
        shipping: quote.shipping,
        discount: quote.discount,
        total: quote.total
      },
      eligibleFor: paymentMethod === 'COD' ? 'COD' : 'Razorpay'
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not validate checkout' });
  }
});

/**
 * POST /api/checkout/session
 * Create a checkout session (reserves inventory)
 */
router.post('/session', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const { address, coupon, paymentMethod = 'COD' } = req.body || {};
    if (!address || !address.name || !address.pin) {
      return res.status(400).json({ error: 'Delivery address with name and PIN code is required.' });
    }

    const session = await checkoutService.createCheckoutSession(req, { address, coupon, paymentMethod });

    res.json({
      ok: true,
      ...session
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not create checkout session' });
  }
});

/**
 * POST /api/checkout/session/:id/confirm
 * Confirm a COD order
 */
router.post('/session/:id/confirm', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const pending = await PendingPayment.findOne({ internalId: req.params.id, status: 'pending' }).lean();
    if (!pending) {
      return res.status(404).json({ error: 'Checkout session not found or expired. Please start again.' });
    }
    if (pending.userId && String(pending.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Not authorized for this checkout session.' });
    }

    const result = await checkoutService.confirmCodOrder(req, req.params.id);

    res.json({
      ok: true,
      orderId: result.order.id,
      total: result.order.total,
      paymentStatus: 'Pending',
      alreadyProcessed: result.alreadyProcessed || false
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not confirm order' });
  }
});

/**
 * POST /api/checkout/session/:id/payment
 * Start Razorpay payment for a session
 */
router.post('/session/:id/payment', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const razorpayReady = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    if (!razorpayReady) {
      return res.status(503).json({ error: 'Online payment is not configured. Use Cash on Delivery.' });
    }

    const pending = await PendingPayment.findOne({ internalId: req.params.id, status: 'pending' });
    if (!pending) {
      return res.status(404).json({ error: 'Checkout session not found or expired.' });
    }
    if (pending.userId && String(pending.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Not authorized for this checkout session.' });
    }

    res.json({
      ok: true,
      razorpayOrderId: pending.razorpayOrderId,
      keyId: process.env.RAZORPAY_KEY_ID,
      amount: Math.round(pending.quote.total * 100),
      currency: 'INR'
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not start payment' });
  }
});

/**
 * POST /api/checkout/session/:id/verify-payment
 * Verify Razorpay payment signature and confirm the order
 */
router.post('/session/:id/verify-payment', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const razorpayReady = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    if (!razorpayReady) {
      return res.status(503).json({ error: 'Razorpay is not configured on this server.' });
    }

    const { razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: 'Payment verification details are incomplete.' });
    }

    const pending = await PendingPayment.findOne({ internalId: req.params.id, status: 'pending' });
    if (!pending) {
      return res.status(404).json({ error: 'Checkout session not found or expired.' });
    }
    if (pending.userId && String(pending.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Not authorized for this checkout session.' });
    }

    const orderId = pending.razorpayOrderId;

    // Idempotency: check if order already exists
    const existing = await Order.findOne({ razorpayOrderId: orderId, paymentStatus: 'Paid' });
    if (existing) {
      return res.json({ ok: true, orderId: existing.id, total: existing.total, paymentStatus: 'Paid', alreadyProcessed: true });
    }

    // Verify signature
    const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${razorpay_payment_id}`).digest('hex');
    if (!secureEqualsHex(expected, razorpay_signature)) {
      return res.status(400).json({ error: 'Payment signature could not be verified. The order has not been confirmed.' });
    }

    // Verify payment with Razorpay
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const pr = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`, {
      headers: { Authorization: `Basic ${auth}` }
    });
    const payment = await pr.json().catch(() => ({}));
    if (!pr.ok || payment.order_id !== orderId) {
      return res.status(400).json({ error: 'Payment details could not be confirmed with Razorpay.' });
    }
    if (payment.status !== 'captured') {
      return res.status(409).json({ error: 'Payment is not captured yet. Please do not place the order again; contact support if money was debited.' });
    }

    // Confirm the order
    const result = await checkoutService.confirmPrepaidOrder(req, pending, orderId, razorpay_payment_id);

    res.json({
      ok: true,
      orderId: result.order.id,
      total: result.order.total,
      paymentStatus: 'Paid',
      alreadyProcessed: result.alreadyProcessed || false
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Payment verification failed' });
  }
});

/**
 * POST /api/checkout/session/:id/payment-failed
 * Report a Razorpay payment failure: mark the session failed and queue the
 * payment-failed email. Reporting is never fatal — it always returns 200 so a
 * frontend notification error can't block the user.
 */
router.post('/session/:id/payment-failed', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.json({ ok: true, ignored: true });

    const reason = String(req.body?.errorDescription || req.body?.reason || 'unknown');

    const pending = await PendingPayment.findOne({ internalId: req.params.id, status: 'pending' });
    if (!pending) return res.json({ ok: true, ignored: true, reason: 'Session not found or already completed' });
    if (pending.userId && String(pending.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Not authorized for this checkout session.' });
    }

    await PendingPayment.updateOne({ _id: pending._id }, { $set: { status: 'failed' } });

    // Note: the stock reservation is intentionally kept — the customer may retry
    // the same session immediately. The reservation sweeper releases it after
    // the 15-minute TTL if they abandon it.

    const customer = pending.quote?.customer || {};
    await enqueueOutboxEvent(
      'payment.failed',
      `payment.failed:${pending.razorpayOrderId || pending.internalId}`,
      {
        userId: pending.userId || req.user?.id || null,
        customer: {
          ...customer,
          email: customer.email || req.user.email || ''
        },
        amount: pending.quote?.total || 0,
        reason,
        razorpayOrderId: pending.razorpayOrderId || ''
      }
    );

    res.json({ ok: true });
  } catch (e) {
    console.error('Payment-failed report error:', e.message);
    res.json({ ok: true, ignored: true });
  }
});

/**
 * POST /api/checkout/session/:id/cancel
 * Cancel a checkout session and release inventory
 */
router.post('/session/:id/cancel', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const pending = await PendingPayment.findOne({ internalId: req.params.id, status: 'pending' });
    if (!pending) {
      return res.status(404).json({ error: 'Checkout session not found or already completed.' });
    }
    if (pending.userId && String(pending.userId) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Not authorized for this checkout session.' });
    }

    // Release inventory reservations and decrement Product.reservedQuantity
    await releaseStockReservation(req.params.id);

    // Mark session as cancelled
    await PendingPayment.updateOne({ _id: pending._id }, { $set: { status: 'expired' } });

    res.json({ ok: true, message: 'Checkout session cancelled' });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not cancel checkout session' });
  }
});

module.exports = router;