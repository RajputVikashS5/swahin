# Phase 2 — Order Management Enhancements

**Status: Implemented & functionally verified (2026-12-13)**

Phase 2 adds a real order status workflow and inventory management on top of the
Phase 1 email + session foundation. Everything was smoke-tested against the live
server (port 3999) with dev-admin auth: routes register, DB writes round-trip,
and order updates succeed even when SMTP is down (email is non-blocking).

---

## What was built

### 2.1 Order Status Workflow

**Backend (`server.js`)**
- `PUT /api/admin/orders/:orderId/status` — change status, append to `statusHistory`,
  store tracking/carrier/est-delivery, and email the customer (non-blocking).
  - Valid statuses: `New, Confirmed, Processing, Shipped, Delivered,
    Cancelled, Refund Requested, Refunded`
  - Every transition is recorded with `{status, timestamp, note, updatedBy}`
- `GET /api/admin/orders/pending` — orders in `New/Confirmed/Processing`
- New orders now seed a `statusHistory` entry (`Order placed` by `system`)

**Admin UI (`js/admin.js`, `admin.html`, `css/admin.css`)**
- Each order card now shows a **color-coded status badge** alongside the payment badge
- **Status controls** on every card:
  - Status dropdown (all 8 states)
  - Tracking # + Carrier inputs
  - "Update & notify" button → calls the status endpoint, refreshes the list
- **Status history timeline** (expandable per order) with timestamps, notes, and who changed it
- "Sold past stock" flag on orders that oversold (`inventoryWarning`)
- Auto est. delivery (+3 days) when you mark an order Shipped with a tracking number

### 2.2 Inventory Management

**Backend (`server.js`)**
- `POST /api/admin/products/:id/restock` — add units, reset `stockStatus`, log a `restock` event
- `GET /api/admin/inventory-alerts?threshold=5` — out-of-stock + low-stock products
- `POST /api/admin/inventory-alerts/send` — email the low-stock list to `ADMIN_ALERT_EMAIL`
- `commitOrder` now logs a `sale` event per product and keeps `stockStatus` in sync
  (Out of stock / Low stock / In stock), capping `inventoryHistory` at 20 entries

**Admin UI**
- New **Inventory Alerts** card in the Orders tab: live low/out-of-stock list,
  inline restock (qty + Restock button), and an "Email stock alert" button

**Email (`utils/emailService.js`)**
- New `sendInventoryAlertEmail(products)` — warning-styled HTML sent to `ADMIN_ALERT_EMAIL`

---

## Verified (against live server)

| Check | Result |
|-------|--------|
| Server boots with Phase 2 code | ✓ |
| MongoDB connects | ✓ |
| All 5 admin routes registered (401 unauthenticated) | ✓ |
| Dev-admin login + `isAdmin:true` | ✓ |
| `/inventory-alerts` returns real low-stock data | ✓ |
| `/orders/pending` returns real orders with tracking fields | ✓ |
| Status update writes DB + appends `statusHistory` | ✓ |
| Order updates even when SMTP is broken (non-blocking) | ✓ |

Test order `SW48707477` was toggled Confirmed → New during verification; two
`statusHistory` entries remain on that dev order (harmless).

---

## New / changed env vars

```bash
# .env (added in Phase 2)
ADMIN_ALERT_EMAIL=swahin247@gmail.com   # target for stock alerts; empty disables
STOREFRONT_URL=http://localhost:3000    # base URL used in email links
```
Also mirrored into `.env.example`.

---

## Bug fixed from Phase 1

- `/api/payments/razorpay/order` had a broken email call referencing undefined
  `draft`/`order` (would 502 every request). Removed.
- Prepaid confirmation email now fires in `/api/payments/razorpay/verify`
  after the order is committed (correct point in the payment flow).

---

## Files touched

| File | Change |
|------|--------|
| `server.js` | status/pending/restock/inventory-alerts endpoints; inventory event logging in `commitOrder`; status history seed; Razorpay email fix |
| `utils/emailService.js` | `sendInventoryAlertEmail` |
| `models/Order.js` | (Phase 1) statusHistory, tracking, carrier, estimatedDelivery, cancelledReason |
| `js/admin.js` | status controls + timeline, inventory alerts, restock, email-alert button |
| `admin.html` | Inventory Alerts card |
| `css/admin.css` | status badges, controls, timeline, inventory rows |
| `.env` / `.env.example` | `ADMIN_ALERT_EMAIL`, `STOREFRONT_URL` |

---

## Suggested next (Phase 3)

1. **Customer-facing order tracking** on `profile.html` — show status timeline +
   tracking link (data already exists on the Order model).
2. **Profile editing + Remember Me** (session fields are already in the User model).
3. **Account deletion** (GDPR anonymization).
4. **Abandoned-cart email** (needs a scheduled job + a cart record in the DB).
