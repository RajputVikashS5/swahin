const express = require('express');
const { requireAdmin } = require('../middleware/auth');
const { read, save } = require('../utils/catalog');
const upload = require('../middleware/upload');
const Order = require('../models/Order');
const User = require('../models/User');
const { sendOrderStatusUpdate } = require('../utils/emailService');

const router = express.Router();

router.post('/api/admin/logout', requireAdmin, (req, res) => req.session.destroy(() => res.json({ ok: true })));

router.get('/api/admin/data', requireAdmin, async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 });
    res.json({ products: read('products.json', []), settings: read('settings.json', {}), coupons: read('coupons.json', []), reviews: read('reviews.json', []), orders });
  } catch (e) { res.status(500).json({ error: 'Could not load admin data.' }); }
});

router.get('/api/admin/customers', requireAdmin, async (req, res) => {
  try {
    const customers = await User.find().sort({ createdAt: -1 });
    res.json({ customers });
  } catch (e) { res.status(500).json({ error: 'Could not load customers.' }); }
});

router.put('/api/admin/products', requireAdmin, (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Expected product list' });
  save('products.json', req.body);
  res.json({ ok: true });
});

router.put('/api/admin/settings', requireAdmin, (req, res) => {
  const old = read('settings.json', {});
  const next = { ...old, ...req.body };
  save('settings.json', next);
  res.json({ ok: true, settings: next });
});

router.put('/api/admin/coupons', requireAdmin, (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Expected coupon list' });
  save('coupons.json', req.body);
  res.json({ ok: true });
});

router.put('/api/admin/reviews', requireAdmin, (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Expected review list' });
  save('reviews.json', req.body);
  res.json({ ok: true });
});

router.post('/api/admin/upload', requireAdmin, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a JPG, PNG, WEBP or GIF image (max 5MB)' });
  res.json({ url: '/uploads/' + req.file.filename });
});

// Admin: Update order status (triggers email notification to customer)
router.put('/api/admin/orders/:orderId/status', requireAdmin, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const { status, note = '', trackingNumber = '', carrier = '', estimatedDelivery = null, cancelledReason = '' } = req.body;

    if (!status) return res.status(400).json({ error: 'Status is required' });

    // Validate allowed statuses
    const validStatuses = ['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refund Requested', 'Refunded'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Use one of: ${validStatuses.join(', ')}` });
    }

    const order = await Order.findOne({ id: orderId });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Update order status
    order.status = status;

    // Add to status history
    if (!order.statusHistory) order.statusHistory = [];
    order.statusHistory.push({
      status,
      timestamp: new Date(),
      note,
      updatedBy: req.user.email
    });

    // Update tracking info if provided
    if (trackingNumber) order.trackingNumber = trackingNumber;
    if (carrier) order.carrier = carrier;
    if (estimatedDelivery) order.estimatedDelivery = new Date(estimatedDelivery);
    if (cancelledReason) order.cancelledReason = cancelledReason;

    await order.save();

    // Send status update email to customer
    if (order.customer?.email && !order.customer.email.includes('deleted@')) {
      await sendOrderStatusUpdate(order, status, {
        trackingNumber: order.trackingNumber,
        carrier: order.carrier,
        estimatedDelivery: order.estimatedDelivery
      });
    }

    res.json({ ok: true, order: { id: order.id, status: order.status, statusHistory: order.statusHistory } });
  } catch (e) {
    console.error('Failed to update order status:', e);
    res.status(500).json({ error: 'Could not update order status' });
  }
});

// Admin: Get pending orders that need attention
router.get('/api/admin/orders/pending', requireAdmin, async (req, res) => {
  try {
    const orders = await Order.find({ status: { '$in': ['New', 'Confirmed', 'Processing'] } }).sort({ createdAt: -1 });
    res.json({ orders });
  } catch (e) {
    res.status(500).json({ error: 'Could not load pending orders' });
  }
});

// Admin: restock a product — increments stock, resets stockStatus, logs an inventory event
router.post('/api/admin/products/:id/restock', requireAdmin, (req, res) => {
  try {
    const products = read('products.json', []);
    const product = products.find(p => String(p.id) === String(req.params.id));
    if (!product) return res.status(404).json({ error: 'Product not found' });
    const qty = Math.max(0, Math.floor(Number(req.body?.quantity || 0)));
    if (!qty) return res.status(400).json({ error: 'Enter a positive restock quantity' });
    product.stockQuantity = (Number(product.stockQuantity) || 0) + qty;
    product.stockStatus = product.stockQuantity < 5 ? 'Low stock' : 'In stock';
    product.inventoryHistory = product.inventoryHistory || [];
    product.inventoryHistory.push({ event: 'restock', quantity: qty, timestamp: new Date().toISOString(), reference: 'admin-restock', updatedBy: req.user.email });
    if (product.inventoryHistory.length > 20) product.inventoryHistory = product.inventoryHistory.slice(-20);
    save('products.json', products);
    console.log(`📦 [RESTOCK] ${product.name} +${qty} -> ${product.stockQuantity} (by ${req.user.email})`);
    res.json({ ok: true, product: { id: product.id, name: product.name, stockQuantity: product.stockQuantity, stockStatus: product.stockStatus } });
  } catch (e) { console.error('Restock failed:', e); res.status(500).json({ error: 'Could not restock product' }); }
});

// Admin: list low-stock and out-of-stock products (threshold defaults to 5)
router.get('/api/admin/inventory-alerts', requireAdmin, (req, res) => {
  try {
    const products = read('products.json', []);
    const threshold = Number(req.query.threshold || 5);
    const trackable = products.filter(p => Number.isFinite(Number(p.stockQuantity)));
    const out = trackable.filter(p => Number(p.stockQuantity) <= 0);
    const low = trackable.filter(p => Number(p.stockQuantity) > 0 && Number(p.stockQuantity) <= threshold);
    res.json({ threshold, out, low, total: out.length + low.length, products: [...out, ...low].map(p => ({ id: p.id, name: p.name, stockQuantity: p.stockQuantity, stockStatus: p.stockStatus })) });
  } catch (e) { res.status(500).json({ error: 'Could not load inventory alerts' }); }
});

module.exports = router;
