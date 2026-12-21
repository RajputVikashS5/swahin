const express = require('express');
const mongoose = require('mongoose');
const { requirePermission } = require('../middleware/permissions');
const Order = require('../models/Order');
const Cart = require('../models/Cart');
const PendingPayment = require('../models/PendingPayment');
const InventoryReservation = require('../models/InventoryReservation');
const InventoryMovement = require('../models/InventoryMovement');
const OutboxEvent = require('../models/OutboxEvent');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const Product = require('../models/Product');
const { releaseStockReservation } = require('../services/orderService');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/admin/orders
 * Admin: all orders with comprehensive filters
 */
router.get('/orders', requirePermission('orders.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const filter = {};

    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    if (req.query.paymentMethod) filter.paymentMethod = req.query.paymentMethod;
    if (req.query.q) {
      const safeQ = escapeRegex(req.query.q);
      filter.$or = [
        { id: new RegExp(safeQ, 'i') },
        { 'customer.name': new RegExp(safeQ, 'i') },
        { 'customer.email': new RegExp(safeQ, 'i') }
      ];
    }
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
    }

    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Order.countDocuments(filter)
    ]);

    res.json({
      orders: orders.map(o => ({
        id: o.id,
        status: o.status,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        total: o.total,
        customerName: o.customer?.name || 'Guest',
        customerEmail: o.customer?.email || '',
        itemCount: o.items?.length || 0,
        trackingNumber: o.trackingNumber,
        carrier: o.carrier,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt
      })),
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    console.error('Admin orders list error:', e);
    res.status(500).json({ error: 'Could not load orders.' });
  }
});

/**
 * GET /api/admin/orders/export
 * Admin: export orders as CSV
 */
router.get('/orders/export', requirePermission('orders.export'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.paymentMethod) filter.paymentMethod = req.query.paymentMethod;

    const orders = await Order.find(filter).sort({ createdAt: -1 }).lean();

    const headers = ['Order ID', 'Date', 'Customer', 'Email', 'Total (INR)', 'Payment Method', 'Payment Status', 'Order Status', 'Items'];
    const rows = [headers];

    for (const o of orders) {
      rows.push([
        o.id,
        new Date(o.createdAt).toISOString().slice(0, 10),
        o.customer?.name || '',
        o.customer?.email || '',
        o.total,
        o.paymentMethod,
        o.paymentStatus,
        o.status,
        String(o.items?.length || 0)
      ]);
    }

    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.header('Content-Disposition', 'attachment; filename=orders-export-' + new Date().toISOString().slice(0, 10) + '.csv');
    res.send(rows.map(r => r.map(cell => `"${cell}"`).join(',')));
  } catch (e) {
    res.status(500).json({ error: 'Could not export orders' });
  }
});

/**
 * GET /api/admin/orders/:id
 * Admin: order detail
 */
router.get('/orders/:id', requirePermission('orders.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const order = await Order.findOne({ id: req.params.id }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });

    res.json({
      id: order.id,
      userId: order.userId,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      items: order.items,
      customer: order.customer,
      subtotal: order.subtotal,
      shipping: order.shipping,
      discount: order.discount,
      coupon: order.coupon,
      total: order.total,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: order.razorpayPaymentId,
      trackingNumber: order.trackingNumber,
      carrier: order.carrier,
      estimatedDelivery: order.estimatedDelivery,
      cancelledReason: order.cancelledReason,
      statusHistory: order.statusHistory || [],
      inventoryWarning: order.inventoryWarning,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load order.' });
  }
});

/**
 * PATCH /api/admin/orders/:id/status
 * Admin: update order status (valid state transitions only)
 */
router.patch('/orders/:id/status', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { status, note = '', reason = '' } = req.body || {};
    if (!status) return res.status(400).json({ error: 'Status is required.' });

    const validStatuses = ['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refund Requested', 'Refunded'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Use one of: ${validStatuses.join(', ')}` });
    }

    const order = await Order.findOne({ id: req.params.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // State transition validation
    const currentStatus = order.status;
    const invalidTransitions = {
      'Cancelled': ['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered'],
      'Delivered': ['New', 'Confirmed', 'Processing']
    };

    if (invalidTransitions[currentStatus]?.includes(status)) {
      return res.status(400).json({ error: `Cannot transition from ${currentStatus} to ${status}.` });
    }

    // If cancelling, release any remaining reservations and restore stock
    if (status === 'Cancelled' && currentStatus !== 'Cancelled') {
      await releaseStockReservation(order.id);
      for (const item of order.items || []) {
        await Product.updateOne(
          { id: item.id },
          { $inc: { stockQuantity: item.qty } }
        ).catch(() => {});
        await InventoryMovement.create({
          productId: item.id,
          event: 'return',
          quantity: item.qty,
          reference: `order-cancel-${order.id}`,
          updatedBy: req.user.email || 'admin'
        }).catch(() => {});
      }
    }

    order.status = status;
    if (!order.statusHistory) order.statusHistory = [];
    order.statusHistory.push({
      status,
      timestamp: new Date(),
      note: reason || note,
      updatedBy: req.user.email || 'admin'
    });

    await order.save();

    // Audit log
    await AuditLog.create({
      action: 'order.status_update',
      entity: 'Order',
      entityId: order.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { from: currentStatus, to: status, reason: reason || note }
    }).catch(() => {});

    // Notification event
    if (['Shipped', 'Delivered', 'Cancelled'].includes(status)) {
      await OutboxEvent.updateOne(
        { dedupeKey: `order.${status.toLowerCase()}:${order.id}` },
        {
          $setOnInsert: {
            eventType: `order.${status.toLowerCase()}`,
            payload: {
              orderId: order.id,
              userId: order.userId,
              status,
              customer: {
                email: order.customer?.email || '',
                name: order.customer?.name || ''
              },
              trackingNumber: order.trackingNumber || '',
              carrier: order.carrier || '',
              estimatedDelivery: order.estimatedDelivery || null
            },
            dedupeKey: `order.${status.toLowerCase()}:${order.id}`,
            status: 'pending'
          }
        },
        { upsert: true }
      ).catch(() => {});
    }

    res.json({ ok: true, order: { id: order.id, status: order.status, statusHistory: order.statusHistory } });
  } catch (e) {
    console.error('Order status update error:', e);
    res.status(500).json({ error: 'Could not update order status' });
  }
});

/**
 * PATCH /api/admin/orders/:id/shipment
 * Admin: update shipment details
 */
router.patch('/orders/:id/shipment', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { trackingNumber, carrier, estimatedDelivery } = req.body || {};
    const order = await Order.findOne({ id: req.params.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (trackingNumber !== undefined) order.trackingNumber = trackingNumber;
    if (carrier !== undefined) order.carrier = carrier;
    if (estimatedDelivery !== undefined) order.estimatedDelivery = new Date(estimatedDelivery);

    await order.save();

    await AuditLog.create({
      action: 'order.shipment_update',
      entity: 'Order',
      entityId: order.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { trackingNumber, carrier, estimatedDelivery }
    }).catch(() => {});

    res.json({ ok: true, order: { id: order.id, trackingNumber: order.trackingNumber, carrier: order.carrier } });
  } catch (e) {
    res.status(500).json({ error: 'Could not update shipment details' });
  }
});

/**
 * POST /api/admin/orders/:id/notes
 * Admin: add internal notes to order
 */
router.post('/orders/:id/notes', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { note } = req.body || {};
    if (!note) return res.status(400).json({ error: 'Note is required.' });

    const order = await Order.findOne({ id: req.params.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (!order.adminNotes) order.adminNotes = [];
    order.adminNotes.push({
      note,
      by: req.user.email,
      timestamp: new Date()
    });

    await order.save();

    res.json({ ok: true, adminNotes: order.adminNotes });
  } catch (e) {
    res.status(500).json({ error: 'Could not add note' });
  }
});

/**
 * POST /api/admin/orders/:id/cancel
 * Admin: cancel an order with restocking
 */
router.post('/orders/:id/cancel', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { reason } = req.body || {};
    const order = await Order.findOne({ id: req.params.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (order.status === 'Cancelled' || order.status === 'Delivered') {
      return res.status(400).json({ error: `Order is ${order.status.toLowerCase()}. Cannot cancel.` });
    }

    // Release reservations
    await releaseStockReservation(order.id);

    // Create restock movements and restore stock for each item
    for (const item of order.items) {
      await InventoryMovement.create({
        productId: item.id,
        event: 'return',
        quantity: item.qty,
        reference: `order-cancel-${order.id}`,
        updatedBy: req.user.email || 'admin'
      }).catch(() => {});

      await Product.updateOne(
        { id: item.id },
        { $inc: { stockQuantity: item.qty } }
      ).catch(() => {});
    }

    order.status = 'Cancelled';
    order.cancelledReason = reason || 'Cancelled by admin';
    if (!order.statusHistory) order.statusHistory = [];
    order.statusHistory.push({
      status: 'Cancelled',
      timestamp: new Date(),
      note: reason || 'Cancelled by admin',
      updatedBy: req.user.email || 'admin'
    });

    await order.save();

    // Audit log
    await AuditLog.create({
      action: 'order.cancel',
      entity: 'Order',
      entityId: order.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { reason }
    }).catch(() => {});

    res.json({ ok: true, message: 'Order cancelled', orderId: order.id });
  } catch (e) {
    console.error('Order cancel error:', e);
    res.status(500).json({ error: 'Could not cancel order' });
  }
});

/**
 * POST /api/admin/orders/bulk-update
 * Admin: bulk update order statuses
 */
router.post('/orders/bulk-update', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { orderIds, status, reason } = req.body || {};
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return res.status(400).json({ error: 'orderIds array is required.' });
    }

    const validStatuses = ['Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Use one of: ${validStatuses.join(', ')}` });
    }

    const results = { updated: 0, failed: 0, errors: [] };

    for (const orderId of orderIds) {
      try {
        const order = await Order.findOne({ id: orderId });
        if (!order) {
          results.failed++;
          results.errors.push({ orderId, error: 'Order not found' });
          continue;
        }

        if (status) {
          const wasCancelled = order.status === 'Cancelled';
          order.status = status;
          if (status === 'Cancelled' && !wasCancelled) {
            await releaseStockReservation(order.id);
            for (const item of order.items || []) {
              await Product.updateOne(
                { id: item.id },
                { $inc: { stockQuantity: item.qty } }
              ).catch(() => {});
            }
          }
          if (!order.statusHistory) order.statusHistory = [];
          order.statusHistory.push({
            status,
            timestamp: new Date(),
            note: reason || 'Bulk status update',
            updatedBy: req.user.email || 'admin'
          });
        }
        await order.save();
        results.updated++;
      } catch (e) {
        results.failed++;
        results.errors.push({ orderId, error: e.message });
      }
    }

    await AuditLog.create({
      action: 'order.bulk_update',
      entity: 'Order',
      entityId: 'bulk',
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { count: orderIds.length, status, updated: results.updated, failed: results.failed }
    }).catch(() => {});

    res.json({ ok: true, ...results });
  } catch (e) {
    res.status(500).json({ error: 'Could not bulk update orders' });
  }
});

// ---- Admin Cart Management ----

/**
 * GET /api/admin/carts
 * Admin: view all carts (active, abandoned, guest)
 */
router.get('/carts', requirePermission('orders.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.userId) filter.userId = req.query.userId;
    if (req.query.guestKey) filter.guestKey = req.query.guestKey;

    const [carts, total] = await Promise.all([
      Cart.find(filter)
        .sort({ lastUpdated: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Cart.countDocuments(filter)
    ]);

    res.json({
      carts: carts.map(c => ({
        id: c._id,
        userId: c.userId,
        guestKey: c.guestKey,
        itemCount: c.items?.length || 0,
        totalPaise: c.total,
        total: c.total / 100,
        coupon: c.couponCode,
        status: c.status,
        lastUpdated: c.lastUpdated,
        age: Math.round((Date.now() - new Date(c.lastUpdated).getTime()) / 3600000) + 'h'
      })),
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load carts' });
  }
});

module.exports = router;