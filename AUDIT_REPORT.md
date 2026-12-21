# SWAH.IN — Phase 0: Complete Repository Audit & Implementation Plan

**Date:** 2026-12-14 · **Scope:** full repo at `swah-store/` · **Method:** direct inspection of every source file, docs, config, and data file.

> This document is the Phase 0 deliverable requested in the upgrade spec. It ends with a prioritized, approval-gated plan. **No code has been modified yet.**

---

## 1. Executive summary

The repository is a compact MERN app: Express + MongoDB backend (`backend/`), React 18 + Vite SPA (`frontend/`), Google OAuth via passport, Razorpay + COD payments, Brevo SMTP email.

Key facts that shape everything below:

1. **All business catalog data lives in local JSON files**, not MongoDB. Products (55), coupons, reviews, and store settings are read/written as `backend/data/*.json` on disk (`utils/catalog.js`). Only **Users and Orders** are in MongoDB. This is the root cause of most remaining work (Phases 1, 4, 10, 11).
2. **There is no cart system, no product/category models, no email outbox, no analytics, no roles, no refunds/returns/cancellation flows, no health endpoints, and no automated tests anywhere in the repo.**
3. **The docs are stale and contradict the code** (details in §9). The old static-HTML admin (`admin.html`, `js/admin.js`) described in `PHASE2_COMPLETION_GUIDE.md` has been replaced by a React `AdminPage` that is **read-only** for products, coupons, settings and reviews — a functionality regression vs the old admin.
4. **`/root/.env.production` is tracked in git and contains live production credentials** (confirmed non-placeholder values for MONGODB_URI, RAZORPAY keys, Google OAuth keys, SESSION_SECRET, ADMIN_GOOGLE_EMAILS). If the GitHub repo is public these are fully exposed. **Rotation is the first action item** (see §4, S-1).
5. The catalog mixes **real products with demo/seed products** (Unsplash imagery, hardcoded ratings/review counts) and sample reviews (`reviews.json` explicitly says "Demo content"). The spec forbids fabricated data on the storefront — §6 B-18.
6. The previously observed 500s on `GET /api/products`, `GET /api/storefront`, `GET /api/auth/me` are most plausibly explained by **MongoDB-unreachable + `passport.deserializeUser` / `checkSessionTimeout` blocking on mongoose buffering** (git history shows two "fixed mongo connection" commits). See §7 H-1. The endpoints themselves cannot 500 on their own because `utils/catalog.js` swallows all read errors.

---

## 2. Repository map (what actually exists)

```
swah-store/
├── package.json / run.js / start-windows.bat     # root: dev runner (backend + Vite dev server)
├── .env.example                                  # root env template (email + session vars)
├── .env.production                               # ⚠ TRACKED, contains LIVE credentials
├── .gitignore                                    # ignores backend/.env, backend/uploads/*, payment-pending.json
├── README.md                                     # mostly accurate; references dead /login.html etc.
├── ARCHITECTURE.md                               # STALE (describes old static frontend, wrong ports)
├── IMPLEMENTATION_ROADMAP.md                     # STALE (proposes Resend; Brevo SMTP was built)
├── PHASE1_COMPLETION_GUIDE.md                    # Brevo SMTP + session timeouts — matches code
├── PHASE2_COMPLETION_GUIDE.md                    # order workflow + inventory — matches backend,
│                                                  #   but describes the OLD static admin UI
├── .github/modernize/.runtime/...                # ⚠ committed tooling leftovers (telemetry scripts)
│
├── backend/
│   ├── server.js                  # Express app: session, passport, helmet, rate-limit (unused),
│   │                              #   static frontend dist serving, SPA catch-all, error handler
│   ├── db/connect.js              # non-blocking retrying Mongo connect
│   ├── config/passport.js        # Google strategy (+dev client), admin allowlist from env
│   ├── middleware/auth.js        # requireUser / requireAdmin / checkSessionTimeout / remember-me
│   ├── middleware/upload.js      # multer → backend/uploads (5MB, image mime filter)
│   ├── routes/
│   │   ├── storefront.routes.js  # GET /api/products, /api/storefront, /js/products.js (legacy)
│   │   ├── auth.routes.js        # Google OAuth, /api/auth/me, logout, user profile/account,
│   │   │                         #   /api/user/orders, session info, POST /api/orders (COD),
│   │   │                         #   dev admin-login (NODE_ENV != production only)
│   │   ├── admin.routes.js       # admin data/customers/products/settings/coupons/reviews (JSON),
│   │   │                         #   order status updates, pending orders, restock, inventory alerts
│   │   ├── shipping.routes.js    # POST /api/shipping/quote, /api/coupon/validate (JSON-based)
│   │   ├── razorpay.routes.js    # config, order create, verify (HMAC sig + Razorpay API check)
│   │   └── inventory.routes.js   # admin: email inventory alerts
│   ├── services/orderService.js  # buildOrderQuote (authoritative pricing) + commitOrder (stock)
│   ├── utils/catalog.js          # JSON read/save for backend/data/
│   ├── utils/emailService.js     # Brevo SMTP (nodemailer): confirmation, status, inventory alert
│   ├── models/User.js  models/Order.js
│   ├── data/products.json (55 items, 45KB)  settings.json (20KB)  coupons.json  reviews.json
│   ├── data/payment-pending.json (gitignored runtime file)
│   ├── uploads/ (2 files locally; gitignored; referenced by 9 product image URLs)
│   └── test-email-service.js     # manual SMTP test; default recipient hardcoded
│
└── frontend/
    ├── index.html / vite.config.js / package.json
    ├── public/css/{style,components,responsive,animations,admin}.css   # admin.css = legacy
    ├── public/assets/**                                                 # hero/banner/logo images
    ├── dist/ (committed build output)
    └── src/
        ├── main.jsx / App.jsx (routes)
        ├── context/StoreContext.jsx    # products+settings+reviews+user fetch, localStorage cart
        ├── utils/index.js              # api() helper, cart/wishlist localStorage, toast
        ├── components/{Header,Footer,Layout}.jsx
        └── pages/
            IndexPage, ProductsPage, ProductDetailPage, CartPage,
            CheckoutPage, LoginPage, ProfilePage, StaticPages.jsx (admin + 14 static pages)
```

---

## 3. Feature status matrix

| Area | Status | Evidence / notes |
|---|---|---|
| Google OAuth sign-in | ✅ Implemented & working | `config/passport.js`, `auth.routes.js` |
| Remember-me / session timeouts | ✅ Implemented | `middleware/auth.js` (per-user inactivity/max-duration, 30-day remember-me) |
| Admin authorization (allowlist) | ✅ Implemented (single role only) | `passport.js:verifyGoogleUser` re-derives `isAdmin` from `ADMIN_GOOGLE_EMAILS` on every login; `requireAdmin` server-side |
| COD order flow | ✅ Implemented | `auth.routes.js POST /api/orders` → `orderService.buildOrderQuote` (server-authoritative prices) → `commitOrder` |
| Razorpay payment | ⚠️ Incomplete | Backend order+verify+HMAC+dedup works (`razorpay.routes.js`), **but the React checkout UI only offers COD** (no online-payment path), no webhook, no refunds, no reconciliation for captured-but-unfinalized payments |
| Product catalog | ⚠️ File-based | `GET /api/products` dumps the whole JSON array; no pagination, search, category/slug endpoints, no product model in Mongo |
| Product admin (CRUD) | ⚠️ Regression | Old static admin had editors; React `AdminPage` shows products/coupons/settings/reviews **read-only** (no UI calls `PUT /api/admin/products` etc.). Only restock + order status + inventory alerts work in the UI |
| Cart | ❌ Missing (backend) | localStorage only (`StoreContext.jsx`, `utils/index.js`). No guest-cart merge, no server persistence, no expiry. Logout **wipes** the cart |
| Wishlist | 🐞 Broken | No `/wishlist` route (links in `Header.jsx:150,171`, `Footer.jsx:31` fall through to `*` → home page); remove-from-wishlist is a no-op bug (`ProductDetailPage.jsx:180` discards the `filter()` result); no persistence |
| Reviews | 🐞 Fabricated | `reviews.json` = explicit samples; product `rating`/`reviewCount` are static fields, not computed; no verified-purchase linkage |
| Orders (customer) | ⚠️ Partial | History view exists (`ProfilePage`); no cancel/return/invoice endpoints |
| Refunds / returns / exchanges | ❌ Missing | Status can be manually set to "Refund Requested/Refunded" only; no Razorpay refund API, no COD collection tracking, no inventory restore on cancel |
| Coupons | ⚠️ Minimal | Single-field model (code/type/value/minOrder/active) in JSON; no dates, usage limits, per-customer limits, product/category restrictions |
| Email (Brevo) | ⚠️ Partial | 3 templates via SMTP; fire-and-forget, no outbox/queue, no retries, no delivery logs, no webhooks, no admin notification center; `brevo` npm package declared but never used |
| Analytics / reports | ❌ Missing | No metrics endpoints at all |
| Customer management | ⚠️ Minimal | List + profile edit + GDPR delete exist; no addresses (multiple), suspension, support notes, export |
| RBAC / audit logs | ❌ Missing | Single implicit admin role; `statusHistory.updatedBy` is the only audit trail |
| Health / readiness | ❌ Missing | No `/api/health` or `/api/ready` |
| Tests | ❌ Missing | No test files, no test runner in any `package.json` |
| Image uploads | ⚠️ Risky | `multer` trusts the `mimetype` header (no content sniffing); uploads dir is **not** in git or documented as persistent → image URLs in `products.json` break on fresh deploys (only 2 of the referenced files exist locally) |

---

## 4. Security findings (ranked)

| # | Severity | Finding | Location |
|---|---|---|---|
| **S-1** | 🔴 Critical | **Tracked production env file with live secrets.** `.env.production` (repo root, git-tracked) holds non-placeholder `MONGODB_URI`, `RAZORPAY_KEY_ID` (rzp_), `RAZORPAY_KEY_SECRET`, `GOOGLE_CLIENT_ID/SECRET`, `SESSION_SECRET` (96 chars), `ADMIN_GOOGLE_EMAILS`. If `github.com/RajputVikashS5/swahin` is public, all are exposed. **Rotate every one of these, remove the file from the repo (and consider history scrubbing).** | `.env.production` |
| **S-2** | 🔴 High | **`express-session` uses the default in-memory store.** All sessions (incl. 30-day remember-me) die on every restart/redeploy; unbounded memory growth in production. | `backend/server.js:66-77` |
| **S-3** | 🔴 High | **Inventory race / oversell + write ordering bug.** `commitOrder` reads `products.json`, decrements, then `save()`s, **then** creates the Order — if Mongo create fails, stock is already lost. Two concurrent checkouts interleave the read-modify-write (no locking) → oversell. `allowOversell: true` on Razorpay verify makes it permanent. | `backend/services/orderService.js:44-72`, `razorpay.routes.js:56` |
| **S-4** | 🟠 Medium | **No idempotency keys.** Duplicate verify clicks create duplicate orders: dedup is `findOne`-then-`create` (racy) on `razorpayOrderId`. `id` = `'SW' + Date.now().slice(-8)` can collide (unique sparse index → 500). | `razorpay.routes.js:45-56`, `orderService.js:47` |
| **S-5** | 🟠 Medium | **Upload filter trusts the client `mimetype` header** (no magic-byte/content sniffing) — an uploaded `.php`/`.js` with `image/jpeg` header passes. | `backend/middleware/upload.js:20` |
| **S-6** | 🟠 Medium | **No CSRF protection** on cookie-authenticated state-changing endpoints. Mitigated in prod by `SameSite=strict` + JSON preflight, but there is no token; admin mutations are unprotected if same-origin tooling acts on the user's behalf. | `server.js` (no csrf middleware) |
| **S-7** | 🟠 Medium | **Rate limiter defined but never applied** ("intentionally not wired up" per comment). | `server.js:88-92` |
| **S-8** | 🟡 Low-Med | **No session regeneration after Google login** (the pre-auth session id that stored `returnTo` is kept) — mild session-fixation window. | `auth.routes.js:11-31` |
| **S-9** | 🟡 Low-Med | **SPA catch-all swallows API 404s:** `app.get('*')` returns `index.html` for any unknown GET incl. `/api/...` — API consumers get 200 + HTML. | `server.js:116` |
| **S-10** | 🟡 Low-Med | **PII + secret fragments in logs:** session-check logs user emails (`middleware/auth.js:50`); `smtpDiag()` logs first-8/last-4 of the SMTP key on every email failure (`emailService.js:89-94`). | as noted |
| **S-11** | 🟡 Low | **Dev admin-login bypass** (`GET /api/auth/dev/admin-login`, fixed Dev Admin) is correctly mounted only when `NODE_ENV !== 'production'` — **but Hostinger config must guarantee `NODE_ENV=production`**; nothing in the repo enforces it (`.env.production` sets it, but it's the untracked `backend/.env` that actually loads). | `auth.routes.js:267-285`, `server.js:4` |
| **S-12** | 🟡 Low-Med | **Product image URLs reference untracked, unpersisted files** (`backend/uploads/*` gitignored). A fresh checkout/deploy serves 404s for those images; nothing documents the uploads dir as persistent storage. | `products.json` (9 `/uploads/...` refs), `.gitignore:14` |
| **S-13** | 🟡 Low | **Admin JSON writers are unvalidated:** `PUT /api/admin/products|coupons|settings|reviews` persist whatever array/object arrives (settings shallow-merged). A malformed payload can break the whole storefront catalog. | `admin.routes.js:27-50` |
| **S-14** | ℹ️ OK | Admin endpoints **are** server-side guarded (`requireAdmin`) — good. Orders are fetched by `userId` — good. No stack traces in responses — good (generic 500). | — |

---

## 5. Correctness / functional bugs (non-security)

| # | Finding | Location |
|---|---|---|
| B-1 | Remove-from-wishlist discards the `filter()` result (line reads `else w.filter((x) => x !== id);` — no assignment), so items can never be removed | `ProductDetailPage.jsx:176-183` |
| B-2 | Unknown product id silently shows `products[0]` (wrong product under the wrong URL) | `ProductDetailPage.jsx:21` |
| B-3 | Admin customers table renders `customer.orderCount` — field doesn't exist on the User model → always 0 | `StaticPages.jsx:478` |
| B-4 | Admin Orders tab only lists *pending* orders (`/api/admin/orders/pending`); delivered/cancelled/refunded orders are unreachable in the UI | `StaticPages.jsx:206-207` |
| B-5 | Admin UI lost the ability to **edit** products, coupons, settings, reviews (no form, no `PUT` calls). Editing is only possible via raw API. Regression vs old static admin | `StaticPages.jsx` (AdminPage) |
| B-6 | Homepage hero is hardcoded JSX; admin-managed `settings.heroImage/heroTitle/...` are ignored by the React app | `IndexPage.jsx:73-83` vs `settings.json` |
| B-7 | Duplicate, desynchronized catalog fetches: `StoreContext` fetches products+storefront+me on mount, **and** `IndexPage` fetches products+storefront again, **and** `CartPage`/`ProductDetailPage` fetch `/api/products` per page. No dedup, no error states (failures render as "empty"), no retry, no request cancellation | `StoreContext.jsx:25-41`, `IndexPage.jsx:10-32`, `CartPage.jsx:21-34`, `ProductDetailPage.jsx:15-38` |
| B-8 | `ProductsPage` writes cart/wishlist straight to localStorage, bypassing `StoreContext` state → header bag count / wishlist desync until reload | `ProductsPage.jsx:68-83` |
| B-9 | Checkout displays a **client-computed** total; server re-prices on submit (correct behavior, but displayed and charged amounts can differ; user sees one number, gets charged another) | `CheckoutPage.jsx:59-83,155-173` vs `orderService.buildOrderQuote` |
| B-10 | Cancellation never restores stock (manual `/api/admin/products/:id/restock` only) | `admin.routes.js:121` |
| B-11 | Data quality in `products.json`: float prices (e.g. `1000.04`), `originalPrice` < `price` (no discount), mixed real + demo products, demo sizes like `"One Size1"` | `backend/data/products.json` |
| B-12 | `test-email-service.js` sends to a hardcoded personal Gmail by default | `backend/test-email-service.js:11` |
| B-13 | Legacy deadweight: `/js/products.js` route + Vite proxy entry, `frontend/public/css/admin.css` (not imported by the React app), `.github/modernize/.runtime` telemetry leftovers, `delete_legacy_data.txt` (references files that no longer exist), `start-windows.bat` mentions nonexistent `ADMIN_PASSWORD`, root + backend `.env.example` duplicated | various |
| B-14 | `README.md` contains binary garbage (NUL bytes) after line 73 — editors/tools choke on it | `README.md:74+` |
| B-15 | `brevo` npm dep declared but unused (email is nodemailer SMTP) | `backend/package.json:13` |
| B-16 | `checkSessionTimeout` runs **two** Mongo round-trips (`findById` + `findByIdAndUpdate`) on **every** authenticated request, plus interval logging — measurable overhead on the hot path | `middleware/auth.js:23-157` (mounted globally at `server.js:85`) |
| B-17 | When Mongo is disconnected, `passport.deserializeUser` errors on every request needing a session → all authed + catalog routes fail (see H-1) | `config/passport.js:72-79` |
| B-18 | Fabricated storefront content: 46 of 55 products use Unsplash placeholder imagery; static `rating`/`reviewCount`; sample reviews explicitly marked demo | `products.json`, `reviews.json` |

---

## 6. Data layer assessment (Phase 1 input)

- **In MongoDB today:** `users` (accounts, session fields, PII, admin flag), `orders` (snapshotted items incl. unit price/cost — good immutability). Both need extensions, not rewrites.
- **On disk today (to migrate):** `products.json` (55 docs, no slugs/SKUs/status/variants/SEO), `settings.json` (hero, shippingRules, freeShippingAbove, categories/subcategories, catalog tree, catalogImages, catalogTypes), `coupons.json` (1 coupon, minimal fields), `reviews.json` (samples), `payment-pending.json` (runtime queue — should become a Mongo collection or disappear with proper reconciliation).
- **Image storage:** local `uploads/` served at `/uploads`. Spec calls for an abstraction now + object storage later; the immediate need is to make image paths **persist across deploys** (S-12) and stop committing `dist/`.
- **Money:** currently float rupees throughout (model + JSON + JS). Migrate to integer paise (spec Phase 1).

---

## 7. The 500 errors on /api/products, /api/storefront, /api/auth/me

These three cannot throw from their own bodies (`read()` swallows JSON errors; `/api/auth/me` just serializes `req.user`). The plausible chain, consistent with the "fixed mongo connection" commits:

1. Atlas connection drops or IP allowlist blocks the server → mongoose commands buffer (default 10 s) then error.
2. `passport.deserializeUser` (`config/passport.js:72`) and the globally-mounted `checkSessionTimeout` (`server.js:85` → `middleware/auth.js:28`) both run `User.findById` on **every** request that has a session cookie — they now error/hang.
3. Express turns the error into 500s on exactly the routes the storefront calls first (`/api/products`, `/api/storefront` via the same session pipeline, `/api/auth/me`).

**Fix plan (Phase 12, but cheap to do early):** degrade gracefully when the connection is down (skip the per-request user lookup, or cache the deserialized user in the session document instead of re-querying Mongo every request), add `GET /api/health` + `/api/ready` (ready = Mongo reachable), and log a single structured connection-state marker. Verify against the live server before/after.

---

## 8. Documentation vs code drift (do not trust)

| Doc | Drift |
|---|---|
| `ARCHITECTURE.md` | Describes a static-HTML frontend with `frontend/server.js` (dependency-free Node server) and ports 5200/3100. Actual: React+Vite on 5173, backend on 3000, no `frontend/server.js`. |
| `README.md` | Says admin is at `/admin.html`, login at `/login.html`, profile at `/profile.html` — actual SPA routes are `/admin`, `/login`, `/profile`. Binary garbage appended at EOF. |
| `IMPLEMENTATION_ROADMAP.md` | Plans Resend + `csurf` + refresh tokens; none of that is what was built (Brevo SMTP, express-session). |
| `PHASE2_COMPLETION_GUIDE.md` | Correct about the backend, but its "Admin UI" section documents the old `js/admin.js`/`admin.html` files that no longer exist. |
| `.env.example` (root) | Missing `ADMIN_ALERT_EMAIL`, `STOREFRONT_URL` (present in `backend/.env.example` only) — duplication/divergence between the two templates. |
| `frontend/dist/` | Committed build output (stale relative to source; should be gitignored and rebuilt at deploy). |

---

## 9. Proposed implementation plan (approval-gated)

Ordering principle: **never break the live site** — each step is deployable standalone, and the site keeps working on JSON until the Mongo cutover flips.

### Step 0 — Secrets & repo hygiene (do first, ~1 h)
- Remove `.env.production` from git (keep on disk locally, add to `.gitignore`), **rotate** Mongo Atlas DB user password, Razorpay keys, Google OAuth client, `SESSION_SECRET`. Optionally scrub history.
- Delete `.github/modernize/` leftovers; gitignore `frontend/dist/`; fix `README.md` encoding; add `backend/uploads/.gitkeep`.

### Step 1 — Phase 1: MongoDB as source of truth for the catalog
- New models (extend existing conventions): `Product` (slug unique, sku, status draft/active/archived, images[], variants[{sku,size,color,pricePaise,stock,lowStockThreshold}], embedded `stock` + `reserved`, SEO fields, integer-paise money, timestamps, soft delete, composite indexes on category/status/slug/createdAt), `Category`, `Coupon` (full spec: dates, usage limits, per-customer limits, restrictions), `Review` (verified-purchase flag, moderation), `Cart` (user/guest keys, items referencing product+variant, coupon, validated totals), `EmailTemplate` (or keep inline), `OutboxEvent` (dedupe key, retries, last error), `EmailDeliveryLog` (provider message id, bounce tracking), `PaymentEvent`/webhook log, `AuditLog`.
- Idempotent migration script `backend/scripts/migrate-catalog-to-mongo.js`: dry-run flag, backup (copy `data/*.json` + Mongo dump), idempotent upserts keyed on existing ids (preserve ids so orders' item snapshots keep resolving), slug/SKU collision detection, source/dest count verification, explicit rollback instructions (JSON stays untouched until cutover verified). **No destructive ops.**
- Cutover: new read paths (catalog queries) from Mongo; JSON becomes read-only seed/fixture. Keep `GET /js/products.js` until the frontend cutover.

### Step 2 — Phase 2: dynamic storefront API + frontend cleanup
- Endpoints (adapting existing router conventions): `GET /api/products` (pagination, search, category/size/colour/price/availability filters, sort, featured/new/best-seller flags), `GET /api/products/:slug`, `/api/categories[/:slug]`, `/api/search`, `/api/storefront` (admin-driven config: banners, hero, featured sets, maintenance mode).
- Frontend: one centralized `api()` client with cancellation/retry/error states; kill the 4 duplicate fetches; skeletons + empty states; server error → error UI (never fake data); fix B-1/B-2/B-6/B-8; wire admin hero settings.
- Admin edits visible via simple refetch strategy (no Redis).

### Step 3 — Phase 3+4: admin RBAC + full product/inventory management
- Roles/permissions model (Super Admin bootstrap via existing allowlist; granular permissions on Mongo), admin user management (activation/suspension, session revocation, last-login, audit logs, last-super-admin protection).
- Admin UI modules (keep existing dark inline style + reusable table/search/pagination patterns): Products (full CRUD UI, image upload with content-sniffed files, bulk ops), Categories, Inventory (movements incl. reservations/expiration), Orders (all states + refunds + returns + notes + CSV export), Customers, Carts, Payments/Refunds, Coupons, Reviews, Storefront config, Notifications center, Reports, Settings.
- Inventory: atomic conditional decrement + reservation TTL; **stock restore on cancellation exactly once** (fixes B-10); never negative; return restock only after condition confirmed.

### Step 4 — Phase 5+6: backend cart + order lifecycle
- Cart API set (spec Phase 5), guest-cart token + merge on Google login, server-computed totals only, post-checkout item removal exactly once, keep cart on payment failure; server-side cart persists across devices.
- Orders: idempotency keys (fix S-4), status machine with enforced transitions (separate order/payment/fulfilment/return states), customer cancel + return/exchange requests, invoice endpoint, admin shipment/refund/notes endpoints, immutable snapshots already preserved in `Order.items`.

### Step 5 — Phase 7: payments hardening
- Razorpay **webhook** (raw-body HMAC verify, idempotent handling), reconciliation job for the `payment-pending` queue → Mongo, refunds via API (amount ≤ captured), COD collection tracking; online-pay UI option at checkout (currently missing).

### Step 6 — Phase 8: Brevo notification center
- Persistent outbox in Mongo (dedupe, exponential backoff, max retries, dead-letter), delivery logs + bounce tracking (Brevo webhooks), template admin UI + preview + test send, event-driven triggers (order lifecycle, inventory, payment), **email failures never roll back orders** (already true today — keep it), mock/sandbox mode for dev.

### Step 7 — Phase 9–11: customers, storefront config, analytics
- Customer features (multi-address, suspension, support notes, export, deletion-request handling — deletion exists today), storefront config surfaces (banners, policies, maintenance mode, shipping config), analytics computed from real collections (Asia/Kolkata, gross vs net revenue, refunds-aware, COD excluded from collected), CSV exports behind permissions.

### Step 8 — Phase 12: security/perf sweep
- Mongo session store (fix S-2; avoids new infra — Redis not needed), session regeneration (S-8), wire rate limits (S-7), CSRF tokens for admin mutations (S-6), upload content sniffing (S-5), API-404 guard before SPA fallback (S-9), log hygiene (S-10), health/ready endpoints + graceful degradation when Mongo is down (H-1), structured logs + request ids, index audit.

### Step 9 — Phase 13: tests
- Node built-in test runner (no new deps) for backend (order/quoting/coupon/inventory/idempotency/auth guards), Vitest for the frontend client. Cover the 27 spec checkpoints; nothing reported as "passed" unless actually run.

### Step 10 — Phase 14: Hostinger deployment
- `run.js` today starts the **Vite dev server** in production shape — replace with `node backend/server.js` + prebuilt `dist`. Document env setup (use `backend/.env`, never the tracked file), uploads persistence, health checks, Razorpay + Brevo webhook URLs, backup/rollback procedure. Updated `.env.example` with placeholders only.

### Effort & sequencing note
Steps 1→2 are the foundation and unblock everything else; Step 3 (admin UI surface) is the largest single chunk of work. Recommend landing Step 0 + Step 1 first (small, high-risk-reduction), then 2, then 3–6 in parallel-able waves. Each step ships with its tests and a deployable state.

---

## 10. Approval requests (before any Phase 1 work)

1. **Confirm the credential-rotation plan** for the tracked `.env.production` (Atlas DB password, Razorpay keys, Google OAuth client, `SESSION_SECRET`) and the file removal from git.
2. **Approve Step 0 (repo hygiene)** as the immediate next task.
3. **Approve Step 1 (Mongo catalog migration)** scope: new models listed above, idempotent dry-run-first migration script, JSON kept as fixtures until cutover, integer-paise money, image URLs preserved.
4. Confirm **Hostinger runs from `backend/.env`** (untracked) so the plan's env assumptions hold.
