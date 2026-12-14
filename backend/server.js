const path = require('path');
const fs = require('fs');
// Load env from the backend folder so it works no matter where the process is started from.
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const session = require('express-session');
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
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));

// CORS is not needed in the standard dev flow: the frontend dev server (frontend/) proxies
// /api, /js/products.js and /uploads to this backend, so requests are same-origin to the
// browser. The backend is also reachable directly on :3000 for same-host use (cookies are
// shared per-domain on localhost).

// Session cookie maxAge: use environment-configured timeout, or default to 8 hours for regular sessions
// Remember Me sessions use 30-day duration and extend via separate logic in auth middleware
const SESSION_DURATION = parseInt(process.env.SESSION_CUSTOMER_INACTIVITY || '28800000'); // 8 hours default

app.use(session({
  name: 'swah_session',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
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
const getClientIp = (req) => req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: getClientIp });
// `loginLimit` is available to gate the OAuth start endpoint; it's intentionally not
// wired up yet to match the prior behaviour. Apply with `router.get('/api/auth/google', loginLimit, ...)` in
// routes/auth.routes.js if you want to enable login throttling.

// ---- Static files & uploads ----
app.use('/uploads', express.static(path.join(ROOT, 'uploads')));

// ---- Mount API route modules ----
app.use(storefrontRoutes);         // Public catalog (products.js, storefront API)
app.use(authRoutes);               // Google OAuth, login/logout, user orders
app.use(adminRoutes);              // Admin CRUD, order management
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
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST, { extensions: ['html', 'js', 'css'], dotfiles: 'deny' }));
  // SPA fallback: any unknown GET that static didn't serve goes to the home page.
  app.get('*', (req, res) => res.sendFile(path.join(FRONTEND_DIST, 'index.html')));
}

// ---- Error handler ----
app.use((err, req, res, next) => { console.error('Unhandled error:', err); res.status(500).json({ error: 'Something went wrong.' }); });

// ---- Start server ----
// Start listening IMMEDIATELY. The catalog is file-based, so the storefront works even
// while MongoDB is still connecting or briefly unreachable. Mongo is connected (and
// retried) in the background; only Google sign-in and order persistence depend on it.
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SWAH.IN API running on port ${PORT}`));
connect();
