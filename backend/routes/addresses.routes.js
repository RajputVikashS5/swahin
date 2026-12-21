const express = require('express');
const mongoose = require('mongoose');
const { requireUser } = require('../middleware/auth');
const Address = require('../models/Address');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/addresses
 * Get user's addresses
 */
router.get('/', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const addresses = await Address.find({ userId: req.user.id }).sort({ isDefault: -1, updatedAt: -1 }).lean();
    res.json({ addresses });
  } catch (e) {
    res.status(500).json({ error: 'Could not load addresses' });
  }
});

/**
 * POST /api/addresses
 * Create a new address
 */
router.post('/', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const { label, recipientName, phone, line1, line2, landmark, city, state, pin, country, isDefault } = req.body || {};
    if (!recipientName || !phone || !line1 || !city || !state || !pin) {
      return res.status(400).json({ error: 'Recipient name, phone, address line, city, state, and PIN are required.' });
    }
    if (!/^[0-9]{6}$/.test(String(pin))) {
      return res.status(400).json({ error: 'PIN must be a 6-digit number.' });
    }

    const address = new Address({
      userId: req.user.id,
      label: label || 'Home',
      recipientName,
      phone: String(phone).trim(),
      line1: String(line1).trim(),
      line2: line2 ? String(line2).trim() : '',
      landmark: landmark ? String(landmark).trim() : '',
      city: String(city).trim(),
      state: String(state).trim(),
      pin: String(pin).trim(),
      country: country || 'IN',
      isDefault: Boolean(isDefault)
    });

    await address.save();
    res.json({ ok: true, address });
  } catch (e) {
    res.status(500).json({ error: 'Could not create address' });
  }
});

/**
 * PATCH /api/addresses/:id
 * Update an address
 */
router.patch('/:id', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const address = await Address.findOne({ _id: req.params.id, userId: req.user.id });
    if (!address) return res.status(404).json({ error: 'Address not found' });

    const allowed = ['label', 'recipientName', 'phone', 'line1', 'line2', 'landmark', 'city', 'state', 'pin', 'country', 'isDefault'];
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) {
        address[key] = req.body[key];
      }
    }
    if (req.body?.pin && !/^[0-9]{6}$/.test(String(req.body.pin))) {
      return res.status(400).json({ error: 'PIN must be a 6-digit number.' });
    }

    await address.save();
    res.json({ ok: true, address });
  } catch (e) {
    res.status(500).json({ error: 'Could not update address' });
  }
});

/**
 * DELETE /api/addresses/:id
 * Delete an address
 */
router.delete('/:id', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const address = await Address.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    if (!address) return res.status(404).json({ error: 'Address not found' });

    res.json({ ok: true, message: 'Address deleted' });
  } catch (e) {
    res.status(500).json({ error: 'Could not delete address' });
  }
});

/**
 * POST /api/addresses/:id/default
 * Set as default address
 */
router.post('/:id/default', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const address = await Address.findOne({ _id: req.params.id, userId: req.user.id });
    if (!address) return res.status(404).json({ error: 'Address not found' });

    address.isDefault = true;
    await address.save();

    res.json({ ok: true, address });
  } catch (e) {
    res.status(500).json({ error: 'Could not set default address' });
  }
});

module.exports = router;