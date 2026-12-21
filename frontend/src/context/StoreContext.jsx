import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { api } from '../utils/index';

const StoreContext = createContext(null);

export function StoreProvider({ children }) {
  const [products, setProducts] = useState([]);
  const [settings, setSettings] = useState({});
  const [reviews, setReviews] = useState([]);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Cart state - backed by MongoDB
  const [cart, setCart] = useState({
    guestKey: null,
    items: [],
    subtotalPaise: 0,
    discountPaise: 0,
    shippingPaise: 0,
    totalPaise: 0,
    coupon: null,
    issues: {}
  });
  const [cartLoading, setCartLoading] = useState(false);
  const cartReqRef = useRef(0);

  const refresh = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/products').then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('/api/storefront').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch('/api/auth/me').then((r) => (r.ok ? r.json() : { user: null })).catch(() => ({ user: null })),
    ]).then(([prods, sf, me]) => {
      setProducts(Array.isArray(prods) ? prods : []);
      setSettings(sf?.settings || {});
      setReviews(sf?.reviews || []);
      setUser(me?.user || null);
    }).finally(() => setLoading(false));
  }, []);

  // Load cart from backend
  const loadCart = useCallback(async () => {
    setCartLoading(true);
    const reqId = ++cartReqRef.current;
    try {
      // For guest carts, we need to pass the guest key
      let guestKey = null;
      try {
        guestKey = localStorage.getItem('swah_guest_cart_key');
      } catch { /* ignore */ }

      const r = await api(`/api/cart${guestKey ? `?guestKey=${guestKey}` : ''}`);
      if (cartReqRef.current === reqId) {
        if (r.guestKey && !user) {
          localStorage.setItem('swah_guest_cart_key', r.guestKey);
        }
        setCart({
          guestKey: r.guestKey,
          items: r.items || [],
          subtotalPaise: r.subtotalPaise || 0,
          discountPaise: r.discountPaise || 0,
          shippingPaise: r.shippingPaise || 0,
          totalPaise: r.totalPaise || 0,
          coupon: r.coupon,
          issues: r.issues || {}
        });
      }
    } catch (e) {
      console.error('Cart load error:', e);
    } finally {
      if (cartReqRef.current === reqId) {
        setCartLoading(false);
      }
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  // Helper to attach guest cart key header/query for unauthenticated requests
  const getGuestKey = () => {
    try {
      return localStorage.getItem('swah_guest_cart_key') || null;
    } catch {
      return null;
    }
  };

  const cartHeaders = useCallback(() => {
    if (user) return {};
    const gk = getGuestKey();
    return gk ? { 'x-cart-guest-key': gk } : {};
  }, [user]);

  // Merge guest cart into authenticated cart after login
  const prevUserRef = useRef(null);
  useEffect(() => {
    const mergeIfNeeded = async () => {
      if (user && !prevUserRef.current) {
        const guestKey = getGuestKey();
        if (guestKey) {
          try {
            await api('/api/cart/merge', {
              method: 'POST',
              body: JSON.stringify({ guestKey })
            });
            localStorage.removeItem('swah_guest_cart_key');
          } catch (e) {
            console.error('Cart merge error:', e);
          }
          await loadCart();
        }
      }
      prevUserRef.current = user;
    };
    mergeIfNeeded();
  }, [user, loadCart]);

  // ── Cart helpers (all use backend API) ──────────────────────────

  const addToCart = useCallback(async (id, size = '', color = '', qty = 1, sku = '') => {
    if (!user) {
      let guestKey = getGuestKey();
      if (!guestKey) {
        const r = await api('/api/cart').catch(() => ({}));
        guestKey = r.guestKey;
        if (guestKey) localStorage.setItem('swah_guest_cart_key', guestKey);
      }
      await api('/api/cart/items', {
        method: 'POST',
        headers: guestKey ? { 'x-cart-guest-key': guestKey } : {},
        body: JSON.stringify({ productId: id, size, color, quantity: qty, sku })
      });
      loadCart();
    } else {
      await api('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ productId: id, size, color, quantity: qty, sku })
      });
      loadCart();
    }
  }, [user, loadCart]);

  const changeQty = useCallback(async (itemId, qty) => {
    await api(`/api/cart/items/${itemId}`, {
      method: 'PATCH',
      headers: cartHeaders(),
      body: JSON.stringify({ quantity: qty })
    });
    loadCart();
  }, [loadCart, cartHeaders]);

  const removeFromCart = useCallback(async (itemId) => {
    await api(`/api/cart/items/${itemId}`, {
      method: 'DELETE',
      headers: cartHeaders()
    });
    loadCart();
  }, [loadCart, cartHeaders]);

  const clearCart = useCallback(async () => {
    await api('/api/cart', {
      method: 'DELETE',
      headers: cartHeaders()
    });
    setCart({
      guestKey: cart.guestKey,
      items: [],
      subtotalPaise: 0,
      discountPaise: 0,
      shippingPaise: 0,
      totalPaise: 0,
      coupon: null,
      issues: {}
    });
  }, [cart.guestKey, cartHeaders]);

  const applyCoupon = useCallback(async (code) => {
    if (!code) {
      await api('/api/cart/coupon', { method: 'DELETE', headers: cartHeaders() });
      loadCart();
      return;
    }
    await api('/api/cart/coupon', {
      method: 'POST',
      headers: cartHeaders(),
      body: JSON.stringify({ code })
    });
    loadCart();
  }, [loadCart, cartHeaders]);

  const value = {
    products, settings, reviews, user, loading, refresh,
    cart,
    cartCount: cart.items.reduce((n, x) => n + x.quantity, 0),
    cartSubtotal: cart.subtotalPaise / 100,
    cartTotal: cart.totalPaise / 100,
    cartLoading,
    addToCart, changeQty, removeFromCart, clearCart, applyCoupon,
    logout: async () => {
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
        localStorage.removeItem('swah_guest_cart_key');
        setCart({
          guestKey: null,
          items: [],
          subtotalPaise: 0,
          discountPaise: 0,
          shippingPaise: 0,
          totalPaise: 0,
          coupon: null,
          issues: {}
        });
        setUser(null);
      } catch {
        /* ignore */
      }
    },
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within a StoreProvider');
  return ctx;
}