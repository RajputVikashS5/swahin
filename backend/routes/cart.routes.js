const express = require('express');
const crypto = require('crypto');
const { requireUser } = require('../middleware/auth');
const cartService = require('../services/cartService');
const Cart = require('../models/Cart');
const mongoose = require('mongoose');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/cart
 * Get the current user's/guest's cart
 */
router.get('/', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart, issues, warnings, couponInfo } = result;

    res.json({
      guestKey: req.user ? undefined : cart.guestKey,
      items: cart.items.map(i => ({
        itemId: i._id,
        productId: i.productId,
        sku: i.sku,
        size: i.size,
        color: i.color,
        quantity: i.quantity,
        lastObservedPricePaise: i.lastObservedPricePaise
      })),
      subtotalPaise: cart.subtotal,
      discountPaise: cart.discount,
      shippingPaise: cart.shipping,
      totalPaise: cart.total,
      coupon: cart.couponCode || null,
      couponInfo,
      issues,
      status: cart.status,
      lastUpdated: cart.lastUpdated,
      expiresAt: cart.expiresAt
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not load cart' });
  }
});

/**
 * POST /api/cart/items
 * Add a product to the cart
 */
router.post('/items', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart } = result;

    const { productId, variantId, sku, size, color, quantity, unitPricePaise } = req.body || {};
    if (!productId) {
      return res.status(400).json({ error: 'productId is required.' });
    }

    const updated = await cartService.addToCart(cart, { productId, variantId, sku, size, color, quantity, unitPricePaise });
    const { cart: updatedCart, issues } = updated;

    res.json({
      ok: true,
      items: updatedCart.items,
      subtotalPaise: updatedCart.subtotal,
      discountPaise: updatedCart.discount,
      totalPaise: updatedCart.total,
      issues
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not add item to cart' });
  }
});

/**
 * PATCH /api/cart/items/:itemId
 * Update a cart item's quantity
 */
router.patch('/items/:itemId', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart } = result;

    const { quantity } = req.body || {};
    if (quantity === undefined || quantity === null) {
      return res.status(400).json({ error: 'quantity is required.' });
    }

    const numQty = Math.floor(Number(quantity));
    const updated = numQty <= 0
      ? await cartService.removeItem(cart, req.params.itemId)
      : await cartService.updateItem(cart, req.params.itemId, numQty);
    const { cart: updatedCart, issues } = updated;

    res.json({
      ok: true,
      items: updatedCart.items,
      subtotalPaise: updatedCart.subtotal,
      discountPaise: updatedCart.discount,
      totalPaise: updatedCart.total,
      issues
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not update cart item' });
  }
});

/**
 * DELETE /api/cart/items/:itemId
 * Remove a cart item
 */
router.delete('/items/:itemId', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart } = result;

    const updated = await cartService.removeItem(cart, req.params.itemId);
    const { cart: updatedCart } = updated;

    res.json({
      ok: true,
      items: updatedCart.items,
      subtotalPaise: updatedCart.subtotal,
      totalPaise: updatedCart.total
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not remove cart item' });
  }
});

/**
 * DELETE /api/cart
 * Clear the entire cart
 */
router.delete('/', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart } = result;

    const updatedCart = await cartService.clearCart(cart);

    res.json({ ok: true, message: 'Cart cleared', items: [] });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not clear cart' });
  }
});

/**
 * POST /api/cart/merge
 * Merge a guest cart into the authenticated user's cart
 * Called after Google OAuth login
 */
router.post('/merge', requireUser, async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const { guestKey } = req.body || {};
    if (!guestKey) {
      return res.status(400).json({ error: 'guestKey is required to merge a guest cart.' });
    }

    // Load the guest cart
    const guestCart = await Cart.findOne({ guestKey, status: 'active' });
    if (!guestCart) {
      return res.json({ ok: true, message: 'No guest cart to merge', merged: false });
    }

    // Get the authenticated user's cart
    const result = await cartService.getCart(req);
    const { cart: authenticatedCart } = result;

    // Merge guest cart into authenticated cart
    const mergeResult = await cartService.mergeGuestCart(guestCart, authenticatedCart);
    const { cart, merged, mergedItemCount } = mergeResult;

    // Recalculate
    const recalc = await cartService.recalculateCart(cart);
    const { cart: updatedCart, issues } = recalc;

    res.json({
      ok: true,
      merged,
      mergedItemCount,
      items: updatedCart.items,
      subtotalPaise: updatedCart.subtotal,
      discountPaise: updatedCart.discount,
      totalPaise: updatedCart.total,
      issues
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not merge cart' });
  }
});

/**
 * POST /api/cart/validate
 * Validate the cart before checkout
 */
router.post('/validate', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart, issues } = result;

    if (cart.items.length === 0) {
      return res.json({ valid: false, reason: 'Cart is empty', issues });
    }

    // Check for unavailable products
    if (issues.unavailable.length > 0) {
      return res.json({
        valid: false,
        reason: 'Some products in your cart are no longer available',
        issues
      });
    }

    // Check for insufficient stock
    if (issues.insufficientStock.length > 0) {
      return res.json({
        valid: false,
        reason: 'Insufficient stock for some items',
        issues
      });
    }

    res.json({
      valid: true,
      cart: {
        items: cart.items,
        subtotalPaise: cart.subtotal,
        discountPaise: cart.discount,
        totalPaise: cart.total
      },
      issues
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not validate cart' });
  }
});

/**
 * POST /api/cart/coupon
 * Apply a coupon to the cart
 */
router.post('/coupon', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart } = result;

    const { code } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: 'Coupon code is required.' });
    }

    const updated = await cartService.applyCoupon(cart, code);
    const { cart: updatedCart, issues } = updated;

    res.json({
      ok: true,
      coupon: updatedCart.couponCode,
      discountPaise: updatedCart.discount,
      subtotalPaise: updatedCart.subtotal,
      totalPaise: updatedCart.total,
      issues
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not apply coupon' });
  }
});

/**
 * DELETE /api/cart/coupon
 * Remove coupon from cart
 */
router.delete('/coupon', async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });

    const result = await cartService.getCart(req);
    const { cart } = result;

    const updated = await cartService.removeCoupon(cart);
    const { cart: updatedCart } = updated;

    res.json({
      ok: true,
      coupon: null,
      discountPaise: updatedCart.discount,
      totalPaise: updatedCart.total
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ error: e.message || 'Could not remove coupon' });
  }
});

function generateGuestKey() {
  return crypto.randomBytes(24).toString('hex');
}

module.exports = router;