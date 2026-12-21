const mongoose = require('mongoose');

const notificationPreferenceSchema = new mongoose.Schema(
  {
    customerId: { type: String, required: true, unique: true, index: true },

    // Marketing communication consent
    marketingEmailOptIn: { type: Boolean, default: false },
    marketingWhatsAppOptIn: { type: Boolean, default: false },

    // Transactional communication consent
    transactionalEmailOptIn: { type: Boolean, default: true },
    transactionalWhatsAppOptIn: { type: Boolean, default: true },

    // Specific notification type preferences
    abandonedCartReminderOptIn: { type: Boolean, default: true },
    productRestockOptIn: { type: Boolean, default: true },
    promotionOptIn: { type: Boolean, default: true },

    // Phone verification
    phoneNumber: { type: String, default: '' },
    phoneVerifiedAt: { type: Date },
    phoneVerificationToken: { type: String },
    phoneVerificationExpiresAt: { type: Date },

    // Consent tracking
    consentTimestamp: { type: Date, default: Date.now },
    consentSource: { type: String, enum: ['signup', 'checkout', 'profile', 'admin'], default: 'signup' },
    unsubscribeAt: { type: Date },

    // Preferred communication
    preferredLanguage: { type: String, default: 'en' },
    quietHours: {
      enabled: { type: Boolean, default: false },
      start: { type: String, default: '22:00' },
      end: { type: String, default: '08:00' }
    },
    timezone: { type: String, default: 'Asia/Kolkata' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('NotificationPreference', notificationPreferenceSchema);