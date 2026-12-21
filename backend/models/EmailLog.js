const mongoose = require('mongoose');

const emailLogSchema = new mongoose.Schema(
  {
    to: { type: String, required: true },
    subject: { type: String, required: true },
    orderId: { type: String, index: true },
    status: { type: String, enum: ['sent', 'failed', 'skipped'], default: 'sent' },
    messageId: { type: String, default: '' }, // Provider message ID
    eventType: { type: String, default: '' },
    sentAt: { type: Date, default: null },
    error: { type: String, default: '' },
    provider: { type: String, default: 'Brevo' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('EmailLog', emailLogSchema);