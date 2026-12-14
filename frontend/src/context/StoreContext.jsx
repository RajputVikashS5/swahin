import { createContext, useContext, useEffect, useState, useCallback } from 'react';

const StoreContext = createContext(null);
const CART_KEY = 'swah_cart';
const WISH_KEY = 'swah_wishlist';

function load(key, fallback = []) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }) {
  const [products, setProducts] = useState([]);
  const [settings, setSettings] = useState({});
  const [reviews, setReviews] = useState([]);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cart, setCartState] = useState(() => load(CART_KEY));
  const [wishlist, setWishlist] = useState(() => load(WISH_KEY));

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

  useEffect(() => {
    refresh();
  }, [refresh]);

  // ── Cart helpers ────────────────────────────────────────────────
  const persistCart = (next) => {
    localStorage.setItem(CART_KEY, JSON.stringify(next));
    setCartState(next);
  };

  const addToCart = (id, size = '', color = '', qty = 1) => {
    const next = [...cart];
    const key = `${id}|${size}|${color}`;
    const item = next.find((x) => x.key === key);
    if (item) item.qty += qty;
    else next.push({ key, id, size, color, qty });
    persistCart(next);
  };

  const changeQty = (key, delta) => {
    const next = [...cart];
    const item = next.find((x) => x.key === key);
    if (item) item.qty = Math.max(1, item.qty + delta);
    persistCart(next);
  };

  const removeFromCart = (key) => {
    persistCart(cart.filter((x) => x.key !== key));
  };

  const clearCart = () => persistCart([]);

  const toggleWish = (id) => {
    const key = String(id);
    const next = wishlist.includes(key) ? wishlist.filter((x) => x !== key) : [...wishlist, key];
    localStorage.setItem(WISH_KEY, JSON.stringify(next));
    setWishlist(next);
  };

  const value = {
    products, settings, reviews, user, loading, refresh,
    cart, addToCart, changeQty, removeFromCart, clearCart,
    cartCount: cart.reduce((n, x) => n + x.qty, 0),
    wishlist, toggleWish,
    logout: async () => {
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
        localStorage.removeItem(CART_KEY);
        setCartState([]);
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
