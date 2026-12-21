const mongoose = require('mongoose');

const couponUsageSchema = new mongoose.Schema(
  {
    couponId: { type: String, required: true, index: true },
    couponCode: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    checkoutSessionId: { type: String, index: true },
    orderId: { type: String, index: true },

    // Reservation fields
    reservedAmount: { type: Number, default: 0, min: 0 }, // Discount amount in paise
    reservedAt: { type: Date },
    reservationExpiresAt: { type: Date, index: true },

    // Redemption fields
    finalAmount: { type: Number, default: 0, min: 0 }, // Actual discount applied in paise
    redeemedAt: { type: Date },
    redemptionStatus: {
      type: String,
      enum: ['reserved', 'redeemed', 'released', 'expired'],
      default: 'reserved',
      index: true
    },

    // Order reference
    orderId: { type: String, index: true },

    // Metadata
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

// Indexes for common queries
couponUsageSchema.index({ couponCode: 1, customerId: 1 });
couponUsageSchema.index({ reservationExpiresAt: 1, redemptionStatus: 1 });
couponUsageSchema.index({ checkoutSessionId: 1 });
couponUsageSchema.index({ orderId: 1 });

module.exports = mongoose.model('CouponUsage', couponUsageSchema);