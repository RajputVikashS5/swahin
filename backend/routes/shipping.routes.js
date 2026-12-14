const express = require('express');
const { read } = require('../utils/catalog');

const router = express.Router();

// ---- Shipping & coupons (file-based config) ----
router.post('/api/shipping/quote', (req, res) => {
  const pin = String(req.body.pin || '').trim(), subtotal = Number(req.body.subtotal || 0);
  if (!/^\d{6}$/.test(pin)) return res.status(400).json({ error: 'Enter a valid 6-digit PIN code' });
  const s = read('settings.json', {});
  if (subtotal >= Number(s.freeShippingAbove || Infinity)) return res.json({ charge: 0, label: 'Free shipping' });
  const rule = (s.shippingRules || []).find(r => r.prefix && pin.startsWith(r.prefix)) || (s.shippingRules || []).find(r => !r.prefix);
  res.json({ charge: Number(rule?.charge ?? 99), label: rule?.label || 'Standard shipping' });
});

router.post('/api/coupon/validate', (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase(), subtotal = Number(req.body.subtotal || 0), c = read('coupons.json', []).find(x => String(x.code || '').toUpperCase() === code && x.active);
  if (!c) return res.status(404).json({ error: 'Invalid or inactive coupon' });
  if (subtotal < Number(c.minOrder || 0)) return res.status(400).json({ error: `Minimum order value is ₹${c.minOrder}` });
  const discount = c.type === 'percent' ? Math.round(subtotal * c.value / 100) : Number(c.value);
  res.json({ code, discount: Math.min(discount, subtotal) });
});

module.exports = router;
