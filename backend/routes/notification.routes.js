const express = require('express');
const mongoose = require('mongoose');
const { requireUser, requireAdmin } = require('../middleware/auth');
const Notification = require('../models/Notification');
const NotificationService = require('../services/notificationService');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/notifications
 * Get user's notifications
 */
router.get('/', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const filter = { customerId: req.user.id };
    if (req.query.eventType) filter.eventType = req.query.eventType;
    if (req.query.status) filter.status = req.query.status;

    const [notifications, total] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter)
    ]);

    res.json({ notifications, page, total, pages: Math.ceil(total / limit) });
  } catch (e) {
    res.status(500).json({ error: 'Could not load notifications.' });
  }
});

/**
 * GET /api/notifications/:id
 * Get notification detail
 */
router.get('/:id', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const notification = await Notification.findById(req.params.id);
    if (!notification || notification.customerId !== req.user.id) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    res.json(notification);
  } catch (e) {
    res.status(500).json({ error: 'Could not load notification.' });
  }
});

/**
 * POST /api/notifications
 * Create notification event
 */
router.post('/', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { eventType, payload } = req.body || {};
    if (!eventType) return res.status(400).json({ error: 'eventType is required' });

    const notification = await NotificationService.createNotificationEvent(
      eventType,
      req.user.id,
      payload
    );

    res.json({ ok: true, notificationId: notification.notificationId });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not create notification' });
  }
});

module.exports = router;