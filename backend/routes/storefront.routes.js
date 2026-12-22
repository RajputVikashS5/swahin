const express = require('express');
const Product = require('../models/Product');
const Review = require('../models/Review');
const User = require('../models/User');
const Category = require('../models/Category');
const StoreSettings = require('../models/StoreSettings');
const mongoose = require('mongoose');

const router = express.Router();

// Helper to check if MongoDB is connected
const isMongoConnected = () => mongoose.connection.readyState === 1;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/js/products.js', async (req, res) => {
  try {
    let products = [];
    if (isMongoConnected()) {
      products = await Product.find({ status: 'active' }).lean();
    }
    const settings = (isMongoConnected() ? await StoreSettings.findOne().lean() : null) || {};

    res.type('application/javascript').send(
      'window.SWAH_PRODUCTS = ' + JSON.stringify(products.map(p => ({ ...p, images: (p.images || []).filter(Boolean) }))) +
      '; window.SWAH_CATALOG = ' + JSON.stringify(settings.catalog || {}) +
      '; window.SWAH_CATALOG_IMAGES = ' + JSON.stringify(settings.catalogImages || {}) +
      '; window.SWAH_CATALOG_TYPES = ' + JSON.stringify(settings.catalogTypes || {}) +
      ';'
    );
  } catch (err) {
    console.error('js/products.js error:', err);
    res.type('application/javascript').send('window.SWAH_PRODUCTS = []; window.SWAH_CATALOG = {};');
  }
});

router.get('/api/storefront', async (req, res) => {
  try {
    const settings = (isMongoConnected() ? await StoreSettings.findOne().lean() : null) || {};

    // Homepage "Reviews & Feedback" section: latest published reviews, enriched
    // with product name/image and the reviewer's name.
    let reviews = [];
    if (isMongoConnected()) {
      const recent = await Review.find({ status: 'published' })
        .sort({ publishedAt: -1, createdAt: -1 })
        .limit(8)
        .lean();

      const productIds = [...new Set(recent.map(r => r.productId).filter(Boolean))];
      const customerIds = [...new Set(recent.map(r => r.customerId).filter(Boolean))]
        .filter(c => /^[a-f0-9]{24}$/i.test(String(c))); // User has no custom id; customerId holds the _id hex

      const [productDocs, userDocs] = await Promise.all([
        Product.find({ id: { $in: productIds } }).select('id name images').lean(),
        User.find({ _id: { $in: customerIds } }).select('name').lean()
      ]);

      const productById = new Map(productDocs.map(p => [p.id, p]));
      const userById = new Map(userDocs.map(u => [u.id, u]));

      reviews = recent.map(r => {
        const product = productById.get(r.productId) || {};
        const customer = userById.get(r.customerId) || {};
        return {
          reviewId: r.id,
          rating: r.rating,
          title: r.title,
          content: r.content,
          verifiedPurchase: r.verifiedPurchase,
          helpfulCount: r.helpfulCount || 0,
          customerName: ((customer.name || r.reviewerName || '')).split(' ')[0] || 'SWAH customer',
          productId: r.productId,
          productName: product.name || '',
          productImage: (Array.isArray(product.images) ? product.images : []).filter(Boolean)[0] || '',
          publishedAt: r.publishedAt || r.createdAt
        };
      });
    }

    res.json({ settings, reviews });
  } catch (err) {
    console.error('/api/storefront error:', err);
    res.status(503).json({ error: 'Database unavailable or storefront settings could not be loaded.' });
  }
});

router.get('/api/products', async (req, res) => {
  try {
    if (!isMongoConnected()) {
      return res.status(503).json({ error: 'Database disconnected. Please try again shortly.' });
    }

    const { category, subcategory, gender, type, q, sort } = req.query;
    const query = { status: 'active' };

    if (category) query.category = new RegExp('^' + escapeRegex(category) + '$', 'i');
    if (subcategory) query.subcategory = new RegExp('^' + escapeRegex(subcategory) + '$', 'i');
    if (gender && gender !== 'All') query.gender = new RegExp('^' + escapeRegex(gender) + '$', 'i');
    if (type) query.productType = new RegExp('^' + escapeRegex(type) + '$', 'i');
    if (q) {
      const safeQ = escapeRegex(q);
      query.$or = [
        { name: new RegExp(safeQ, 'i') },
        { description: new RegExp(safeQ, 'i') },
        { category: new RegExp(safeQ, 'i') },
        { subcategory: new RegExp(safeQ, 'i') }
      ];
    }

    let sortQuery = { createdAt: -1 };
    if (sort === 'low') sortQuery = { price: 1 };
    if (sort === 'high') sortQuery = { price: -1 };
    if (sort === 'newest') sortQuery = { createdAt: -1 };
    if (sort === 'best') sortQuery = { salesCount: -1 };

    const products = await Product.find(query).sort(sortQuery).lean();
    res.json(products.map(p => ({ ...p, images: (p.images || []).filter(Boolean) })));
  } catch (err) {
    console.error('/api/products error:', err);
    res.status(500).json({ error: 'Could not fetch products from database.' });
  }
});

router.get('/api/categories', async (req, res) => {
  try {
    if (!isMongoConnected()) return res.json({ categories: [] });
    const [categories, counts] = await Promise.all([
      Category.find({ active: true }).sort({ name: 1 }).lean(),
      Product.aggregate([
        { $match: { status: 'active' } },
        { $group: { _id: '$category', count: { $sum: 1 }, sampleImage: { $first: { $arrayElemAt: ['$images', 0] } } } }
      ])
    ]);
    const countMap = new Map(counts.map(c => [String(c._id || '').toLowerCase(), c]));
    const enriched = categories.map(c => {
      const stat = countMap.get(String(c.name || '').toLowerCase());
      return {
        ...c,
        productCount: stat?.count || 0,
        image: c.image || stat?.sampleImage || ''
      };
    });
    res.json({ categories: enriched });
  } catch (err) {
    console.error('/api/categories error:', err);
    res.status(500).json({ error: 'Could not load categories.' });
  }
});

module.exports = router;
