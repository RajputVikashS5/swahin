const mongoose = require('mongoose');
const Review = require('../models/Review');
const ReviewAggregation = require('../models/ReviewAggregation');
const Order = require('../models/Order');

class ReviewService {
  /**
   * Check if a customer is eligible to review a product
   */
  static async checkEligibility(customerId, productId) {
    // Find all delivered/confirmed orders for this customer containing the product
    const orders = await Order.find({
      userId: customerId,
      status: { $in: ['Delivered', 'Shipped', 'Confirmed'] },
      'items.id': productId
    }).lean();

    if (orders.length === 0) {
      return { eligible: false, reason: 'No verified purchase found for this product' };
    }

    // Check if review already submitted for this product by this customer
    const existingReview = await Review.findOne({
      customerId,
      productId,
      status: { $ne: 'deleted' }
    }).lean();

    if (existingReview) {
      return { eligible: false, reason: 'You have already reviewed this product' };
    }

    return { eligible: true, orderId: orders[0].id };
  }

  /**
   * Recalculate rating aggregates for a product
   */
  static async recalculateRatingSummary(productId) {
    const publishedReviews = await Review.find({
      productId,
      status: 'published'
    }).lean();

    const totalReviews = publishedReviews.length;
    if (totalReviews === 0) {
      await ReviewAggregation.findOneAndUpdate(
        { productId },
        {
          $set: {
            averageRating: 0,
            totalReviews: 0,
            ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
            verifiedPurchaseReviews: 0,
            lastUpdated: new Date()
          }
        },
        { upsert: true }
      );
      return;
    }

    let sum = 0;
    let verifiedCount = 0;
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    for (const r of publishedReviews) {
      sum += r.rating;
      distribution[r.rating] = (distribution[r.rating] || 0) + 1;
      if (r.verifiedPurchase) verifiedCount++;
    }

    const averageRating = Number((sum / totalReviews).toFixed(2));

    await ReviewAggregation.findOneAndUpdate(
      { productId },
      {
        $set: {
          averageRating,
          totalReviews,
          ratingDistribution: distribution,
          verifiedPurchaseReviews: verifiedCount,
          lastUpdated: new Date()
        }
      },
      { upsert: true }
    );
  }
}

module.exports = ReviewService;