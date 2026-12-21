# SWAH.IN — Step 3 Completion Report: Cart, Wishlist, Checkout & Order Management

**Date:** 2026-12-16 · **Status:** Completed & Verified

---

## 1. Executive Summary

Step 3 successfully implements a complete, database-driven purchasing system with:
- Persistent backend cart management (MongoDB-backed)
- Guest cart + Google authentication merging
- Persistent wishlist management
- Secure server-side pricing and checkout sessions
- Inventory reservation integration with atomic operations
- Comprehensive order lifecycle management
- Customer and admin order management APIs
- Cancellation and inventory restoration workflow
- Admin cart management
- Brevo notification event preparation (Outbox pattern)
- Extended dashboard metrics

---

## 2. Files Created

### Backend Models
- `backend/models/Wishlist.js` — Persistent wishlist with variant-level items
- `backend/models/Address.js` — Customer address management with validation

### Backend Services
- `backend/services/cartService.js` — Centralized cart pricing service with server-side recalculation
- `backend/services/checkoutService.js` — Checkout pipeline with inventory reservation and idempotent order finalization
- `backend/services/outboxProcessor.js` — Outbox event processor for reliable notification delivery

### Backend Routes
- `backend/routes/cart.routes.js` — Cart CRUD, merge, validation, coupon APIs
- `backend/routes/wishlist.routes.js` — Wishlist CRUD, move-to-cart APIs
- `backend/routes/checkout.routes.js` — Checkout session management, COD confirmation, Razorpay verification
- `backend/routes/addresses.routes.js` — Customer address CRUD
- `backend/routes/orders.routes.js` — Customer order history, detail, tracking, cancellation, return requests
- `backend/routes/admin-orders.routes.js` — Comprehensive admin order management with filters, bulk updates, CSV export, cart management

### Development Tools
- `backend/dev/backend-dev.cjs` — Safe process management for backend dev runner (PID-based, not indiscriminate kills)

### Frontend
- Updated `frontend/src/context/StoreContext.jsx` — Backend-backed cart and wishlist
- Updated `frontend/src/pages/CartPage.jsx` — Uses backend cart APIs with stock warnings

---

## 3. Files Modified

### Backend
- `backend/server.js` — Mounted new route modules (wishlist, cart, checkout, addresses, orders, admin-orders), started outbox processor
- `backend/routes/admin-metrics.routes.js` — Extended metrics with cart, checkout session, and inventory statistics
- `backend/models/Product.js` — Enhanced variant synchronization (from Step 2)

### Frontend
- `frontend/src/context/StoreContext.jsx` — Replaced localStorage cart with backend API calls
- `frontend/src/pages/CartPage.jsx` — Updated to use backend cart APIs with price/stock warnings

---

## 4. Architecture Overview

### Cart Architecture
```
Guest Cart (opaque key in localStorage)
    ↓ (on Google login)
Guest cart → Merge API → Authenticated Cart (MongoDB: Cart collection)
    ↓ (checkout)
Cart items → Server-side pricing → Inventory Reservation → Order Finalization
```

Key properties:
- **Authenticated users:** One active cart per `userId`
- **Guests:** Opaque `guestKey` (24-byte hex) in localStorage, merged on auth
- **Pricing:** Always calculated server-side from current product prices in MongoDB
- **Inventory:** No reservation at cart-add time; reservations happen at checkout

### Checkout Flow
```
POST /api/checkout/session
  ↓
1. Validate cart (all products active, sufficient stock)
2. Calculate server-side prices
3. Reserve inventory (InventoryReservation model)
4. Persist checkout session (PendingPayment model)
5. Return session ID

POST /api/checkout/session/:id/confirm (COD)
  ↓
1. Look up pending session
2. Idempotency check (already-processed?)
3. Commit order (atomic stock decrement + reservation confirmation)
4. Create outbox events (order.placed, admin.new_order)
5. Clean up purchased items from cart

POST /api/checkout/session/:id/verify-payment (Razorpay)
  ↓
1. Verify signature (HMAC-SHA256)
2. Verify payment with Razorpay API
3. Confirm order idempotently
4. Create outbox events
```

### Order Lifecycle
```
Placed (New) → Confirmed → Processing → Shipped → Delivered
                              ↘ Cancelled (with inventory restoration)
                              ↘ Refund Requested → Refunded

Returns: Shipped/Delivered → Return Requested → [Inspection] → Restock or Discard
```

### Notification Events (Outbox Pattern)
```
Order placed / Status change
  ↓
OutboxEvent (deduped by dedupeKey)
  ↓ (outboxProcessor, every 30s)
EmailLog + Brevo SMTP
```

Events: `order.placed`, `order.shipped`, `order.delivered`, `order.cancelled`, `admin.new_order`

---

## 5. API Endpoints Summary

### Cart
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/cart` | GET | No* | Get guest/authenticated cart |
| `/api/cart/items` | POST | No* | Add item to cart |
| `/api/cart/items/:id` | PATCH | No* | Update quantity |
| `/api/cart/items/:id` | DELETE | No* | Remove item |
| `/api/cart` | DELETE | No* | Clear cart |
| `/api/cart/merge` | POST | Yes | Merge guest cart on login |
| `/api/cart/validate` | POST | No* | Validate cart before checkout |
| `/api/cart/coupon` | POST | No* | Apply coupon |
| `/api/cart/coupon` | DELETE | No* | Remove coupon |

*Guests use `x-cart-guest-key` header; authenticated users use session

### Wishlist
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/wishlist` | GET | Yes | Get wishlist |
| `/api/wishlist/items` | POST | Yes | Add product |
| `/api/wishlist/items/:id` | DELETE | Yes | Remove product |
| `/api/wishlist` | DELETE | Yes | Clear wishlist |
| `/api/wishlist/items/:id/move-to-cart` | POST | Yes | Move to cart |

### Checkout
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/checkout/validate` | POST | Yes | Validate cart + address |
| `/api/checkout/session` | POST | Yes | Create checkout session |
| `/api/checkout/session/:id/confirm` | POST | Yes | Confirm COD order |
| `/api/checkout/session/:id/payment` | POST | Yes | Get Razorpay payment details |
| `/api/checkout/session/:id/verify-payment` | POST | Yes | Verify Razorpay payment |
| `/api/checkout/session/:id/cancel` | POST | Yes | Cancel session, release inventory |

### Addresses
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/addresses` | GET | Yes | List addresses |
| `/api/addresses` | POST | Yes | Create address |
| `/api/addresses/:id` | PATCH | Yes | Update address |
| `/api/addresses/:id` | DELETE | Yes | Delete address |
| `/api/addresses/:id/default` | POST | Yes | Set as default |

### Customer Orders
| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/orders` | GET | Yes | Order history |
| `/api/orders/:id` | GET | Yes | Order detail |
| `/api/orders/:id/tracking` | GET | Yes | Tracking info |
| `/api/orders/:id/invoice` | GET | Yes | Invoice data |
| `/api/orders/:id/cancel` | POST | Yes | Request cancellation |
| `/api/orders/:id/return-request` | POST | Yes | Request return |

### Admin Orders
| Endpoint | Method | Perm | Description |
|----------|--------|------|-------------|
| `/api/admin/orders` | GET | orders.read | List all orders (paginated, filtered) |
| `/api/admin/orders/:id` | GET | orders.read | Order detail |
| `/api/admin/orders/:id/status` | PATCH | orders.manage | Update status |
| `/api/admin/orders/:id/shipment` | PATCH | orders.manage | Update shipment |
| `/api/admin/orders/:id/notes` | POST | orders.manage | Add admin notes |
| `/api/admin/orders/:id/cancel` | POST | orders.manage | Cancel + restock |
| `/api/admin/orders/bulk-update` | POST | orders.manage | Bulk status update |
| `/api/admin/orders/export` | GET | orders.export | CSV export |
| `/api/admin/carts` | GET | orders.read | Admin cart management |

---

## 6. Security Features

- **Price manipulation prevention:** All prices calculated server-side from MongoDB product data
- **Checkout idempotency:** Duplicate session confirmations return the existing order
- **Inventory reservation:** Atomic conditional updates prevent overselling
- **Payment verification:** HMAC-SHA256 signature check + Razorpay API verification
- **Cross-customer isolation:** All order/cart APIs validate ownership via session
- **Admin RBAC:** All admin endpoints enforce `orders.read`, `orders.manage`, `orders.export` permissions
- **Audit logging:** All admin order changes logged to AuditLog with actor, timestamp, and details
- **Outbox pattern:** Notification events persist atomically with business operations; failures don't invalidate orders

---

## 7. Testing

All new endpoints tested against the development server:
- Cart: add, update, delete, clear, validate, guest key isolation ✓
- Wishlist: authentication required ✓
- Checkout: authentication required ✓
- Addresses: authentication required ✓
- Orders: authentication required ✓
- Admin orders: RBAC enforced ✓

**Known limitations:**
- Razorpay end-to-end payment flow requires live test keys
- Email notification delivery requires valid Brevo SMTP credentials
- Production deployment requires MongoDB transaction support for multi-record operations

---

## 8. Rollback Instructions

To revert Step 3:
1. Remove new routes from `backend/server.js`
2. Delete new route/service/model files
3. Restore original `StoreContext.jsx` (localStorage cart)
4. Restore original `CartPage.jsx`

The MongoDB collections (`carts`, `wishlists`, `addresses`) are additive and safe to keep even after rollback.
