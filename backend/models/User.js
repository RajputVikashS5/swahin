const mongoose = require('mongoose');

// A customer/admin account linked to a Google identity.
const userSchema = new mongoose.Schema(
  {
    googleId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, unique: true, index: true },
    name: { type: String, default: '' },
    avatar: { type: String, default: '' },
    // Contact details the user fills in at checkout; kept on the account so they pre-fill next time.
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    pin: { type: String, default: '' },
    // Admin access is granted only to Google accounts whose email is on the allowlist in .env.
    isAdmin: { type: Boolean, default: false },

    // Role-based access control
    role: { type: mongoose.Schema.Types.ObjectId, ref: 'Role', default: null },

    // Session management and security tracking
    lastActivity: { type: Date, default: Date.now },
    sessionStarted: { type: Date, default: Date.now },
    rememberMe: { type: Boolean, default: false },

    // Security audit trail
    loginHistory: [{
      ip: String,
      userAgent: String,
      timestamp: { type: Date, default: Date.now },
      success: Boolean
    }],

    // Account status
    isLocked: { type: Boolean, default: false },
    lockedUntil: { type: Date, default: null }
  },
  { timestamps: true }
);

// Index for role-based queries
userSchema.index({ role: 1 });

module.exports = mongoose.model('User', userSchema);
