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
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
