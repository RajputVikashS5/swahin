const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const mongoose = require('mongoose');

/**
 * Centralized Cart Pricing Service
 * Calculates server-side pricing for carts, never trusting frontend prices.
 * Integrates with PromotionService for discount calculations.
 */

/**
 * Retrieve a customer's active cart by userId or guestKey
 */
async function getCart(req) {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    throw Object.assign(new Error('Cart service unavailable: database disconnected.'), { statusCode: 503 });
  }

  // Authenticated user: find their active cart
  if (req.user) {
    let cart = await Cart.findOne({ userId: req.user.id, status: 'active' });
    if (!cart) {
      cart = await Cart.create({
        userId: req.user.id,
        items: [],
        status: 'active',
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 days
      });
    }
    return recalculateCart(cart);
  }

  // Guest: find or create guest cart
  let guestKey = req.headers['x-cart-guest-key'] || req.query.guestKey;
  if (!guestKey) {
    guestKey = generateGuestKey();
  }

  let cart = await Cart.findOne({ guestKey, status: 'active' });
  if (!cart) {
    cart = await Cart.create({
      guestKey,
      items: [],
      status: 'active',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days for guests
    });
  }
  return recalculateCart(cart);
}

/**
 * Generate a secure opaque guest cart identifier
 */
function generateGuestKey() {
  const crypto = require('crypto');
  return crypto.randomBytes(24).toString('hex');
}

/**
 * Recalculate cart totals and detect issues
 */
async function recalculateCart(cart) {
  const issues = { unavailable: [], priceChanges: [], insufficientStock: [] };

  if (!cart.items || cart.items.length === 0) {
    cart.subtotal = 0;
    cart.discount = 0;
    cart.shipping = 0;
    cart.total = 0;
    cart.lastUpdated = new Date();
    return { cart: await cart.save(), issues, warnings: [] };
  }

  // Load products for all cart items
  const productIds = cart.items.map(i => i.productId);
  const products = await Product.find({ id: { $in: productIds } }).lean();
  const productMap = new Map(products.map(p => [p.id, p]));

  let subtotal = 0;
  const warnings = [];

  for (const item of cart.items) {
    const product = productMap.get(item.productId);

    if (!product || product.status !== 'active') {
      issues.unavailable.push({
        itemId: item._id,
        productId: item.productId,
        reason: product ? 'Product is no longer available' : 'Product not found'
      });
      continue;
    }

    // Use product.price as the single source of truth (matches orderService.js & Razorpay)
    let unitPrice = Math.round(Number(product.price || 0) * 100);
    if (!unitPrice && product.pricePaise) unitPrice = product.pricePaise;

    if (item.sku && product.variants) {
      const variant = product.variants.find(v => v.sku === item.sku);
      if (variant) {
        const available = variant.stock - variant.reserved;
        if (available < item.quantity) {
          issues.insufficientStock.push({
            itemId: item._id,
            productId: product.id,
            sku: item.sku,
            available,
            requested: item.quantity
          });
        }
      } else {
        const totalStock = product.stockQuantity || 0;
        if (totalStock < item.quantity) {
          issues.insufficientStock.push({
            itemId: item._id,
            productId: product.id,
            available: totalStock,
            requested: item.quantity
          });
        }
      }
    } else {
      const totalStock = product.stockQuantity || 0;
      if (totalStock < item.quantity) {
        issues.insufficientStock.push({
          itemId: item._id,
          productId: product.id,
          available: totalStock,
          requested: item.quantity
        });
      }
    }

    if (item.lastObservedPricePaise && item.lastObservedPricePaise !== unitPrice) {
      issues.priceChanges.push({
        itemId: item._id,
        productId: product.id,
        oldPricePaise: item.lastObservedPricePaise,
        newPricePaise: unitPrice,
        changePercent: Math.round(((unitPrice - item.lastObservedPricePaise) / item.lastObservedPricePaise * 100) || 0)
      });
    }

    subtotal += unitPrice * item.quantity;
  }

  // Calculate coupon discount
  let discount = 0;
  let couponInfo = null;
  if (cart.couponCode) {
    try {
      const coupon = await Coupon.findOne({ code: cart.couponCode.toLowerCase(), active: true }).lean();
      if (coupon) {
        const now = new Date();
        if (coupon.startDate && coupon.startDate > now) {
          cart.couponCode = '';
        } else if (coupon.endDate && coupon.endDate < now) {
          cart.couponCode = '';
        } else if (coupon.usageLimit && coupon.usageLimit > 0 && (coupon.usageCount || 0) >= coupon.usageLimit) {
          cart.couponCode = '';
        } else {
          const subtotalRupees = subtotal / 100;
          if (coupon.minOrder && subtotalRupees < coupon.minOrder) {
            cart.couponCode = '';
          } else {
            const maxDiscountPaise = coupon.maxDiscount > 0 ? Number(coupon.maxDiscount) * 100 : Number.MAX_SAFE_INTEGER;
            if (coupon.type === 'free_shipping') {
              discount = 0;
            } else if (coupon.type === 'percent') {
              discount = Math.min(
                Math.round(subtotal * Number(coupon.value) / 100),
                maxDiscountPaise,
                subtotal
              );
            } else if (coupon.type === 'product_specific') {
              const allowed = new Set((coupon.applicableProducts || []).map(String));
              const eligibleSubtotal = cart.items.reduce((sum, i) => {
                const p = productMap.get(i.productId);
                if (!p || !allowed.has(String(i.productId))) return sum;
                const v = i.sku && p.variants ? p.variants.find(vr => vr.sku === i.sku) : null;
                return sum + (v?.pricePaise || p.pricePaise) * i.quantity;
              }, 0);
              discount = Math.min(Math.round(eligibleSubtotal * Number(coupon.value) / 100), maxDiscountPaise, subtotal);
            } else if (coupon.type === 'category_specific') {
              const allowedCats = new Set((coupon.applicableCategories || []).map(c => String(c).toLowerCase()));
              const eligibleSubtotal = cart.items.reduce((sum, i) => {
                const p = productMap.get(i.productId);
                if (!p || !p.category || !allowedCats.has(String(p.category).toLowerCase())) return sum;
                const v = i.sku && p.variants ? p.variants.find(vr => vr.sku === i.sku) : null;
                return sum + (v?.pricePaise || p.pricePaise) * i.quantity;
              }, 0);
              discount = Math.min(Math.round(eligibleSubtotal * Number(coupon.value) / 100), maxDiscountPaise, subtotal);
            } else {
              discount = Math.min(Math.round(Number(coupon.value) * 100), subtotal);
            }
            couponInfo = { code: coupon.code, type: coupon.type, value: coupon.value, discountPaise: discount };
          }
        }
      } else {
        cart.couponCode = '';
      }
    } catch (e) {
      cart.couponCode = '';
    }
  }

  // Calculate shipping charge consistently with orderService.js & shipping.routes.js
  let shipping = 0;
  if (cart.items.length > 0) {
    try {
      const [settings, rules] = await Promise.all([
        mongoose.model('StoreSettings').findOne().lean(),
        mongoose.model('ShippingRule').find({ active: true }).lean()
      ]);
      const freeAbove = settings?.freeShippingAbove !== undefined && settings?.freeShippingAbove !== null
        ? Number(settings.freeShippingAbove)
        : 1999;
      const defaultCharge = Number(settings?.shippingCost ?? 50);
      const subtotalRupees = subtotal / 100;
      const activeCoupon = couponInfo ? await Coupon.findOne({ code: couponInfo.code, active: true }).lean() : null;
      const freeByCoupon = Boolean(activeCoupon && (activeCoupon.type === 'free_shipping' || activeCoupon.freeShippingEligible));
      if (freeByCoupon || subtotalRupees >= freeAbove) {
        shipping = 0;
      } else {
        const defaultRule = rules.find((r) => !r.prefix) || rules[0];
        const chargeRupees = defaultRule ? Number(defaultRule.charge ?? defaultCharge) : defaultCharge;
        shipping = Math.max(0, Math.round(chargeRupees * 100));
      }
    } catch {
      shipping = 0;
    }
  }

  const taxable = Math.max(0, subtotal - discount);
  const gst = Math.round(taxable * 0.075);

  cart.subtotal = subtotal;
  cart.discount = discount;
  cart.shipping = shipping;
  cart.total = Math.max(0, taxable + shipping + gst);
  cart.lastUpdated = new Date();

  await cart.save();

  return { cart, issues, warnings, couponInfo };
}

/**
 * Add a product to the cart
 */
async function addToCart(cart, { productId, variantId, sku, size, color, quantity, unitPricePaise }) {
  const dbReady = mongoose.connection.readyState === 1;
  if (!dbReady) {
    throw Object.assign(new Error('Cart service unavailable: database disconnected.'), { statusCode: 503 });
  }

  const qty = Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1)));

  const product = await Product.findOne({ id: productId, status: 'active' }).lean();
  if (!product) {
    throw Object.assign(new Error(`Product ${productId} is not available`), { statusCode: 400 });
  }

  if (sku && product.variants) {
    const variant = product.variants.find(v => v.sku === sku);
    if (!variant) {
      throw Object.assign(new Error(`Variant ${sku} does not exist`), { statusCode: 400 });
    }
  }

  const normSku = sku || '';
  const normSize = size || '';
  const normColor = color || '';
  const existingItem = cart.items.find(i =>
    i.productId === productId &&
    (i.sku || '') === normSku &&
    (i.size || '') === normSize &&
    (i.color || '') === normColor
  );

  if (existingItem) {
    existingItem.quantity = Math.min(99, existingItem.quantity + qty);
  } else {
    cart.items.push({
      productId,
      variantId: variantId || '',
      sku: normSku,
      size: normSize,
      color: normColor,
      quantity: qty,
      lastObservedPricePaise: unitPricePaise || null
    });
  }

  return recalculateCart(cart);
}

/**
 * Update an item's quantity
 */
async function updateItem(cart, itemId, quantity) {
  const qty = Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1)));
  const item = cart.items.find(i => String(i._id) === String(itemId));
  if (!item) {
    throw Object.assign(new Error('Cart item not found'), { statusCode: 404 });
  }

  item.quantity = qty;
  return recalculateCart(cart);
}

/**
 * Remove an item from the cart
 */
async function removeItem(cart, itemId) {
  const idx = cart.items.findIndex(i => String(i._id) === String(itemId));
  if (idx === -1) {
    throw Object.assign(new Error('Cart item not found'), { statusCode: 404 });
  }

  cart.items.splice(idx, 1);
  return recalculateCart(cart);
}

/**
 * Clear all items from the cart
 */
async function clearCart(cart) {
  cart.items = [];
  cart.couponCode = '';
  cart.subtotal = 0;
  cart.discount = 0;
  cart.total = 0;
  cart.lastUpdated = new Date();
  await cart.save();
  return cart;
}

/**
 * Apply a coupon to the cart
 */
async function applyCoupon(cart, couponCode) {
  const code = String(couponCode || '').trim().toUpperCase();
  if (!code) {
    cart.couponCode = '';
    return recalculateCart(cart);
  }

  const coupon = await Coupon.findOne({ code: code.toLowerCase(), active: true }).lean();
  if (!coupon) {
    throw Object.assign(new Error('Invalid or expired coupon code'), { statusCode: 400 });
  }

  const now = new Date();
  if (coupon.startDate && coupon.startDate > now) {
    throw Object.assign(new Error('Coupon not yet active'), { statusCode: 400 });
  }
  if (coupon.endDate && coupon.endDate < now) {
    throw Object.assign(new Error('Coupon has expired'), { statusCode: 400 });
  }
  if (coupon.usageLimit && coupon.usageLimit > 0 && (coupon.usageCount || 0) >= coupon.usageLimit) {
    throw Object.assign(new Error('Coupon usage limit reached'), { statusCode: 400 });
  }
  const subtotalRupees = (cart.subtotal || 0) / 100;
  if (coupon.minOrder && subtotalRupees < coupon.minOrder) {
    throw Object.assign(new Error(`Minimum order of ₹${coupon.minOrder} required`), { statusCode: 400 });
  }

  cart.couponCode = code;
  return recalculateCart(cart);
}

/**
 * Remove coupon from cart
 */
async function removeCoupon(cart) {
  cart.couponCode = '';
  return recalculateCart(cart);
}

/**
 * Merge a guest cart into an authenticated cart
 */
async function mergeGuestCart(guestCart, authenticatedCart) {
  if (!guestCart || !guestCart.items || guestCart.items.length === 0) {
    return { cart: authenticatedCart, merged: false };
  }

  for (const guestItem of guestCart.items) {
    const matchingItem = authenticatedCart.items.find(i =>
      i.productId === guestItem.productId &&
      (i.sku || '') === (guestItem.sku || '') &&
      (i.size || '') === (guestItem.size || '') &&
      (i.color || '') === (guestItem.color || '')
    );

    if (matchingItem) {
      matchingItem.quantity += guestItem.quantity;
    } else {
      authenticatedCart.items.push(guestItem);
    }
  }

  if (guestCart.couponCode && !authenticatedCart.couponCode) {
    authenticatedCart.couponCode = guestCart.couponCode;
  }

  guestCart.status = 'converted';
  guestCart.lastUpdated = new Date();
  await guestCart.save();

  return { cart: authenticatedCart, merged: true, mergedItemCount: guestCart.items.length };
}

/**
 * Convert cart items to order items format
 */
async function cartToOrderItems(cart) {
  const items = [];
  for (const item of cart.items) {
    const product = await Product.findOne({ id: item.productId }).lean();
    if (!product || product.status !== 'active') continue;

    let unitPricePaise = product.pricePaise;
    if (item.sku && product.variants) {
      const variant = product.variants.find(v => v.sku === item.sku);
      if (variant) {
        unitPricePaise = variant.pricePaise || product.pricePaise;
      }
    }

    items.push({
      key: `${item.productId}|${item.size || ''}|${item.color || ''}`,
      id: item.productId,
      name: product.name,
      price: unitPricePaise / 100,
      qty: item.quantity,
      size: item.size || '',
      color: item.color || '',
      sku: item.sku || ''
    });
  }
  return items;
}

module.exports = {
  getCart,
  generateGuestKey,
  recalculateCart,
  addToCart,
  updateItem,
  removeItem,
  clearCart,
  applyCoupon,
  removeCoupon,
  mergeGuestCart,
  cartToOrderItems
};