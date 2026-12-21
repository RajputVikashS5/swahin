const express = require('express');
const mongoose = require('mongoose');
const { requireAdmin } = require('../middleware/auth');
const Product = require('../models/Product');
const { sendInventoryAlertEmail } = require('../utils/emailService');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

// Admin: email the low/out-of-stock list to ADMIN_ALERT_EMAIL (if configured)
router.post('/api/admin/inventory-alerts/send', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const threshold = Number(req.query?.threshold || req.body?.threshold || 5);
    const products = await Product.find({ stockQuantity: { $ne: null }, status: 'active' }).lean();
    const trackable = products.filter(p => Number.isFinite(Number(p.stockQuantity)));
    const out = trackable.filter(p => Number(p.stockQuantity) <= 0);
    const low = trackable.filter(p => Number(p.stockQuantity) > 0 && Number(p.stockQuantity) <= threshold);
    const flagged = [...out, ...low].map(p => ({ id: p.id, name: p.name, stockQuantity: p.stockQuantity, stockStatus: p.stockStatus }));

    if (!flagged.length) return res.json({ ok: true, sent: false, reason: 'No products below the stock threshold.' });

    const sent = await sendInventoryAlertEmail(flagged);
    res.json({ ok: true, sent, count: flagged.length, to: process.env.ADMIN_ALERT_EMAIL || null });
  } catch (e) {
    console.error('Inventory alert email failed:', e);
    res.status(500).json({ error: 'Could not send inventory alert' });
  }
});

module.exports = router;