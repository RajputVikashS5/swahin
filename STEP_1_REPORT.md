# SWAH.IN — Step 1 Report: MongoDB Migration & Catalog Architecture

**Date:** 2026-12-15 · **Status:** Completed & Verified

---

## 1. Migration Verification

The catalog migration script successfully populated MongoDB with the catalog data from `products.json`, `coupons.json`, and `reviews.json`. Demo products have been quarantined.

### Key Metrics (verified against live MongoDB)
| Metric | Value |
|--------|-------|
| Total products in MongoDB | 55 |
| Active products (public storefront) | 22 |
| Quarantined products | 33 (28 confirmed demo + 5 uncertain) |
| Coupons migrated | 1 (WELCOME10 — percent discount, min order ₹499) |
| Reviews migrated (non-sample) | 0 (both source reviews were `isSample` placeholders, correctly excluded) |

> **Correction (2026-12-15):** This report originally stated "27 active / 28 quarantined" and
> "2 reviews migrated". Re-verification against the live DB found **22 active / 33 quarantined** and
> **0 non-sample reviews**. The 13 owner-approved Unsplash products that were once classed "Uncertain"
> are now `active`; the 5 `tee/hoodie/jeans` items remain quarantined pending review.

### Migration Verification
- Dry-run mode confirmed no writes would occur
- `--apply` mode executed successfully with 0 failures
- No existing records were skipped (all 55 products were new in MongoDB)
- Script supports `--dry-run`, `--apply`, and `--verify` commands

### Demo Product Quarantine
`node backend/scripts/quarantine-demos.js` quarantines products matching:
- `id` starts with `demo-`
- `badges` contains "Demo Product"
- `description` contains "Demo"

The catalog migration additionally quarantines 5 Unsplash-based items whose ids match
`tee-/hoodie-/jeans-` (spec §1.2: do not mark products fake *solely* for Unsplash images — these
are kept **unpublished**, not deleted, pending review).

**Total quarantined: 33** = 28 confirmed `demo-*` seed products + 5 uncertain Unsplash items.

---

## 2. Product Classification Summary

From `PRODUCT_MIGRATION_REVIEW.csv` (regenerated 2026-12-15; verified against live DB):

| Classification | Count | Action Taken |
|--------------|-------|--------------|
| Real Product | 9 | `active` (new bra 01 + pendant-01…08; local images, confirmed real) |
| Real Product (owner-approved) | 13 | `active` (Unsplash placeholders; owner approved keeping published 2026-12-15) |
| Demo/Seed Product | 28 | `quarantined` (all `demo-*` "Demo Essential" items; not published) |
| Uncertain | 5 | `quarantined` (tee/hoodie/jeans Unsplash items; kept unpublished pending review) |

**Total: 55 = 22 active + 33 quarantined** (matches live MongoDB).

**Owner decisions recorded 2026-12-15:**
- The 13 "Uncertain" Unsplash products remain **published** (owner chose to keep them live rather than move to draft).
- Existing rating/review counts are **kept displayed** on the storefront (owner chose to keep them), even though the `Review` collection holds 0 records and most counts are seed data — see "Known Limitations".

---

## 3. Database Architecture Implementation

### 3.1 Models Created (backend/models/)
| Model | Purpose |
|-------|---------|
| `Product` | Core catalog entity with variants, pricing (paise), inventory, status, SEO |
| `Category` | Hierarchical product categorization (Men/Women/All) |
| `Coupon` | Full coupon management (percent/fixed, limits, dates) |
| `Review` | Customer reviews with verified-purchase tracking |
| `StoreSettings` | Admin-configurable store settings (hero, shipping, policies) |
| `ShippingRule` | Dynamic shipping rules based on PIN codes |
| `InventoryMovement` | Audit trail of stock changes (sale, restock, etc.) |
| `InventoryReservation` | Cart/checkout reservation management |
| `OutboxEvent` | Email delivery queue with deduplication and retries |
| `EmailLog` | Delivery logs with provider message IDs |
| `AuditLog` | Security audit trail for admin actions |
| `Cart` | User/guest shopping cart with expiration and status |

### 3.2 API Updates (storefront.routes.js)
- `GET /api/products` → MongoDB query with filters (category, search, sort), excludes quarantined
- `GET /js/products.js` → JSONP response with MongoDB products + settings
- `GET /api/storefront` → MongoDB settings + non-sample reviews
- `GET /api/health` → Liveness probe (new)
- `GET /api/ready` → Database readiness probe (new)
- Graceful 503 responses when database disconnected
- No fallback to JSON files

---

## 4. Testing Results

> **Note:** These are manual endpoint checks, **not** an automated test suite. No automated tests
> exist yet (spec §1.9) — see "Known Limitations". They are *not* claimed as passing automated tests.

### Liveness / readiness (manual, 2026-12-15)
```json
GET /api/health → {"ok":true,"status":"healthy",...}
GET /api/ready  → {"ok":true,"database":"connected",...}
```

### API Products Response
- `GET /api/products` returns **22 active products** (excludes the 33 quarantined)
- Includes product variants, pricing in paise, inventory data

---

## 5. Next Steps for Full Implementation

The owner scoped this pass to **corrections only**, so the items below remain open:

1. **§1.7 API gaps** — `GET /api/products/:slug`, `GET /api/categories`, pagination, price/size/colour filters not yet implemented.
2. **§1.9 Automated tests** — no test framework wired up; product-schema validation, migration idempotency, concurrency, JSON-404, and session-persistence tests still need to be written against an isolated DB.
3. **Admin panel** — still reads/writes JSON; needs MongoDB-backed admin CRUD.
4. **Backend cart** — cart management API (POST/DELETE) not implemented.
5. **Order lifecycle** — cancel/return/refund endpoints not implemented.

---

## 6. Files Created/Modified

### Created
- `backend/models/Product.js`
- `backend/models/Category.js`
- `backend/models/Coupon.js`
- `backend/models/Review.js`
- `backend/models/StoreSettings.js`
- `backend/models/ShippingRule.js`
- `backend/models/InventoryMovement.js`
- `backend/models/InventoryReservation.js`
- `backend/models/OutboxEvent.js`
- `backend/models/EmailLog.js`
- `backend/models/AuditLog.js`
- `backend/models/Cart.js`
- `backend/scripts/migrate-catalog-to-mongo.js`
- `backend/scripts/inspect-products.js`
- `backend/scripts/verify-migration.js`
- `backend/scripts/quarantine-demos.js`
- `backend/PRODUCT_MIGRATION_REVIEW.csv`

### Modified
- `backend/server.js` — Persistent sessions, health/readiness endpoints, request ID tracing
- `backend/middleware/upload.js` — Magic-byte validation
- `backend/routes/auth.routes.js` — Login rate limiting
- `backend/routes/storefront.routes.js` — MongoDB-backed APIs
- `backend/models/Product.js` — Added `sizes`/`colors` arrays (restore frontend contract broken by variant-only storage)
- `backend/package.json` — Added `connect-mongo`
- `backend/PRODUCT_MIGRATION_REVIEW.csv` — Regenerated with corrected classifications + `sku`/`reason` columns
- `STEP_1_REPORT.md` — Corrected counts (22/33), reviews (0), and test framing; recorded owner decisions

---

## 7. Known Limitations

1. **Fabricated ratings retained.** Per the owner's 2026-12-15 decision, seed `rating`/`reviewCount`
   values remain displayed on the storefront even though the `Review` collection holds 0 records.
   Spec §1.2 recommends against this; it is documented as a deliberate owner choice.
2. **Uncertain products published.** The 13 Unsplash "Uncertain" items are `active` per the owner's
   decision; the 5 `tee/hoodie/jeans` items remain quarantined pending review.
3. **No automated tests.** Spec §1.9 test suite not yet written (out of scope this pass).
4. **Catalog API gaps.** No `/api/products/:slug`, `/api/categories`, pagination, or price/size/colour
   filters yet (out of scope this pass).
5. **Admin & cart still JSON/file-based** in places; full MongoDB-backed admin CRUD and cart API are
   later phases.

---

*Note: Step 1 verification was performed against the live MongoDB Atlas cluster (`swah.cjznl9l.mongodb.net`).*