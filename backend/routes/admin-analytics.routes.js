const express = require('express');
const mongoose = require('mongoose');
const { requirePermission } = require('../middleware/permissions');
const AnalyticsService = require('../services/analyticsService');
const Expense = require('../models/Expense');
const crypto = require('crypto');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/admin/analytics/overview
 * Dashboard overview metrics
 */
router.get('/analytics/overview', requirePermission('analytics.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      status: req.query.status,
      paymentStatus: req.query.paymentStatus
    };

    const result = await AnalyticsService.getDashboardOverview(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load analytics overview.' });
  }
});

/**
 * GET /api/admin/analytics/sales
 * Sales analytics with trends
 */
router.get('/analytics/sales', requirePermission('analytics.sales'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      category: req.query.category,
      paymentMethod: req.query.paymentMethod
    };

    const result = await AnalyticsService.getSalesAnalytics(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load sales analytics.' });
  }
});

/**
 * GET /api/admin/analytics/orders
 * Order analytics
 */
router.get('/analytics/orders', requirePermission('analytics.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      status: req.query.status
    };

    const result = await AnalyticsService.getOrderAnalytics(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load order analytics.' });
  }
});

/**
 * GET /api/admin/analytics/payments
 * Payment analytics
 */
router.get('/analytics/payments', requirePermission('analytics.financial'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const result = await AnalyticsService.getPaymentAnalytics(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load payment analytics.' });
  }
});

/**
 * GET /api/admin/analytics/products
 * Product analytics
 */
router.get('/analytics/products', requirePermission('analytics.products'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const result = await AnalyticsService.getProductAnalytics(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load product analytics.' });
  }
});

/**
 * GET /api/admin/analytics/inventory
 * Inventory analytics
 */
router.get('/analytics/inventory', requirePermission('analytics.inventory'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const result = await AnalyticsService.getInventoryAnalytics();
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load inventory analytics.' });
  }
});

/**
 * GET /api/admin/analytics/customers
 * Customer analytics
 */
router.get('/analytics/customers', requirePermission('analytics.customers'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const result = await AnalyticsService.getCustomerAnalytics(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load customer analytics.' });
  }
});

/**
 * GET /api/admin/analytics/promotions
 * Promotion analytics
 */
router.get('/analytics/promotions', requirePermission('analytics.marketing'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const result = await AnalyticsService.getPromotionAnalytics(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load promotion analytics.' });
  }
});

/**
 * GET /api/admin/analytics/support
 * Support ticket analytics
 */
router.get('/analytics/support', requirePermission('analytics.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const result = await AnalyticsService.getSupportAnalytics(filters);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load support analytics.' });
  }
});

/**
 * GET /api/admin/analytics/reviews
 * Review analytics
 */
router.get('/analytics/reviews', requirePermission('analytics.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const result = await AnalyticsService.getReviewAnalytics();
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: 'Could not load review analytics.' });
  }
});

/**
 * GET /api/admin/analytics/financial
 * Financial summary with calculations
 */
router.get('/analytics/financial', requirePermission('analytics.financial'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const overview = await AnalyticsService.getDashboardOverview(filters);

    // Get expenses for this period
    const { start, end } = AnalyticsService.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );
    const expenseFilter = {
      expenseDate: { $gte: start, $lt: end },
      paymentStatus: 'Paid'
    };
    const expenses = await Expense.aggregate([
      { $match: expenseFilter },
      { $group: { _id: '$category', total: { $sum: '$amount' } } }
    ]);

    const totalExpenses = await Expense.aggregate([
      { $match: expenseFilter },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    res.json({
      ...overview,
      expenses,
      totalExpenses: Number((totalExpenses[0]?.total || 0).toFixed(2))
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not load financial analytics.' });
  }
});

/**
 * GET /api/admin/analytics/tax
 * Tax reporting (GST)
 */
router.get('/analytics/tax', requirePermission('analytics.tax'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { start, end } = AnalyticsService.getDateRange(
      req.query.dateRange || 'currentMonth',
      req.query.startDate,
      req.query.endDate
    );
    const Order = require('../models/Order');
    const taxRate = 0.18;
    const agg = await Order.aggregate([
      { $match: { createdAt: { $gte: start, $lt: end }, status: { $ne: 'Cancelled' } } },
      { $group: { _id: null, taxableSales: { $sum: '$subtotal' }, invoiceCount: { $sum: 1 } } }
    ]);
    const taxableSales = Number((agg[0]?.taxableSales || 0).toFixed(2));
    const totalGST = Number((taxableSales * taxRate).toFixed(2));
    const halfGST = Number((totalGST / 2).toFixed(2));

    const taxReport = {
      taxableSales,
      cgst: halfGST,
      sgst: halfGST,
      igst: 0,
      totalGST,
      invoiceCount: agg[0]?.invoiceCount || 0,
      taxRate
    };

    res.json(taxReport);
  } catch (e) {
    res.status(500).json({ error: 'Could not load tax analytics.' });
  }
});

/**
 * GET /api/admin/analytics/export
 * Export analytics data
 */
router.get('/analytics/export', requirePermission('analytics.export'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { type, format } = req.query;
    const filters = {
      dateRange: req.query.dateRange,
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    let data, filename;
    switch (type) {
      case 'sales':
        data = await AnalyticsService.getSalesAnalytics(filters);
        filename = `sales-report.${format || 'csv'}`;
        break;
      case 'orders':
        data = await AnalyticsService.getOrderAnalytics(filters);
        filename = `orders-report.${format || 'csv'}`;
        break;
      case 'financial':
        data = await AnalyticsService.getDashboardOverview(filters);
        filename = `financial-report.${format || 'csv'}`;
        break;
      case 'inventory':
        data = await AnalyticsService.getInventoryAnalytics();
        filename = `inventory-report.${format || 'csv'}`;
        break;
      default:
        data = await AnalyticsService.getDashboardOverview(filters);
        filename = `report.${format || 'csv'}`;
    }

    const rows = Array.isArray(data)
      ? data
      : (Array.isArray(data?.dailySales) ? data.dailySales : [data?.metrics || data]);
    const csvContent = await AnalyticsService.exportReport(format || 'csv', rows, filename);
    res.setHeader('Content-Type', format === 'json' ? 'application/json' : 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvContent);
  } catch (e) {
    res.status(500).json({ error: 'Could not export analytics.' });
  }
});

/**
 * GET /api/admin/expenses
 * List expenses (admin)
 */
router.get('/expenses', requirePermission('expenses.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.category) filter.category = req.query.category;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;

    const [expenses, total] = await Promise.all([
      Expense.find(filter).sort({ expenseDate: -1 }).skip(skip).limit(limit).lean(),
      Expense.countDocuments(filter)
    ]);

    res.json({ expenses, page, total, pages: Math.ceil(total / limit) });
  } catch (e) {
    res.status(500).json({ error: 'Could not load expenses.' });
  }
});

/**
 * POST /api/admin/expenses
 * Create expense (admin)
 */
router.post('/expenses', requirePermission('expenses.create'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { title, category, description, amount, expenseDate, paymentMethod, paymentStatus, vendor, invoiceReference, associatedOrderId, isRecurring, approvalStatus } = req.body || {};

    const expenseReference = `EXP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const expense = new Expense({
      expenseReference,
      title: String(title).trim(),
      category,
      description: description ? String(description).trim() : '',
      amount: parseFloat(amount),
      expenseDate: new Date(expenseDate),
      paymentMethod: paymentMethod || 'Bank transfer',
      paymentStatus: paymentStatus || 'Pending',
      vendor: vendor || '',
      invoiceReference: invoiceReference || '',
      associatedOrderId: associatedOrderId || null,
      isRecurring: !!isRecurring,
      createdBy: req.user.id,
      approvalStatus: approvalStatus || 'Pending'
    });

    await expense.save();

    res.json({ ok: true, expenseReference, message: 'Expense created successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not create expense.' });
  }
});

/**
 * PATCH /api/admin/expenses/:expenseReference
 * Update expense (admin)
 */
router.patch('/expenses/:expenseReference', requirePermission('expenses.update'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const expense = await Expense.findOne({ expenseReference: req.params.expenseReference });
    if (!expense) return res.status(404).json({ error: 'Expense not found.' });

    const allowed = ['title', 'category', 'description', 'amount', 'expenseDate', 'paymentMethod', 'paymentStatus', 'vendor', 'invoiceReference', 'associatedOrderId', 'isRecurring', 'approvalStatus'];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    Object.assign(expense, updates);
    await expense.save();

    res.json({ ok: true, message: 'Expense updated successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not update expense.' });
  }
});

/**
 * DELETE /api/admin/expenses/:expenseReference
 * Soft delete expense (admin)
 */
router.delete('/expenses/:expenseReference', requirePermission('expenses.update'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const expense = await Expense.findOne({ expenseReference: req.params.expenseReference });
    if (!expense) return res.status(404).json({ error: 'Expense not found.' });

    expense.deletedAt = new Date();
    await expense.save();

    res.json({ ok: true, message: 'Expense deleted successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not delete expense.' });
  }
});

/**
 * POST /api/admin/expenses/:expenseReference/approve
 * Approve expense (admin)
 */
router.post('/expenses/:expenseReference/approve', requirePermission('expenses.approve'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const expense = await Expense.findOne({ expenseReference: req.params.expenseReference });
    if (!expense) return res.status(404).json({ error: 'Expense not found.' });

    expense.approvalStatus = 'Approved';
    expense.approvedBy = req.user.id;
    expense.approvedAt = new Date();
    await expense.save();

    res.json({ ok: true, message: 'Expense approved successfully.' });
  } catch (e) {
    res.status(500).json({ error: 'Could not approve expense.' });
  }
});

module.exports = router;