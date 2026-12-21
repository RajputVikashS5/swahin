const mongoose = require('mongoose');

const reviewAggregationSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true, unique: true, index: true },

    averageRating: { type: Number, default: 0, min: 0, max: 5 },

    totalReviews: { type: Number, default: 0 },

    ratingDistribution: {
      1: { type: Number, default: 0 },
      2: { type: Number, default: 0 },
      3: { type: Number, default: 0 },
      4: { type: Number, default: 0 },
      5: { type: Number, default: 0 }
    },

    verifiedPurchaseReviews: { type: Number, default: 0 },

    lastUpdated: { type: Date, default: Date.now },

    reconciliationVersion: { type: Number, default: 1 }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ReviewAggregation', reviewAggregationSchema);