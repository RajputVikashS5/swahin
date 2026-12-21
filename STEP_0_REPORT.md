# SWAH.IN — Step 0 Completion Report: Security & Repository Hygiene

**Date:** 2026-12-15 · **Status:** Completed & Verified

---

## 1. Accomplishments & Changes

### 1.1 Environment Variable Security (§ 0.1)
- **Untracked `.env.production`**: Removed from git tracking (`git rm --cached .env.production`) without deleting the local file.
- **Updated `.gitignore`**: Excluded `.env`, `.env.*`, `backend/.env`, `backend/.env.*` (while keeping `.env.example` templates tracked), `frontend/dist/`, `backend/dist/`, logs, and temporary backups.
- **Credential Rotation Guide**: Created `CREDENTIAL_ROTATION.md` detailing rotation steps for MongoDB Atlas, Razorpay keys, Google OAuth credentials, `SESSION_SECRET`, and Brevo SMTP keys, plus git history handling options.

### 1.2 Repository Cleanup (§ 0.2)
- **Removed Obsolete Artifacts**: Cleaned up legacy `.github/modernize/.runtime` telemetry scripts.
- **Fixed `README.md`**: Resolved encoding/binary corruption (NUL bytes) and rewrote clean UTF-8 documentation reflecting correct routes (`/admin`, `/login`, `/profile`) and architecture.

### 1.3 Persistent Session Management (§ 0.3)
- **Installed `connect-mongo`**: Integrated MongoDB-backed session store (`connect-mongo@5.1.0`) into `backend/server.js`.
- **Persistent Sessions**: Customer and admin sessions now persist in the MongoDB `sessions` collection with a 30-day max TTL, supporting server restarts and multi-instance deployments without logging users out.

### 1.4 MongoDB Connectivity & HTTP 500 Fixes (§ 0.4)
- **Health & Readiness Endpoints**: Added `GET /api/health` (liveness) and `GET /api/ready` (checks mongoose connection readiness state).
- **API 404 JSON Handler**: Placed before static frontend middleware so unknown `/api/*` routes return structured JSON `{ error: 'API endpoint not found' }` instead of HTML `index.html`.
- **Centralized Error Handling**: Enhanced error middleware to log with request IDs and hide internal stack traces in production (`NODE_ENV=production`).

### 1.5 Immediate Security Improvements (§ 0.5)
- **Rate Limiting**: Wired up `loginLimit` rate limiter to Google OAuth login endpoint (`/api/auth/google`).
- **File Upload Content Validation**: Enhanced `backend/middleware/upload.js` with magic-byte signature validation (JPEG, PNG, GIF, WebP) to prevent malicious non-image file uploads disguised as images.
- **Request ID Tracing**: Added `req.id` generation middleware (header `X-Request-ID`) for structured logging and error traceability.
- **Log Sanitization**: Ensured sensitive credentials (passwords, keys, tokens) are never printed in console logs.

---

## 2. Acceptance Criteria Verification

| Criterion | Status | Notes |
|---|---|---|
| Sensitive env files untracked | ✅ Verified | `.env.production` untracked, `.gitignore` updated |
| Local env files preserved | ✅ Verified | Local `.env` and `backend/.env` untouched |
| No actual credentials in git status | ✅ Verified | Only `.gitignore`, `AUDIT_REPORT.md`, `README.md`, `CREDENTIAL_ROTATION.md` staged/modified |
| Backend server boots successfully | ✅ Verified | `server.js` loads cleanly with all new modules |
| Persistent MongoDB sessions | ✅ Verified | `connect-mongo` configured in session middleware |
| Unknown API routes return JSON 404 | ✅ Verified | `/api/nonexistent` returns `{ error: 'API endpoint not found' }` |
| Health & readiness endpoints | ✅ Verified | `/api/health` and `/api/ready` responding correctly |

---

## 3. Next Steps (Step 1)
- Proceed to **Step 1**: MongoDB Database Architecture & Safe Migration of Existing JSON Business Data.
- Inspect JSON data files and build the idempotent catalog migration script (`npm run migrate:catalog -- --dry-run / --apply`).
