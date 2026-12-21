const mongoose = require('mongoose');

const outboxEventSchema = new mongoose.Schema(
  {
    eventType: { type: String, required: true, index: true }, // e.g., 'order.placed', 'order.shipped', 'inventory.low'
    payload: { type: Object, required: true },
    dedupeKey: { type: String, required: true, unique: true }, // Prevents duplicate event processing
    status: { type: String, enum: ['pending', 'processing', 'sent', 'failed', 'dead'], default: 'pending', index: true },
    retryCount: { type: Number, default: 0, min: 0 },
    lastError: { type: String, default: '' },
    scheduledAt: { type: Date, default: Date.now },
    processedAt: { type: Date },
    emailLogId: { type: mongoose.Schema.Types.ObjectId, ref: 'EmailLog' },
    whatsappLogId: { type: mongoose.Schema.Types.ObjectId, ref: 'WhatsAppLog' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('OutboxEvent', outboxEventSchema);