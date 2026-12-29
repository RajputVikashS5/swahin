const express = require('express');
const Product = require('../models/Product');
const Review = require('../models/Review');
const User = require('../models/User');
const Category = require('../models/Category');
const TableGroup = require('../models/TableGroup');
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

router.get('/api/table-groups', async (req, res) => {
  try {
    if (!isMongoConnected()) return res.json({ tableGroups: [] });

    const [groups, catCounts, prodCounts] = await Promise.all([
      TableGroup.find({ active: true }).sort({ order: 1, name: 1 }).lean(),
      Category.aggregate([
        { $match: { active: true } },
        { $group: { _id: { $toLower: '$gender' }, count: { $sum: 1 }, sampleImage: { $first: '$image' } } }
      ]),
      Product.aggregate([
        { $match: { status: 'active' } },
        { $group: { _id: { $toLower: '$gender' }, count: { $sum: 1 }, sampleImage: { $first: { $arrayElemAt: ['$images', 0] } } } }
      ])
    ]);

    const catMap = new Map(catCounts.map(c => [String(c._id || ''), c]));
    const prodMap = new Map(prodCounts.map(p => [String(p._id || ''), p]));

    const effective = groups.length > 0
      ? groups
      : [
          { _id: 'default-men', name: 'Men', slug: 'men', description: '', image: '', order: 0, active: true },
          { _id: 'default-women', name: 'Women', slug: 'women', description: '', image: '', order: 1, active: true }
        ];

    const unisexCount = prodMap.get('unisex')?.count || 0;
    const allCatCount = catMap.get('all')?.count || 0;

    const tableGroups = effective.map(g => {
      const key = String(g.name || '').toLowerCase();
      const cStat = catMap.get(key);
      const pStat = prodMap.get(key);
      return {
        ...g,
        categoryCount: (cStat?.count || 0) + (key !== 'all' ? allCatCount : 0),
        productCount: (pStat?.count || 0) + (['men', 'women'].includes(key) ? unisexCount : 0),
        image: g.image || cStat?.sampleImage || pStat?.sampleImage || ''
      };
    });

    res.json({ tableGroups });
  } catch (err) {
    console.error('/api/table-groups error:', err);
    res.status(500).json({ error: 'Could not load table groups.' });
  }
});

router.get('/api/categories', async (req, res) => {
  try {
    if (!isMongoConnected()) return res.json({ categories: [] });
    const genderFilter = String(req.query.gender || '').trim();
    const catQuery = { active: true };
    if (genderFilter && genderFilter.toLowerCase() !== 'all') {
      catQuery.$or = [
        { gender: new RegExp('^' + escapeRegex(genderFilter) + '$', 'i') },
        { gender: { $in: ['All', 'Unisex'] } }
      ];
    }

    const prodMatch = { status: 'active' };
    if (genderFilter && genderFilter.toLowerCase() !== 'all') {
      prodMatch.$or = [
        { gender: new RegExp('^' + escapeRegex(genderFilter) + '$', 'i') },
        { gender: new RegExp('^unisex$', 'i') }
      ];
    }

    const [categories, catCounts, subCounts] = await Promise.all([
      Category.find(catQuery).sort({ name: 1 }).lean(),
      Product.aggregate([
        { $match: prodMatch },
        { $group: { _id: '$category', count: { $sum: 1 }, sampleImage: { $first: { $arrayElemAt: ['$images', 0] } } } }
      ]),
      Product.aggregate([
        { $match: prodMatch },
        {
          $group: {
            _id: { category: '$category', subcategory: '$subcategory' },
            count: { $sum: 1 },
            sampleImage: { $first: { $arrayElemAt: ['$images', 0] } }
          }
        }
      ])
    ]);

    const catCountMap = new Map(catCounts.map(c => [String(c._id || '').toLowerCase(), c]));
    const subCountMap = new Map(
      subCounts.map(s => [
        `${String(s._id?.category || '').toLowerCase()}::${String(s._id?.subcategory || '').toLowerCase()}`,
        s
      ])
    );

    const enriched = categories.map(c => {
      const catKey = String(c.name || '').toLowerCase();
      const stat = catCountMap.get(catKey);
      const rawSubs = Array.isArray(c.subcategoryItems) && c.subcategoryItems.length > 0
        ? c.subcategoryItems.filter(s => s.active !== false)
        : (c.subcategories || []).map(name => ({ name, slug: String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-'), image: '', active: true }));

      const subcategoryItems = rawSubs.map(sub => {
        const subKey = `${catKey}::${String(sub.name || '').toLowerCase()}`;
        const subStat = subCountMap.get(subKey);
        return {
          ...sub,
          productCount: subStat?.count || 0,
          image: sub.image || subStat?.sampleImage || ''
        };
      });

      return {
        ...c,
        productCount: stat?.count || 0,
        image: c.image || stat?.sampleImage || '',
        subcategoryItems
      };
    });

    res.json({ categories: enriched });
  } catch (err) {
    console.error('/api/categories error:', err);
    res.status(500).json({ error: 'Could not load categories.' });
  }
});

module.exports = router;
