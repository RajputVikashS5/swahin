const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
// Load env from the backend folder so it works no matter where the process is started from.
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const passport = require('passport');

const connect = require('./db/connect');
const configPassport = require('./config/passport');
const { checkSessionTimeout } = require('./middleware/auth');

// Route modules
const storefrontRoutes = require('./routes/storefront.routes');
const authRoutes = require('./routes/auth.routes');
const adminRoutes = require('./routes/admin.routes');
const shippingRoutes = require('./routes/shipping.routes');
const razorpayRoutes = require('./routes/razorpay.routes');
const inventoryRoutes = require('./routes/inventory.routes');

const app = express();
const ROOT = __dirname;                                            // backend/
const FRONTEND = path.join(__dirname, '..', 'frontend');           // frontend/ (Vite source, for dev)
// The backend serves the BUILT frontend so a single server on :3000 works standalone
// (and so the Google OAuth callback — which lands on :3000 — shows a real page).
// Pointing at the source `frontend/index.html` here would fail: Express can't
// transpile `/src/main.jsx` (it's served as text/jsx and the browser refuses it).
const FRONTEND_DIST = path.join(__dirname, '..', 'frontend', 'dist');

// ---- Startup validation (Google auth + MongoDB) ----
function requireEnv(name, minLen = 1) {
  const v = process.env[name];
  if (!v || v.length < minLen) { console.error(`Missing or too short: ${name} (minimum ${minLen} chars). Set it in backend/.env.`); process.exit(1); }
}
requireEnv('SESSION_SECRET', 24);
requireEnv('MONGODB_URI', 10);
requireEnv('GOOGLE_CLIENT_ID', 5);
requireEnv('GOOGLE_CLIENT_SECRET', 5);
if (!process.env.ADMIN_GOOGLE_EMAILS || !process.env.ADMIN_GOOGLE_EMAILS.trim()) { console.error('Set ADMIN_GOOGLE_EMAILS (comma-separated Google email(s) that get admin access) in backend/.env.'); process.exit(1); }

// Optional second (development) Google OAuth client. When set, an additional
// sign-in endpoint /api/auth/google-dev becomes available in non-production.
// Production auth (GOOGLE_CLIENT_ID/SECRET) is always required above.
if (process.env.NODE_ENV !== 'production' && !(process.env.GOOGLE_CLIENT_ID_DEV && process.env.GOOGLE_CLIENT_SECRET_DEV && process.env.GOOGLE_REDIRECT_URI_DEV)) {
  console.log('ℹ️  Development Google OAuth is not enabled. Set GOOGLE_CLIENT_ID_DEV, GOOGLE_CLIENT_SECRET_DEV and GOOGLE_REDIRECT_URI_DEV in backend/.env to enable /api/auth/google-dev.');
}

// ---- Core middleware ----
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Request ID middleware for structured logging (Step 0.5)
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomBytes(8).toString('hex');
  res.setHeader('X-Request-ID', req.id);
  next();
});

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));

// CORS is not needed in the standard dev flow: the frontend dev server (frontend/) proxies
// /api, /js/products.js and /uploads to this backend, so requests are same-origin to the
// browser. The backend is also reachable directly on :3000 for same-host use (cookies are
// shared per-domain on localhost).

// Session cookie maxAge: use environment-configured timeout, or default to 8 hours for regular sessions
// Remember Me sessions use 30-day duration and extend via separate logic in auth middleware
const SESSION_DURATION = parseInt(process.env.SESSION_CUSTOMER_INACTIVITY || '28800000'); // 8 hours default
const mongoUrl = process.env.MONGODB_URI || '';

app.use(session({
  name: 'swah_session',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: mongoUrl ? MongoStore.create({
    mongoUrl,
    collectionName: 'sessions',
    ttl: 30 * 24 * 60 * 60, // 30 days max session TTL in store
    autoRemove: 'native', // auto-remove expired sessions
    stringify: false, // store as JS object, not stringified
  }) : undefined, // fallback to MemoryStore if no MongoDB URI (dev-only)
  cookie: {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DURATION
  }
}));

// ---- Passport setup ----
app.use(passport.initialize());
app.use(passport.session());
configPassport();

// ---- Security middleware ----
app.use(checkSessionTimeout);

// ---- Rate limiting ----
const getClientIp = (req) => req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress;
const apiLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: getClientIp
});
app.use('/api', apiLimit);

// ---- Health & readiness endpoints (Step 0.4) ----
const mongoose = require('mongoose');
app.get('/api/health', (req, res) => {
  res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
});
app.get('/api/ready', async (req, res) => {
  const mongoState = mongoose.connection.readyState; // 0=disconnected, 1=connected, 2=connecting, 3=disconnecting
  const mongoOk = mongoState === 1;
  res.json({
    ok: mongoOk,
    database: mongoOk ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  });
});

// ---- Static files & uploads ----
app.use('/uploads', express.static(path.join(ROOT, 'uploads')));

// ---- Mount API route modules ----
app.use(storefrontRoutes);         // Public catalog (products.js, storefront API)
app.use(authRoutes);               // Google OAuth, login/logout, user orders
app.use('/api/cart', require('./routes/cart.routes'));          // Cart routes
app.use('/api/checkout', require('./routes/checkout.routes')); // Checkout session management
app.use('/api/addresses', require('./routes/addresses.routes')); // Customer addresses
app.use('/api/orders', require('./routes/orders.routes'));     // Customer order management
app.use('/api/notifications', require('./routes/notification.routes')); // Customer notifications
app.use('/api/support', require('./routes/support.routes'));   // Customer support tickets
app.use('/api', require('./routes/review.routes'));            // Product reviews & ratings
const adminShippingRoutes = require('./routes/admin-shipping.routes');
app.use('/api/admin', adminShippingRoutes);  // Admin shipping & delivery management
app.use('/api/admin', adminRoutes);          // Admin CRUD, order management
const adminUsersRoutes = require('./routes/admin-users.routes');
app.use('/api/admin', adminUsersRoutes);     // Admin user & role management (RBAC)
const adminMetricsRoutes = require('./routes/admin-metrics.routes');
app.use('/api/admin', adminMetricsRoutes);  // Admin metrics & inventory APIs
const adminOrdersRoutes = require('./routes/admin-orders.routes');
app.use('/api/admin', adminOrdersRoutes);    // Admin order management (comprehensive)
const adminCouponsRoutes = require('./routes/admin-coupons.routes');
app.use('/api', adminCouponsRoutes);  // Admin coupon management
const adminAnalyticsRoutes = require('./routes/admin-analytics.routes');
app.use('/api/admin', adminAnalyticsRoutes);  // Admin analytics & expenses
const adminReviewsRoutes = require('./routes/admin-reviews.routes');
app.use('/api/admin', adminReviewsRoutes);    // Admin review moderation
app.use(shippingRoutes);           // Shipping quotes, coupon validation
app.use(razorpayRoutes);           // Razorpay checkout flow
app.use(inventoryRoutes);          // Inventory alerts

// ---- Static frontend (single-server) ----
// Serve the BUILT frontend (frontend/dist). In dev you can also run the Vite server
// (frontend/) on :5173 for hot reload; it proxies /api, /uploads and /js/products.js
// to this backend.
if (!fs.existsSync(FRONTEND_DIST)) {
  console.warn(`\n⚠️  No built frontend found at ${FRONTEND_DIST}.\n   Run "npm run build" inside frontend/ (or use the Vite dev server on :5173).\n   Until then the browser-facing pages on :3000 will be a plain 404.\n`);
}
app.use('/data', (req, res) => res.sendStatus(404)); // keep the on-disk catalog private

// ---- API 404 JSON handler (Step 0.4) ----
// Must come BEFORE the static frontend, otherwise /api/* routes return index.html
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST, { extensions: ['html', 'js', 'css'], dotfiles: 'deny' }));
  // SPA fallback: any unknown GET that static didn't serve goes to the home page.
  app.get('*', (req, res) => res.sendFile(path.join(FRONTEND_DIST, 'index.html')));
}

// ---- Error handler ----
// Centralized error handling — never expose stack traces or sensitive details in production
app.use((err, req, res, next) => {
  // Log with request ID for traceability
  console.error(`[${req.id}] Unhandled error:`, err?.message || err);

  const isProd = process.env.NODE_ENV === 'production';
  const status = err?.statusCode || err?.status || 500;
  const message = isProd ? 'Something went wrong.' : (err?.message || 'Something went wrong.');

  // Never expose internal details in production
  res.status(status).json({
    error: message,
    requestId: req.id,
    ...(isProd ? {} : { detail: err?.stack })
  });
});

// ---- Start server ----
// Start listening IMMEDIATELY. The catalog is file-based, so the storefront works even
// while MongoDB is still connecting or briefly unreachable. Mongo is connected (and
// retried) in the background; only Google sign-in and order persistence depend on it.
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SWAH.IN API running on port ${PORT}`));
connect();

// Auto-sync storefront Table Groups, Categories & Subcategories into MongoDB on first startup
const { syncCatalogFromDb } = require('./utils/syncCatalog');
mongoose.connection.once('open', () => {
  syncCatalogFromDb({ onlyIfEmpty: true })
    .then((r) => {
      if (!r.skipped) {
        console.log(`Synced catalog: +${r.createdGroups} groups, +${r.createdCategories} categories, +${r.addedSubcategories} subcategories`);
      }
    })
    .catch((err) => console.warn('Auto catalog sync skipped:', err.message));
});

// Start the reservation sweeper (releases expired checkout reservations)
const { startSweeper } = require('./services/reservationSweeper');
startSweeper();

// Start the outbox event processor (handles notification events)
const { startOutboxProcessor } = require('./services/outboxProcessor');
startOutboxProcessor();