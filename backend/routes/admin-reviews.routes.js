const express = require('express');
const mongoose = require('mongoose');
const { requireAdmin } = require('../middleware/auth');
const Review = require('../models/Review');
const Product = require('../models/Product');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const ReviewService = require('../services/reviewService');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Enrich a lean review doc with product name/image and reviewer name
async function enrichReviews(reviews) {
  const productIds = [...new Set(reviews.map(r => r.productId).filter(Boolean))];
  const customerIds = [...new Set(reviews.map(r => r.customerId).filter(Boolean))]
    .filter(c => /^[a-f0-9]{24}$/i.test(String(c))); // customerId holds the User _id hex

  const [productDocs, userDocs] = await Promise.all([
    productIds.length ? Product.find({ id: { $in: productIds } }).select('id name images status').lean() : [],
    customerIds.length ? User.find({ _id: { $in: customerIds } }).select('name email').lean() : []
  ]);

  const productById = new Map(productDocs.map(p => [p.id, p]));
  const userById = new Map(userDocs.map(u => [u._id.toString(), u]));

  return reviews.map(r => {
    const product = productById.get(r.productId) || {};
    const customer = userById.get(String(r.customerId)) || {};
    return {
      ...r,
      productName: product.name || '',
      productImage: (Array.isArray(product.images) ? product.images : []).filter(Boolean)[0] || '',
      productStatus: product.status || '',
      customerName: customer.name || r.reviewerName || 'Unknown customer',
      customerEmail: customer.email || ''
    };
  });
}

const VALID_STATUSES = ['pending', 'published', 'rejected', 'flagged', 'hidden', 'deleted'];

/**
 * GET /api/admin/reviews?status=&q=&page=&limit=
 * List reviews with product + customer context, newest first
 */
router.get('/reviews', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 25));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.q) {
      const safeQ = escapeRegex(String(req.query.q).slice(0, 100));
      filter.$or = [
        { title: new RegExp(safeQ, 'i') },
        { content: new RegExp(safeQ, 'i') },
        { id: new RegExp(safeQ, 'i') }
      ];
    }

    const [reviews, total] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Review.countDocuments(filter)
    ]);

    res.json({ reviews: await enrichReviews(reviews), total, page, pages: Math.ceil(total / limit) });
  } catch (e) {
    console.error('Admin reviews list error:', e.message);
    res.status(500).json({ error: 'Could not load reviews.' });
  }
});

/**
 * POST /api/admin/reviews
 * Create and publish a review from the admin panel (no linked customer).
 * Body: { productId, rating, title?, content?, reviewerName?, image? }
 */
router.post('/reviews', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { productId, rating, title, content, reviewerName, image } = req.body || {};
    const rate = parseInt(rating);
    if (!productId) return res.status(400).json({ error: 'productId is required' });
    if (!rate || rate < 1 || rate > 5) return res.status(400).json({ error: 'Rating must be 1-5' });
    if (!String(content || '').trim() && !String(title || '').trim()) {
      return res.status(400).json({ error: 'Title or content is required' });
    }

    const product = await Product.findOne({ id: productId }).lean();
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const reviewId = 'REV-' + Date.now().toString(36).toUpperCase() + '-' + require('crypto').randomBytes(3).toString('hex').toUpperCase();
    const review = new Review({
      id: reviewId,
      customerId: '', // admin-created, not tied to a customer account
      productId,
      rating: rate,
      title: String(title || '').trim(),
      content: String(content || '').trim(),
      images: image ? [String(image)] : [],
      reviewerName: String(reviewerName || '').trim().slice(0, 80),
      verifiedPurchase: false,
      status: 'published',
      publishedAt: new Date()
    });
    await review.save();

    await ReviewService.recalculateRatingSummary(productId).catch(() => {});

    await AuditLog.create({
      action: 'review.create',
      entity: 'Review',
      entityId: reviewId,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { productId, rating: rate }
    }).catch(() => {});

    res.json({ ok: true, review });
  } catch (e) {
    console.error('Admin review create error:', e.message);
    res.status(500).json({ error: 'Could not create review.' });
  }
});

/**
 * PATCH /api/admin/reviews/:id
 * Moderate a review: { status?, adminResponse?, moderationReason? }
 */
router.patch('/reviews/:id', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { status, adminResponse, moderationReason } = req.body || {};
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Use one of: ${VALID_STATUSES.join(', ')}` });
    }

    const update = { updatedAt: new Date() };
    if (status) update.status = status;
    if (adminResponse !== undefined) update.adminResponse = String(adminResponse).slice(0, 2000);
    if (moderationReason !== undefined) update.moderationReason = String(moderationReason).slice(0, 500);
    if (status === 'published') update.publishedAt = new Date();

    const review = await Review.findOneAndUpdate({ id: req.params.id }, update, { new: true });
    if (!review) return res.status(404).json({ error: 'Review not found.' });

    // Keep rating summaries in sync when visibility changes
    if (status && status !== review.status) {
      await ReviewService.recalculateRatingSummary(review.productId).catch(() => {});
    }

    await AuditLog.create({
      action: 'review.moderate',
      entity: 'Review',
      entityId: review.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { status, adminResponse: update.adminResponse, moderationReason: update.moderationReason }
    }).catch(() => {});

    res.json({ ok: true, review });
  } catch (e) {
    console.error('Admin review moderate error:', e.message);
    res.status(500).json({ error: 'Could not update review.' });
  }
});

/**
 * DELETE /api/admin/reviews/:id
 * Soft-delete a review (status -> 'deleted'), so it disappears from storefront
 * and rating summaries but the record stays for audit.
 */
router.delete('/reviews/:id', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const review = await Review.findOneAndUpdate(
      { id: req.params.id },
      { status: 'deleted', updatedAt: new Date() },
      { new: true }
    );
    if (!review) return res.status(404).json({ error: 'Review not found.' });

    await ReviewService.recalculateRatingSummary(review.productId).catch(() => {});

    await AuditLog.create({
      action: 'review.delete',
      entity: 'Review',
      entityId: review.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { productId: review.productId, rating: review.rating }
    }).catch(() => {});

    res.json({ ok: true, review });
  } catch (e) {
    console.error('Admin review delete error:', e.message);
    res.status(500).json({ error: 'Could not delete review.' });
  }
});

module.exports = router;
