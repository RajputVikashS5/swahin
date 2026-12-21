# STEP 2 Implementation Plan

## Phase A - Verification (Completed)
- [x] Verified MongoDB is authoritative catalog
- [x] Verified no static product fallback in frontend
- [x] Verified public APIs exclude quarantined products
- [x] Verified product IDs and order references preserved
- [x] Verified persistent sessions (connect-mongo)
- [x] Verified health/readiness endpoints
- [x] Verified credentials no longer tracked

## Phase B - Product Data Consistency
- [ ] Make variants the authoritative source for inventory/pricing
- [ ] Add pre-save hooks to sync sizes/colors from variants
- [ ] Add methods for variant-level operations
- [ ] Verify all 55 products compatible

## Phase C - Admin RBAC
- [ ] Extend User model with roles/permissions
- [ ] Create Role model with permission definitions
- [ ] Implement permission middleware
- [ ] Admin user management APIs (list, invite, assign role, suspend)
- [ ] Protect all admin endpoints with permissions
- [ ] Audit all role/permission changes

## Phase D - Admin Product Management
- [ ] GET /api/admin/products (paginated, filtered)
- [ ] GET /api/admin/products/:id
- [ ] POST /api/admin/products (create with variants)
- [ ] PATCH /api/admin/products/:id (update with variant sync)
- [ ] POST /api/admin/products/:id/archive
- [ ] POST /api/admin/products/:id/restore
- [ ] POST /api/admin/products/:id/publish
- [ ] POST /api/admin/products/:id/unpublish
- [ ] POST /api/admin/products/:id/duplicate
- [ ] POST /api/admin/products/bulk-update
- [ ] POST /api/admin/products/import (CSV/JSON)
- [ ] GET /api/admin/products/export (CSV/JSON)
- [ ] Frontend: Product table with search, pagination, filters
- [ ] Frontend: Product create/edit form with variant editor
- [ ] Frontend: Image upload, preview, ordering

## Phase E - Quarantined Product Management
- [ ] GET /api/admin/products/quarantined
- [ ] GET /api/admin/products/quarantined/:id
- [ ] POST /api/admin/products/quarantined/:id/approve
- [ ] POST /api/admin/products/quarantined/:id/reject
- [ ] Frontend: Quarantined products tab with review workflow

## Phase F - Category Management
- [ ] Category CRUD APIs
- [ ] Subcategory management
- [ ] Category reordering
- [ ] Move products between categories
- [ ] Frontend: Category management UI

## Phase G - Product Image Management
- [ ] Multiple image upload
- [ ] Image ordering/reordering
- [ ] Primary image selection
- [ ] Image validation (already have magic-byte)
- [ ] Safe filename handling
- [ ] Reference validation (don't delete referenced images)

## Phase H - Inventory Management
- [ ] InventoryService with atomic operations
- [ ] Stock addition/reduction/correction
- [ ] Reservation management
- [ ] InventoryMovement audit trail
- [ ] Low-stock threshold per variant
- [ ] Reservation expiration with idempotent release

## Phase I - Admin Inventory Interface
- [ ] GET /api/admin/inventory (paginated, filtered)
- [ ] POST /api/admin/inventory/adjust
- [ ] GET /api/admin/inventory/movements/:productId
- [ ] CSV export
- [ ] Frontend: Inventory table with adjustments

## Phase J - Database-Driven Admin Dashboard
- [ ] Dashboard metrics API
- [ ] Revenue calculations (only paid/confirmed)
- [ ] Date filters
- [ ] Real aggregations, no fabricated data

## Phase K - Admin Interface Improvements
- [ ] Responsive sidebar navigation
- [ ] Reusable components (DataTable, Forms, Modals, Toasts)
- [ ] Permission-based UI hiding
- [ ] Loading/error/empty states

## Phase L - Security & Audit Logging
- [ ] Expand AuditLog for all admin actions
- [ ] CSRF protection for state-changing requests
- [ ] Rate limiting on admin endpoints
- [ ] Input validation
- [ ] Object-level authorization

## Phase M - Automated Testing
- [ ] Unit tests for models, services
- [ ] Integration tests for APIs
- [ ] Frontend component tests
- [ ] E2E tests for critical flows

## Phase N - Documentation
- [ ] STEP_2_REPORT.md
- [ ] ADMIN_MANAGEMENT_GUIDE.md
- [ ] RBAC_PERMISSIONS.md
- [ ] PRODUCT_MANAGEMENT_GUIDE.md
- [ ] INVENTORY_MANAGEMENT_GUIDE.md
- [ ] API_DOCUMENTATION.md
- [ ] Updated DATABASE_SCHEMA.md
- [ ] Updated IMPLEMENTATION_PROGRESS.md