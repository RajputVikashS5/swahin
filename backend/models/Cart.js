const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    variantId: { type: String, default: '' },
    sku: { type: String, default: '' },
    size: { type: String, default: '' },
    color: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    addedAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const cartSchema = new mongoose.Schema(
  {
    userId: { type: String, index: true }, // Authenticated user ID or null for guest
    guestKey: { type: String, index: true }, // Opaque guest identifier for anonymous carts
    items: [cartItemSchema],
    couponCode: { type: String, default: '' },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    shipping: { type: Number, default: 0 },
    tax: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    lastUpdated: { type: Date, default: Date.now },
    expiresAt: { type: Date, index: true },
    status: { type: String, enum: ['active', 'converted', 'abandoned', 'expired'], default: 'active' }
  },
  { timestamps: true }
);

cartSchema.index({ userId: 1, status: 1 });
cartSchema.index({ guestKey: 1, status: 1 });

module.exports = mongoose.model('Cart', cartSchema);