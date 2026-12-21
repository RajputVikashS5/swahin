const mongoose = require('mongoose');

const whatsAppLogSchema = new mongoose.Schema(
  {
    eventType: { type: String, default: '', index: true },
    to: { type: String, required: true, index: true },
    orderId: { type: String, index: true },
    messagePreview: { type: String, default: '' },
    status: { type: String, enum: ['sent', 'failed', 'skipped'], default: 'sent', index: true },
    messageId: { type: String, default: '' }, // Meta WhatsApp Cloud API wamid
    error: { type: String, default: '' },
    provider: { type: String, default: 'MetaCloudAPI' },
    sentAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('WhatsAppLog', whatsAppLogSchema);
