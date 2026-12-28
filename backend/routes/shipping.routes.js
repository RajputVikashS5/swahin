const express = require('express');
const mongoose = require('mongoose');
const StoreSettings = require('../models/StoreSettings');
const ShippingRule = require('../models/ShippingRule');
const Coupon = require('../models/Coupon');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * POST /api/shipping/quote
 * Get shipping quote for a PIN code
 * Validates PIN code format, delivery serviceability, free shipping threshold,
 * COD eligibility, and shipping charge calculation.
 */
router.post('/api/shipping/quote', async (req, res) => {
  const pin = String(req.body.pin || '').trim();
  const subtotal = Number(req.body.subtotal || 0);
  const paymentMethod = req.body.paymentMethod || 'COD';

  if (!/^\d{6}$/.test(pin)) {
    return res.status(400).json({ error: 'Enter a valid 6-digit PIN code' });
  }

  if (!dbReady()) {
    return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });
  }

  try {
    const settings = await StoreSettings.findOne().lean();
    if (!settings) {
      return res.json({
        serviceable: true,
        charge: 99,
        codEligible: true,
        label: 'Standard shipping',
        estimatedDeliveryDays: 3,
        freeShippingAbove: 1999,
      });
    }

    const freeShippingAbove = settings.freeShippingAbove !== undefined && settings.freeShippingAbove !== null
      ? Number(settings.freeShippingAbove)
      : 1999;
    const defaultCharge = Number(settings.shippingCost ?? 99);
    const codEligible = settings.defaultCodEligible !== false;

    // Check free shipping
    if (subtotal >= freeShippingAbove) {
      return res.json({
        serviceable: true,
        charge: 0,
        codEligible,
        label: 'Free shipping',
        estimatedDeliveryDays: settings.defaultDeliveryDays || 3,
        freeShippingAbove,
      });
    }

    // Find matching PIN prefix rule
    const rules = await ShippingRule.find({ active: true }).lean();
    const matched = rules
      .filter((r) => r.prefix && pin.startsWith(r.prefix))
      .sort((a, b) => String(b.prefix).length - String(a.prefix).length)[0];
    const fallback = rules.find((r) => !r.prefix);
    const rule = matched || fallback;

    const charge = rule ? Number(rule.charge ?? defaultCharge) : defaultCharge;
    const label = rule ? (rule.label || 'Standard shipping') : 'Standard shipping';

    // Check COD eligibility per zone
    const zone = matched ? matched.deliveryZone || 'default' : 'default';
    const zoneCodEligible = matched && matched.codEligible !== undefined ? matched.codEligible : codEligible;

    res.json({
      serviceable: true,
      charge,
      codEligible: zoneCodEligible,
      label,
      estimatedDeliveryDays: rule?.estimatedDeliveryDays || settings.defaultDeliveryDays || 3,
      freeShippingAbove,
      deliveryZone: zone,
    });
  } catch (err) {
    console.error('/api/shipping/quote error:', err);
    res.status(503).json({ error: 'Could not load shipping rules.' });
  }
});

module.exports = router;