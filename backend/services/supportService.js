const mongoose = require('mongoose');
const crypto = require('crypto');
const SupportTicket = require('../models/SupportTicket');
const SupportMessage = require('../models/SupportMessage');
const Order = require('../models/Order');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

const dbReady = () => mongoose.connection.readyState === 1;

class SupportService {
  /**
   * Create a new support ticket
   */
  static async createTicket(customerId, subject, category, description, orderId, priority) {
    if (!dbReady()) throw new Error('Database unavailable');

    const ticketReference = `TICK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const ticket = new SupportTicket({
      ticketReference,
      customerId,
      orderId: orderId || null,
      subject: String(subject).trim(),
      category: String(category).trim(),
      description: String(description).trim(),
      priority: priority || 'normal',
      status: 'open',
      statusHistory: [{ status: 'open', timestamp: new Date(), actor: customerId, reason: 'Ticket created' }]
    });

    await ticket.save();

    // Create initial message
    await SupportMessage.create({
      ticketReference,
      senderId: customerId,
      senderType: 'customer',
      content: String(description).trim(),
      internalNote: false
    });

    // Log administrative action
    await AuditLog.create({
      userId: customerId,
      action: 'CREATE_TICKET',
      entity: 'SupportTicket',
      entityId: ticketReference,
      details: { subject, category, description, orderId, priority }
    });

    return ticketReference;
  }

  /**
   * Get ticket details
   */
  static async getTicket(ticketReference) {
    if (!dbReady()) throw new Error('Database unavailable');

    const ticket = await SupportTicket.findOne({ ticketReference }).lean();
    if (!ticket) throw new Error('Ticket not found');

    const messages = await SupportMessage.find({
      ticketReference,
      internalNote: { $ne: true }
    }).sort({ createdAt: 1 }).lean();

    return { ticket, messages };
  }

  /**
   * Add a message to a ticket
   */
  static async addMessage(ticketReference, content, userId, { isAdmin = false, internalNote = false } = {}) {
    if (!dbReady()) throw new Error('Database unavailable');

    const ticket = await SupportTicket.findOne({ ticketReference });
    if (!ticket) throw new Error('Ticket not found');
    if (ticket.customerId !== userId && ticket.assignedAdminId !== userId && !isAdmin) {
      throw new Error('Not authorized to message this ticket');
    }

    if (['resolved', 'closed'].includes(ticket.status)) {
      throw new Error('Cannot reply to a closed or resolved ticket');
    }

    const isCustomer = userId === ticket.customerId;
    const message = await SupportMessage.create({
      ticketReference,
      senderId: userId,
      senderType: isCustomer ? 'customer' : 'admin',
      content: String(content).trim(),
      internalNote: !isCustomer && Boolean(internalNote)
    });

    ticket.status = ticket.status === 'open' ? 'awaiting_internal' : ticket.status;
    ticket.statusHistory.push({
      status: ticket.status,
      timestamp: new Date(),
      actor: userId,
      reason: isCustomer ? 'Customer message' : 'Admin message'
    });
    await ticket.save();

    return message;
  }

  /**
   * Close a ticket
   */
  static async closeTicket(ticketReference, userId) {
    if (!dbReady()) throw new Error('Database unavailable');

    const ticket = await SupportTicket.findOne({ ticketReference });
    if (!ticket) throw new Error('Ticket not found');

    ticket.status = 'closed';
    ticket.closedAt = new Date();
    ticket.statusHistory.push({
      status: 'closed',
      timestamp: new Date(),
      actor: userId || ticket.customerId,
      reason: 'Customer closed ticket'
    });
    await ticket.save();

    return { success: true };
  }

  /**
   * Assign ticket to admin
   */
  static async assignTicket(ticketReference, adminId) {
    if (!dbReady()) throw new Error('Database unavailable');

    const ticket = await SupportTicket.findOne({ ticketReference });
    if (!ticket) throw new Error('Ticket not found');

    ticket.assignedAdminId = adminId;
    ticket.status = 'assigned';
    ticket.statusHistory.push({
      status: 'assigned',
      timestamp: new Date(),
      actor: ticket.assignedAdminId,
      reason: 'Admin assigned'
    });
    await ticket.save();

    return { success: true };
  }

  /**
   * Get ticket status
   */
  static async getTicketStatus(ticketReference) {
    if (!dbReady()) throw new Error('Database unavailable');

    const ticket = await SupportTicket.findOne({ ticketReference });
    if (!ticket) throw new Error('Ticket not found');

    return ticket.status;
  }
}

module.exports = SupportService;