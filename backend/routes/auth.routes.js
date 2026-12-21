const express = require('express');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const { requireUser, requireAdmin, initializeSession } = require('../middleware/auth');
const { enqueueOutboxEvent } = require('../utils/outboxEvent');
const { buildOrderQuote, commitOrder, persistUserContact } = require('../services/orderService');
const User = require('../models/User');

const getClientIp = (req) => req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: getClientIp });

const router = express.Router();

const DEV_FRONTEND_PORT = String(process.env.FRONTEND_PORT || '5173');

function getAllowedDevOrigin(req) {
  if (process.env.NODE_ENV === 'production') return '';
  const raw = req.query?.returnOrigin || req.headers.origin || req.headers.referer || '';
  if (!raw) return '';
  try {
    const parsed = new URL(String(raw));
    if (process.env.FRONTEND_URL && parsed.origin === new URL(process.env.FRONTEND_URL).origin) {
      return parsed.origin;
    }
    if ((parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') && parsed.port === DEV_FRONTEND_PORT) {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

function buildPostLoginRedirect(req, fallbackPath = '/') {
  const rawTo = String(req.session.returnTo || fallbackPath);
  const safePath = rawTo.startsWith('/') && !rawTo.startsWith('//') ? rawTo : fallbackPath;
  const origin = process.env.NODE_ENV !== 'production' ? (req.session.returnOrigin || '') : '';
  delete req.session.returnTo;
  delete req.session.returnOrigin;
  delete req.session.rememberMe;
  return origin ? `${origin}${safePath}` : safePath;
}

// Google authentication (production — the primary OAuth client in .env)
router.get('/api/auth/google', loginLimit, (req, res, next) => {
  req.session.returnTo = req.query.next || '/';
  req.session.returnOrigin = getAllowedDevOrigin(req);
  req.session.rememberMe = req.query.rememberMe === 'true';
  next();
}, passport.authenticate('google', { scope: ['profile', 'email'] }));

router.get('/api/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/login', session: true }),
  async (req, res) => {
    const authLog = (type, ok, detail = '') => console.log(`[${new Date().toISOString()}] ${ok ? '✓' : '✗'} ${type}: ${detail}`);
    const rememberMe = req.session.rememberMe || false;

    // Initialize session with Remember Me preference
    await initializeSession(req.user.id, rememberMe, req);

    const to = buildPostLoginRedirect(req, '/');
    authLog('GOOGLE_LOGIN', true, `${req.user?.email || '?'} (Remember: ${rememberMe}) -> ${to}`);
    res.redirect(to);
  }
);

// ---- Second Google authentication (development) ----
// A *separate* OAuth client (GOOGLE_CLIENT_ID_DEV / GOOGLE_CLIENT_SECRET_DEV in .env)
// so you can test sign-in on a dev Google account while the production client keeps
// working unchanged. Only registered when the dev credentials are present.
const DEV_GOOGLE_ENABLED = !!(process.env.GOOGLE_CLIENT_ID_DEV && process.env.GOOGLE_CLIENT_SECRET_DEV && process.env.GOOGLE_REDIRECT_URI_DEV) && process.env.NODE_ENV !== 'production';

if (DEV_GOOGLE_ENABLED) {
  router.get('/api/auth/google-dev', (req, res, next) => {
    req.session.returnTo = req.query.next || '/';
    req.session.returnOrigin = getAllowedDevOrigin(req);
    req.session.rememberMe = req.query.rememberMe === 'true';
    next();
  }, passport.authenticate('google-dev', { scope: ['profile', 'email'] }));

  // The callback path is derived from the configured redirect URI, so it always
  // matches the Authorized redirect URI you registered in Google Console. This
  // avoids a hardcoded-path mismatch that would leave the dev callback unrouted.
  let devCallbackPath = '/api/auth/google-dev/callback';
  try { devCallbackPath = new URL(process.env.GOOGLE_REDIRECT_URI_DEV).pathname; } catch { /* keep default */ }

  router.get(devCallbackPath,
    passport.authenticate('google-dev', { failureRedirect: '/login', session: true }),
    async (req, res) => {
      const rememberMe = req.session.rememberMe || false;
      await initializeSession(req.user.id, rememberMe, req);
      const to = buildPostLoginRedirect(req, '/');
      console.log(`[${new Date().toISOString()}] ✓ GOOGLE_DEV_LOGIN: ${req.user?.email || '?'} (Remember: ${rememberMe}) -> ${to}`);
      res.redirect(to);
    }
  );
}

// Returns the signed-in user (from MongoDB) or null. isAdmin tells the admin panel who can get in.
router.get('/api/auth/me', (req, res) => {
  const u = req.user;
  res.json({
    user: u ? { id: u.id, googleId: u.googleId, email: u.email, name: u.name, avatar: u.avatar, phone: u.phone, address: u.address, city: u.city, state: u.state, pin: u.pin, isAdmin: !!u.isAdmin, createdAt: u.createdAt } : null,
    devAdmin: process.env.NODE_ENV !== 'production',
    devGoogle: DEV_GOOGLE_ENABLED,
  });
});

router.post('/api/auth/logout', (req, res) => {
  req.logout(() => {
    req.session.destroy(() => res.json({ ok: true }));
  });
});

// A signed-in user's own order history, straight from MongoDB.
router.get('/api/user/orders', requireUser, async (req, res) => {
  try {
    const Order = require('../models/Order');
    const orders = await Order.find({ userId: req.user.id }).sort({ createdAt: -1 });
    res.json({ orders });
  } catch (e) { res.status(500).json({ error: 'Could not load your orders.' }); }
});

// ---- Profile Management ----
// Update user profile (name, phone, address, city, state, pin)
router.put('/api/user/profile', requireUser, async (req, res) => {
  try {
    const { name, phone, address, city, state, pin } = req.body || {};
    const updates = {};
    if (name) updates.name = String(name).trim();
    if (phone) updates.phone = String(phone).trim();
    if (address) updates.address = String(address).trim();
    if (city) updates.city = String(city).trim();
    if (state) updates.state = String(state).trim();
    if (pin) {
      if (!/^\d{6}$/.test(String(pin))) return res.status(400).json({ error: 'PIN must be a 6-digit number' });
      updates.pin = String(pin).trim();
    }

    if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'No valid fields to update' });

    const user = await User.findByIdAndUpdate(req.user.id, updates, { new: true });
    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json({
      ok: true,
      user: {
        id: user.id,
        googleId: user.googleId,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        phone: user.phone,
        address: user.address,
        city: user.city,
        state: user.state,
        pin: user.pin,
        isAdmin: !!user.isAdmin,
        createdAt: user.createdAt
      }
    });
  } catch (e) {
    console.error('Profile update error:', e);
    res.status(500).json({ error: 'Could not update profile' });
  }
});

// Delete user account (GDPR compliance)
// Anonymizes order history, prevents deletion if pending orders exist
router.delete('/api/user/account', requireUser, async (req, res) => {
  try {
    const Order = require('../models/Order');

    // Check for pending orders
    const pendingOrders = await Order.find({
      userId: req.user.id,
      status: { $in: ['New', 'Confirmed', 'Processing', 'Shipped'] }
    });

    if (pendingOrders.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete account with pending orders. Please wait for all orders to complete or contact support.',
        pendingCount: pendingOrders.length
      });
    }

    // Anonymize user data in orders (keep order for business records but remove PII)
    await Order.updateMany(
      { userId: req.user.id },
      {
        $set: {
          userId: null,
          'customer.name': 'Deleted User',
          'customer.email': 'deleted@swah.in',
          'customer.phone': '',
          'customer.address': '',
          'customer.city': '',
          'customer.state': '',
          'customer.pin': ''
        }
      }
    );

    // Delete user account
    await User.findByIdAndDelete(req.user.id);

    // Logout
    req.logout(() => {
      req.session.destroy(() => res.json({ ok: true, message: 'Account deleted successfully' }));
    });
  } catch (e) {
    console.error('Account deletion error:', e);
    res.status(500).json({ error: 'Could not delete account' });
  }
});

// ---- Session Info ----
// Returns session timeout info for the current user
router.get('/api/user/session', requireUser, async (req, res) => {
  try {
    const User = require('../models/User');
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const now = Date.now();
    const lastActivity = user.lastActivity ? new Date(user.lastActivity).getTime() : now;
    const sessionStarted = user.sessionStarted ? new Date(user.sessionStarted).getTime() : now;

    const timeSinceActivity = now - lastActivity;
    const sessionDuration = now - sessionStarted;

    const timeoutConfig = {
      CUSTOMER_INACTIVITY: parseInt(process.env.SESSION_CUSTOMER_INACTIVITY || '3600000'),
      ADMIN_INACTIVITY: parseInt(process.env.SESSION_ADMIN_INACTIVITY || '900000'),
      ADMIN_MAX_SESSION: parseInt(process.env.SESSION_ADMIN_MAX_DURATION || '28800000'),
      REMEMBER_ME_DURATION: parseInt(process.env.SESSION_REMEMBER_ME_DURATION || '2592000000'),
      rememberMe: user.rememberMe
    };

    const timeoutDuration = user.isAdmin ? timeoutConfig.ADMIN_INACTIVITY : timeoutConfig.CUSTOMER_INACTIVITY;
    const timeSinceSessionStart = now - sessionStarted;
    const maxSessionDuration = user.isAdmin ? timeoutConfig.ADMIN_MAX_SESSION : 28800000;

    let rememberMeExpired = false;
    if (user.rememberMe) {
      const rememberMeStart = user.sessionStarted ? new Date(user.sessionStarted).getTime() : now;
      const sessionSinceStart = now - rememberMeStart;
      rememberMeExpired = sessionSinceStart > timeoutConfig.REMEMBER_ME_DURATION;
    }

    res.json({
      ok: true,
      session: {
        userId: user.id,
        email: user.email,
        isAdmin: user.isAdmin,
        rememberMe: user.rememberMe,
        lastActivity: user.lastActivity,
        sessionStarted: user.sessionStarted,
        timeSinceActivity: Math.floor(timeSinceActivity / 1000),
        sessionDuration: Math.floor(sessionDuration / 1000),
        timeoutInCustomer: Math.floor((timeoutConfig.CUSTOMER_INACTIVITY - timeSinceActivity) / 1000),
        timeoutInAdmin: Math.floor((timeoutConfig.ADMIN_INACTIVITY - timeSinceActivity) / 1000),
        maxSessionDurationHours: Math.floor(maxSessionDuration / 3600000),
        willTimeout: timeSinceActivity > timeoutDuration * 0.8,
        rememberMeExpired,
        inactiveFor: Math.floor(timeSinceActivity / 60000)
      }
    });
  } catch (error) {
    console.error('Error getting session info:', error.message);
    res.status(500).json({ error: 'Could not get session info' });
  }
});

// ---- Orders (require a signed-in Google user; stored in MongoDB) ----
router.post('/api/orders', requireUser, async (req, res) => {
  try {
    const { items, customer, paymentMethod = 'COD', coupon } = req.body || {};
    if (paymentMethod !== 'COD') return res.status(400).json({ error: 'Use the secure online payment flow for prepaid orders.' });
    const quote = await buildOrderQuote(items, customer, coupon);
    const order = await commitOrder(quote, { paymentMethod: 'COD', paymentStatus: 'Pending', status: 'New', userId: req.user?.id || null });
    await persistUserContact(req.user?.id || null, quote.customer);

    // Queue order confirmation + admin alert (outbox pattern — Email + WhatsApp)
    await enqueueOutboxEvent('order.placed', `order.placed:${order.id}:COD`, {
      orderId: order.id,
      userId: req.user?.id || null,
      customer: quote.customer,
      total: order.total,
      paymentMethod: 'COD'
    });
    await enqueueOutboxEvent('admin.new_order', `admin.new_order:${order.id}:COD`, {
      orderId: order.id,
      userId: req.user?.id || null,
      customer: quote.customer,
      total: order.total,
      paymentMethod: 'COD'
    });

    res.json({ ok: true, orderId: order.id, subtotal: quote.subtotal, shipping: quote.shipping, discount: quote.discount, total: quote.total, paymentStatus: 'Pending' });
  } catch (e) { res.status(e.statusCode || 500).json({ error: e.message || 'Could not place order' }); }
});

// ---- TEMPORARY dev-mode admin login (bypasses Google OAuth) ----
// Only mounted in non-production. It signs you in as a fixed "Dev Admin" account
// so you can open /admin.html without wiring up a Google OAuth allowlist.
// SAFETY: this route is completely absent when NODE_ENV=production, and it always
// forces isAdmin so it can never be used to demote a real admin.
if (process.env.NODE_ENV !== 'production') {
  router.get('/api/auth/dev/admin-login', async (req, res) => {
    try {
      let user = await User.findOne({ googleId: 'dev-admin' });
      if (!user) {
        user = await User.create({ googleId: 'dev-admin', email: 'dev-admin@swah.in', name: 'Dev Admin', isAdmin: true });
      } else {
        user.isAdmin = true; user.email = 'dev-admin@swah.in'; await user.save();
      }
      await initializeSession(user.id, false, req);
      await new Promise((resolve, reject) => req.login(user, (err) => err ? reject(err) : resolve()));
      console.log(`[DEV] Dev admin login as ${user.email}`);
      res.redirect('/admin');
    } catch (e) {
      console.error('Dev admin login failed:', e);
      res.status(500).json({ error: 'Dev admin login failed: ' + e.message });
    }
  });
}

module.exports = router;
