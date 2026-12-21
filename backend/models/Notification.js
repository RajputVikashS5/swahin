const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    // Unique notification ID
    notificationId: { type: String, required: true, unique: true, index: true },

    // Unique deduplication key
    dedupeKey: { type: String, required: true, unique: true, index: true },

    // Event type
    eventType: { type: String, required: true, index: true },

    // Customer reference
    customerId: { type: String, index: true },

    // Order/Shipment references (where applicable)
    orderId: { type: String, index: true },
    shipmentId: { type: String, index: true },

    // Communication channel
    channel: { type: String, enum: ['email', 'whatsapp', 'sms', 'push'], required: true, index: true },

    // Template info
    templateId: { type: String, required: true },
    templateVersion: { type: String, default: '1' },
    language: { type: String, default: 'en' },

    // Recipient info
    recipient: {
      email: String,
      phone: String,
      name: String
    },

    // Provider info
    provider: { type: String, enum: ['brevo', 'whatsapp', 'sms', 'push', 'mock'], required: true, index: true },
    providerMessageId: { type: String, index: true },

    // Notification status
    status: {
      type: String,
      enum: [
        'pending',      // Waiting to be processed
        'scheduled',    // Scheduled for future delivery
        'processing',   // Currently being processed
        'submitted',    // Submitted to provider, awaiting response
        'delivered',    // Successfully delivered (provider confirmed)
        'read',         // Read by recipient (where supported)
        'retry_scheduled', // Failed, retry scheduled
        'failed',       // Failed delivery
        'permanently_failed', // Permanently failed (max retries exceeded)
        'suppressed',   // Suppressed due to preferences/bounce
        'cancelled'     // Cancelled by system/admin
      ],
      default: 'pending',
      index: true
    },

    // Retry tracking
    attemptCount: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    nextRetryAt: { type: Date, index: true },
    processingLeaseExpiresAt: { type: Date, index: true },

    // Error tracking
    lastErrorCategory: { type: String, enum: ['validation', 'provider_auth', 'provider_rate_limit', 'provider_error', 'network', 'timeout', 'invalid_recipient', 'permanent_failure', 'unknown'] },
    sanitizedLastError: { type: String },

    // Template info
    templateId: { type: String, required: true },
    templateVersion: { type: String, default: '1' },
    language: { type: String, default: 'en' },

    // Payload for rendering
    payload: { type: Object, default: {} },

    // Timestamps
    createdAt: { type: Date, default: Date.now },
    scheduledAt: { type: Date, index: true },
    submittedAt: { type: Date },
    deliveredAt: { type: Date },
    readAt: { type: Date },
    failedAt: { type: Date },
    processedAt: { type: Date }
  },
  { timestamps: true }
);

// Compound indexes
notificationSchema.index({ status: 1, scheduledAt: 1 });
notificationSchema.index({ customerId: 1, status: 1 });
notificationSchema.index({ eventType: 1, status: 1 });
notificationSchema.index({ provider: 1, status: 1 });

// Virtual for isPending
notificationSchema.virtual('isPending').get(function() {
  return ['pending', 'scheduled', 'processing', 'submitted', 'retry_scheduled'].includes(this.status);
});

notificationSchema.set('toJSON', { virtuals: true });
notificationSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Notification', notificationSchema);