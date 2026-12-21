const express = require('express');
const mongoose = require('mongoose');
const { requireUser } = require('../middleware/auth');
const Order = require('../models/Order');
const InventoryReservation = require('../models/InventoryReservation');
const InventoryMovement = require('../models/InventoryMovement');
const OutboxEvent = require('../models/OutboxEvent');
const AuditLog = require('../models/AuditLog');
const Product = require('../models/Product');
const { releaseStockReservation } = require('../services/orderService');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/orders
 * Get current user's order history
 */
router.get('/', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const filter = { userId: req.user.id };
    if (req.query.status) filter.status = req.query.status;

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
        items: o.items.length,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt
      })),
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load orders' });
  }
});

/**
 * GET /api/orders/:id
 * Get order details (only owner can view)
 */
router.get('/:id', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const order = await Order.findOne({ id: req.params.id, userId: req.user.id }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });

    res.json({
      id: order.id,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      items: order.items.map(i => ({
        id: i.id,
        name: i.name,
        price: i.price,
        qty: i.qty,
        size: i.size,
        color: i.color
      })),
      customer: {
        name: order.customer.name,
        email: order.customer.email,
        phone: order.customer.phone,
        address: order.customer.address,
        city: order.customer.city,
        state: order.customer.state,
        pin: order.customer.pin
      },
      subtotal: order.subtotal,
      shipping: order.shipping,
      discount: order.discount,
      coupon: order.coupon,
      total: order.total,
      statusHistory: order.statusHistory || [],
      trackingNumber: order.trackingNumber,
      carrier: order.carrier,
      estimatedDelivery: order.estimatedDelivery,
      cancelledReason: order.cancelledReason,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load order' });
  }
});

/**
 * GET /api/orders/:id/tracking
 * Get order tracking information
 */
router.get('/:id/tracking', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const order = await Order.findOne({ id: req.params.id, userId: req.user.id }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });

    res.json({
      trackingNumber: order.trackingNumber || '',
      carrier: order.carrier || '',
      estimatedDelivery: order.estimatedDelivery,
      status: order.status,
      statusHistory: order.statusHistory || []
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load tracking info' });
  }
});

/**
 * GET /api/orders/:id/invoice
 * Get order invoice data
 */
router.get('/:id/invoice', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const order = await Order.findOne({ id: req.params.id, userId: req.user.id }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found' });

    res.json({
      invoice: {
        orderId: order.id,
        date: order.createdAt,
        customer: order.customer,
        items: order.items,
        subtotal: order.subtotal,
        shipping: order.shipping,
        discount: order.discount,
        coupon: order.coupon,
        total: order.total,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        currency: 'INR'
      }
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load invoice' });
  }
});

/**
 * POST /api/orders/:id/cancel
 * Customer requests order cancellation
 */
router.post('/:id/cancel', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const order = await Order.findOne({ id: req.params.id, userId: req.user.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Only cancel orders that haven't shipped/delivered
    const cancellableStatuses = ['New', 'Confirmed', 'Processing'];
    if (!cancellableStatuses.includes(order.status)) {
      return res.status(400).json({ error: 'Order cannot be cancelled once it has shipped or been delivered.' });
    }

    const { reason } = req.body || {};
    order.status = 'Cancelled';
    if (order.statusHistory === undefined) order.statusHistory = [];
    order.statusHistory.push({
      status: 'Cancelled',
      timestamp: new Date(),
      note: reason || 'Customer cancellation request',
      updatedBy: 'customer'
    });
    order.cancelledReason = reason || '';

    // Release any active inventory reservations and restore committed stock
    await releaseStockReservation(order.id);

    for (const item of order.items) {
      await Product.updateOne(
        { id: item.id },
        { $inc: { stockQuantity: item.qty } }
      ).catch(() => {});

      await InventoryMovement.create({
        productId: item.id,
        event: 'return',
        quantity: item.qty,
        reference: `order-cancel-${order.id}`,
        updatedBy: 'customer'
      }).catch(() => {});
    }

    // Create notification event
    await OutboxEvent.updateOne(
      { dedupeKey: `order.cancelled:${order.id}` },
      {
        $setOnInsert: {
          eventType: 'order.cancelled',
          payload: {
            orderId: order.id,
            userId: order.userId,
            reason,
            customer: {
              email: order.customer?.email || '',
              name: order.customer?.name || ''
            }
          },
          dedupeKey: `order.cancelled:${order.id}`,
          status: 'pending'
        }
      },
      { upsert: true }
    );

    await order.save();

    res.json({ ok: true, message: 'Order cancellation request submitted', orderId: order.id });
  } catch (e) {
    res.status(500).json({ error: 'Could not process cancellation' });
  }
});

/**
 * POST /api/orders/:id/return-request
 * Submit a return request (infrastructure only, no auto-restock)
 */
router.post('/:id/return-request', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const order = await Order.findOne({ id: req.params.id, userId: req.user.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Only return Delivered or Shipped orders
    const returnableStatuses = ['Shipped', 'Delivered'];
    if (!returnableStatuses.includes(order.status)) {
      return res.status(400).json({ error: 'Returns can only be requested for shipped or delivered orders.' });
    }

    const { reason } = req.body || {};
    order.returnStatus = 'Requested';
    order.returnReason = reason || '';
    if (order.statusHistory === undefined) order.statusHistory = [];
    order.statusHistory.push({
      status: order.status,
      timestamp: new Date(),
      note: `Return requested: ${reason || ''}`,
      updatedBy: 'customer'
    });

    await order.save();

    res.json({ ok: true, message: 'Return request submitted. Our team will follow up with you.', orderId: order.id });
  } catch (e) {
    res.status(500).json({ error: 'Could not process return request' });
  }
});

module.exports = router;