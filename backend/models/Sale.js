const mongoose = require('mongoose');

const saleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    active: { type: Boolean, default: true },

    // Discount configuration
    discountType: {
      type: String,
      enum: ['percent', 'fixed_price', 'fixed_discount'],
      required: true
    },
    discountValue: { type: Number, required: true, min: 0 }, // % or fixed amount
    maxDiscountPerItem: { type: Number, default: 0, min: 0 }, // Cap for percent type

    // Product/Variant restrictions
    applicableProducts: [{ type: String }], // Product IDs
    applicableVariants: [{ type: String }], // SKUs
    applicableCategories: [{ type: String }], // Category names
    excludedProducts: [{ type: String }],
    excludedCategories: [{ type: String }],

    // Coupon compatibility
    couponCompatible: { type: Boolean, default: true },
    allowWithCoupons: [{ type: String }], // Specific coupon codes that can stack

    // Priority for overlapping promotions
    priority: { type: Number, default: 0 }, // Higher = applied first

    // Automatic activation
    autoActivate: { type: Boolean, default: true },
    autoExpire: { type: Boolean, default: true },

    // Admin tracking
    createdBy: { type: String, default: 'admin' },
    updatedBy: { type: String, default: 'admin' }
  },
  { timestamps: true }
);

// Indexes
saleSchema.index({ active: 1, startDate: 1, endDate: 1 });
saleSchema.index({ priority: -1, startDate: 1 });

// Virtual for isCurrentlyActive
saleSchema.virtual('isCurrentlyActive').get(function() {
  const now = new Date();
  if (!this.active) return false;
  if (this.startDate && this.startDate > now) return false;
  if (this.endDate && this.endDate < now) return false;
  return true;
});

saleSchema.set('toJSON', { virtuals: true });
saleSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Sale', saleSchema);