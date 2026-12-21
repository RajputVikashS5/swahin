const mongoose = require('mongoose');

// Tracks in-flight Razorpay checkout sessions so verify can be idempotent
// and the pending-payment queue lives in MongoDB (replacing payment-pending.json).
const pendingPaymentSchema = new mongoose.Schema(
  {
    razorpayOrderId: { type: String, default: undefined, unique: true, sparse: true, index: true },
    internalId: { type: String, required: true, unique: true },
    userId: { type: String, index: true, default: null },
    // Snapshot of the validated quote (items, customer, totals) at checkout time
    quote: { type: Object, required: true },
    status: { type: String, enum: ['pending', 'completed', 'expired', 'failed'], default: 'pending', index: true },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

// TTL index: automatically clean up expired pending payments
pendingPaymentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('PendingPayment', pendingPaymentSchema);