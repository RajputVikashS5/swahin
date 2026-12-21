const express = require('express');
const mongoose = require('mongoose');
const { requirePermission } = require('../middleware/permissions');
const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const Order = require('../models/Order');
const AuditLog = require('../models/AuditLog');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/admin/coupons
 * List coupons with filtering and search
 */
router.get('/admin/coupons', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;
    const filter = {};

    if (req.query.active !== undefined) filter.active = req.query.active === 'true';
    if (req.query.type) filter.type = req.query.type;
    if (req.query.q) {
      const safeQ = escapeRegex(req.query.q);
      filter.$or = [
        { code: new RegExp(safeQ, 'i') },
        { name: new RegExp(safeQ, 'i') }
      ];
    }

    const [coupons, total] = await Promise.all([
      Coupon.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Coupon.countDocuments(filter)
    ]);

    // Add usage counts
    const enriched = await Promise.all(coupons.map(async (c) => {
      const usageCount = await CouponUsage.countDocuments({
        couponCode: c.code,
        redemptionStatus: 'redeemed'
      });
      return { ...c, usageCount };
    }));

    res.json({
      coupons: enriched,
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load coupons.' });
  }
});

/**
 * POST /api/admin/coupons
 * Create a coupon
 */
router.post('/admin/coupons', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const {
      code, name, description, type, value, maxDiscount,
      minOrder, startDate, endDate, usageLimit,
      perCustomerLimit, applicableProducts, applicableVariants,
      applicableCategories, excludedProducts, excludedCategories,
      eligibleCustomers, firstOrderOnly, eligiblePaymentMethods,
      freeShippingEligible, stackable, exclusiveWith,
      autoApply, priority
    } = req.body || {};

    if (!code || !name || !type || value === undefined) {
      return res.status(400).json({ error: 'code, name, type, and value are required' });
    }

    const normalizedCode = code.toLowerCase().trim();
    const existing = await Coupon.findOne({ code: normalizedCode });
    if (existing) {
      return res.status(409).json({ error: 'Coupon code already exists' });
    }

    const coupon = new Coupon({
      code: normalizedCode,
      name,
      description: description || '',
      type,
      value: Number(value),
      maxDiscount: Number(maxDiscount || 0),
      minOrder: Number(minOrder || 0),
      startDate: startDate ? new Date(startDate) : new Date(),
      endDate: endDate ? new Date(endDate) : null,
      usageLimit: Number(usageLimit || 0),
      perCustomerLimit: Number(perCustomerLimit || 0),
      applicableProducts: applicableProducts || [],
      applicableVariants: applicableVariants || [],
      applicableCategories: applicableCategories || [],
      excludedProducts: excludedProducts || [],
      excludedCategories: excludedCategories || [],
      eligibleCustomers: eligibleCustomers || [],
      firstOrderOnly: firstOrderOnly || false,
      eligiblePaymentMethods: eligiblePaymentMethods || [],
      freeShippingEligible: freeShippingEligible || false,
      stackable: stackable || false,
      exclusiveWith: exclusiveWith || [],
      autoApply: autoApply || false,
      priority: Number(priority || 0),
      createdBy: req.user.email || 'admin',
      updatedBy: req.user.email || 'admin'
    });

    await coupon.save();

    await AuditLog.create({
      action: 'coupon.create',
      entity: 'Coupon',
      entityId: coupon._id.toString(),
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { code, name, type }
    }).catch(() => {});

    res.json({ ok: true, coupon });
  } catch (e) {
    res.status(500).json({ error: 'Could not create coupon.' });
  }
});

/**
 * PATCH /api/admin/coupons/:code
 * Update a coupon
 */
router.patch('/admin/coupons/:code', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const code = req.params.code.toLowerCase().trim();
    const coupon = await Coupon.findOne({ code });
    if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });

    const updates = {};
    const allowed = [
      'name', 'description', 'type', 'value', 'maxDiscount',
      'minOrder', 'startDate', 'endDate', 'usageLimit',
      'perCustomerLimit', 'applicableProducts', 'applicableVariants',
      'applicableCategories', 'excludedProducts', 'excludedCategories',
      'eligibleCustomers', 'firstOrderOnly', 'eligiblePaymentMethods',
      'freeShippingEligible', 'stackable', 'exclusiveWith',
      'autoApply', 'priority', 'active'
    ];

    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === 'active') updates[key] = Boolean(req.body[key]);
        else if (['value', 'maxDiscount', 'minOrder', 'usageLimit', 'perCustomerLimit', 'priority'].includes(key)) {
          updates[key] = Number(req.body[key]);
        } else if (key === 'startDate' || key === 'endDate') {
          updates[key] = req.body[key] ? new Date(req.body[key]) : undefined;
        } else {
          updates[key] = req.body[key];
        }
      }
    }

    updates.updatedBy = req.user.email || 'admin';

    const updated = await Coupon.findOneAndUpdate({ code }, { $set: updates }, { new: true });

    await AuditLog.create({
      action: 'coupon.update',
      entity: 'Coupon',
      entityId: coupon._id.toString(),
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { code, updatedFields: Object.keys(updates) }
    }).catch(() => {});

    res.json({ ok: true, coupon: updated });
  } catch (e) {
    res.status(500).json({ error: 'Could not update coupon.' });
  }
});

/**
 * DELETE /api/admin/coupons/:code
 * Soft-delete coupon (deactivate)
 */
router.delete('/admin/coupons/:code', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const code = req.params.code.toLowerCase().trim();
    const coupon = await Coupon.findOne({ code });
    if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });

    coupon.active = false;
    coupon.updatedBy = req.user.email || 'admin';
    await coupon.save();

    await AuditLog.create({
      action: 'coupon.deactivate',
      entity: 'Coupon',
      entityId: coupon._id.toString(),
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { code }
    }).catch(() => {});

    res.json({ ok: true, message: 'Coupon deactivated' });
  } catch (e) {
    res.status(500).json({ error: 'Could not deactivate coupon.' });
  }
});

/**
 * GET /api/admin/coupons/:code
 * Get coupon details
 */
router.get('/admin/coupons/:code', requirePermission('settings.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const code = req.params.code.toLowerCase().trim();
    const coupon = await Coupon.findOne({ code }).lean();
    if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });

    const usageStats = {
      totalReserved: await CouponUsage.countDocuments({ couponCode: coupon.code, redemptionStatus: 'reserved' }),
      totalRedeemed: await CouponUsage.countDocuments({ couponCode: coupon.code, redemptionStatus: 'redeemed' }),
      totalReleased: await CouponUsage.countDocuments({ couponCode: coupon.code, redemptionStatus: 'released' }),
      totalExpired: await CouponUsage.countDocuments({ couponCode: coupon.code, redemptionStatus: 'expired' })
    };

    res.json({ ok: true, coupon, usageStats });
  } catch (e) {
    res.status(500).json({ error: 'Could not load coupon.' });
  }
});

module.exports = router;