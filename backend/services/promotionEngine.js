const mongoose = require('mongoose');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const Sale = require('../models/Sale');

/**
 * Centralized Promotion Engine
 * All cart, checkout, and order pricing operations use this service
 * for consistent discount calculations.
 * Never trusts frontend prices, totals, or discounts.
 */

class PromotionEngine {
  /**
   * Validate a coupon code against cart items and customer context
   */
  static async validateCoupon(cart, couponCode) {
    const coupon = await Coupon.findOne({ code: couponCode.toLowerCase(), active: true }).lean();

    if (!coupon) {
      return { valid: false, error: 'Invalid or expired coupon code', code: null };
    }

    // Check dates
    const now = new Date();
    if (coupon.startDate && coupon.startDate > now) {
      return { valid: false, error: 'Coupon not yet active', code: coupon.code };
    }
    if (coupon.endDate && coupon.endDate < now) {
      return { valid: false, error: 'Coupon has expired', code: coupon.code };
    }

    const items = cart.items || [];

    // Check minimum order requirement
    const subtotalRupees = cart.subtotal / 100 || 0;
    if (coupon.minOrder && subtotalRupees < coupon.minOrder) {
      return { valid: false, error: `Minimum order of ₹${coupon.minOrder} required`, code: coupon.code };
    }

    // Check product restrictions
    if (coupon.applicableProducts && coupon.applicableProducts.length > 0) {
      const nonApplicable = items.filter(i => !coupon.applicableProducts.includes(i.productId));
      if (nonApplicable.length > 0 && items.length === nonApplicable.length) {
        return { valid: false, error: 'Coupon not applicable to cart products', code: coupon.code };
      }
    }

    // Check category restrictions via product lookup
    if (coupon.applicableCategories && coupon.applicableCategories.length > 0) {
      const categories = new Set();
      for (const item of items) {
        const p = await Product.findOne({ id: item.productId }).lean();
        if (p && p.category) categories.add(p.category);
      }
      const validCategories = coupon.applicableCategories.map(c => c.toLowerCase());
      const matching = [...categories].some(c => validCategories.includes(c.toLowerCase()));
      if (!matching) {
        return { valid: false, error: 'Coupon not applicable to cart categories', code: coupon.code };
      }
    }

    // Check excluded products
    if (coupon.excludedProducts && coupon.excludedProducts.length > 0) {
      const excluded = items.some(i => coupon.excludedProducts.includes(i.productId));
      if (excluded) {
        return { valid: false, error: 'Coupon cannot be applied to selected products', code: coupon.code };
      }
    }

    // Check excluded categories
    if (coupon.excludedCategories && coupon.excludedCategories.length > 0) {
      const excludedCategories = coupon.excludedCategories.map(c => c.toLowerCase());
      for (const item of items) {
        const p = await Product.findOne({ id: item.productId }).lean();
        if (p && excludedCategories.includes(p.category.toLowerCase())) {
          return { valid: false, error: 'Coupon cannot be applied to selected products', code: coupon.code };
        }
      }
    }

    // Check customer-specific restrictions
    if (coupon.eligibleCustomers && coupon.eligibleCustomers.length > 0) {
      const cartCtx = cart; // cart has userId in context
      // Customer eligibility check handled in validation service
    }

    // Check first-order-only restriction
    if (coupon.firstOrderOnly) {
      // Check customer order history (would require Order model import)
      // For now, this is enforced at checkout via order count query
    }

    return { valid: true, coupon };
  }

  /**
   * Calculate discount amount from validated coupon
   */
  static async calculateDiscount(coupon, subtotalRupees) {
    if (!coupon) return { discount: 0, details: {} };

    let discount = 0;
    let discountDetails = {};

    if (coupon.type === 'percent') {
      const maxDiscountPaise = coupon.maxDiscount > 0 ? Number(coupon.maxDiscount) * 100 : Number.MAX_SAFE_INTEGER;
      discount = Math.min(
        Math.round(subtotalRupees * Number(coupon.value)),
        maxDiscountPaise,
        Math.round(subtotalRupees * 100)
      ); // paise
      discountDetails = {
        type: coupon.type,
        code: coupon.code,
        value: coupon.value,
        maxDiscount: coupon.maxDiscount || 0,
        discountAmount: discount
      };
    } else if (coupon.type === 'fixed') {
      discount = Math.min(coupon.value * 100, subtotalRupees * 100);
      discountDetails = {
        type: coupon.type,
        code: coupon.code,
        value: coupon.value,
        discountAmount: discount
      };
    } else if (coupon.type === 'free_shipping') {
      discount = 0; // Shipping handled separately
      discountDetails = {
        type: coupon.type,
        code: coupon.code,
        value: coupon.value,
        discountAmount: 0,
        freeShippingEligible: coupon.freeShippingEligible || false
      };
    } else if (coupon.type === 'product_specific' || coupon.type === 'category_specific') {
      const maxDiscountPaise = coupon.maxDiscount > 0 ? Number(coupon.maxDiscount) * 100 : Number.MAX_SAFE_INTEGER;
      discount = Math.min(
        Math.round(subtotalRupees * Number(coupon.value)),
        maxDiscountPaise,
        Math.round(subtotalRupees * 100)
      );
      discountDetails = {
        type: coupon.type,
        code: coupon.code,
        value: coupon.value,
        discountAmount: discount,
        freeShippingEligible: coupon.freeShippingEligible || false
      };
    }

    return { discount, details: discountDetails };
  }

  /**
   * Calculate effective price considering sale promotions
   */
  static async calculateEffectivePrice(product) {
    if (!product) return null;

    let effectivePrice = product.pricePaise;

    // Check active sales
    const now = new Date();
    const sales = await Sale.find({
      active: true,
      startDate: { $lte: now },
      endDate: { $gte: now }
    }).lean();

    // Filter by product applicability
    const applicableSales = sales.filter(sale => {
      if (sale.applicableProducts && sale.applicableProducts.length > 0) {
        if (!sale.applicableProducts.includes(product.id)) return false;
      }
      if (sale.applicableCategories && sale.applicableCategories.length > 0) {
        if (!sale.applicableCategories.includes(product.category)) return false;
      }
      if (sale.applicableVariants && sale.applicableVariants.length > 0) {
        // Variant-level applicability handled separately
      }
      return true;
    });

    // Apply highest priority sale
    applicableSales.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    for (const sale of applicableSales) {
      if (sale.discountType === 'percent') {
        effectivePrice = Math.round(product.pricePaise * (100 - sale.discountValue) / 100);
      } else if (sale.discountType === 'fixed_discount') {
        effectivePrice = Math.max(0, product.pricePaise - sale.discountValue * 100);
      } else if (sale.discountType === 'fixed_price') {
        effectivePrice = sale.discountValue * 100;
      }
      break; // Apply only highest priority sale
    }

    return Math.max(0, effectivePrice);
  }

  /**
   * Reserve coupon usage during checkout
   */
  static async reserveCouponUsage(couponCode, customerId, checkoutSessionId, amount) {
    const coupon = await Coupon.findOne({ code: couponCode.toLowerCase(), active: true });
    if (!coupon) throw new Error('Coupon not found or expired');

    const existingReservation = await CouponUsage.findOne({
      couponCode: coupon.code,
      checkoutSessionId,
      redemptionStatus: 'reserved'
    });

    if (existingReservation) return existingReservation;

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 min reservation

    const usage = new CouponUsage({
      couponId: coupon._id?.toString() || couponCode,
      couponCode: coupon.code,
      customerId,
      checkoutSessionId,
      reservedAmount: amount,
      reservedAt: new Date(),
      reservationExpiresAt: expiresAt,
      redemptionStatus: 'reserved'
    });

    await usage.save();
    return usage;
  }

  /**
   * Redeem coupon usage after confirmed order creation
   */
  static async redeemCouponUsage(orderId, customerId, checkoutSessionId) {
    const usage = await CouponUsage.findOne({
      checkoutSessionId,
      customerId,
      redemptionStatus: 'reserved'
    });

    if (!usage) throw new Error('No active reservation found');

    usage.redemptionStatus = 'redeemed';
    usage.redeemedAt = new Date();
    usage.orderId = orderId;
    usage.finalAmount = usage.reservedAmount;
    await usage.save();

    // Update coupon usage count
    await Coupon.findOneAndUpdate(
      { code: usage.couponCode.toLowerCase() },
      { $inc: { usageCount: 1 } }
    );

    return usage;
  }

  /**
   * Release coupon reservation after checkout expiration or failure
   */
  static async releaseCouponReservation(couponCode, customerId, checkoutSessionId) {
    const usage = await CouponUsage.findOne({
      couponCode: couponCode.toLowerCase(),
      customerId,
      checkoutSessionId,
      redemptionStatus: 'reserved'
    });

    if (!usage) return null;

    usage.redemptionStatus = 'released';
    usage.finalAmount = 0;
    await usage.save();
    return usage;
  }

  /**
   * Release expired coupon reservations
   */
  static async releaseExpiredReservations() {
    const now = new Date();
    const expired = await CouponUsage.find({
      redemptionStatus: 'reserved',
      reservationExpiresAt: { $lt: now }
    });

    const released = [];
    for (const u of expired) {
      u.redemptionStatus = 'expired';
      await u.save();
      released.push(u);
    }

    return released;
  }

  /**
   * Check customer first-order eligibility
   */
  static async isFirstOrderEligible(customerId) {
    const Order = require('../models/Order');
    const count = await Order.countDocuments({
      userId: customerId,
      status: { $in: ['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered'] }
    });
    return count === 0;
  }

  /**
   * Get applicable coupons for a customer
   */
  static async getApplicableCoupons(customerId, cartItems, subtotal) {
    const now = new Date();
    const coupons = await Coupon.find({
      active: true,
      startDate: { $lte: now },
      $or: [{ endDate: null }, { endDate: { $gte: now } }]
    }).lean();

    const applicable = [];
    for (const coupon of coupons) {
      // Check per-customer limit
      if (coupon.perCustomerLimit && coupon.perCustomerLimit > 0) {
        const used = await CouponUsage.countDocuments({
          couponCode: coupon.code,
          customerId,
          redemptionStatus: 'redeemed'
        });
        if (used >= coupon.perCustomerLimit) continue;
      }

      // Check total usage limit
      if (coupon.usageLimit && coupon.usageLimit > 0) {
        if (coupon.usageCount >= coupon.usageLimit) continue;
      }

      // Check minimum order
      if (coupon.minOrder && subtotal < coupon.minOrder * 100) continue;

      applicable.push(coupon);
    }

    return applicable;
  }
}

module.exports = PromotionEngine;