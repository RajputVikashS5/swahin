const mongoose = require('mongoose');
const Product = require('../models/Product');
const StoreSettings = require('../models/StoreSettings');
const ShippingRule = require('../models/ShippingRule');
const Coupon = require('../models/Coupon');
const User = require('../models/User');
const Order = require('../models/Order');
const InventoryMovement = require('../models/InventoryMovement');
const InventoryReservation = require('../models/InventoryReservation');

// ---- DB availability check (prevents buffered commands when down) ----
const dbReady = () => mongoose.connection.readyState === 1;

class InsufficientStockError extends Error {
  constructor(item) {
    super(`Insufficient stock for item ${item.id}`);
    this.name = 'InsufficientStockError';
    this.item = item;
  }
}

// ---- Order quoting (reads catalog from MongoDB — single source of truth) ----
// Pure validation + pricing against the database. Throws a tagged Error
// (statusCode 400/503) for bad input so routes can map it to the right HTTP code.
async function buildOrderQuote(items, customer, coupon) {
  if (!Array.isArray(items) || !items.length || !customer?.name || !/^[0-9]{6}$/.test(String(customer.pin || ''))) {
    throw Object.assign(new Error('Incomplete order details. Please fill your name and 6-digit PIN code.'), { statusCode: 400 });
  }
  if (!dbReady()) {
    throw Object.assign(new Error('Order service unavailable: database disconnected.'), { statusCode: 503 });
  }

  const productIds = items.map((i) => String(i.id));
  const products = await Product.find({ id: { $in: productIds }, status: 'active' }).lean();
  const productById = new Map(products.map((p) => [String(p.id), p]));

  let subtotal = 0;
  const normalized = [];
  for (const item of items) {
    const product = productById.get(String(item.id));
    const qty = Math.max(1, Math.min(99, Math.floor(Number(item.qty) || 1)));
    if (!product) throw Object.assign(new Error('A product in your bag is no longer available'), { statusCode: 400 });

    const available = Math.max(0, (Number(product.stockQuantity) || 0) - (Number(product.reservedQuantity) || 0));
    if (available < qty) {
      throw Object.assign(new Error(`Only ${available} unit(s) left for ${product.name}`), { statusCode: 400 });
    }

    subtotal += Number(product.price) * qty;
    const rawCost = product.costPrice;
    const unitCost = (rawCost === null || rawCost === undefined || rawCost === '') ? null : Number(rawCost);
    normalized.push({
      key: String(item.key || ''),
      id: product.id,
      name: product.name,
      price: Number(product.price),
      unitCost: Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : null,
      qty,
      size: String(item.size || ''),
      color: String(item.color || '')
    });
  }

  // Shipping (from StoreSettings singleton + ShippingRule collection)
  const settings = await StoreSettings.findOne().lean();
  let shipping = 50;
  const freeAbove = settings?.freeShippingAbove !== undefined && settings?.freeShippingAbove !== null
    ? Number(settings.freeShippingAbove)
    : 1999;
  if (subtotal >= freeAbove) {
    shipping = 0;
  } else {
    const pin = String(customer.pin);
    const rules = await ShippingRule.find({ active: true }).lean();
    // Match most specific prefix first; fall back to the default rule (no prefix)
    const matched = rules.filter((r) => r.prefix && pin.startsWith(r.prefix))
      .sort((a, b) => String(b.prefix).length - String(a.prefix).length)[0];
    const fallback = rules.find((r) => !r.prefix);
    const rule = matched || fallback;
    const defaultCharge = Number(settings?.shippingCost ?? 50);
    shipping = Number(rule?.charge ?? defaultCharge);
  }

  const GST_RATE = 0.075; // 7.5% GST
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  // Coupon validation (server-authoritative)
  let discount = 0;
  const couponCode = String(coupon || '').trim().toUpperCase();
  if (couponCode) {
    const c = await Coupon.findOne({ code: couponCode.toLowerCase(), active: true }).lean();
    if (!c) throw Object.assign(new Error('Coupon is no longer valid'), { statusCode: 400 });
    const now = new Date();
    if (c.startDate && c.startDate > now) throw Object.assign(new Error('Coupon is not yet active'), { statusCode: 400 });
    if (c.endDate && c.endDate < now) throw Object.assign(new Error('Coupon has expired'), { statusCode: 400 });
    if (c.usageLimit && c.usageLimit > 0 && (c.usageCount || 0) >= c.usageLimit) {
      throw Object.assign(new Error('Coupon usage limit reached'), { statusCode: 400 });
    }
    if (subtotal < Number(c.minOrder || 0)) throw Object.assign(new Error(`Minimum order value is ₹${c.minOrder}`), { statusCode: 400 });
    if (c.type === 'free_shipping') {
      shipping = 0;
      discount = 0;
    } else if (c.type === 'percent' || c.type === 'product_specific' || c.type === 'category_specific') {
      let eligibleSubtotal = subtotal;
      if (c.type === 'product_specific') {
        const allowed = new Set((c.applicableProducts || []).map(String));
        eligibleSubtotal = normalized.reduce((sum, i) => allowed.has(String(i.id)) ? sum + i.price * i.qty : sum, 0);
      } else if (c.type === 'category_specific') {
        const allowedCats = new Set((c.applicableCategories || []).map((cat) => String(cat).toLowerCase()));
        eligibleSubtotal = normalized.reduce((sum, i) => {
          const prod = productById.get(String(i.id));
          return prod && allowedCats.has(String(prod.category || '').toLowerCase()) ? sum + i.price * i.qty : sum;
        }, 0);
      }
      const rawDiscount = round2(eligibleSubtotal * Number(c.value) / 100);
      const maxD = Number(c.maxDiscount || 0) > 0 ? Number(c.maxDiscount) : Number.MAX_SAFE_INTEGER;
      discount = Math.min(rawDiscount, maxD, subtotal);
    } else {
      discount = Math.min(round2(Number(c.value)), subtotal);
    }
    if (c.freeShippingEligible) {
      shipping = 0;
    }
  }

  subtotal = round2(subtotal);
  discount = round2(discount);
  shipping = round2(shipping);
  const taxableAmount = Math.max(0, round2(subtotal - discount));
  const gst = round2(taxableAmount * GST_RATE);
  const total = round2(taxableAmount + shipping + gst);

  const safeCustomer = {
    name: String(customer.name || '').trim(),
    email: String(customer.email || '').trim(),
    phone: String(customer.phone || '').trim(),
    address: String(customer.address || '').trim(),
    city: String(customer.city || '').trim(),
    state: String(customer.state || '').trim(),
    pin: String(customer.pin || '').trim()
  };
  return { items: normalized, customer: safeCustomer, subtotal, shipping, discount, gst, gstRate: 7.5, coupon: couponCode, total };
}

/**
 * Atomic, conditional stock decrement for one item.
 * Only decrements when stockQuantity >= qty AND product is active — this
 * prevents overselling under concurrency and guarantees stock never goes negative.
 * When `reserved` is true the item's reservedQuantity is also decremented
 * (checkout-reserved stock is being converted into a confirmed sale).
 * Returns true when the decrement was applied.
 */
async function decrementStockAtomically(item, session = null, reserved = false) {
  const result = await Product.updateOne(
    reserved
      ? { id: item.id, status: 'active', stockQuantity: { $gte: item.qty }, reservedQuantity: { $gte: item.qty } }
      : { id: item.id, status: 'active', stockQuantity: { $gte: item.qty } },
    reserved
      ? { $inc: { stockQuantity: -item.qty, reservedQuantity: -item.qty } }
      : { $inc: { stockQuantity: -item.qty } },
    session ? { session } : {}
  );
  return result.modifiedCount === 1;
}

/**
 * Reserve stock for checkout: atomically increments reservedQuantity so
 * concurrent checkouts see reduced availability without permanently reducing
 * stockQuantity until the order is confirmed.
 */
async function reserveStockForQuote(quoteItems, referenceId, expiresAt) {
  if (!dbReady()) return false;
  const reservedItems = [];
  for (const item of quoteItems) {
    const result = await Product.updateOne(
      {
        id: item.id,
        status: 'active',
        $expr: { $gte: [{ $subtract: ['$stockQuantity', { $ifNull: ['$reservedQuantity', 0] }] }, item.qty] }
      },
      { $inc: { reservedQuantity: item.qty } },
      { upsert: false }
    );
    if (result.modifiedCount === 0) {
      // Roll back any reservations already incremented in this loop
      for (const prev of reservedItems) {
        await Product.updateOne(
          { id: prev.id, reservedQuantity: { $gte: prev.qty } },
          { $inc: { reservedQuantity: -prev.qty } }
        ).catch(() => {});
        if (prev.sku) {
          await Product.updateOne(
            { id: prev.id, 'variants.sku': prev.sku },
            { $inc: { 'variants.$.reserved': -prev.qty } }
          ).catch(() => {});
        }
      }
      return false;
    }
    if (item.sku) {
      await Product.updateOne(
        { id: item.id, 'variants.sku': item.sku },
        { $inc: { 'variants.$.reserved': item.qty } }
      ).catch(() => {});
    }
    reservedItems.push(item);
  }

  try {
    await InventoryReservation.create({
      cartId: referenceId,
      userId: null,
      items: quoteItems.map(i => ({ productId: i.id, sku: i.sku || '', quantity: i.qty, reserved: i.qty })),
      expiresAt
    });
  } catch (err) {
    console.error('Failed to create reservation record:', err.message);
    for (const prev of reservedItems) {
      await Product.updateOne(
        { id: prev.id, reservedQuantity: { $gte: prev.qty } },
        { $inc: { reservedQuantity: -prev.qty } }
      ).catch(() => {});
      if (prev.sku) {
        await Product.updateOne(
          { id: prev.id, 'variants.sku': prev.sku },
          { $inc: { 'variants.$.reserved': -prev.qty } }
        ).catch(() => {});
      }
    }
    return false;
  }
  return true;
}

/**
 * Release active inventory reservations for a referenceId (e.g. internalId / orderId)
 * and atomically decrement Product.reservedQuantity.
 */
async function releaseStockReservation(referenceId) {
  if (!dbReady() || !referenceId) return 0;
  let releasedCount = 0;
  while (true) {
    const resDoc = await InventoryReservation.findOneAndUpdate(
      { cartId: referenceId, status: 'active' },
      { $set: { status: 'released', releasedAt: new Date() } },
      { new: false }
    );
    if (!resDoc) break;
    releasedCount++;
    for (const item of resDoc.items || []) {
      await Product.updateOne(
        { id: item.productId, reservedQuantity: { $gte: item.quantity } },
        { $inc: { reservedQuantity: -item.quantity } }
      ).catch(() => {});
      await InventoryMovement.create({
        productId: item.productId,
        event: 'reservation_released',
        quantity: item.quantity,
        reference: String(resDoc._id),
        updatedBy: 'system'
      }).catch(() => {});
    }
  }
  return releasedCount;
}

// Persists the order to MongoDB and decrements catalog stock atomically.
// Order creation + stock decrement happen in one MongoDB transaction where
// supported (replica set / Atlas), so a failed order never leaves stock
// decremented, and stock is never decremented permanently before the order
// operation succeeds. Falls back to sequential execution on standalone
// deployments (transactions unsupported) with the same stock guarantees.
async function commitOrder(quote, { paymentMethod = 'COD', paymentStatus = 'Pending', status = 'New', razorpayOrderId = null, razorpayPaymentId = null, allowOversell = false, reserved = false, orderId = '', userId = null } = {}) {
  if (!dbReady()) {
    throw Object.assign(new Error('Order service unavailable: database disconnected.'), { statusCode: 503 });
  }

  const id = orderId || 'SW' + Date.now().toString().slice(-8);

  const buildOrderDoc = (inventoryWarning) => {
    const costComplete = quote.items.length > 0 && quote.items.every(item => item.unitCost !== null && Number.isFinite(Number(item.unitCost)));
    const costOfGoods = costComplete ? quote.items.reduce((sum, item) => sum + Number(item.unitCost) * Number(item.qty), 0) : null;
    const grossProfit = costComplete ? Number((Number(quote.subtotal) - Number(quote.discount || 0) - costOfGoods).toFixed(2)) : null;
    return {
      id,
      userId: userId || null,
      items: quote.items,
      customer: quote.customer,
      subtotal: quote.subtotal,
      shipping: quote.shipping,
      discount: quote.discount,
      gst: quote.gst || 0,
      gstRate: quote.gstRate || 7.5,
      coupon: quote.coupon,
      total: quote.total,
      costOfGoods,
      grossProfit,
      costDataComplete: costComplete,
      paymentMethod,
      paymentStatus,
      status,
      razorpayOrderId,
      razorpayPaymentId,
      inventoryWarning,
      statusHistory: [{ status, timestamp: new Date(), note: 'Order placed', updatedBy: 'system' }]
    };
  };

  const runWork = async (session) => {
    let inventoryWarning = false;
    for (const item of quote.items) {
      const ok = await decrementStockAtomically(item, session || null, reserved);
      if (!ok) {
        if (!allowOversell && !reserved) throw new InsufficientStockError(item);
        inventoryWarning = true; // sold past stock; keep order but flag it
      }
    }
    const orderDocData = buildOrderDoc(inventoryWarning);
    const order = session
      ? (await Order.create([orderDocData], { session }))[0]
      : await Order.create(orderDocData);
    if (quote.coupon) {
      await Coupon.updateOne(
        { code: String(quote.coupon).toLowerCase() },
        { $inc: { usageCount: 1 } },
        session ? { session } : {}
      ).catch(() => {});
    }
    for (const item of quote.items) {
      const movementData = {
        productId: item.id,
        event: 'sale',
        quantity: item.qty,
        reference: id,
        updatedBy: 'system'
      };
      if (session) {
        await InventoryMovement.create([movementData], { session }).catch(() => {});
      } else {
        await InventoryMovement.create(movementData).catch(() => {});
      }
      await Product.updateOne(
        { id: item.id },
        { $inc: { salesCount: item.qty } },
        session ? { session } : {}
      ).catch(() => {});

      // Automatically quarantine product if stock reaches 0 after confirmed payment/order
      if (paymentStatus === 'Paid' || !reserved) {
        const quarantineResult = await Product.updateOne(
          { id: item.id, stockQuantity: { $lte: 0 }, status: 'active' },
          { $set: { status: 'quarantined', stockStatus: 'Out of stock' } },
          session ? { session } : {}
        ).catch(() => ({ modifiedCount: 0 }));
        if (quarantineResult?.modifiedCount === 1) {
          console.log(`⚠️ [AUTO-QUARANTINE] Product ${item.id} hit 0 stock after order ${id} and was quarantined.`);
        }
      }
    }
    return order;
  };

  // Prefer a real transaction; fall back to sequential on standalone Mongo.
  let session;
  try {
    session = await mongoose.startSession();
    let createdOrder = null;
    await session.withTransaction(async () => {
      createdOrder = await runWork(session);
    });
    await session.endSession();
    return createdOrder;
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      await session.endSession().catch(() => {});
      throw Object.assign(new Error('Insufficient stock for one or more items in your order. Please adjust your cart.'), { statusCode: 409 });
    }
    if (session) await session.endSession().catch(() => {});
    const isTxnUnsupported = /IllegalOperation|Transaction.*not supported|replica/i.test(err.message || '');
    if (!isTxnUnsupported) {
      // Genuine error inside the transaction — surface it (order failed, stock unchanged)
      throw Object.assign(new Error('Could not place the order. Please try again.'), { statusCode: 500, cause: err });
    }
    // Standalone MongoDB: no transactions. Run sequentially (atomic per-op
    // conditional decrements still prevent oversell; a mid-way failure may
    // leave partial decrements which the admin restock flow can reconcile).
    console.warn('MongoDB transactions unsupported; using sequential commit:', err.message);
    return await runWork(null);
  }
}

// After checkout, refresh the signed-in user's stored contact details so they pre-fill next time.
async function persistUserContact(userId, customer) {
  if (!userId) return;
  const updates = {};
  for (const k of ['phone', 'address', 'city', 'state', 'pin']) { if (customer[k]) updates[k] = customer[k]; }
  if (Object.keys(updates).length) await User.findByIdAndUpdate(userId, updates).catch(() => {});
}

module.exports = { buildOrderQuote, commitOrder, persistUserContact, decrementStockAtomically, reserveStockForQuote, releaseStockReservation, InsufficientStockError };