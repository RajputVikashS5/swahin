const mongoose = require('mongoose');

const supportTicketSchema = new mongoose.Schema(
  {
    ticketReference: { type: String, required: true, unique: true, index: true },

    customerId: { type: String, required: true, index: true },

    orderId: { type: String, index: true },

    shipmentId: { type: String, index: true },

    subject: { type: String, required: true },

    category: {
      type: String,
      enum: ['Order enquiry', 'Payment issue', 'Delivery delay', 'Shipment tracking', 'Failed delivery', 'Product enquiry', 'Incorrect product information', 'Account issue', 'Coupon or promotion issue', 'Technical issue', 'General complaint', 'Other'],
      required: true
    },

    description: { type: String, required: true },

    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },

    status: {
      type: String,
      enum: ['open', 'assigned', 'in_progress', 'awaiting_customer', 'awaiting_internal', 'resolved', 'closed', 'reopened'],
      default: 'open',
      index: true
    },

    assignedAdminId: { type: String, index: true },

    statusHistory: [{
      status: String,
      timestamp: { type: Date, default: Date.now },
      actor: String,
      reason: String
    }],

    firstResponseAt: { type: Date },

    resolvedAt: { type: Date },

    closedAt: { type: Date },

    lastCustomerResponseAt: { type: Date },

    lastAdminResponseAt: { type: Date },

    attachments: [{ filename: String, url: String, uploadedAt: Date }],

    createdAt: { type: Date, default: Date.now },

    updatedAt: { type: Date }
  },
  { timestamps: true }
);

module.exports = mongoose.model('SupportTicket', supportTicketSchema);