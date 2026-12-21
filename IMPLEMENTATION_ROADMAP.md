# SWAH.IN E-commerce Platform Enhancement Roadmap

## Overview
This document outlines a phased implementation plan for enhancing the SWAH.IN e-commerce platform. The plan addresses critical gaps in order management, email confirmations, account security, and session management.

## Security Configuration Requirements
Based on provided specifications:

| Configuration | Required Value | Purpose |
|---------------|----------------|---------|
| Access token expiry | 15 minutes | Short-lived sessions for security |
| Refresh token expiry | 7 days | Allow session renewal without re-login |
| Remember me expiry | 30 days | Extended login for convenience |
| Customer inactivity timeout | 60 minutes | Auto-logout after 1 hour of inactivity |
| Admin inactivity timeout | 15 minutes | Stricter timeout for sensitive admin access |
| Admin maximum session | 8 hours | Force re-authentication after 8 hours |

## Phase 1: Critical Infrastructure (Week 1)

### 1.1 Email Notification System (Priority: CRITICAL)
**Problem:** Customers receive no order confirmation emails
**Estimated Time:** 4-6 hours

#### Implementation Steps:
1. **Setup Email Service Provider (Brevo)**
   - The email service is **Brevo** (formerly Sendinblue) via SMTP (not Resend).
   - Create an SMTP key: Brevo Dashboard → Transactional Email → SMTP Keys.
   - Verify a sending address (e.g. `support@swah.in`).

2. **Environment Configuration**
   ```bash
   # Add to backend/.env
   BREVO_SMTP_HOST=smtp-relay.brevo.com
   BREVO_SMTP_PORT=587
   EMAIL_SMTP_USER=support@swah.in       # SMTP username = your Brevo account email
   EMAIL_SMTP_PASS=xsmtps-xxxx...        # SMTP KEY (starts with xsmtps-)
   EMAIL_FROM=support@swah.in
   EMAIL_FROM_NAME=SWAH.IN
   ```

3. **Email Service Module (already implemented)**
   - File: `backend/utils/emailService.js`
   - Sends via `nodemailer` + Brevo SMTP; `sendOrderConfirmation()` wired to the
     COD and Razorpay order endpoints. See `backend/test-email-service.js` to test.

4. **Integrate with Order Creation**
   - COD order endpoint (`/api/orders`) fires `sendOrderConfirmation()` after commit.
   - Razorpay verification path does the same.

5. **Email Templates & Error Handling**
   - Confirmation template in `emailService.js`; email failures are logged but do not
     fail the order (non-blocking).

### 1.2 Session Security Implementation
**Problem:** No session timeout management
**Estimated Time:** 3-4 hours

#### Implementation Steps:
1. **Update User Model**
   ```javascript
   // Add to models/User.js
   lastActivity: { type: Date, default: Date.now }
   sessionStarted: { type: Date, default: Date.now }
   rememberMe: { type: Boolean, default: false }
   refreshToken: { type: String, default: null }
   refreshTokenExpiry: { type: Date, default: null }
   ```

2. **Create Session Middleware**
   - File: `middleware/sessionTimeout.js`
   - Function: `checkSessionTimeout()`
   - Apply different timeouts for customers vs admins

3. **Update Authentication Flow**
   - Initialize session on login
   - Update last activity on each request
   - Handle session expiry with proper messages

4. **Environment Configuration**
   ```bash
   # Add to .env
   SESSION_CUSTOMER_INACTIVITY=3600000      # 60 minutes
   SESSION_ADMIN_INACTIVITY=900000          # 15 minutes
   SESSION_ADMIN_MAX_DURATION=28800000      # 8 hours
   SESSION_REMEMBER_ME_DURATION=2592000000  # 30 days
   ```

## Phase 2: Enhanced Order Management (Week 2)

### 2.1 Order Status Workflow
**Estimated Time:** 6-8 hours

#### Implementation Steps:
1. **Update Order Model**
   ```javascript
   // Add to models/Order.js
   statusHistory: [{
     status: String,
     timestamp: { type: Date, default: Date.now },
     note: String,
     updatedBy: String  // admin email
   }]
   trackingNumber: String
   carrier: String
   estimatedDelivery: Date
   cancelledReason: String
   ```

2. **Admin API Endpoints**
   ```javascript
   // File: server.js
   PUT /api/admin/orders/:orderId/status  // Update status
   PUT /api/admin/orders/:orderId/tracking  // Add tracking
   GET /api/admin/orders/pending  // Get pending orders
   ```

3. **Status Email Notifications**
   - Integration with email service
   - Templates for each status change

4. **Admin UI Enhancements**
   - Status update interface
   - Bulk order actions
   - Search and filtering

### 2.2 Inventory Management
**Estimated Time:** 3-4 hours

#### Implementation Steps:
1. **Update Product Model**
   ```javascript
   // Enhance data/products.json or create MongoDB model
   lowStockThreshold: Number
   inventoryHistory: [{
     event: String,  // 'sale', 'restock', 'return', 'damage'
     quantity: Number,
     timestamp: Date,
     reference: String  // order ID
   }]
   ```

2. **Low Stock Alerts**
   - Email notifications to admin
   - Dashboard warnings

3. **Inventory Reservation**
   - Hold stock during checkout
   - Release after timeout

## Phase 3: User Experience Improvements (Week 3)

### 3.1 Account Management
**Estimated Time:** 8-10 hours

#### Implementation Steps:
1. **Profile Editing**
   ```javascript
   // server.js
   PUT /api/user/profile  // Update profile
   ```

2. **Order Tracking Enhancement**
   - Status badges with color coding
   - Order timeline view
   - Tracking number links

3. **Account Deletion**
   - GDPR compliance
   - Anonymize order history
   - Prevent deletion with pending orders

4. **Remember Me Feature**
   - Checkbox on login page
   - 30-day session extension

### 3.2 Customer Notifications
**Estimated Time:** 4-6 hours

#### Implementation Steps:
1. **Email Templates**
   - Welcome email (first login)
   - Password reset (if added)
   - Account security alerts

2. **Abandoned Cart Recovery**
   - 24-hour reminder email
   - Cart persistence across sessions

3. **Review Requests**
   - Post-delivery email
   - Rating system integration

## Phase 4: Security & Polish (Week 4)

### 4.1 Advanced Security
**Estimated Time:** 10-12 hours

#### Implementation Steps:
1. **CSRF Protection**
   ```bash
   npm install csurf
   ```
   - Apply to state-changing routes

2. **Enhanced Rate Limiting**
   - Different limits per endpoint
   - IP-based blocking for suspicious activity

3. **Security Logging**
   ```javascript
   // Add to User model
   loginAttempts: [{
     ip: String,
     timestamp: Date,
     success: Boolean,
     userAgent: String
   }]
   ```

4. **Session Management Dashboard**
   - View active sessions
   - Logout from all devices
   - Device/location tracking

### 4.2 Performance & Monitoring
**Estimated Time:** 4-6 hours

#### Implementation Steps:
1. **Error Tracking**
   - Centralized error logging
   - Alert system for critical errors

2. **Performance Monitoring**
   - Response time tracking
   - Database query optimization

3. **Backup System**
   - Automated database backups
   - Disaster recovery plan

## Implementation Priority Matrix

### CRITICAL (Implement Immediately)
1. ✅ Email confirmation system
2. ✅ Session timeout management
3. ✅ Basic order status workflow

### HIGH PRIORITY (Week 1-2)
4. Enhanced order status emails
5. Inventory management
6. Profile editing

### MEDIUM PRIORITY (Week 3)
7. Remember me feature
8. Account deletion
9. Security logging

### LOW PRIORITY (Week 4)
10. Abandoned cart emails
11. Advanced security features
12. Performance monitoring

## Technical Dependencies

### NPM Packages (email)
```bash
# Email via Brevo SMTP
npm install nodemailer
```

> **Note (2026-12):** The original plan proposed Resend + `csurf` + refresh tokens.
> What was actually built uses **Brevo SMTP** (`nodemailer`), **express-session** with
> `connect-mongo`, and Google OAuth 2.0 (no refresh-token flow). See `backend/utils/emailService.js`.

### Environment Variables to Add
```bash
# Email Configuration (Brevo SMTP)
BREVO_SMTP_HOST=smtp-relay.brevo.com
BREVO_SMTP_PORT=587
EMAIL_SMTP_USER=support@swah.in
EMAIL_SMTP_PASS=xsmtps-xxxxxxxx
EMAIL_FROM=support@swah.in
EMAIL_FROM_NAME=SWAH.IN

# Session Configuration
SESSION_CUSTOMER_INACTIVITY=3600000
SESSION_ADMIN_INACTIVITY=900000
SESSION_ADMIN_MAX_DURATION=28800000
SESSION_REMEMBER_ME_DURATION=2592000000

# Security
ENABLE_SESSION_TIMEOUT=true
LOG_SECURITY_EVENTS=true
CSRF_SECRET=your_csrf_secret
```

## Testing Strategy

### Unit Tests
1. **Email Service**
   - Template rendering
   - API integration
   - Error handling

2. **Session Management**
   - Timeout calculations
   - Admin vs customer differences
   - Remember me functionality

3. **Order Workflow**
   - Status transitions
   - Email triggers
   - Inventory updates

### Integration Tests
1. **End-to-End Order Flow**
   - Login → Add to cart → Checkout → Email
   - Status updates → Email notifications

2. **Security Tests**
   - Session timeout behavior
   - CSRF protection
   - Rate limiting

### Manual Testing Checklist
- [ ] Order confirmation emails received
- [ ] Session times out after inactivity
- [ ] Admin session stricter than customer
- [ ] Status updates trigger emails
- [ ] Profile editing works
- [ ] Account deletion anonymizes data
- [ ] Remember me extends session

## Deployment Plan

### Staging Environment
1. Create separate MongoDB database
2. Configure test email domain
3. Test all new features
4. Load testing

### Production Deployment
1. **Phase 1 Deployment**
   - Email system only
   - Monitor for 24 hours

2. **Phase 2 Deployment**
   - Session management
   - Order enhancements
   - Monitor for 48 hours

3. **Phase 3 & 4 Deployment**
   - User experience features
   - Security enhancements
   - Gradual rollout

### Rollback Plan
1. Keep previous version backups
2. Database migration scripts
3. Feature flags for new functionality

## Success Metrics

### Business Metrics
1. **Email Open Rate:** > 40% for order confirmations
2. **Order Completion Rate:** Increase from current baseline
3. **Customer Support Tickets:** Reduction in "Where's my order?" queries

### Technical Metrics
1. **Email Delivery Rate:** > 95%
2. **Session Timeout Accuracy:** Within ±5 minutes
3. **API Response Time:** < 200ms for order endpoints
4. **Error Rate:** < 0.1% for critical paths

### Security Metrics
1. **Failed Login Attempts:** Monitor for spikes
2. **Session Hijacking Attempts:** Zero incidents
3. **CSRF Attacks Blocked:** All attempts

## Risk Mitigation

### Technical Risks
1. **Email Service Downtime**
   - Fallback to queue system
   - Retry mechanism
   - Admin notification

2. **Session Data Loss**
   - Regular backups
   - Graceful degradation
   - User-friendly error messages

3. **Performance Impact**
   - Load testing
   - Database indexing
   - Caching strategy

### Business Risks
1. **Order Loss During Transition**
   - Dual-write during migration
   - Comprehensive testing
   - Manual verification

2. **Customer Confusion**
   - Clear communication
   - Help documentation
   - Support team training

## Maintenance Plan

### Regular Tasks
1. **Daily**
   - Check email delivery reports
   - Monitor error logs
   - Verify backup completion

2. **Weekly**
   - Review security logs
   - Clean up old sessions
   - Update dependencies

3. **Monthly**
   - Performance review
   - Security audit
   - User feedback analysis

### Monitoring Setup
1. **Application Monitoring**
   - Uptime monitoring
   - Error tracking (Sentry/LogRocket)
   - Performance metrics

2. **Business Monitoring**
   - Order volume trends
   - Email engagement metrics
   - Customer satisfaction

## Documentation Updates

### Required Documentation
1. **Admin Guide**
   - How to update order status
   - How to view customer sessions
   - How to manage inventory

2. **Technical Documentation**
   - API endpoints
   - Database schema
   - Deployment process

3. **Troubleshooting Guide**
   - Common issues and solutions
   - Support contact information
   - Emergency procedures

## Next Steps

### Immediate Actions (Today) — *done*
1. [x] Create a Brevo SMTP key (email provider is Brevo, not Resend)
2. [x] Create `backend/utils/emailService.js`
3. [x] Implement basic order confirmation
4. [x] Create session timeout middleware (`middleware/auth.js`)
5. [x] Test with sample orders

### Week 1 Goals
1. [ ] Complete Phase 1 implementation
2. [ ] Test email delivery
3. [ ] Verify session timeouts
4. [ ] Deploy to staging

### Week 2-4 Goals
1. [ ] Implement remaining phases
2. [ ] Comprehensive testing
3. [ ] User acceptance testing
4. [ ] Production deployment

## Contact & Support

### Technical Support
- **Primary Contact:** [Your Name]
- **Backup Contact:** [Team Member]
- **Emergency Contact:** [After Hours]

### Vendor Support
- **Brevo (email):** https://www.brevo.com
- **MongoDB Atlas:** https://support.mongodb.com
- **Razorpay:** https://razorpay.com/support

### Escalation Path
1. Developer → Team Lead → CTO
2. Business Owner → Product Manager → CEO
3. Customer Support → Operations → Management

---
*Document Version: 1.0*
*Last Updated: 2026-12-13*
*Next Review Date: 2027-01-13*