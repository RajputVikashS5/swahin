const mongoose = require('mongoose');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const Cart = require('../models/Cart');

/**
 * Centralized Promotion Engine
 * All cart, checkout, and order pricing uses this service for consistent pricing.
 * Never trusts frontend prices, totals, or discounts.
 */

class PromotionService {
  constructor() {}

  /**
   * Validate a coupon against the current cart and return discount details
   */
  static async validateCoupon(cart, couponCode) {
    const coupon = await Coupon.findOne({ code: couponCode.toLowerCase(), active: true })
      .lean();

    if (!coupon) {
      return { valid: false, error: 'Invalid or expired coupon' };
    }

    // Check start/end dates
    const now = new Date();
    if (coupon.startDate && coupon.startDate > new Date()) {
      return { valid: false, error: 'Coupon not yet active' };
    }
    if (coupon.endDate && coupon.endDate < new Date()) {
      return { valid: false, error: 'Coupon has expired' };
    }

    // Check minimum order requirement
    const cartResult = await mongoose.model('Cart').findOne({ _id: cart._id });
    const subtotal = cartResult ? cartResult.subtotal / 100 : 0;
    if (coupon.minOrder && subtotal < coupon.minOrder) {
      return { valid: false, error: `Minimum order of ₹${coupon.minOrder} required` };
    }

    // Check usage limits
    if (coupon.usageLimit && coupon.usageLimit > 0 && (coupon.usageCount || 0) >= coupon.usageLimit) {
      return { valid: false, error: 'Coupon usage limit reached' };
    }

    // Check per-customer usage
    if (coupon.perCustomerLimit && coupon.perCustomerLimit > 0 && cart.userId) {
      const customerUses = await CouponUsage.countDocuments({
        couponCode: coupon.code,
        customerId: cart.userId,
        redemptionStatus: 'redeemed'
      });
      if (customerUses >= coupon.perCustomerLimit) {
        return { valid: false, error: 'Per-customer usage limit reached' };
      }
    }

    // Check product restrictions
    if (coupon.applicableProducts && coupon.applicableProducts.length > 0) {
      // Will be validated in detailed validation
    }

    // Check category restrictions
    if (coupon.applicableCategories && coupon.applicableCategories.length > 0) {
      // Will be validated in detailed validation
    }

    return { valid: true, coupon };
  }

  /**
   * Get detailed coupon validation with product restrictions
   */
  static async validateCouponDetailed(cart, couponCode) {
    const result = await this.validateCoupon(cart, couponCode);
    if (!result.valid) return result;

    const coupon = await Coupon.findOne({ code: couponCode.toLowerCase(), active: true })
      .lean();
    if (!coupon) return result;

    const cartResult = await mongoose.model('Cart').findOne({ _id: cart._id }).lean();
    const cartItems = cartResult ? cartResult.items : [];
    const productsList = await Product.find({ id: { $in: cartItems.map(i => i.productId) } }).lean();
    const productsMap = new Map(productsList.map(p => [p.id, p]));

    // Check product restrictions
    if (coupon.applicableProducts && coupon.applicableProducts.length > 0) {
      const applicable = cartItems.every(item =>
        coupon.applicableProducts.includes(item.productId)
      );
      if (!applicable) {
        return { valid: false, error: 'Coupon not applicable to cart products' };
      }
    }

    // Check category restrictions
    if (coupon.applicableCategories && coupon.applicableCategories.length > 0) {
      const allowedCats = coupon.applicableCategories.map(c => String(c).toLowerCase());
      const allCategoriesMatch = cartItems.every(item => {
        const product = productsMap.get(item.productId);
        return product?.category && allowedCats.includes(String(product.category).toLowerCase());
      });
      if (!allCategoriesMatch) {
        return { valid: false, error: 'Coupon not applicable to cart categories' };
      }
    }

    // Check product-specific discounts
    if (coupon.applicableProducts) {
      const discountItems = cartResult.items.filter(item =>
        coupon.applicableProducts.includes(item.productId)
      );
      if (cartResult.items.length > 0 && cartResult.items.length !== discountItems.length) {
        // Some items don't match - still valid but only some get discount
      }
    }

    return { valid: true, coupon };
  }

  /**
   * Calculate the final cart total with all discounts applied
   */
  static async calculateCartTotal(cart) {
    const cartResult = await mongoose.model('Cart').findOne({ _id: cart._id }).lean() || { subtotal: 0 };
    const items = cartResult.items || [];

    // Calculate subtotal from product prices
    let subtotal = 0;
    const itemDetails = [];

    for (const item of items) {
      const product = await Product.findOne({ id: item.productId }).lean() || {};
      const unitPrice = product.pricePaise / 100;
      const itemTotal = unitPrice * item.quantity;
      subtotal += itemTotal;

      itemDetails.push({
        productId: item.productId,
        name: product ? product.name : 'Unknown',
        quantity: item.quantity,
        unitPrice: unitPrice,
        total: itemTotal
      });
    }

    // Calculate discounts (all amounts in rupees)
    let discount = 0;
    let discountDetails = {};
    let couponValidation = null;

    if (cart.couponCode) {
      couponValidation = await this.validateCouponDetailed(
        { _id: cart._id, userId: cartResult.userId, items },
        cart.couponCode
      );

      if (couponValidation.valid && couponValidation.coupon) {
        const coupon = couponValidation.coupon;
        const maxD = coupon.maxDiscount > 0 ? Number(coupon.maxDiscount) : Number.MAX_SAFE_INTEGER;

        if (coupon.type === 'percent' || coupon.type === 'product_specific' || coupon.type === 'category_specific') {
          discount = Math.min(
            Math.round(subtotal * coupon.value / 100),
            maxD,
            subtotal
          );
        } else if (coupon.type === 'fixed') {
          discount = Math.min(coupon.value, subtotal);
        } else if (coupon.type === 'free_shipping') {
          discount = 0;
        }

        discountDetails = {
          type: coupon.type,
          code: coupon.code,
          value: coupon.value,
          maxDiscount: coupon.maxDiscount,
          discountAmount: discount
        };
      }
    }

    // Calculate shipping discount if applicable
    if (cart.couponCode && couponValidation?.coupon?.freeShippingEligible) {
      // Shipping discount handled separately in checkout service
    }

    const total = Math.max(0, subtotal - discount);

    return {
      subtotal: Math.round(subtotal),
      discount: Math.round(discount),
      total: Math.round(total),
      discountDetails,
      itemDetails
    };
  }
}

module.exports = PromotionService;