const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },

    customerId: { type: String, required: true, index: true },

    productId: { type: String, required: true, index: true },

    variantId: { type: String, default: '' },

    orderId: { type: String, index: true },

    orderItemId: { type: String },

    rating: { type: Number, required: true, min: 1, max: 5 },

    title: { type: String, trim: true },

    content: { type: String, trim: true },

    images: [{ type: String }],

    // Display name for admin-created reviews that have no linked customer
    reviewerName: { type: String, trim: true, default: '' },

    verifiedPurchase: { type: Boolean, default: false },

    status: { type: String, enum: ['pending', 'published', 'rejected', 'flagged', 'hidden', 'deleted'], default: 'pending', index: true },

    helpfulCount: { type: Number, default: 0 },

    reportCount: { type: Number, default: 0 },

    adminResponse: { type: String, default: '' },

    moderationReason: { type: String, default: '' },

    publishedAt: { type: Date },

    createdAt: { type: Date, default: Date.now },

    updatedAt: { type: Date }
  },
  { timestamps: true }
);

reviewSchema.index({ productId: 1, status: 1 });
reviewSchema.index({ customerId: 1, productId: 1 });
reviewSchema.index({ productId: 1, rating: 1 });

reviewSchema.set('toJSON', { virtuals: true });
reviewSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Review', reviewSchema);