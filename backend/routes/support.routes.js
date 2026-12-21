const express = require('express');
const mongoose = require('mongoose');
const { requireUser } = require('../middleware/auth');
const SupportTicket = require('../models/SupportTicket');
const SupportMessage = require('../models/SupportMessage');
const Order = require('../models/Order');
const crypto = require('crypto');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/support/tickets
 * Get current user's support tickets
 */
router.get('/tickets', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;
    const filter = { customerId: req.user.id };

    if (req.query.status) filter.status = req.query.status;

    const [tickets, total] = await Promise.all([
      SupportTicket.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
      SupportTicket.countDocuments(filter)
    ]);

    res.json({ tickets, page, total, pages: Math.ceil(total / limit) });
  } catch (e) {
    res.status(500).json({ error: 'Could not load support tickets.' });
  }
});

/**
 * POST /api/support/tickets
 * Create a new support ticket
 */
router.post('/tickets', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { subject, category, description, orderId, priority } = req.body || {};

    if (!subject || !category || !description) {
      return res.status(400).json({ error: 'Subject, category, and description are required.' });
    }

    const VALID_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
    const safePriority = VALID_PRIORITIES.includes(priority) ? priority : 'normal';

    if (orderId) {
      const ownsOrder = await Order.exists({ id: String(orderId), userId: req.user.id });
      if (!ownsOrder) {
        return res.status(404).json({ error: 'Referenced order not found for your account.' });
      }
    }

    const ticketReference = 'TICK-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    const ticket = new SupportTicket({
      ticketReference,
      customerId: req.user.id,
      orderId: orderId || null,
      subject: String(subject).trim(),
      category,
      description: String(description).trim(),
      priority: safePriority,
      status: 'open',
      statusHistory: [{ status: 'open', timestamp: new Date(), actor: req.user.email, reason: 'Ticket created' }]
    });

    await ticket.save();

    // Create initial message
    await SupportMessage.create({
      ticketReference,
      senderId: req.user.id,
      senderType: 'customer',
      content: String(description).trim()
    });

    res.json({ ok: true, ticketReference, message: 'Support ticket created successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not create support ticket.' });
  }
});

/**
 * GET /api/support/tickets/:ticketReference
 * Get ticket details and conversation messages
 */
router.get('/tickets/:ticketReference', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const ticket = await SupportTicket.findOne({ ticketReference: req.params.ticketReference }).lean();
    if (!ticket || ticket.customerId !== req.user.id) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }

    // Exclude internal notes from customer view
    const messages = await SupportMessage.find({
      ticketReference: ticket.ticketReference,
      internalNote: { $ne: true }
    }).sort({ createdAt: 1 }).lean();

    res.json({ ticket, messages });
  } catch (e) {
    res.status(500).json({ error: 'Could not load ticket details.' });
  }
});

/**
 * POST /api/support/tickets/:ticketReference/messages
 * Add a reply message to a support ticket
 */
router.post('/tickets/:ticketReference/messages', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { content } = req.body || {};
    if (!content) return res.status(400).json({ error: 'Message content is required.' });

    const ticket = await SupportTicket.findOne({ ticketReference: req.params.ticketReference });
    if (!ticket || ticket.customerId !== req.user.id) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }

    if (['resolved', 'closed'].includes(ticket.status)) {
      return res.status(400).json({ error: 'Cannot reply to a closed or resolved ticket.' });
    }

    const message = await SupportMessage.create({
      ticketReference: ticket.ticketReference,
      senderId: req.user.id,
      senderType: 'customer',
      content: String(content).trim(),
      internalNote: false
    });

    ticket.status = 'awaiting_internal';
    ticket.lastCustomerResponseAt = new Date();
    ticket.statusHistory.push({ status: 'awaiting_internal', timestamp: new Date(), actor: req.user.email, reason: 'Customer replied' });
    await ticket.save();

    res.json({ ok: true, messageId: message._id });
  } catch (e) {
    res.status(500).json({ error: 'Could not send message.' });
  }
});

/**
 * POST /api/support/tickets/:ticketReference/close
 * Close a support ticket
 */
router.post('/tickets/:ticketReference/close', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const ticket = await SupportTicket.findOne({ ticketReference: req.params.ticketReference });
    if (!ticket || ticket.customerId !== req.user.id) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }

    ticket.status = 'closed';
    ticket.closedAt = new Date();
    ticket.statusHistory.push({ status: 'closed', timestamp: new Date(), actor: req.user.email, reason: 'Customer closed ticket' });
    await ticket.save();

    res.json({ ok: true, message: 'Ticket closed successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not close ticket.' });
  }
});

module.exports = router;