const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    type: {
      type: String,
      enum: ['percent', 'fixed', 'free_shipping', 'product_specific', 'category_specific'],
      required: true
    },
    value: { type: Number, required: true, min: 0 }, // % or fixed amount or free shipping indicator
    maxDiscount: { type: Number, default: 0, min: 0 }, // Max discount amount for percent type
    minOrder: { type: Number, default: 0, min: 0 }, // Minimum order value to apply
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date },
    active: { type: Boolean, default: true },
    usageLimit: { type: Number, default: 0, min: 0 }, // Total uses allowed (0 = unlimited)
    perCustomerLimit: { type: Number, default: 0, min: 0 }, // Uses per customer (0 = unlimited)
    usageCount: { type: Number, default: 0, min: 0 }, // Successful redemption count

    // Product/Variant restrictions
    applicableProducts: [{ type: String }], // Product IDs
    applicableVariants: [{ type: String }], // SKUs
    applicableCategories: [{ type: String }], // Category names
    excludedProducts: [{ type: String }],
    excludedCategories: [{ type: String }],

    // Customer restrictions
    eligibleCustomers: [{ type: String }], // Customer IDs or emails
    firstOrderOnly: { type: Boolean, default: false },
    eligiblePaymentMethods: [{ type: String }], // e.g., ['COD', 'Razorpay']
    freeShippingEligible: { type: Boolean, default: false },

    // Stacking configuration
    stackable: { type: Boolean, default: false },
    exclusiveWith: [{ type: String }], // Coupon codes that cannot be combined

    // Auto-application
    autoApply: { type: Boolean, default: false },
    priority: { type: Number, default: 0 }, // Higher = applied first

    // Admin tracking
    createdBy: { type: String, default: 'admin' },
    updatedBy: { type: String, default: 'admin' }
  },
  { timestamps: true }
);

// Indexes
couponSchema.index({ code: 1 }, { unique: true });
couponSchema.index({ active: 1, startDate: 1, endDate: 1 });
couponSchema.index({ code: 1, active: 1 });

// Virtual for isCurrentlyValid
couponSchema.virtual('isCurrentlyValid').get(function() {
  const now = new Date();
  if (!this.active) return false;
  if (this.startDate && this.startDate > now) return false;
  if (this.endDate && this.endDate < now) return false;
  return true;
});

couponSchema.set('toJSON', { virtuals: true });
couponSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Coupon', couponSchema);