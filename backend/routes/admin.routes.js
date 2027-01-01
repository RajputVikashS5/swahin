const express = require('express');
const mongoose = require('mongoose');
const { requireAdmin, requirePermission } = require('../middleware/permissions');
const upload = require('../middleware/upload');
const { validateUploadContent } = require('../middleware/upload');
const { persistUploadedImage, getImageKitStatus } = require('../utils/imagekitService');
const { runMigration } = require('../scripts/migrate-to-imagekit');
const Order = require('../models/Order');
const User = require('../models/User');
const Product = require('../models/Product');
const StoreSettings = require('../models/StoreSettings');
const Category = require('../models/Category');
const TableGroup = require('../models/TableGroup');
const Coupon = require('../models/Coupon');
const Review = require('../models/Review');
const InventoryMovement = require('../models/InventoryMovement');
const AuditLog = require('../models/AuditLog');
const { sendOrderStatusUpdate } = require('../utils/emailService');
const { syncCatalogFromDb } = require('../utils/syncCatalog');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/admin/products
 * List products with pagination, filtering by status, category, search
 */
router.get('/products', requirePermission('products.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 100));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = new RegExp('^' + escapeRegex(req.query.category) + '$', 'i');
    if (req.query.subcategory) filter.subcategory = new RegExp('^' + escapeRegex(req.query.subcategory) + '$', 'i');
    if (req.query.gender && req.query.gender !== 'All') filter.gender = new RegExp('^' + escapeRegex(req.query.gender) + '$', 'i');
    if (req.query.q) {
      const safeQ = escapeRegex(req.query.q);
      filter.$or = [
        { name: new RegExp(safeQ, 'i') },
        { description: new RegExp(safeQ, 'i') },
        { category: new RegExp(safeQ, 'i') },
        { subcategory: new RegExp(safeQ, 'i') },
        { id: new RegExp(safeQ, 'i') }
      ];
    }

    const sort = { createdAt: -1 };
    if (req.query.sort) {
      const field = req.query.sort;
      sort[field] = 1;
    }

    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      Product.countDocuments(filter)
    ]);

    res.json({
      products: products.map(p => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description || '',
        brand: p.brand || 'SWAH.IN',
        category: p.category,
        subcategory: p.subcategory || '',
        productType: p.productType || '',
        gender: p.gender || 'Unisex',
        tags: p.tags || [],
        images: (p.images || []).filter(Boolean),
        primaryImage: p.primaryImage || (p.images || []).filter(Boolean)[0] || '',
        price: p.price,
        originalPrice: p.originalPrice,
        stockQuantity: p.stockQuantity,
        reservedQuantity: p.reservedQuantity,
        stockStatus: p.stockStatus,
        status: p.status,
        isFeatured: p.isFeatured,
        badges: p.badges || [],
        variants: p.variants ? p.variants.map(v => ({
          sku: v.sku,
          size: v.size,
          color: v.color,
          pricePaise: v.pricePaise,
          mrpPaise: v.mrpPaise,
          stock: v.stock,
          reserved: v.reserved
        })) : [],
        sizes: p.sizes || [],
        colors: p.colors || []
      })),
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    console.error('Admin products list error:', e);
    res.status(500).json({ error: 'Could not load products.' });
  }
});

/**
 * GET /api/admin/products/export
 */
router.get('/products/export', requirePermission('products.export'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;

    const products = await Product.find(filter)
      .lean()
      .select('-__v -_id');

    // Build CSV in memory
    const headers = ['ID', 'Name', 'Slug', 'Category', 'Subcategory', 'Price (INR)', 'MRP (INR)', 'Stock', 'Status', 'Featured'];
    const rows = [headers];

    for (const p of products) {
      const row = [
        p.id || '',
        p.name || '',
        p.slug || '',
        p.category || '',
        p.subcategory || '',
        p.price || 0,
        p.originalPrice || 0,
        (p.stockQuantity || 0) + '/' + (p.reservedQuantity || 0),
        p.status || '',
        p.isFeatured ? 'Yes' : 'No'
      ];
      rows.push(row);
    }

    // Set headers for CSV download
    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.header('Content-Disposition', 'attachment; filename=products-export-' + new Date().toISOString().slice(0, 10) + '.csv');
    res.send(rows.map(r => r.map(cell => `"${cell}"`).join(',')));
  } catch (e) {
    console.error('Product export error:', e);
    res.status(500).json({ error: 'Could not export products.' });
  }
});

/**
 * GET /api/admin/products/:id
 * Get single product with full details
 */
router.get('/products/:id', requirePermission('products.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const product = await Product.findOne({ id: req.params.id })
      .lean()
      .select('-__v');

    if (!product) return res.status(404).json({ error: 'Product not found' });

    res.json({
      id: product.id,
      name: product.name,
      slug: product.slug,
      legacyId: product.legacyId,
      description: product.description,
      brand: product.brand,
      category: product.category,
      subcategory: product.subcategory,
      productType: product.productType,
      gender: product.gender,
      tags: product.tags || [],

      // Images
      images: product.images || [],
      primaryImage: product.primaryImage,

      // Pricing
      price: product.price,
      originalPrice: product.originalPrice,
      pricePaise: product.pricePaise,
      mrpPaise: product.mrpPaise,
      costPrice: product.costPrice,

      // Sizes & colours (synced from variants)
      sizes: product.sizes || [],
      colors: product.colors || [],

      // Variants & Inventory
      variants: product.variants ? product.variants.map(v => ({
        id: v._id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        pricePaise: v.pricePaise,
        mrpPaise: v.mrpPaise,
        stock: v.stock,
        reserved: v.reserved,
        available: v.available,
        lowStockThreshold: v.lowStockThreshold
      })) : [],

      // Aggregate stock
      stockQuantity: product.stockQuantity,
      reservedQuantity: product.reservedQuantity,
      lowStockThreshold: product.lowStockThreshold,
      stockStatus: product.stockStatus,

      // Status & Visibility
      status: product.status,
      isFeatured: product.isFeatured,
      badges: product.badges || [],

      // SEO
      seoTitle: product.seoTitle,
      seoDescription: product.seoDescription,

      // Metrics
      rating: product.rating,
      reviewCount: product.reviewCount,
      salesCount: product.salesCount,

      // Related
      relatedProductIds: product.relatedProductIds || []
    });
  } catch (e) {
    console.error('Admin product detail error:', e);
    res.status(500).json({ error: 'Could not load product.' });
  }
});

/**
 * POST /api/admin/products
 * Create new product with variants
 */
router.post('/products', requirePermission('products.create'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const {
      name, slug, description, category, subcategory,
      brand, productType, gender, tags,
      images, primaryImage,
      price, originalPrice,
      variants, sizes, colors,
      status = 'active', isFeatured, badges,
      seoTitle, seoDescription,
      relatedProductIds
    } = req.body || {};

    // Validate required fields
    if (!name || !slug || !category) {
      return res.status(400).json({ error: 'Name, slug, and category are required.' });
    }

    // Validate unique slug
    const slugExists = await Product.findOne({ slug }).lean();
    if (slugExists) {
      return res.status(409).json({ error: 'Slug already exists. Choose a different slug.' });
    }

    // Build variant data
    const variantDocs = [];
    if (variants && Array.isArray(variants)) {
      for (const v of variants) {
        if (v.size || v.color || v.stock) {
          const existingSku = await Product.findOne({ 'variants.sku': v.sku });
          if (existingSku) {
            return res.status(409).json({ error: `Duplicate SKU: ${v.sku}. SKUs must be unique across products.` });
          }
          variantDocs.push({
            sku: v.sku || `${req.body.id || ''}-${v.size || ''}-${variantDocs.length}`,
            size: v.size || '',
            color: v.color || '',
            pricePaise: v.pricePaise || 0,
            mrpPaise: v.mrpPaise || 0,
            stock: v.stock || 0,
            reserved: v.reserved || 0,
            lowStockThreshold: v.lowStockThreshold || 5
          });
        }
      }
    }

    // Fallback: auto-generate variants from sizes/colors if none provided
    let finalVariants = variantDocs;
    if (finalVariants.length === 0 && sizes && colors) {
      for (let i = 0; i < Math.min(sizes.length, colors.length); i++) {
        finalVariants.push({
          sku: `${req.body.id || ''}-${sizes[i] || 'One Size'}-${i}`,
          size: sizes[i] || 'One Size',
          color: colors[i] || '',
          pricePaise: Math.round((Number(price) || 0) * 100),
          mrpPaise: Math.round((Number(originalPrice) || Number(price) || 0) * 100),
          stock: 0,
          reserved: 0,
          lowStockThreshold: 5
        });
      }
    }

    // Calculate aggregate stock from variants, or use top-level stockQuantity if no variants
    const requestedStock = Math.max(0, Math.floor(Number(req.body?.stockQuantity) || 0));
    const totalStock = finalVariants.length > 0
      ? finalVariants.reduce((sum, v) => sum + (v.stock || 0), 0)
      : requestedStock;
    const totalReserved = finalVariants.length > 0
      ? finalVariants.reduce((sum, v) => sum + (v.reserved || 0), 0)
      : 0;
    const available = totalStock - totalReserved;
    const stockStatus = available <= 0 ? 'Out of stock' : available < 5 ? 'Low stock' : 'In stock';

    const productData = {
      id: req.body.id || `prod-${Date.now()}`,
      legacyId: req.body.legacyId || '',
      name,
      slug: slug || name.toString().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
      description: description || '',
      brand: brand || 'SWAH.IN',
      category,
      subcategory: subcategory || '',
      productType: productType || '',
      gender: gender || 'Unisex',
      tags: tags || [],
      images: images || [],
      primaryImage: primaryImage || (images && images[0]) || '',
      price: Number(price) || 0,
      originalPrice: Number(originalPrice) || 0,
      pricePaise: Math.round((Number(price) || 0) * 100),
      mrpPaise: Math.round((Number(originalPrice) || Number(price) || 0) * 100),
      costPrice: req.body.costPrice !== undefined ? Number(req.body.costPrice) : null,
      variants: finalVariants,
      sizes: sizes || [],
      colors: colors || [],
      stockQuantity: totalStock,
      reservedQuantity: totalReserved,
      lowStockThreshold: 5,
      stockStatus,
      status,
      isFeatured: isFeatured || false,
      badges: Array.isArray(badges) ? badges : [],
      seoTitle: seoTitle || '',
      seoDescription: seoDescription || '',
      relatedProductIds: relatedProductIds || []
    };

    const product = new Product(productData);
    await product.save();

    // Audit log
    await AuditLog.create({
      action: 'product.create',
      entity: 'Product',
      entityId: product.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { name, slug, status, variantCount: finalVariants.length }
    }).catch(() => {});

    res.json({
      ok: true,
      product: {
        id: product.id,
        name: product.name,
        slug: product.slug,
        status: product.status,
        stockQuantity: product.stockQuantity,
        variantCount: finalVariants.length
      }
    });
  } catch (e) {
    console.error('Product create error:', e);
    res.status(500).json({ error: 'Could not create product.' });
  }
});

/**
 * PATCH /api/admin/products/:id
 * Update product with variant sync
 */
router.patch('/products/:id', requirePermission('products.update'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const updateData = { ...req.body };
    delete updateData._id;

    // Handle variant updates
    if (updateData.variants && Array.isArray(updateData.variants)) {
      for (const v of updateData.variants) {
        if (v.sku) {
          const existingSku = await Product.findOne({ 'variants.sku': v.sku, id: { $ne: req.params.id } });
          if (existingSku) {
            return res.status(409).json({ error: `Duplicate SKU: ${v.sku}` });
          }
        }
      }
    }

    const product = await Product.findOne({ id: req.params.id });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    if (updateData.stockQuantity !== undefined) {
      updateData.stockQuantity = Math.max(0, Math.floor(Number(updateData.stockQuantity) || 0));
    }
    Object.assign(product, updateData);
    await product.save();

    // Audit log
    await AuditLog.create({
      action: 'product.update',
      entity: 'Product',
      entityId: product.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { name: product.name, updatedFields: Object.keys(updateData) }
    }).catch(() => {});

    res.json({
      ok: true,
      product: {
        id: product.id,
        name: product.name,
        stockStatus: product.stockStatus,
        stockQuantity: product.stockQuantity,
        variantCount: product.variants ? product.variants.length : 0
      }
    });
  } catch (e) {
    console.error('Product update error:', e);
    res.status(500).json({ error: 'Could not update product.' });
  }
});

/**
 * POST /api/admin/products/:id/archive
 */
router.post('/products/:id/archive', requirePermission('products.archive'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const product = await Product.findOneAndUpdate(
      { id: req.params.id },
      { $set: { status: 'archived' } },
      { new: true }
    ).lean();

    if (!product) return res.status(404).json({ error: 'Product not found' });

    await AuditLog.create({
      action: 'product.archive',
      entity: 'Product',
      entityId: product.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { name: product.name }
    }).catch(() => {});

    res.json({ ok: true, product: { id: product.id, status: product.status } });
  } catch (e) {
    console.error('Product archive error:', e);
    res.status(500).json({ error: 'Could not archive product.' });
  }
});

/**
 * POST /api/admin/products/:id/restore
 */
router.post('/products/:id/restore', requirePermission('products.archive'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const product = await Product.findOneAndUpdate(
      { id: req.params.id },
      { $set: { status: 'active' } },
      { new: true }
    ).lean();

    if (!product) return res.status(404).json({ error: 'Product not found' });

    await AuditLog.create({
      action: 'product.restore',
      entity: 'Product',
      entityId: product.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { name: product.name }
    }).catch(() => {});

    res.json({ ok: true, product: { id: product.id, status: product.status } });
  } catch (e) {
    console.error('Product restore error:', e);
    res.status(500).json({ error: 'Could not restore product.' });
  }
});

/**
 * POST /api/admin/products/:id/publish
 */
router.post('/products/:id/publish', requirePermission('products.publish'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const product = await Product.findOneAndUpdate(
      { id: req.params.id },
      { $set: { status: 'active' } },
      { new: true }
    ).lean();

    if (!product) return res.status(404).json({ error: 'Product not found' });

    await AuditLog.create({
      action: 'product.publish',
      entity: 'Product',
      entityId: product.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { name: product.name }
    }).catch(() => {});

    res.json({ ok: true, product: { id: product.id, status: product.status } });
  } catch (e) {
    console.error('Product publish error:', e);
    res.status(500).json({ error: 'Could not publish product.' });
  }
});

/**
 * POST /api/admin/products/:id/unpublish
 */
router.post('/products/:id/unpublish', requirePermission('products.publish'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const product = await Product.findOneAndUpdate(
      { id: req.params.id },
      { $set: { status: 'draft' } },
      { new: true }
    ).lean();

    if (!product) return res.status(404).json({ error: 'Product not found' });

    await AuditLog.create({
      action: 'product.unpublish',
      entity: 'Product',
      entityId: product.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { name: product.name }
    }).catch(() => {});

    res.json({ ok: true, product: { id: product.id, status: product.status } });
  } catch (e) {
    console.error('Product unpublish error:', e);
    res.status(500).json({ error: 'Could not unpublish product.' });
  }
});

/**
 * POST /api/admin/products/:id/duplicate
 */
router.post('/products/:id/duplicate', requirePermission('products.create'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const original = await Product.findOne({ id: req.params.id }).lean();
    if (!original) return res.status(404).json({ error: 'Product not found' });

    // Create a new product based on the original with unique slug and SKUs
    const suffix = Date.now().toString(36);
    const newProduct = new Product({
      id: `copy-${original.id}-${suffix}`,
      legacyId: original.id,
      name: `${original.name} (Copy)`,
      slug: `${original.slug}-copy-${suffix}`,
      description: original.description,
      brand: original.brand,
      category: original.category,
      subcategory: original.subcategory,
      productType: original.productType,
      gender: original.gender,
      tags: original.tags,
      images: original.images,
      primaryImage: original.primaryImage,
      price: original.price,
      originalPrice: original.originalPrice,
      pricePaise: original.pricePaise,
      mrpPaise: original.mrpPaise,
      variants: original.variants ? original.variants.map((v, idx) => ({
        sku: v.sku ? `${v.sku}-COPY-${suffix}-${idx}` : `COPY-${suffix}-${idx}`,
        size: v.size,
        color: v.color,
        pricePaise: v.pricePaise,
        mrpPaise: v.mrpPaise,
        stock: v.stock,
        reserved: 0,
        lowStockThreshold: v.lowStockThreshold
      })) : [],
      sizes: original.sizes,
      colors: original.colors,
      stockQuantity: original.stockQuantity,
      reservedQuantity: original.reservedQuantity,
      lowStockThreshold: original.lowStockThreshold,
      stockStatus: original.stockStatus,
      status: 'active',
      isFeatured: false,
      badges: [],
      seoTitle: original.seoTitle,
      seoDescription: original.seoDescription,
      relatedProductIds: original.relatedProductIds
    });

    await newProduct.save();

    await AuditLog.create({
      action: 'product.duplicate',
      entity: 'Product',
      entityId: newProduct.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { originalId: original.id, newId: newProduct.id, name: original.name }
    }).catch(() => {});

    res.json({
      ok: true,
      product: {
        id: newProduct.id,
        name: newProduct.name,
        slug: newProduct.slug,
        status: newProduct.status
      }
    });
  } catch (e) {
    console.error('Product duplicate error:', e);
    res.status(500).json({ error: 'Could not duplicate product.' });
  }
});

/**
 * POST /api/admin/products/bulk-update
 */
router.post('/products/bulk-update', requirePermission('products.update'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { updates } = req.body || {};
    if (!Array.isArray(updates)) return res.status(400).json({ error: 'Expected updates array' });

    const results = [];
    for (const u of updates) {
      const { id, set } = u || {};
      if (!id) continue;

      // Build update
      const updateSet = { ...set };
      delete updateSet._id;

      // Recalculate stockStatus if stock or status changed
      if (updateSet.stockQuantity !== undefined || updateSet.status) {
        const prod = await Product.findOne({ id });
        if (prod) {
          const available = (prod.stockQuantity || 0) - (prod.reservedQuantity || 0);
          updateSet.stockStatus = available <= 0 ? 'Out of stock' : available < (prod.lowStockThreshold || 5) ? 'Low stock' : 'In stock';
        }
      }

      const updated = await Product.findOneAndUpdate(
        { id },
        { $set: updateSet },
        { new: true }
      ).lean();

      if (updated) results.push({ id, success: true, name: updated.name });
    }

    await AuditLog.create({
      action: 'product.bulk_update',
      entity: 'Product',
      entityId: 'bulk',
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { updatedCount: results.length }
    }).catch(() => {});

    res.json({
      ok: true,
      updated: results.length,
      results
    });
  } catch (e) {
    console.error('Bulk product update error:', e);
    res.status(500).json({ error: 'Could not bulk update products.' });
  }
});

/**
 * POST /api/admin/products/import
 */
router.post('/products/import', requirePermission('products.import'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { items } = req.body || {};
    if (!items || !Array.isArray(items)) return res.status(400).json({ error: 'Expected items array' });

    const inserted = [], skipped = [], failed = [];

    for (const item of items) {
      try {
        // Check for duplicate
        const exists = await Product.findOne({ id: item.id });
        if (exists) {
          skipped.push({ id: item.id, name: item.name || 'Unknown', reason: 'Already exists' });
          continue;
        }

        // Build variant data
        const variants = [];
        if (item.variants && Array.isArray(item.variants)) {
          for (const v of item.variants) {
            variants.push({
              sku: v.sku || `${item.id}-${v.size || ''}-${variants.length}`,
              size: v.size || '',
              color: v.color || '',
              pricePaise: v.pricePaise || Math.round((Number(item.price) || 0) * 100),
              mrpPaise: v.mrpPaise || Math.round((Number(item.originalPrice) || Number(item.price) || 0) * 100),
              stock: v.stock || 0,
              reserved: v.reserved || 0,
              lowStockThreshold: v.lowStockThreshold || 5
            });
          }
        }

        const totalStock = variants.reduce((s, v) => s + (v.stock || 0), 0);
        const available = totalStock - variants.reduce((s, v) => s + (v.reserved || 0), 0);
        const stockStatus = available <= 0 ? 'Out of stock' : available < 5 ? 'Low stock' : 'In stock';

        const newProduct = new Product({
          id: item.id,
          legacyId: item.legacyId || '',
          name: item.name,
          slug: item.slug || item.id.toString().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
          description: item.description || '',
          brand: item.brand || 'SWAH.IN',
          category: item.category || 'Uncategorized',
          subcategory: item.subcategory || '',
          productType: item.productType || '',
          gender: item.gender || 'Unisex',
          tags: item.tags || [],
          images: item.images || [],
          primaryImage: item.primaryImage || (item.images && item.images[0]) || '',
          price: Number(item.price) || 0,
          originalPrice: Number(item.originalPrice) || 0,
          pricePaise: Math.round((Number(item.price) || 0) * 100),
          mrpPaise: Math.round((Number(item.originalPrice) || Number(item.price) || 0) * 100),
          costPrice: item.costPrice !== undefined ? Number(item.costPrice) : null,
          variants,
          sizes: item.sizes || [],
          colors: item.colors || [],
          stockQuantity: totalStock,
          reservedQuantity: variants.reduce((s, v) => s + (v.reserved || 0), 0),
          lowStockThreshold: 5,
          stockStatus,
          status: item.status || 'active',
          isFeatured: item.isFeatured || false,
          badges: item.badges || [],
          seoTitle: item.seoTitle || '',
          seoDescription: item.seoDescription || '',
          relatedProductIds: item.relatedProductIds || []
        });

        await newProduct.save();
        inserted.push({ id: newProduct.id, name: newProduct.name });
      } catch (e) {
        failed.push({ id: item.id, name: item.name || 'Unknown', error: e.message });
      }
    }

    await AuditLog.create({
      action: 'product.import',
      entity: 'Product',
      entityId: 'batch',
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { importedCount: inserted.length, skippedCount: skipped.length, failedCount: failed.length }
    }).catch(() => {});

    res.json({
      ok: true,
      inserted: inserted.length,
      skipped: skipped.length,
      failed: failed.length,
      results: { inserted, skipped, failed }
    });
  } catch (e) {
    console.error('Product import error:', e);
    res.status(500).json({ error: 'Could not import products.' });
  }
});

// ---- Existing routes kept for backward compatibility ----

router.post('/logout', requireAdmin, (req, res) => req.session.destroy(() => res.json({ ok: true })));

router.get('/data', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const [products, settings, coupons, reviews, orders] = await Promise.all([
      Product.find().sort({ createdAt: -1 }).lean(),
      StoreSettings.findOne().lean(),
      Coupon.find().lean(),
      Review.find().lean(),
      Order.find().sort({ createdAt: -1 }).limit(200)
    ]);
    res.json({
      products: products.map(p => ({ ...p, images: (p.images || []).filter(Boolean) })),
      settings: settings || {},
      coupons,
      reviews,
      orders
    });
  } catch (e) {
    console.error('Admin data error:', e);
    res.status(500).json({ error: 'Could not load admin data.' });
  }
});

router.get('/customers', requireAdmin, async (req, res) => {
  try {
    const customers = await User.find({ isAdmin: false })
      .select('name email avatar phone city state pin isLocked createdAt lastActivity')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ customers });
  } catch (e) {
    res.status(500).json({ error: 'Could not load customers.' });
  }
});

router.get('/settings', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const settings = await StoreSettings.findOne().lean();
    res.json({ settings: settings || {} });
  } catch (e) {
    console.error('Settings load error:', e);
    res.status(500).json({ error: 'Could not load settings.' });
  }
});

router.put('/settings', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const ALLOWED_SETTINGS = [
      'heroImage', 'backgroundImage', 'heroEyebrow', 'heroTitle', 'heroDescription',
      'shippingRules', 'freeShippingAbove', 'categories', 'subcategories', 'catalog',
      'catalogImages', 'catalogTypes', 'shippingCost', 'currency', 'locale',
      'deliveryZones', 'defaultDeliveryDays', 'defaultCodEligible', 'remoteAreaSurcharge',
      'showHomeReviews'
    ];
    const update = {};
    for (const key of ALLOWED_SETTINGS) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
        update[key] = req.body[key];
      }
    }
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No valid settings fields provided.' });
    await StoreSettings.updateOne({}, { $set: update }, { upsert: true });
    const saved = await StoreSettings.findOne().lean();
    res.json({ ok: true, settings: saved || update });
  } catch (e) {
    console.error('Settings save error:', e);
    res.status(500).json({ error: 'Could not save settings.' });
  }
});

router.put('/coupons', requireAdmin, async (req, res) => {
  try {
    if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Expected coupon list' });
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const ALLOWED_COUPON_FIELDS = [
      'name', 'description', 'type', 'value', 'minOrder', 'maxDiscount',
      'startDate', 'endDate', 'usageLimit', 'active', 'applicableProducts',
      'applicableCategories', 'eligiblePaymentMethods', 'freeShippingEligible'
    ];
    let count = 0;
    for (const c of req.body) {
      if (!c || typeof c.code !== 'string' || !c.code.trim()) continue;
      const code = c.code.trim().toLowerCase();
      const update = { code };
      for (const k of ALLOWED_COUPON_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(c, k)) update[k] = c[k];
      }
      await Coupon.updateOne({ code }, { $set: update }, { upsert: true });
      count++;
    }
    res.json({ ok: true, count });
  } catch (e) {
    console.error('Coupon save error:', e);
    res.status(500).json({ error: 'Could not save coupons.' });
  }
});

router.put('/reviews', requireAdmin, async (req, res) => {
  try {
    if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Expected review list' });
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const ALLOWED_REVIEW_FIELDS = [
      'productId', 'rating', 'title', 'content', 'reviewerName', 'status', 'adminResponse', 'verifiedPurchase'
    ];
    let count = 0;
    for (const r of req.body) {
      if (!r || !r.id) continue;
      const update = { id: String(r.id) };
      for (const k of ALLOWED_REVIEW_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(r, k)) update[k] = r[k];
      }
      await Review.updateOne({ id: update.id }, { $set: update }, { upsert: true });
      count++;
    }
    res.json({ ok: true, count });
  } catch (e) {
    console.error('Review save error:', e);
    res.status(500).json({ error: 'Could not save reviews.' });
  }
});

router.post('/upload', requireAdmin, upload.single('image'), validateUploadContent, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Choose a JPG, PNG, WEBP or GIF image (max 5MB)' });
    const result = await persistUploadedImage(req.file, 'uploads');
    res.json(result);
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: err.message || 'Upload failed' });
  }
});

router.post('/upload-multiple', requireAdmin, upload.array('images', 15), validateUploadContent, async (req, res) => {
  try {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'Select one or more JPG, PNG, WEBP or GIF images (max 5MB each)' });
    }
    const results = await Promise.all(files.map((file) => persistUploadedImage(file, 'uploads')));
    res.json({
      ok: true,
      count: results.length,
      files: results,
      urls: results.map((r) => r.url),
      storage: results[0]?.storage || 'local'
    });
  } catch (err) {
    console.error('Multi-upload error:', err);
    res.status(500).json({ error: err.message || 'Multi-image upload failed' });
  }
});

// ImageKit status (never exposes secrets)
router.get('/imagekit/status', requireAdmin, (req, res) => {
  res.json(getImageKitStatus());
});

// ---- Table Group CRUD (e.g. Men, Women, or custom groups) ----
router.get('/table-groups', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const [groups, catCounts, prodCounts] = await Promise.all([
      TableGroup.find({}).sort({ order: 1, name: 1 }).lean(),
      Category.aggregate([{ $group: { _id: { $toLower: '$gender' }, count: { $sum: 1 } } }]),
      Product.aggregate([{ $group: { _id: { $toLower: '$gender' }, count: { $sum: 1 } } }])
    ]);
    const catMap = new Map(catCounts.map(c => [String(c._id || ''), c.count]));
    const prodMap = new Map(prodCounts.map(p => [String(p._id || ''), p.count]));
    res.json({
      tableGroups: groups.map(g => {
        const key = String(g.name || '').toLowerCase();
        return {
          ...g,
          categoryCount: catMap.get(key) || 0,
          productCount: prodMap.get(key) || 0
        };
      })
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not load table groups' });
  }
});

router.post('/table-groups', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Table group name is required.' });
    const slug = String(req.body?.slug || name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const doc = await TableGroup.create({
      name,
      slug,
      description: String(req.body?.description || '').trim(),
      image: String(req.body?.image || '').trim(),
      order: Number.isFinite(Number(req.body?.order)) ? Number(req.body.order) : 0,
      active: req.body?.active !== false
    });
    res.status(201).json({ ok: true, tableGroup: doc });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A table group with this name or slug already exists.' });
    res.status(500).json({ error: err.message || 'Could not create table group' });
  }
});

router.patch('/table-groups/:id', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const ALLOWED = ['name', 'slug', 'description', 'image', 'order', 'active'];
    const update = {};
    for (const k of ALLOWED) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, k)) update[k] = req.body[k];
    }
    if (update.name !== undefined) update.name = String(update.name).trim();
    if (update.slug !== undefined) {
      update.slug = String(update.slug).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }
    if (update.order !== undefined) update.order = Number(update.order) || 0;
    const doc = await TableGroup.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true });
    if (!doc) return res.status(404).json({ error: 'Table group not found.' });
    res.json({ ok: true, tableGroup: doc });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A table group with this name or slug already exists.' });
    res.status(500).json({ error: err.message || 'Could not update table group' });
  }
});

router.delete('/table-groups/:id', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const doc = await TableGroup.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Table group not found.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not delete table group' });
  }
});

// ---- Category Management CRUD ----
router.get('/categories', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const [categories, counts] = await Promise.all([
      Category.find({}).sort({ name: 1 }).lean(),
      Product.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }])
    ]);
    const countMap = new Map(counts.map(c => [String(c._id || '').toLowerCase(), c.count]));
    res.json({
      categories: categories.map(c => ({
        ...c,
        productCount: countMap.get(String(c.name || '').toLowerCase()) || 0
      }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not load categories' });
  }
});

// Sync existing Table Groups, Categories & Subcategories from StoreSettings + Product documents
router.post('/categories/sync-from-products', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const result = await syncCatalogFromDb({ onlyIfEmpty: false });
    res.json({
      ok: true,
      ...result,
      message: `Synced ${result.createdGroups} table group(s), ${result.createdCategories} categor(ies), and ${result.addedSubcategories} subcategor(ies).`
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'Duplicate index conflict in MongoDB categories collection. Drop legacy single-field unique indexes (slug_1 / name_1) in Atlas and retry.'
      });
    }
    res.status(500).json({ error: err.message || 'Could not sync from products' });
  }
});

router.post('/categories', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Category name is required.' });
    const slug = String(req.body?.slug || name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const gender = String(req.body?.gender || 'All').trim() || 'All';
    const doc = await Category.create({
      name,
      slug,
      description: String(req.body?.description || '').trim(),
      image: String(req.body?.image || '').trim(),
      gender,
      active: req.body?.active !== false
    });
    res.status(201).json({ ok: true, category: doc });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A category with this name or slug already exists.' });
    res.status(500).json({ error: err.message || 'Could not create category' });
  }
});

router.patch('/categories/:id', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const ALLOWED = ['name', 'slug', 'description', 'image', 'gender', 'active'];
    const update = {};
    for (const k of ALLOWED) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, k)) update[k] = req.body[k];
    }
    if (update.slug) {
      update.slug = String(update.slug).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }
    const doc = await Category.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true });
    if (!doc) return res.status(404).json({ error: 'Category not found.' });
    res.json({ ok: true, category: doc });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'A category with this name or slug already exists.' });
    res.status(500).json({ error: err.message || 'Could not update category' });
  }
});

router.delete('/categories/:id', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const doc = await Category.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Category not found.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not delete category' });
  }
});

// ---- Subcategory CRUD inside a Category ----
router.post('/categories/:id/subcategories', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const cat = await Category.findById(req.params.id);
    if (!cat) return res.status(404).json({ error: 'Category not found.' });
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Subcategory name is required.' });
    const slug = String(req.body?.slug || name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if ((cat.subcategoryItems || []).some(s => String(s.name).toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ error: `Subcategory "${name}" already exists in ${cat.name}.` });
    }
    cat.subcategoryItems.push({
      name,
      slug,
      image: String(req.body?.image || '').trim(),
      description: String(req.body?.description || '').trim(),
      active: req.body?.active !== false
    });
    await cat.save();
    res.status(201).json({ ok: true, category: cat });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not add subcategory' });
  }
});

router.patch('/categories/:id/subcategories/:subId', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const cat = await Category.findById(req.params.id);
    if (!cat) return res.status(404).json({ error: 'Category not found.' });
    const sub = cat.subcategoryItems.id(req.params.subId);
    if (!sub) return res.status(404).json({ error: 'Subcategory not found.' });
    if (req.body?.name !== undefined) sub.name = String(req.body.name).trim();
    if (req.body?.slug !== undefined) {
      sub.slug = String(req.body.slug).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }
    if (req.body?.image !== undefined) sub.image = String(req.body.image).trim();
    if (req.body?.description !== undefined) sub.description = String(req.body.description).trim();
    if (req.body?.active !== undefined) sub.active = Boolean(req.body.active);
    await cat.save();
    res.json({ ok: true, category: cat });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not update subcategory' });
  }
});

router.delete('/categories/:id/subcategories/:subId', requireAdmin, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });
    const cat = await Category.findById(req.params.id);
    if (!cat) return res.status(404).json({ error: 'Category not found.' });
    const sub = cat.subcategoryItems.id(req.params.subId);
    if (!sub) return res.status(404).json({ error: 'Subcategory not found.' });
    sub.deleteOne();
    await cat.save();
    res.json({ ok: true, category: cat });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Could not delete subcategory' });
  }
});

// Trigger local-to-ImageKit migration from Admin Panel
router.post('/imagekit/migrate', requireAdmin, async (req, res) => {
  try {
    const dryRun = Boolean(req.body?.dryRun);
    const summary = await runMigration({ dryRun });
    res.json({ ok: true, ...summary });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Migration failed' });
  }
});

router.put('/orders/:orderId/status', requireAdmin, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const { status, note = '', trackingNumber = '', carrier = '', estimatedDelivery = null, cancelledReason = '' } = req.body;

    if (!status) return res.status(400).json({ error: 'Status is required' });

    const validStatuses = ['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refund Requested', 'Refunded'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Use one of: ${validStatuses.join(', ')}` });
    }

    const order = await Order.findOne({ id: orderId });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    order.status = status;
    if (!order.statusHistory) order.statusHistory = [];
    order.statusHistory.push({
      status,
      timestamp: new Date(),
      note,
      updatedBy: req.user.email
    });

    if (trackingNumber) order.trackingNumber = trackingNumber;
    if (carrier) order.carrier = carrier;
    if (estimatedDelivery) order.estimatedDelivery = new Date(estimatedDelivery);
    if (cancelledReason) order.cancelledReason = cancelledReason;

    await order.save();

    // Audit log
    await AuditLog.create({
      action: 'order.status_update',
      entity: 'Order',
      entityId: orderId,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { status, note }
    }).catch(() => {});

    // Send status update email if customer email exists and isn't deleted
    if (order.customer?.email && !order.customer.email.includes('deleted@')) {
      await sendOrderStatusUpdate(order, status, {
        trackingNumber: order.trackingNumber,
        carrier: order.carrier,
        estimatedDelivery: order.estimatedDelivery
      }).catch(() => {});
    }

    res.json({ ok: true, order: { id: order.id, status: order.status, statusHistory: order.statusHistory } });
  } catch (e) {
    console.error('Failed to update order status:', e);
    res.status(500).json({ error: 'Could not update order status' });
  }
});

router.get('/orders/pending', requireAdmin, async (req, res) => {
  try {
    const orders = await Order.find({ status: { $in: ['New', 'Confirmed', 'Processing'] } }).sort({ createdAt: -1 });
    res.json({ orders });
  } catch (e) {
    res.status(500).json({ error: 'Could not load pending orders' });
  }
});

router.post('/products/:id/restock', requireAdmin, async (req, res) => {
  try {
    const productId = req.params.id;
    const mode = req.body?.mode === 'set' ? 'set' : 'add';
    const rawQty = Number(req.body?.quantity);
    const sku = req.body?.sku ? String(req.body.sku).trim() : '';

    if (!Number.isFinite(rawQty) || (mode === 'add' ? rawQty <= 0 : rawQty < 0)) {
      return res.status(400).json({ error: mode === 'add' ? 'Enter a positive restock quantity' : 'Enter a valid stock quantity (0 or more)' });
    }
    const qty = Math.floor(rawQty);

    const product = await Product.findOne({ id: productId });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const prevStock = Number(product.stockQuantity) || 0;
    let delta = qty;

    if (Array.isArray(product.variants) && product.variants.length > 0) {
      // Must update variant.stock so Product.pre('save') recalculates the new aggregate stockQuantity
      let targetVariant = sku ? product.variants.find(v => v.sku === sku) : product.variants[0];
      if (!targetVariant) targetVariant = product.variants[0];
      const prevVarStock = Number(targetVariant.stock) || 0;
      targetVariant.stock = mode === 'set' ? qty : prevVarStock + qty;
      delta = targetVariant.stock - prevVarStock;
      product.markModified('variants');
    } else {
      const nextStock = mode === 'set' ? qty : prevStock + qty;
      delta = nextStock - prevStock;
      product.stockQuantity = nextStock;
    }

    await product.save();

    await InventoryMovement.create({
      productId,
      event: delta >= 0 ? 'restock' : 'adjustment',
      quantity: Math.abs(delta),
      reference: sku ? `admin-restock:${sku}` : 'admin-restock',
      updatedBy: req.user.email || 'admin'
    });

    await AuditLog.create({
      action: 'product.restock',
      entity: 'Product',
      entityId: productId,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { mode, sku: sku || null, delta, prevStock, newStock: product.stockQuantity }
    }).catch(() => {});

    console.log(`📦 [RESTOCK] ${product.name} (${sku || 'default'}) ${mode}:${qty} -> ${product.stockQuantity} (by ${req.user.email})`);
    res.json({
      ok: true,
      product: {
        id: product.id,
        name: product.name,
        stockQuantity: product.stockQuantity,
        reservedQuantity: product.reservedQuantity,
        stockStatus: product.stockStatus,
        variants: product.variants
      }
    });
  } catch (e) {
    console.error('Restock failed:', e);
    res.status(500).json({ error: 'Could not restock product' });
  }
});

router.get('/inventory-alerts', requireAdmin, async (req, res) => {
  try {
    const threshold = Number(req.query?.threshold || req.body?.threshold || 5);
    const products = await Product.find({ stockQuantity: { $ne: null } }).lean();
    const trackable = products.filter(p => Number.isFinite(Number(p.stockQuantity)));
    const out = trackable.filter(p => Number(p.stockQuantity) <= 0);
    const low = trackable.filter(p => Number(p.stockQuantity) > 0 && Number(p.stockQuantity) <= threshold);
    res.json({
      threshold,
      out,
      low,
      total: out.length + low.length,
      products: [...out, ...low].map(p => ({ id: p.id, name: p.name, stockQuantity: p.stockQuantity, stockStatus: p.stockStatus }))
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load inventory alerts' });
  }
});

module.exports = router;