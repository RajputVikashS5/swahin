const express = require('express');
const mongoose = require('mongoose');
const crypto = require('crypto');
const { requireUser } = require('../middleware/auth');
const Review = require('../models/Review');
const ReviewAggregation = require('../models/ReviewAggregation');
const ReviewService = require('../services/reviewService');
const Order = require('../models/Order');
const AuditLog = require('../models/AuditLog');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/products/:productId/reviews
 * Get published reviews for a product
 */
router.get('/products/:productId/reviews', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const filter = { productId: req.params.productId, status: 'published' };

    if (req.query.rating) filter.rating = parseInt(req.query.rating);
    if (req.query.verified === 'true') filter.verifiedPurchase = true;

    let sort = { createdAt: -1 };
    if (req.query.sort === 'highest') sort = { rating: -1, createdAt: -1 };
    if (req.query.sort === 'lowest') sort = { rating: 1, createdAt: -1 };
    if (req.query.sort === 'helpful') sort = { helpfulCount: -1, createdAt: -1 };

    const [reviews, total] = await Promise.all([
      Review.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      Review.countDocuments(filter)
    ]);

    res.json({
      reviews: reviews.map(r => ({
        reviewId: r.id,
        rating: r.rating,
        title: r.title,
        content: r.content,
        images: r.images,
        verifiedPurchase: r.verifiedPurchase,
        helpfulCount: r.helpfulCount,
        adminResponse: r.adminResponse,
        createdAt: r.createdAt
      })),
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load reviews.' });
  }
});

/**
 * GET /api/products/:productId/rating-summary
 * Get rating summary for a product
 */
router.get('/products/:productId/rating-summary', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    let summary = await ReviewAggregation.findOne({ productId: req.params.productId }).lean();
    if (!summary) {
      summary = {
        productId: req.params.productId,
        averageRating: 0,
        totalReviews: 0,
        ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        verifiedPurchaseReviews: 0
      };
    }

    res.json({ summary });
  } catch (e) {
    res.status(500).json({ error: 'Could not load rating summary.' });
  }
});

/**
 * GET /api/account/review-eligibility/:productId
 * Check if current user is eligible to review a product
 */
router.get('/account/review-eligibility/:productId', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const result = await ReviewService.checkEligibility(req.user.id, req.params.productId);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not check review eligibility.' });
  }
});

/**
 * POST /api/products/:productId/reviews
 * Submit a verified purchase review
 */
router.post('/products/:productId/reviews', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const productId = req.params.productId;
    const { rating, title, content, images } = req.body || {};

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }

    // Check verified purchase eligibility
    const eligibility = await ReviewService.checkEligibility(req.user.id, productId);
    if (!eligibility.eligible) {
      return res.status(403).json({ error: eligibility.reason });
    }

    const reviewId = 'REV-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    const review = new Review({
      id: reviewId,
      customerId: req.user.id,
      productId,
      orderId: eligibility.orderId,
      rating: parseInt(rating),
      title: title ? String(title).trim() : '',
      content: content ? String(content).trim() : '',
      images: Array.isArray(images) ? images : [],
      verifiedPurchase: true,
      status: 'published', // Automatically publish verified reviews for smooth UX
      publishedAt: new Date()
    });

    await review.save();

    // Recalculate rating aggregates
    await ReviewService.recalculateRatingSummary(productId);

    res.json({ ok: true, reviewId, message: 'Review submitted successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not submit review.' });
  }
});

/**
 * POST /api/reviews/:reviewId/helpful
 * Mark review as helpful
 */
router.post('/reviews/:reviewId/helpful', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const review = await Review.findOne({ id: req.params.reviewId });
    if (!review) return res.status(404).json({ error: 'Review not found.' });

    review.helpfulCount = (review.helpfulCount || 0) + 1;
    await review.save();

    res.json({ ok: true, helpfulCount: review.helpfulCount });
  } catch (e) {
    res.status(500).json({ error: 'Could not update helpful count.' });
  }
});

/**
 * POST /api/reviews/:reviewId/report
 * Report inappropriate review
 */
router.post('/reviews/:reviewId/report', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const review = await Review.findOne({ id: req.params.reviewId });
    if (!review) return res.status(404).json({ error: 'Review not found.' });

    review.reportCount = (review.reportCount || 0) + 1;
    if (review.reportCount >= 3) {
      review.status = 'flagged'; // Auto-flag after 3 reports
    }
    await review.save();

    res.json({ ok: true, message: 'Review reported successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not report review.' });
  }
});

module.exports = router;