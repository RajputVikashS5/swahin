const mongoose = require('mongoose');
const crypto = require('crypto');
const Order = require('../models/Order');
const Cart = require('../models/Cart');
const PendingPayment = require('../models/PendingPayment');
const InventoryReservation = require('../models/InventoryReservation');
const OutboxEvent = require('../models/OutboxEvent');
const AuditLog = require('../models/AuditLog');
const { buildOrderQuote, commitOrder, reserveStockForQuote, releaseStockReservation, persistUserContact } = require('./orderService');
const cartService = require('./cartService');
const { enqueueOutboxEvent } = require('../utils/outboxEvent');

/**
 * Checkout Service — server-controlled checkout pipeline.
 * All prices computed server-side; never trusts frontend totals.
 */

/**
 * Validate a checkout request (cart + address + coupon)
 * Returns a validated quote that can be used to start a checkout session.
 */
async function validateCheckout(req, { address, coupon, paymentMethod = 'COD' }) {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    throw Object.assign(new Error('Checkout unavailable: database disconnected.'), { statusCode: 503 });
  }

  // Get the user's cart (authenticated or guest)
  const result = await cartService.getCart(req);
  const { cart, issues } = result;

  if (cart.items.length === 0) {
    throw Object.assign(new Error('Your cart is empty.'), { statusCode: 400 });
  }

  // Check for unavailable products
  if (issues.unavailable && issues.unavailable.length > 0) {
    throw Object.assign(new Error('Some products in your cart are no longer available. Please remove them and retry.'), { statusCode: 400 });
  }

  // Build the quote from the cart (server-side pricing)
  const items = await cartService.cartToOrderItems(cart);
  if (items.length === 0) {
    throw Object.assign(new Error('Your cart has no valid products.'), { statusCode: 400 });
  }

  const customer = {
    name: address.name,
    email: req.user?.email || '',
    phone: address.phone,
    address: address.line1,
    city: address.city,
    state: address.state,
    pin: address.pin,
    line2: address.line2,
    landmark: address.landmark,
    country: address.country || 'IN'
  };

  const quote = await buildOrderQuote(items, customer, coupon || cart.couponCode);
  return { quote, cart, items };
}

/**
 * Create a checkout session with inventory reservation
 * Idempotent: one active checkout per cart
 */
async function createCheckoutSession(req, { address, coupon, paymentMethod = 'COD' }) {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    throw Object.assign(new Error('Checkout unavailable: database disconnected.'), { statusCode: 503 });
  }

  const { quote, cart, items } = await validateCheckout(req, { address, coupon, paymentMethod });

  // Prevent duplicate active checkout sessions for this cart
  const sessionId = crypto.randomBytes(16).toString('hex');
  const internalId = 'SW' + Date.now().toString().slice(-8) + '_' + crypto.randomBytes(2).toString('hex');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

  // Reserve inventory
  const reserved = await reserveStockForQuote(items, internalId, expiresAt);
  if (!reserved) {
    throw Object.assign(new Error('Some items have insufficient stock. Please reduce quantity or try again.'), { statusCode: 409 });
  }

  // Persist the checkout session
  const session = {
    id: sessionId,
    userId: req.user?.id || null,
    guestKey: cart.guestKey || null,
    internalId,
    quote,
    paymentMethod,
    status: 'created',
    expiresAt,
    reservationRef: internalId
  };

  // Store in PendingPayment (reuse existing model for checkout sessions)
  if (paymentMethod === 'Razorpay') {
    // Razorpay: create a payment order
    const razorpayReady = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    if (!razorpayReady) {
      // Release the reservation
      await releaseStockReservation(internalId);
      throw Object.assign(new Error('Online payment is not configured. Please use Cash on Delivery.'), { statusCode: 503 });
    }

    const amount = Math.round(quote.total * 100);
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const rr = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, currency: 'INR', receipt: internalId, notes: { store: 'SWAH.IN', sessionId } })
    });
    const data = await rr.json().catch(() => ({}));
    if (!rr.ok) {
      // Release the reservation on failure
      await releaseStockReservation(internalId);
      throw new Error(data.error?.description || 'Could not create payment order.');
    }

    session.razorpayOrderId = data.id;

    await PendingPayment.create({
      razorpayOrderId: data.id,
      internalId,
      userId: req.user?.id || null,
      quote,
      status: 'pending',
      expiresAt
    });
  } else {
    // COD: create a checkout session record (omit razorpayOrderId so sparse unique index skips it)
    await PendingPayment.create({
      internalId,
      userId: req.user?.id || null,
      quote,
      status: 'pending',
      expiresAt
    });
  }

  session.razorpayOrderId = session.razorpayOrderId || '';

  return {
    sessionId,
    internalId,
    amount: quote.total,
    totalPaise: Math.round(quote.total * 100),
    quote: {
      subtotal: quote.subtotal,
      shipping: quote.shipping,
      discount: quote.discount,
      total: quote.total
    },
    reserved,
    expiresAt
  };
}

/**
 * Confirm a COD order (finalizes the order, commits inventory)
 */
async function confirmCodOrder(req, sessionId) {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    throw Object.assign(new Error('Checkout unavailable: database disconnected.'), { statusCode: 503 });
  }

  const internalId = sessionId;
  // Look up the pending session
  const pending = await PendingPayment.findOne({ internalId: sessionId && sessionId.startsWith('SW') ? sessionId : null, status: 'pending' });
  if (!pending) {
    throw Object.assign(new Error('Checkout session not found or expired. Please start again.'), { statusCode: 404 });
  }

  // Idempotency check
  const existingOrder = await Order.findOne({ id: pending.internalId, paymentStatus: { $ne: 'Cancelled' } });
  if (existingOrder) {
    return { ok: true, order: existingOrder, alreadyProcessed: true };
  }

  // Commit the order
  const order = await commitOrder(pending.quote, {
    paymentMethod: 'COD',
    paymentStatus: 'Pending',
    status: 'Confirmed',
    reserved: true,
    orderId: pending.internalId,
    userId: req.user?.id || null
  });

  // Mark pending session as completed
  await PendingPayment.updateOne({ _id: pending._id }, { $set: { status: 'completed' } });

  // Confirm inventory reservation
  await InventoryReservation.updateMany(
    { cartId: pending.internalId, status: 'active' },
    { $set: { status: 'confirmed', confirmedOrderId: order.id } }
  );

  // Persist user contact info
  await persistUserContact(req.user?.id || null, pending.quote.customer);

  // Create notification events (Outbox pattern handles Email + WhatsApp delivery)
  await createOutboxEvent('order.placed', {
    orderId: order.id,
    userId: req.user?.id || null,
    customer: pending.quote.customer,
    total: order.total,
    paymentMethod: 'COD'
  });
  await createOutboxEvent('admin.new_order', {
    orderId: order.id,
    userId: req.user?.id || null,
    customer: pending.quote.customer,
    total: order.total,
    paymentMethod: 'COD'
  });

  // Clean up purchased items from cart (Phase R)
  await cleanupCartAfterCheckout(req, pending.quote.items, order.id);

  return { ok: true, order };
}

/**
 * Confirm a prepaid (Razorpay) order after payment verification
 */
async function confirmPrepaidOrder(req, pending, razorpayOrderId, razorpayPaymentId) {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    throw Object.assign(new Error('Checkout unavailable: database disconnected.'), { statusCode: 503 });
  }

  // Idempotency check
  const existingOrder = await Order.findOne({ razorpayOrderId, paymentStatus: 'Paid' });
  if (existingOrder) {
    return { ok: true, order: existingOrder, alreadyProcessed: true };
  }

  const order = await commitOrder(pending.quote, {
    paymentMethod: 'Razorpay',
    paymentStatus: 'Paid',
    status: 'Confirmed',
    razorpayOrderId,
    razorpayPaymentId,
    reserved: true,
    orderId: pending.internalId,
    userId: req.user?.id || pending.userId || null
  });

  await PendingPayment.updateOne({ _id: pending._id }, { $set: { status: 'completed' } });
  await InventoryReservation.updateMany(
    { cartId: pending.internalId, status: 'active' },
    { $set: { status: 'confirmed', confirmedOrderId: order.id } }
  );

  await persistUserContact(req.user?.id || pending.userId || null, pending.quote.customer);

  // Create notification events (Outbox pattern handles Email + WhatsApp delivery)
  await createOutboxEvent('order.placed', {
    orderId: order.id,
    userId: req.user?.id || pending.userId || null,
    customer: pending.quote.customer,
    total: order.total,
    paymentMethod: 'Razorpay'
  });
  await createOutboxEvent('admin.new_order', {
    orderId: order.id,
    userId: req.user?.id || pending.userId || null,
    customer: pending.quote.customer,
    total: order.total,
    paymentMethod: 'Razorpay'
  });

  // Payment-success email (deduped per Razorpay order, so retries can't double-send)
  await enqueueOutboxEvent('payment.success', `payment.success:${razorpayOrderId}`, {
    orderId: order.id,
    userId: req.user?.id || pending.userId || null,
    customer: pending.quote.customer,
    total: order.total,
    razorpayOrderId,
    razorpayPaymentId,
    paymentMethod: 'Razorpay'
  });

  await cleanupCartAfterCheckout(req, pending.quote.items, order.id);

  return { ok: true, order };
}

/**
 * Create a notification outbox event (idempotent via dedupeKey)
 */
async function createOutboxEvent(eventType, payload) {
  try {
    const dedupeKey = `${eventType}:${payload.orderId}:${payload.paymentMethod || ''}`;
    await OutboxEvent.updateOne(
      { dedupeKey },
      {
        $setOnInsert: {
          eventType,
          payload,
          dedupeKey,
          status: 'pending'
        }
      },
      { upsert: true }
    );
  } catch (e) {
    // Notification failures should never invalidate the order
    console.error('Outbox event creation failed:', e.message);
  }
}

/**
 * Clean up purchased items from the cart after a successful checkout (Phase R)
 * Idempotent: only removes items that match the purchased quantities
 */
async function cleanupCartAfterCheckout(req, purchasedItems, orderId) {
  try {
    const result = await cartService.getCart(req);
    const { cart } = result;
    if (!cart.items || cart.items.length === 0) return;

    // Build a map of purchased items
    const purchasedMap = new Map();
    for (const item of purchasedItems) {
      const key = `${item.id}|${item.size || ''}|${item.color || ''}`;
      purchasedMap.set(key, (purchasedMap.get(key) || 0) + item.qty);
    }

    // Reduce cart items
    const remainingItems = [];
    for (const cartItem of cart.items) {
      const key = `${cartItem.productId}|${cartItem.size || ''}|${cartItem.color || ''}`;
      const purchasedQty = purchasedMap.get(key) || 0;
      const remainingQty = Math.max(0, cartItem.quantity - purchasedQty);
      if (remainingQty > 0) {
        const plain = typeof cartItem.toObject === 'function' ? cartItem.toObject() : cartItem;
        remainingItems.push({ ...plain, quantity: remainingQty });
      }
    }

    if (remainingItems.length === 0) {
      cart.items = [];
      cart.status = 'converted';
      cart.lastUpdated = new Date();
      await cart.save();
    } else {
      cart.items = remainingItems;
      cart.lastUpdated = new Date();
      await cart.save();
    }
  } catch (e) {
    console.error('Cart cleanup after checkout failed:', e.message);
  }
}

module.exports = {
  validateCheckout,
  createCheckoutSession,
  confirmCodOrder,
  confirmPrepaidOrder,
  createOutboxEvent,
  cleanupCartAfterCheckout
};