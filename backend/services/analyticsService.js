const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const Sale = require('../models/Sale');

const dbReady = () => mongoose.connection.readyState === 1;

/**
 * Central Analytics Service
 * Handles all business analytics and financial reporting
 */
class AnalyticsService {
  /**
   * Convert UTC date to Asia/Kolkata timezone
   */
  static toIST(date) {
    return new Date(date.getTime() + (5.5 * 60 * 60 * 1000));
  }

  /**
   * Get date range boundaries in IST timezone
   */
  static getDateRange(range, customStart = null, customEnd = null) {
    const now = new Date();
    const istNow = this.toIST(now);

    let start, end;

    switch (range) {
      case 'today':
        start = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate());
        end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
        break;
      case 'yesterday':
        start = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate() - 1);
        end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
        break;
      case '7days':
        end = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate() + 1);
        start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30days':
        end = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate() + 1);
        start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case '90days':
        end = new Date(istNow.getFullYear(), istNow.getMonth(), istNow.getDate() + 1);
        start = new Date(end.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'currentMonth':
        start = new Date(istNow.getFullYear(), istNow.getMonth(), 1);
        end = new Date(istNow.getFullYear(), istNow.getMonth() + 1, 1);
        break;
      case 'previousMonth':
        start = new Date(istNow.getFullYear(), istNow.getMonth() - 1, 1);
        end = new Date(istNow.getFullYear(), istNow.getMonth(), 1);
        break;
      case 'currentQuarter':
        const q = Math.floor(istNow.getMonth() / 3);
        start = new Date(istNow.getFullYear(), q * 3, 1);
        end = new Date(istNow.getFullYear(), q * 3 + 3, 1);
        break;
      case 'currentFinancialYear':
        const fyStart = istNow.getMonth() >= 3 ? istNow.getFullYear() : istNow.getFullYear() - 1;
        start = new Date(fyStart, 3, 1);
        end = new Date(fyStart + 1, 3, 1);
        break;
      case 'previousFinancialYear':
        const pfyStart = istNow.getMonth() >= 3 ? istNow.getFullYear() - 1 : istNow.getFullYear() - 2;
        start = new Date(pfyStart, 3, 1);
        end = new Date(pfyStart + 1, 3, 1);
        break;
      case 'custom':
        start = new Date(customStart);
        end = new Date(customEnd);
        break;
      default:
        start = new Date(istNow.getFullYear(), istNow.getMonth(), 1);
        end = new Date(istNow.getFullYear(), istNow.getMonth() + 1, 1);
    }

    return { start, end };
  }

  /**
   * Get previous period for comparison
   */
  static getPreviousPeriod(currentStart, currentEnd) {
    const duration = currentEnd.getTime() - currentStart.getTime();
    const prevStart = new Date(currentStart.getTime() - duration);
    const prevEnd = currentStart;
    return { start: prevStart, end: prevEnd };
  }

  /**
   * Calculate growth percentage safely
   */
  static calculateGrowth(current, previous) {
    if (!current || !previous) return null;
    if (previous === 0) return null;
    return Number(((current - previous) / previous * 100).toFixed(2));
  }

  /**
   * Get dashboard overview metrics
   */
  static async getDashboardOverview(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const orderFilter = {
      createdAt: { $gte: start, $lt: end }
    };
    if (filters.status) orderFilter.status = filters.status;
    if (filters.paymentStatus) orderFilter.paymentStatus = filters.paymentStatus;

    // Count orders by status
    const statusCounts = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: '$status', count: { $sum: 1 }, totalValue: { $sum: '$total' } } }
    ]);

    const counts = Object.fromEntries(statusCounts.map(s => [s._id, { count: s.count, totalValue: s.totalValue }]));

    // Total customers
    const totalCustomers = await User.countDocuments();
    const newCustomers = await User.countDocuments({ createdAt: { $gte: start, $lt: end } });

    // Unique customers with orders
    const uniqueCustomers = await Order.distinct('userId', orderFilter);

    // Gross sales (sum of original prices before discounts)
    const grossSalesResult = await Order.aggregate([
      { $match: orderFilter },
      { $project: {
        grossSales: { $sum: { $map: {
          input: '$items',
          as: 'item',
          in: { $multiply: ['$$item.price', '$$item.qty'] }
        }}}
      }},
      { $group: { _id: null, total: { $sum: '$grossSales' } } }
    ]);

    // Net sales (after discounts)
    const netSalesResult = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: null, total: { $sum: '$subtotal' } } }
    ]);

    // Average order value
    const avgOrderValue = netSalesResult[0]?.total / (counts.Confirmed?.count || 1) || 0;

    // Total discounts
    const discountResult = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: null, total: { $sum: '$discount' } } }
    ]);

    // Shipping charges
    const shippingResult = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: null, total: { $sum: '$shipping' } } }
    ]);

    // COD vs Prepaid
    const paymentMethodResult = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: '$paymentMethod', count: { $sum: 1 }, total: { $sum: '$total' } } }
    ]);

    const paymentMethods = Object.fromEntries(paymentMethodResult.map(p => [p._id, { count: p.count, total: p.total }]));

    // Low-stock products
    const lowStockProducts = await Product.countDocuments({
      'variants.stock': { $lte: 10, $gt: 0 }
    });

    // Out-of-stock products
    const outOfStockProducts = await Product.countDocuments({
      'variants.stock': 0
    });

    // Open support tickets
    const openTickets = await mongoose.model('SupportTicket').countDocuments({ status: 'open' });

    // Pending reviews
    const pendingReviews = await mongoose.model('Review').countDocuments({ status: 'pending' });

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      metrics: {
        totalOrders: { count: counts.Confirmed?.count || 0, totalValue: counts.Confirmed?.totalValue || 0 },
        deliveredOrders: { count: counts.Delivered?.count || 0, totalValue: counts.Delivered?.totalValue || 0 },
        cancelledOrders: { count: counts.Cancelled?.count || 0, totalValue: counts.Cancelled?.totalValue || 0 },
        pendingOrders: { count: counts.New?.count || 0, totalValue: counts.New?.totalValue || 0 },
        failedOrders: { count: counts.Failed?.count || 0, totalValue: counts.Failed?.totalValue || 0 },
        totalCustomers: { total: totalCustomers, new: newCustomers, withOrders: uniqueCustomers.length },
        averageOrderValue: Number(avgOrderValue.toFixed(2)),
        grossSales: Number((grossSalesResult[0]?.total || 0).toFixed(2)),
        netSales: Number((netSalesResult[0]?.total || 0).toFixed(2)),
        totalDiscounts: Number((discountResult[0]?.total || 0).toFixed(2)),
        shippingCharges: Number((shippingResult[0]?.total || 0).toFixed(2)),
        paymentMethods: {
          COD: paymentMethods.COD || null,
          Prepaid: paymentMethods.Prepaid || null
        },
        lowStockProducts,
        outOfStockProducts,
        openSupportTickets: openTickets,
        pendingReviews: pendingReviews
      }
    };
  }

  /**
   * Get sales analytics
   */
  static async getSalesAnalytics(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const orderFilter = {
      createdAt: { $gte: start, $lt: end }
    };

    // Daily sales trend
    const dailySales = await Order.aggregate([
      { $match: orderFilter },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' },
            day: { $dayOfMonth: '$createdAt' }
          },
          grossSales: { $sum: { $sum: { $map: { input: '$items', as: 'item', in: { $multiply: ['$$item.price', '$$item.qty'] } } } } },
          netSales: { $sum: '$subtotal' },
          discount: { $sum: '$discount' },
          shipping: { $sum: '$shipping' },
          orders: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
    ]);

    // Revenue by category
    const byCategory = await Order.aggregate([
      { $match: orderFilter },
      { $unwind: '$items' },
      {
        $lookup: {
          from: 'products',
          localField: 'items.id',
          foreignField: 'id',
          as: 'product'
        }
      },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { $ifNull: ['$product.category', 'Uncategorized'] },
          netSales: { $sum: { $multiply: ['$items.price', '$items.qty'] } },
          orders: { $sum: 1 }
        }
      },
      { $sort: { netSales: -1 } }
    ]);

    // Revenue by payment method
    const byPaymentMethod = await Order.aggregate([
      { $match: orderFilter },
      {
        $group: {
          _id: '$paymentMethod',
          netSales: { $sum: '$subtotal' },
          orders: { $sum: 1 }
        }
      },
      { $sort: { netSales: -1 } }
    ]);

    // Revenue by location
    const byLocation = await Order.aggregate([
      { $match: orderFilter },
      {
        $group: {
          _id: { state: '$customer.state', city: '$customer.city' },
          netSales: { $sum: '$subtotal' },
          orders: { $sum: 1 }
        }
      },
      { $sort: { netSales: -1 } }
    ]);

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      dailySales: dailySales.map(d => ({
        date: `${d._id.year}-${d._id.month}-${d._id.day}`,
        grossSales: Number(d.grossSales),
        netSales: Number(d.netSales),
        discount: Number(d.discount),
        shipping: Number(d.shipping),
        orders: d.orders
      })),
      byCategory,
      byPaymentMethod,
      byLocation
    };
  }

  /**
   * Get order analytics
   */
  static async getOrderAnalytics(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const orderFilter = {
      createdAt: { $gte: start, $lt: end }
    };

    // Status breakdown
    const statusBreakdown = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    // Order by day of week
    const byDayOfWeek = await Order.aggregate([
      { $match: orderFilter },
      {
        $group: {
          _id: { $dayOfWeek: '$createdAt' },
          count: { $sum: 1 },
          avgValue: { $avg: '$subtotal' }
        }
      }
    ]);

    // Order by hour
    const byHour = await Order.aggregate([
      { $match: orderFilter },
      {
        $group: {
          _id: { $hour: '$createdAt' },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    // Average order value
    const avgOrderValue = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: null, avg: { $avg: '$subtotal' } } }
    ]);

    // Order processing time (from creation to latest update on Confirmed orders)
    const processingTime = await Order.aggregate([
      { $match: { ...orderFilter, status: 'Confirmed', updatedAt: { $ne: null } } },
      { $group: { _id: null, avgDays: { $avg: { $divide: [{ $subtract: ['$updatedAt', '$createdAt'] }, 1000 * 60 * 60 * 24] } } } }
    ]);

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      statusBreakdown,
      byDayOfWeek,
      byHour,
      averageOrderValue: Number((avgOrderValue[0]?.avg || 0).toFixed(2)),
      averageProcessingTime: Number((processingTime[0]?.avgDays || 0).toFixed(2))
    };
  }

  /**
   * Get customer analytics
   */
  static async getCustomerAnalytics(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const orderFilter = {
      createdAt: { $gte: start, $lt: end }
    };

    // Total customers
    const totalCustomers = await User.countDocuments();

    // New customers
    const newCustomers = await User.countDocuments({ createdAt: { $gte: start, $lt: end } });

    // Active customers (with orders)
    const activeCustomers = await Order.distinct('userId', orderFilter);

    // Repeat customers
    const repeatCustomers = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: '$userId', orderCount: { $sum: 1 } } },
      { $match: { orderCount: { $gt: 1 } } }
    ]);

    // Average orders per customer
    const avgOrdersPerCustomer = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: '$userId', orderCount: { $sum: 1 } } },
      { $group: { _id: null, avg: { $avg: '$orderCount' } } }
    ]);

    // Customer location distribution
    const byLocation = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: '$customer.state', count: { $sum: 1 }, total: { $sum: '$subtotal' } } },
      { $sort: { count: -1 } }
    ]);

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      totalCustomers,
      newCustomers,
      activeCustomers: activeCustomers.length,
      repeatCustomers: repeatCustomers.length,
      repeatPurchaseRate: repeatCustomers.length / (activeCustomers.length || 1) * 100,
      averageOrdersPerCustomer: Number((avgOrdersPerCustomer[0]?.avg || 0).toFixed(2)),
      byLocation
    };
  }

  /**
   * Get product analytics
   */
  static async getProductAnalytics(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const orderFilter = {
      createdAt: { $gte: start, $lt: end }
    };

    // Best selling products by quantity
    const bestSelling = await Order.aggregate([
      { $match: orderFilter },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.id',
          name: { $first: '$items.name' },
          totalQty: { $sum: '$items.qty' },
          totalSales: { $sum: { $multiply: ['$items.price', '$items.qty'] } }
        }
      },
      { $sort: { totalQty: -1 } },
      { $limit: 20 }
    ]);

    // Product category sales
    const byCategory = await Order.aggregate([
      { $match: orderFilter },
      { $unwind: '$items' },
      {
        $lookup: {
          from: 'products',
          localField: 'items.id',
          foreignField: 'id',
          as: 'product'
        }
      },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { $ifNull: ['$product.category', 'Uncategorized'] },
          totalSales: { $sum: { $multiply: ['$items.price', '$items.qty'] } },
          totalQty: { $sum: '$items.qty' }
        }
      },
      { $sort: { totalSales: -1 } }
    ]);

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      bestSelling: bestSelling,
      byCategory
    };
  }

  /**
   * Get inventory analytics
   */
  static async getInventoryAnalytics() {
    // Total active products
    const totalProducts = await Product.countDocuments({ status: 'active' });

    // Total variants
    const totalVariants = await Product.aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: null, count: { $sum: { $size: { $ifNull: ['$variants', []] } } } } }
    ]);

    // Stock status
    const stockStatus = await Product.aggregate([
      { $unwind: '$variants' },
      { $match: { 'variants.stock': { $ne: null } } },
      {
        $group: {
          _id: null,
          totalStock: { $sum: '$variants.stock' },
          availableStock: { $sum: { $subtract: ['$variants.stock', { $ifNull: ['$variants.reserved', 0] }] } },
          reservedStock: { $sum: { $ifNull: ['$variants.reserved', 0] } }
        }
      }
    ]);

    // Low stock count
    const lowStock = await Product.countDocuments({ 'variants.stock': { $lte: 10, $gt: 0 } });

    // Out of stock
    const outOfStock = await Product.countDocuments({ 'variants.stock': 0 });

    return {
      totalProducts,
      totalVariants: totalVariants[0]?.count || 0,
      totalStock: stockStatus[0]?.totalStock || 0,
      availableStock: stockStatus[0]?.availableStock || 0,
      reservedStock: stockStatus[0]?.reservedStock || 0,
      lowStock,
      outOfStock
    };
  }

  /**
   * Get payment analytics
   */
  static async getPaymentAnalytics(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const paymentFilter = {
      createdAt: { $gte: start, $lt: end }
    };

    // COD vs Prepaid totals
    const paymentBreakdown = await Order.aggregate([
      { $match: paymentFilter },
      {
        $group: {
          _id: { paymentMethod: '$paymentMethod', status: '$paymentStatus' },
          total: { $sum: '$total' },
          count: { $sum: 1 }
        }
      }
    ]);

    // Payment success rate
    const paymentStats = await Order.aggregate([
      { $match: paymentFilter },
      {
        $group: {
          _id: '$paymentStatus',
          count: { $sum: 1 }
        }
      }
    ]);

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      paymentBreakdown,
      paymentStats
    };
  }

  /**
   * Get promotion analytics
   */
  static async getPromotionAnalytics(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const orderFilter = {
      createdAt: { $gte: start, $lt: end },
      coupon: { $ne: '' }
    };

    // Coupon usage
    const couponUsage = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: '$coupon', count: { $sum: 1 }, total: { $sum: '$subtotal' } } },
      { $sort: { count: -1 } }
    ]);

    // Total coupon discounts
    const couponDiscounts = await Order.aggregate([
      { $match: orderFilter },
      { $group: { _id: null, total: { $sum: '$discount' } } }
    ]);

    // Active coupons
    const activeCoupons = await mongoose.model('Coupon').countDocuments({
      active: true,
      $or: [{ endDate: null }, { endDate: { $gte: new Date() } }]
    });

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      couponUsage,
      totalCouponDiscounts: Number((couponDiscounts[0]?.total || 0).toFixed(2)),
      activeCoupons
    };
  }

  /**
   * Get support analytics
   */
  static async getSupportAnalytics(filters = {}) {
    const { start, end } = this.getDateRange(
      filters.dateRange || 'currentMonth',
      filters.startDate,
      filters.endDate
    );

    const ticketFilter = {
      createdAt: { $gte: start, $lt: end }
    };

    // Status breakdown
    const statusBreakdown = await mongoose.model('SupportTicket').aggregate([
      { $match: ticketFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    // Category breakdown
    const byCategory = await mongoose.model('SupportTicket').aggregate([
      { $match: ticketFilter },
      { $group: { _id: '$category', count: { $sum: 1 } } }
    ]);

    // Priority breakdown
    const byPriority = await mongoose.model('SupportTicket').aggregate([
      { $match: ticketFilter },
      { $group: { _id: '$priority', count: { $sum: 1 } } }
    ]);

    return {
      start,
      end,
      timezone: 'Asia/Kolkata',
      statusBreakdown,
      byCategory,
      byPriority
    };
  }

  /**
   * Get review analytics
   */
  static async getReviewAnalytics() {
    // Total reviews
    const totalReviews = await mongoose.model('Review').countDocuments();

    // Published reviews
    const publishedReviews = await mongoose.model('Review').countDocuments({ status: 'published' });

    // Average rating
    const avgRating = await mongoose.model('Review').aggregate([
      { $match: { status: 'published' } },
      { $group: { _id: null, avg: { $avg: '$rating' } } }
    ]);

    // Rating distribution
    const distribution = await mongoose.model('Review').aggregate([
      { $match: { status: 'published' } },
      { $group: { _id: '$rating', count: { $sum: 1 } } }
    ]);

    return {
      totalReviews,
      publishedReviews,
      averageRating: Number((avgRating[0]?.avg || 0).toFixed(2)),
      distribution
    };
  }

  /**
   * Export report to CSV format
   */
  static async exportReport(format = 'csv', data, filename = 'report') {
    if (format === 'csv') {
      const headers = Object.keys(data[0] || {}).join(',');
      const rows = data.map(row => Object.values(row).map(v => `"${v}"`).join(','));
      return [headers, ...rows].join('\n');
    }
    return JSON.stringify(data, null, 2);
  }
}

module.exports = AnalyticsService;