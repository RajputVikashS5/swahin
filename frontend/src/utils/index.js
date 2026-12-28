// SWAH.IN — shared utility functions

export function money(n) {
  const num = Number(n) || 0;
  const hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

// Normalize relative asset paths (e.g. "assets/products/foo.jpg") to root-relative
// ("/assets/products/foo.jpg") so images work on nested routes like /products/:id.
export function resolveAssetUrl(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  if (/^(https?:|data:|blob:|\/\/|\/)/i.test(s)) return s;
  return `/${s.replace(/^\.?\//, '')}`;
}

// cart stored in localStorage (legacy fallback helpers)
export const CART_KEY = 'swah_cart';

export function cart() {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function setCart(items) {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
}

// Toast helper
let _toastTimer = null;
export function toast(msg) {
  let t = document.getElementById('swah-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'swah-toast';
    Object.assign(t.style, {
      position: 'fixed',
      bottom: '22px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '9999',
      background: '#b6ff00',
      color: '#050505',
      padding: '12px 20px',
      borderRadius: '30px',
      fontWeight: '700',
      fontSize: '13px',
      boxShadow: '0 8px 30px #0008',
    });
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    t.hidden = true;
  }, 2100);
}

// API fetch helper
export async function api(url, opts = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(opts.headers || {}),
  };
  const r = await fetch(url, { ...opts, headers });
  let d = {};
  try {
    d = await r.json();
  } catch {}
  if (!r.ok) throw new Error(d.error || 'Something went wrong');
  return d;
}
