# SWAH.IN — Credential Rotation & Security Guide

> **Security Notice:** The previously tracked `.env.production` file contained live production credentials. Those credentials must be treated as **compromised** and rotated immediately according to this guide.

---

## 1. Credentials to Rotate

### 1.1 MongoDB Atlas Database Credentials
- **Where configured:** `.env`, `backend/.env`, and previously `.env.production` (`MONGODB_URI`)
- **Action:**
  1. Log into MongoDB Atlas Dashboard (https://cloud.mongodb.com).
  2. Go to **Database Access** → Edit/Reset the database user password.
  3. Go to **Network Access** → Verify IP allowlist (add Hostinger production IP or `0.0.0.0/0` if dynamic).
  4. Update `MONGODB_URI` in production environment variables (`mongodb+srv://<user>:<new-password>@cluster0.xxxxx.mongodb.net/swah_store?retryWrites=true&w=majority`).
- **Impact:** Brief connection drop during database user update; backend reconnects automatically with retry logic.

### 1.2 Razorpay Payment Gateway Keys
- **Where configured:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
- **Action:**
  1. Log into Razorpay Dashboard (https://dashboard.razorpay.com).
  2. Navigate to **Settings** → **API Keys** → Regenerate Test/Live Key.
  3. Update `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in production `.env`.
  4. If webhooks are configured, update the webhook secret in Razorpay dashboard and backend.
- **Impact:** In-flight checkout orders during key regeneration may fail payment verification; customers can retry.

### 1.3 Google OAuth 2.0 Client Credentials
- **Where configured:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (and `_DEV` counterparts)
- **Action:**
  1. Go to Google Cloud Console (https://console.cloud.google.com/apis/credentials).
  2. Select the OAuth 2.0 Client ID → Click **Reset Secret** or create a new OAuth Client ID.
  3. Ensure Authorized redirect URI matches exactly (`https://swah.in/api/auth/google/callback`).
  4. Update `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in production `.env`.
- **Impact:** Active user sessions signed in via Google will be required to re-authenticate on next request.

### 1.4 Session Secret
- **Where configured:** `SESSION_SECRET`
- **Action:**
  1. Generate a new cryptographically secure secret:
     ```bash
     node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
     ```
  2. Update `SESSION_SECRET` in production `.env`.
- **Impact:** Invalidates all existing active user sessions (forced re-login). Necessary security hygiene after credential exposure.

### 1.5 Brevo SMTP / Transactional Email Credentials
- **Where configured:** `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASS`, `EMAIL_FROM`
- **Action:**
  1. Log into Brevo Dashboard (https://app.brevo.com).
  2. Go to **SMTP & API** → **SMTP Keys** → Delete old key and generate a new SMTP key.
  3. Update `EMAIL_SMTP_PASS` in production `.env`.
- **Impact:** Temporary interruption to transactional email delivery during update.

---

## 2. Verification Steps after Rotation

1. Start the backend with updated production `.env`:
   ```bash
   cd backend && npm start
   ```
2. Check health and readiness endpoints:
   - `GET http://localhost:3000/api/health` → should return `{ ok: true, status: 'healthy', ... }`
   - `GET http://localhost:3000/api/ready` → should return `{ ok: true, database: 'connected', ... }`
3. Test Google OAuth login flow.
4. Test order placement (COD).
5. Run the email test script:
   ```bash
   node backend/test-email-service.js your-email@domain.com
   ```

---

## 3. Git History Remediation Plan (Recommended)

Because `.env.production` was previously committed to git history, simply untracking it leaves it accessible in past commits.

1. **Option A (Standard & Safe):** Rotate all leaked credentials immediately (as detailed in Section 1). Once rotated, old commits in git history contain dead credentials that are useless to attackers. This is the safest approach for production teams without risking developer workflow disruption.
2. **Option B (History Scrubbing via BFG / git-filter-repo):** If required by strict security policy, rewrite git history to purge `.env.production` across all commits, followed by a force push (`git push origin --force --all`). *Warning:* Disrupts all other contributors working on the repository.
