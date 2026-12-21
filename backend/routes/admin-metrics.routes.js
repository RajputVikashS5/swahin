const express = require('express');
const mongoose = require('mongoose');
const { requirePermission } = require('../middleware/permissions');
const Product = require('../models/Product');
const Order = require('../models/Order');
const User = require('../models/User');
const Cart = require('../models/Cart');
const PendingPayment = require('../models/PendingPayment');
const InventoryMovement = require('../models/InventoryMovement');
const AuditLog = require('../models/AuditLog');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/admin/metrics
 * Dashboard metrics - all from real database queries
 */
router.get('/metrics', requirePermission('reports.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const [
      totalProducts,
      activeProducts,
      quarantinedProducts,
      draftProducts,
      archivedProducts,
      totalVariants,
      lowStockVariants,
      outOfStockVariants,
      totalCustomers,
      totalOrders,
      pendingOrders,
      confirmedOrders,
      deliveredOrders,
      cancelledOrders,
      activeCarts,
      abandonedCarts,
      activeCheckoutSessions,
      expiredCheckoutSessions,
      collectedRevenue
    ] = await Promise.all([
      Product.countDocuments({}),
      Product.countDocuments({ status: 'active' }),
      Product.countDocuments({ status: 'quarantined' }),
      Product.countDocuments({ status: 'draft' }),
      Product.countDocuments({ status: 'archived' }),
      // Count total variants across all products
      Product.aggregate([
        { $project: { variantCount: { $size: { $ifNull: ['$variants', []] } } } },
        { $group: { _id: null, total: { $sum: '$variantCount' } } }
      ]).then(r => r[0]?.total || 0),
      // Count low-stock variants (available < threshold)
      Product.aggregate([
        { $unwind: { path: '$variants', preserveNullAndEmptyArrays: true } },
        { $match: { $expr: { $lt: [{ $subtract: ['$variants.stock', '$variants.reserved'] }, { $ifNull: ['$variants.lowStockThreshold', 5] }] } } },
        { $count: 'total' }
      ]).then(r => r[0]?.total || 0),
      // Count out-of-stock variants
      Product.aggregate([
        { $unwind: { path: '$variants', preserveNullAndEmptyArrays: true } },
        { $match: { $expr: { $lte: [{ $subtract: ['$variants.stock', '$variants.reserved'] }, 0] } } },
        { $count: 'total' }
      ]).then(r => r[0]?.total || 0),
      User.countDocuments({ isAdmin: false }),
      Order.countDocuments({}),
      Order.countDocuments({ status: { $in: ['New', 'Confirmed', 'Processing'] } }),
      Order.countDocuments({ status: 'Confirmed' }),
      Order.countDocuments({ status: 'Delivered' }),
      Order.countDocuments({ status: 'Cancelled' }),
      // Active carts (last updated in last 7 days, status active)
      Cart.countDocuments({ status: 'active', lastUpdated: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }),
      // Abandoned carts (status abandoned or no update in 7 days)
      Cart.countDocuments({ $or: [{ status: 'abandoned' }, { status: 'active', lastUpdated: { $lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }] }),
      // Active checkout sessions (pending)
      PendingPayment.countDocuments({ status: 'pending' }),
      // Expired checkout sessions
      PendingPayment.countDocuments({ status: 'expired' }),
      // Collected revenue = sum of delivered/confirmed paid orders
      Order.aggregate([
        { $match: { paymentStatus: 'Paid', status: { $in: ['Confirmed', 'Processing', 'Shipped', 'Delivered'] } } },
        { $group: { _id: null, total: { $sum: '$total' } } }
      ]).then(r => r[0]?.total || 0)
    ]);

    res.json({
      totalProducts,
      activeProducts,
      quarantinedProducts,
      draftProducts,
      archivedProducts,
      totalVariants,
      lowStockVariants,
      outOfStockVariants,
      totalCustomers,
      totalOrders,
      pendingOrders,
      confirmedOrders,
      deliveredOrders,
      cancelledOrders,
      activeCarts,
      abandonedCarts,
      activeCheckoutSessions,
      expiredCheckoutSessions,
      collectedRevenue
    });
  } catch (e) {
    console.error('Metrics error:', e);
    res.status(500).json({ error: 'Could not load metrics.' });
  }
});

/**
 * GET /api/admin/inventory
 * Full variant-level inventory list with pagination and filters
 */
router.get('/inventory', requirePermission('inventory.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;
    const threshold = parseInt(req.query.threshold || req.body?.threshold || 5);
    const filter = {};

    if (req.query.q) {
      const safeQ = escapeRegex(req.query.q);
      filter.$or = [
        { name: new RegExp(safeQ, 'i') },
        { 'variants.sku': new RegExp(safeQ, 'i') }
      ];
    }
    if (req.query.category) filter.category = req.query.category;
    if (req.query.status) filter.status = req.query.status;

    // Get products matching filter
    const products = await Product.find(filter)
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await Product.countDocuments(filter);

    // Transform to variant-level inventory
    const inventoryItems = [];
    for (const p of products) {
      if (p.variants && p.variants.length > 0) {
        for (const v of p.variants) {
          const available = Math.max(0, (v.stock || 0) - (v.reserved || 0));
          const lowStock = available > 0 && available <= (v.lowStockThreshold || threshold);
          const outOfStock = available <= 0;

          inventoryItems.push({
            productId: p.id,
            productName: p.name,
            productImage: p.primaryImage || (p.images && p.images[0]) || '',
            sku: v.sku,
            size: v.size,
            color: v.color,
            onHand: v.stock || 0,
            reserved: v.reserved || 0,
            available,
            lowStockThreshold: v.lowStockThreshold || threshold,
            status: outOfStock ? 'Out of stock' : lowStock ? 'Low stock' : 'In stock',
            lastUpdated: p.updatedAt
          });
        }
      } else {
        // Product without variants - treat as single variant
        const available = Math.max(0, (p.stockQuantity || 0) - (p.reservedQuantity || 0));
        const lowStock = available > 0 && available <= (p.lowStockThreshold || threshold);
        const outOfStock = available <= 0;

        inventoryItems.push({
          productId: p.id,
          productName: p.name,
          productImage: p.primaryImage || (p.images && p.images[0]) || '',
          sku: p.id,
          size: 'One Size',
          color: '',
          onHand: p.stockQuantity || 0,
          reserved: p.reservedQuantity || 0,
          available,
          lowStockThreshold: p.lowStockThreshold || threshold,
          status: outOfStock ? 'Out of stock' : lowStock ? 'Low stock' : 'In stock',
          lastUpdated: p.updatedAt
        });
      }
    }

    // Apply low-stock/out-of-stock filter if specified
    let filtered = inventoryItems;
    if (req.query.inventoryStatus === 'low') {
      filtered = inventoryItems.filter(i => i.status === 'Low stock');
    } else if (req.query.inventoryStatus === 'out') {
      filtered = inventoryItems.filter(i => i.status === 'Out of stock');
    }

    res.json({
      items: filtered,
      page,
      total: filtered.length,
      pages: Math.ceil(filtered.length / limit)
    });
  } catch (e) {
    console.error('Inventory list error:', e);
    res.status(500).json({ error: 'Could not load inventory.' });
  }
});

/**
 * POST /api/admin/inventory/adjust
 * Adjust stock for a variant
 */
router.post('/inventory/adjust', requirePermission('inventory.adjust'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { productId, sku, adjustment, reason } = req.body || {};
    if (!productId || !sku || adjustment === undefined) {
      return res.status(400).json({ error: 'productId, sku, and adjustment are required.' });
    }

    const qty = Math.floor(Number(adjustment));
    if (isNaN(qty) || qty === 0) return res.status(400).json({ error: 'Adjustment must be a non-zero integer.' });

    const product = await Product.findOne({ id: productId });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const variant = product.variants.find(v => v.sku === sku);
    if (!variant) return res.status(404).json({ error: 'Variant not found' });

    const newStock = Math.max(0, (variant.stock || 0) + qty);
    const previousStock = variant.stock || 0;

    if (newStock < 0) return res.status(400).json({ error: 'Cannot reduce stock below zero.' });

    // Update variant stock
    variant.stock = newStock;
    await product.save();

    // Log inventory movement
    await InventoryMovement.create({
      productId,
      event: qty > 0 ? 'adjustment' : 'adjustment',
      quantity: Math.abs(qty),
      reference: `admin-adjustment-${Date.now()}`,
      updatedBy: req.user.email || 'admin'
    });

    // Audit log
    await AuditLog.create({
      action: 'inventory.adjust',
      entity: 'Product',
      entityId: productId,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { sku, previousStock, newStock, adjustment: qty, reason: reason || '' }
    }).catch(() => {});

    res.json({
      ok: true,
      variant: {
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        previousStock,
        newStock,
        available: newStock - (variant.reserved || 0)
      }
    });
  } catch (e) {
    console.error('Inventory adjust error:', e);
    res.status(500).json({ error: 'Could not adjust inventory.' });
  }
});

/**
 * GET /api/admin/inventory/movements/:productId
 * Get inventory movement history for a product
 */
router.get('/inventory/movements/:productId', requirePermission('inventory.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;

    const [movements, total] = await Promise.all([
      InventoryMovement.find({ productId: req.params.productId })
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      InventoryMovement.countDocuments({ productId: req.params.productId })
    ]);

    res.json({
      movements,
      page,
      total,
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    console.error('Inventory movements error:', e);
    res.status(500).json({ error: 'Could not load movements.' });
  }
});

/**
 * GET /api/admin/inventory/export
 * Export inventory as CSV
 */
router.get('/inventory/export', requirePermission('inventory.export'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const products = await Product.find({ status: 'active' }).lean();

    const headers = ['Product ID', 'Product Name', 'SKU', 'Size', 'Color', 'On Hand', 'Reserved', 'Available', 'Low Stock Threshold', 'Status'];
    const rows = [headers];

    for (const p of products) {
      if (p.variants && p.variants.length > 0) {
        for (const v of p.variants) {
          const available = Math.max(0, (v.stock || 0) - (v.reserved || 0));
          rows.push([
            p.id,
            p.name,
            v.sku,
            v.size || 'One Size',
            v.color || '',
            v.stock || 0,
            v.reserved || 0,
            available,
            v.lowStockThreshold || 5,
            available <= 0 ? 'Out of stock' : available < (v.lowStockThreshold || 5) ? 'Low stock' : 'In stock'
          ]);
        }
      } else {
        const available = Math.max(0, (p.stockQuantity || 0) - (p.reservedQuantity || 0));
        rows.push([
          p.id,
          p.name,
          p.id,
          'One Size',
          '',
          p.stockQuantity || 0,
          p.reservedQuantity || 0,
          available,
          p.lowStockThreshold || 5,
          available <= 0 ? 'Out of stock' : available < (p.lowStockThreshold || 5) ? 'Low stock' : 'In stock'
        ]);
      }
    }

    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.header('Content-Disposition', 'attachment; filename=inventory-export-' + new Date().toISOString().slice(0, 10) + '.csv');
    res.send(rows.map(r => r.map(cell => `"${cell}"`).join(',')));
  } catch (e) {
    console.error('Inventory export error:', e);
    res.status(500).json({ error: 'Could not export inventory.' });
  }
});

module.exports = router;