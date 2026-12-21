const express = require('express');
const mongoose = require('mongoose');
const crypto = require('crypto');
const { requireAdmin, requirePermission } = require('../middleware/permissions');
const ShippingRule = require('../models/ShippingRule');
const Shipping = require('../models/Shipping');
const StoreSettings = require('../models/StoreSettings');
const Order = require('../models/Order');
const AuditLog = require('../models/AuditLog');
const OutboxEvent = require('../models/OutboxEvent');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Valid shipment status transitions
const SHIPMENT_STATUS_TRANSITIONS = {
  pending: ['ready_to_ship', 'cancelled'],
  ready_to_ship: ['packed', 'cancelled'],
  packed: ['dispatched', 'cancelled'],
  dispatched: ['in_transit'],
  in_transit: ['out_for_delivery', 'delivery_failed', 'rto_initiated'],
  out_for_delivery: ['delivered', 'delivery_failed', 'delivery_rescheduled'],
  delivery_failed: ['delivery_rescheduled', 'rto_initiated', 'cancelled'],
  delivery_rescheduled: ['out_for_delivery', 'rto_initiated'],
  rto_initiated: ['rto_in_transit', 'cancelled'],
  rto_in_transit: ['rto_delivered'],
  rto_delivered: [],
  delivered: [],
  cancelled: []
};

/**
 * GET /api/admin/delivery-zones
 * List all delivery zones from StoreSettings
 */
router.get('/delivery-zones', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const settings = await StoreSettings.findOne().lean();
    const zones = settings?.deliveryZones || [];
    res.json({ zones });
  } catch (e) {
    res.status(500).json({ error: 'Could not load delivery zones.' });
  }
});

/**
 * POST /api/admin/delivery-zones
 * Add a new delivery zone
 */
router.post('/delivery-zones', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { zoneName, pinPrefix, states, cities, active, codEligible, freeShippingAbove, estimatedDeliveryDays, handlingCharge } = req.body || {};
    if (!zoneName) return res.status(400).json({ error: 'zoneName is required.' });

    const settings = await StoreSettings.findOne();
    if (!settings.deliveryZones) settings.deliveryZones = [];

    // Prevent duplicate zone names
    if (settings.deliveryZones.some(z => z.zoneName === zoneName)) {
      return res.status(409).json({ error: 'Delivery zone with this name already exists.' });
    }

    settings.deliveryZones.push({
      zoneName,
      pinPrefix: pinPrefix || '',
      states: states || [],
      cities: cities || [],
      active: active !== false,
      codEligible: codEligible !== false,
      freeShippingAbove: freeShippingAbove !== null ? Number(freeShippingAbove) : null,
      estimatedDeliveryDays: Number(estimatedDeliveryDays || 3),
      handlingCharge: Number(handlingCharge || 0)
    });

    await settings.save();

    await AuditLog.create({
      action: 'delivery_zone.create',
      entity: 'StoreSettings',
      entityId: settings._id?.toString() || '',
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { zoneName, pinPrefix }
    }).catch(() => {});

    res.json({ ok: true, zone: settings.deliveryZones[settings.deliveryZones.length - 1] });
  } catch (e) {
    res.status(500).json({ error: 'Could not create delivery zone.' });
  }
});

/**
 * PATCH /api/admin/delivery-zones/:zoneName
 * Update an existing delivery zone
 */
router.patch('/delivery-zones/:zoneName', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const settings = await StoreSettings.findOne();
    const zoneIndex = settings.deliveryZones.findIndex(z => z.zoneName === req.params.zoneName);
    if (zoneIndex === -1) return res.status(404).json({ error: 'Delivery zone not found.' });

    const { pinPrefix, states, cities, active, codEligible, freeShippingAbove, estimatedDeliveryDays, handlingCharge } = req.body || {};
    if (pinPrefix !== undefined) settings.deliveryZones[zoneIndex].pinPrefix = pinPrefix;
    if (states !== undefined) settings.deliveryZones[zoneIndex].states = states;
    if (cities !== undefined) settings.deliveryZones[zoneIndex].cities = cities;
    if (active !== undefined) settings.deliveryZones[zoneIndex].active = active;
    if (codEligible !== undefined) settings.deliveryZones[zoneIndex].codEligible = codEligible;
    if (freeShippingAbove !== undefined) settings.deliveryZones[zoneIndex].freeShippingAbove = Number(freeShippingAbove);
    if (estimatedDeliveryDays !== undefined) settings.deliveryZones[zoneIndex].estimatedDeliveryDays = Number(estimatedDeliveryDays);
    if (handlingCharge !== undefined) settings.deliveryZones[zoneIndex].handlingCharge = Number(handlingCharge);

    await settings.save();

    await AuditLog.create({
      action: 'delivery_zone.update',
      entity: 'StoreSettings',
      entityId: settings._id?.toString() || '',
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { zoneName: req.params.zoneName }
    }).catch(() => {});

    res.json({ ok: true, zone: settings.deliveryZones[zoneIndex] });
  } catch (e) {
    res.status(500).json({ error: 'Could not update delivery zone.' });
  }
});

/**
 * DELETE /api/admin/delivery-zones/:zoneName
 * Remove a delivery zone
 */
router.delete('/delivery-zones/:zoneName', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const settings = await StoreSettings.findOne();
    const initialCount = settings.deliveryZones.length;
    settings.deliveryZones = settings.deliveryZones.filter(z => z.zoneName !== req.params.zoneName);

    if (settings.deliveryZones.length === initialCount) {
      return res.status(404).json({ error: 'Delivery zone not found.' });
    }

    await settings.save();

    await AuditLog.create({
      action: 'delivery_zone.delete',
      entity: 'StoreSettings',
      entityId: settings._id?.toString() || '',
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { zoneName: req.params.zoneName }
    }).catch(() => {});

    res.json({ ok: true, message: 'Delivery zone deleted.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not delete delivery zone.' });
  }
});

/**
 * GET /api/admin/shipping-rules
 * List all shipping rules
 */
router.get('/shipping-rules', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const filter = {};
    if (req.query.active !== undefined) filter.active = req.query.active === 'true';
    const rules = await ShippingRule.find(filter).sort({ prefix: 1 }).lean();
    res.json({ rules });
  } catch (e) {
    res.status(500).json({ error: 'Could not load shipping rules.' });
  }
});

/**
 * POST /api/admin/shipping-rules
 * Create a shipping rule
 */
router.post('/shipping-rules', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { prefix, charge, label, active, deliveryZone, codEligible, estimatedDeliveryDays, handlingCharge } = req.body || {};
    if (charge === undefined) return res.status(400).json({ error: 'charge is required.' });

    const rule = new ShippingRule({
      prefix: prefix || '',
      charge: Number(charge),
      label: label || 'Standard shipping',
      active: active !== false,
      deliveryZone: deliveryZone || 'default',
      codEligible: codEligible !== false,
      estimatedDeliveryDays: Number(estimatedDeliveryDays || 3),
      handlingCharge: Number(handlingCharge || 0)
    });
    await rule.save();

    await AuditLog.create({
      action: 'shipping_rule.create',
      entity: 'ShippingRule',
      entityId: rule._id.toString(),
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { prefix, charge }
    }).catch(() => {});

    res.json({ ok: true, rule });
  } catch (e) {
    res.status(500).json({ error: 'Could not create shipping rule.' });
  }
});

/**
 * PATCH /api/admin/shipping-rules/:id
 * Update a shipping rule
 */
router.patch('/shipping-rules/:id', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { charge, label, active, deliveryZone, codEligible, estimatedDeliveryDays, handlingCharge } = req.body || {};
    const updates = {};
    if (charge !== undefined) updates.charge = Number(charge);
    if (label !== undefined) updates.label = label;
    if (active !== undefined) updates.active = active;
    if (deliveryZone !== undefined) updates.deliveryZone = deliveryZone;
    if (codEligible !== undefined) updates.codEligible = codEligible;
    if (estimatedDeliveryDays !== undefined) updates.estimatedDeliveryDays = Number(estimatedDeliveryDays);
    if (handlingCharge !== undefined) updates.handlingCharge = Number(handlingCharge);

    const rule = await ShippingRule.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true });
    if (!rule) return res.status(404).json({ error: 'Shipping rule not found.' });

    await AuditLog.create({
      action: 'shipping_rule.update',
      entity: 'ShippingRule',
      entityId: req.params.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: updates
    }).catch(() => {});

    res.json({ ok: true, rule });
  } catch (e) {
    res.status(500).json({ error: 'Could not update shipping rule.' });
  }
});

/**
 * POST /api/admin/shipments
 * Create a shipment for an order
 */
router.post('/shipments', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { orderId, carrier, awbNumber, trackingNumber, trackingUrl, provider, shippingCharge, estimatedDelivery, codEligible } = req.body || {};
    if (!orderId) return res.status(400).json({ error: 'orderId is required.' });

    const order = await Order.findOne({ id: orderId });
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    // Prevent duplicate shipment
    const existing = await Shipping.findOne({ orderId });
    if (existing) {
      return res.status(409).json({ error: 'Shipment already exists for this order.', shipment: existing });
    }

    const shipmentId = 'SHP-' + Date.now().toString(36).toUpperCase();
    const shipment = new Shipping({
      shipmentId,
      orderId: order.id,
      userId: order.userId || null,
      provider: provider || 'manual',
      carrier: carrier || '',
      awbNumber: awbNumber || '',
      trackingNumber: trackingNumber || '',
      trackingUrl: trackingUrl || '',
      shippingAddress: {
        name: order.customer?.name || '',
        phone: order.customer?.phone || '',
        line1: order.customer?.address || '',
        city: order.customer?.city || '',
        state: order.customer?.state || '',
        pin: order.customer?.pin || '',
        country: 'IN'
      },
      shippingCharge: Number(shippingCharge ?? order.shipping ?? 0),
      currency: 'INR',
      codEligible: codEligible !== false,
      status: 'ready_to_ship',
      estimatedDelivery: estimatedDelivery ? new Date(estimatedDelivery) : null,
      statusHistory: [{
        status: 'ready_to_ship',
        timestamp: new Date(),
        note: 'Shipment created',
        updatedBy: req.user.email || 'admin'
      }]
    });

    await shipment.save();

    await AuditLog.create({
      action: 'shipment.create',
      entity: 'Shipping',
      entityId: shipmentId,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { orderId, carrier, awbNumber }
    }).catch(() => {});

    res.json({ ok: true, shipment });
  } catch (e) {
    res.status(500).json({ error: 'Could not create shipment.' });
  }
});

/**
 * GET /api/admin/shipments
 * List shipments with filtering and search
 */
router.get('/shipments', requirePermission('orders.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;
    const filter = {};

    if (req.query.status) filter.status = req.query.status;
    if (req.query.orderId) filter.orderId = req.query.orderId;
    if (req.query.carrier) filter.carrier = new RegExp(escapeRegex(req.query.carrier), 'i');
    if (req.query.trackingNumber) filter.trackingNumber = new RegExp(escapeRegex(req.query.trackingNumber), 'i');
    if (req.query.provider) filter.provider = req.query.provider;

    const [shipments, total] = await Promise.all([
      Shipping.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Shipping.countDocuments(filter)
    ]);

    res.json({
      shipments: shipments.map(s => ({
        shipmentId: s.shipmentId,
        orderId: s.orderId,
        provider: s.provider,
        carrier: s.carrier,
        awbNumber: s.awbNumber,
        trackingNumber: s.trackingNumber,
        status: s.status,
        codEligible: s.codEligible,
        shippingCharge: s.shippingCharge,
        estimatedDelivery: s.estimatedDelivery,
        actualDelivery: s.actualDelivery,
        deliveryAttemptCount: s.deliveryAttemptCount,
        pin: s.shippingAddress?.pin,
        city: s.shippingAddress?.city,
        state: s.shippingAddress?.state,
        createdAt: s.createdAt
      })),
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load shipments.' });
  }
});

/**
 * GET /api/admin/shipments/export
 * Export shipments as CSV
 */
router.get('/shipments/export', requirePermission('orders.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.provider) filter.provider = req.query.provider;

    const shipments = await Shipping.find(filter).sort({ createdAt: -1 }).lean();

    const headers = ['Shipment ID', 'Order ID', 'Provider', 'Carrier', 'AWB', 'Tracking #', 'Status', 'PIN', 'City', 'State', 'Est. Delivery', 'Actual Delivery', 'Attempts', 'Created'];
    const rows = [headers];

    for (const s of shipments) {
      rows.push([
        s.shipmentId,
        s.orderId,
        s.provider || 'manual',
        s.carrier || '',
        s.awbNumber || '',
        s.trackingNumber || '',
        s.status,
        s.shippingAddress?.pin || '',
        s.shippingAddress?.city || '',
        s.shippingAddress?.state || '',
        s.estimatedDelivery ? s.estimatedDelivery.toISOString().slice(0, 10) : '',
        s.actualDelivery ? s.actualDelivery.toISOString().slice(0, 10) : '',
        String(s.deliveryAttemptCount || 0),
        s.createdAt ? s.createdAt.toISOString().slice(0, 10) : ''
      ]);
    }

    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.header('Content-Disposition', 'attachment; filename=shipments-export-' + new Date().toISOString().slice(0, 10) + '.csv');
    res.send(rows.map(r => r.map(cell => `"${cell}"`).join(',')));
  } catch (e) {
    res.status(500).json({ error: 'Could not export shipments.' });
  }
});

/**
 * GET /api/admin/shipments/:shipmentId
 * Get a single shipment with full details
 */
router.get('/shipments/:shipmentId', requirePermission('orders.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const shipment = await Shipping.findOne({ shipmentId: req.params.shipmentId }).lean();
    if (!shipment) return res.status(404).json({ error: 'Shipment not found.' });

    res.json({ ok: true, shipment });
  } catch (e) {
    res.status(500).json({ error: 'Could not load shipment.' });
  }
});

/**
 * POST /api/admin/shipments/:shipmentId/status
 * Update shipment status (with transition validation)
 */
router.post('/shipments/:shipmentId/status', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { status, note, carrier, awbNumber, trackingNumber, trackingUrl, estimatedDelivery, deliveryAttemptCount, failureReason } = req.body || {};
    if (!status) return res.status(400).json({ error: 'Status is required.' });

    const shipment = await Shipping.findOne({ shipmentId: req.params.shipmentId });
    if (!shipment) return res.status(404).json({ error: 'Shipment not found.' });

    // Validate status transition
    const validNext = SHIPMENT_STATUS_TRANSITIONS[shipment.status] || [];
    if (!validNext.includes(status)) {
      return res.status(400).json({
        error: `Invalid status transition from '${shipment.status}' to '${status}'.`,
        validTransitions: validNext
      });
    }

    shipment.status = status;
    if (carrier) shipment.carrier = carrier;
    if (awbNumber) shipment.awbNumber = awbNumber;
    if (trackingNumber) shipment.trackingNumber = trackingNumber;
    if (trackingUrl) shipment.trackingUrl = trackingUrl;
    if (estimatedDelivery) shipment.estimatedDelivery = new Date(estimatedDelivery);
    if (deliveryAttemptCount !== undefined) shipment.deliveryAttemptCount = deliveryAttemptCount;
    if (failureReason !== undefined) shipment.failureReason = failureReason;

    if (!shipment.statusHistory) shipment.statusHistory = [];
    shipment.statusHistory.push({
      status,
      timestamp: new Date(),
      note: note || '',
      updatedBy: req.user.email || 'admin'
    });

    if (status === 'delivered') {
      shipment.actualDelivery = new Date();
    }

    await shipment.save();

    // Create notification outbox event for significant transitions
    const notifiableStatuses = ['packed', 'dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'delivery_failed', 'delivery_rescheduled', 'rto_initiated'];
    if (notifiableStatuses.includes(status)) {
      await OutboxEvent.updateOne(
        { dedupeKey: `shipment.${status}:${shipment.shipmentId}` },
        {
          $setOnInsert: {
            eventType: `shipment.${status}`,
            payload: {
              shipmentId: shipment.shipmentId,
              orderId: shipment.orderId,
              trackingNumber: shipment.trackingNumber,
              carrier: shipment.carrier,
              estimatedDelivery: shipment.estimatedDelivery,
              failureReason: shipment.failureReason || ''
            },
            dedupeKey: `shipment.${status}:${shipment.shipmentId}`,
            status: 'pending'
          }
        },
        { upsert: true }
      ).catch(() => {});
    }

    await AuditLog.create({
      action: 'shipment.status_update',
      entity: 'Shipping',
      entityId: shipment.shipmentId,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { from: validNext, to: status, note }
    }).catch(() => {});

    res.json({ ok: true, shipment });
  } catch (e) {
    res.status(500).json({ error: 'Could not update shipment status.' });
  }
});

/**
 * POST /api/admin/shipments/:shipmentId/notes
 * Add an admin note to a shipment
 */
router.post('/shipments/:shipmentId/notes', requirePermission('orders.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { note } = req.body || {};
    if (!note) return res.status(400).json({ error: 'Note is required.' });

    const shipment = await Shipping.findOne({ shipmentId: req.params.shipmentId });
    if (!shipment) return res.status(404).json({ error: 'Shipment not found.' });

    if (!shipment.adminNotes) shipment.adminNotes = [];
    shipment.adminNotes.push({
      note,
      by: req.user.email || 'admin',
      timestamp: new Date()
    });
    await shipment.save();

    res.json({ ok: true, adminNotes: shipment.adminNotes });
  } catch (e) {
    res.status(500).json({ error: 'Could not add shipment note.' });
  }
});

module.exports = router;