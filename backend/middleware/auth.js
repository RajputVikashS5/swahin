// Authentication guards with session timeout management
const User = require('../models/User');

// Session configuration from environment variables
const SESSION_CONFIG = {
  CUSTOMER_INACTIVITY: parseInt(process.env.SESSION_CUSTOMER_INACTIVITY || '3600000'), // 60 minutes
  ADMIN_INACTIVITY: parseInt(process.env.SESSION_ADMIN_INACTIVITY || '900000'), // 15 minutes
  ADMIN_MAX_SESSION: parseInt(process.env.SESSION_ADMIN_MAX_DURATION || '28800000'), // 8 hours
  REMEMBER_ME_DURATION: parseInt(process.env.SESSION_REMEMBER_ME_DURATION || '2592000000') // 30 days
};

console.log('Session Configuration Loaded:', {
  customerInactivity: `${SESSION_CONFIG.CUSTOMER_INACTIVITY / 60000} minutes`,
  adminInactivity: `${SESSION_CONFIG.ADMIN_INACTIVITY / 60000} minutes`,
  adminMaxSession: `${SESSION_CONFIG.ADMIN_MAX_SESSION / 3600000} hours`,
  rememberMeDuration: `${SESSION_CONFIG.REMEMBER_ME_DURATION / (24 * 3600000)} days`
});

/**
 * Middleware to check and enforce session timeout
 * Applies different timeout rules for customers vs admins
 */
async function checkSessionTimeout(req, res, next) {
  // Skip if user is not authenticated
  if (!req.user) return next();

  try {
    const user = await User.findById(req.user.id);

    // User deleted or not found
    if (!user) {
      return req.logout((err) => {
        if (err) console.error('Logout error:', err);
        return res.status(401).json({
          error: 'Session expired: User account not found',
          requireLogin: true
        });
      });
    }

    const now = Date.now();
    const lastActivity = user.lastActivity ? new Date(user.lastActivity).getTime() : now;
    const sessionStarted = user.sessionStarted ? new Date(user.sessionStarted).getTime() : now;

    const timeSinceActivity = now - lastActivity;
    const sessionDuration = now - sessionStarted;

    // Log session activity for debugging (only log at intervals to avoid spam)
    if (timeSinceActivity % 300000 < 5000) { // Log every 5 minutes approximately
      console.log(`[SESSION] User: ${user.email} | Activity: ${Math.floor(timeSinceActivity / 60000)}min | Session: ${Math.floor(sessionDuration / 60000)}min | isAdmin: ${user.isAdmin}`);
    }

    // ===== ADMIN SESSION CHECKS =====
    if (user.isAdmin) {
      // Check 1: Admin max session duration (8 hours)
      if (sessionDuration > SESSION_CONFIG.ADMIN_MAX_SESSION) {
        console.warn(`⏱️ [ADMIN_MAX_SESSION] Admin ${user.email} session expired after ${Math.floor(sessionDuration / 3600000)} hours`);

        await User.findByIdAndUpdate(user.id, {
          lastActivity: null,
          sessionStarted: null
        }).catch(err => console.error('Update error:', err));

        return req.logout((err) => {
          if (err) console.error('Logout error:', err);
          return res.status(401).json({
            error: 'Admin session expired after 8 hours. Please sign in again for security.',
            requireLogin: true,
            reason: 'max_session_duration'
          });
        });
      }

      // Check 2: Admin inactivity timeout (15 minutes)
      if (timeSinceActivity > SESSION_CONFIG.ADMIN_INACTIVITY) {
        console.warn(`⏱️ [ADMIN_INACTIVITY] Admin ${user.email} session timed out after ${Math.floor(timeSinceActivity / 60000)} minutes of inactivity`);

        await User.findByIdAndUpdate(user.id, {
          lastActivity: null,
          sessionStarted: null
        }).catch(err => console.error('Update error:', err));

        return req.logout((err) => {
          if (err) console.error('Logout error:', err);
          return res.status(401).json({
            error: 'Admin session timed out due to inactivity. Please sign in again.',
            requireLogin: true,
            reason: 'inactivity_timeout',
            inactiveFor: Math.floor(timeSinceActivity / 60000)
          });
        });
      }
    }
    // ===== CUSTOMER SESSION CHECKS =====
    else {
      // Skip inactivity check if "Remember Me" is enabled
      if (!user.rememberMe) {
        // Check: Customer inactivity timeout (60 minutes)
        if (timeSinceActivity > SESSION_CONFIG.CUSTOMER_INACTIVITY) {
          console.warn(`⏱️ [CUSTOMER_INACTIVITY] Customer ${user.email} session timed out after ${Math.floor(timeSinceActivity / 60000)} minutes of inactivity`);

          await User.findByIdAndUpdate(user.id, {
            lastActivity: null,
            sessionStarted: null
          }).catch(err => console.error('Update error:', err));

          return req.logout((err) => {
            if (err) console.error('Logout error:', err);
            return res.status(401).json({
              error: 'Your session has expired due to inactivity. Please sign in again.',
              requireLogin: true,
              reason: 'inactivity_timeout',
              inactiveFor: Math.floor(timeSinceActivity / 60000)
            });
          });
        }
      } else {
        // With Remember Me, check only the remember me duration (30 days)
        const rememberMeStart = user.sessionStarted ? new Date(user.sessionStarted).getTime() : now;
        const timeSinceSessionStart = now - rememberMeStart;

        if (timeSinceSessionStart > SESSION_CONFIG.REMEMBER_ME_DURATION) {
          console.warn(`⏱️ [REMEMBER_ME_EXPIRED] Remember me session expired for ${user.email} after ${Math.floor(timeSinceSessionStart / (24 * 3600000))} days`);

          await User.findByIdAndUpdate(user.id, {
            lastActivity: null,
            sessionStarted: null,
            rememberMe: false
          }).catch(err => console.error('Update error:', err));

          return req.logout((err) => {
            if (err) console.error('Logout error:', err);
            return res.status(401).json({
              error: 'Your remember me session has expired. Please sign in again.',
              requireLogin: true,
              reason: 'remember_me_expired'
            });
          });
        }
      }
    }

    // Update last activity timestamp for all active sessions
    await User.findByIdAndUpdate(user.id, {
      lastActivity: new Date()
    }).catch(err => console.error('Activity update error:', err));

    // Refresh req.user with updated data
    req.user = user;

    next();
  } catch (error) {
    console.error('⚠️ Session timeout check error:', error.message);
    // Don't block on error, let the request continue
    next();
  }
}

/**
 * Requires a signed-in Google user. Used to gate order placement and customer features.
 */
function requireUser(req, res, next) {
  if (req.user) return next();
  return res.status(401).json({
    error: 'Please sign in with Google to continue.',
    requireLogin: true
  });
}

/**
 * Requires a signed-in Google user whose account is on the admin allowlist.
 * Applies stricter session timeouts.
 */
function requireAdmin(req, res, next) {
  if (req.user && req.user.isAdmin) return next();

  if (req.user) {
    console.warn(`⚠️ [UNAUTHORIZED_ADMIN_ACCESS] User ${req.user.email} attempted admin access without permission`);
  }

  return res.status(401).json({
    error: req.user
      ? 'Your Google account is not authorized for admin access.'
      : 'Admin sign-in required. Use an authorized Google account.',
    requireLogin: !req.user
  });
}

/**
 * Initialize session for a newly authenticated user
 */
async function initializeSession(userId, rememberMe = false, req = null) {
  try {
    const sessionDuration = rememberMe
      ? SESSION_CONFIG.REMEMBER_ME_DURATION
      : (8 * 60 * 60 * 1000); // 8 hours for regular session

    await User.findByIdAndUpdate(userId, {
      lastActivity: new Date(),
      sessionStarted: new Date(),
      rememberMe: rememberMe
    });

    // Extend the session cookie lifetime when Remember Me is enabled
    if (req && req.session && rememberMe) {
      req.session.cookie.maxAge = SESSION_CONFIG.REMEMBER_ME_DURATION;
      if (req.session.cookie.originalMaxAge === undefined) {
        req.session.cookie.originalMaxAge = req.session.cookie.maxAge;
      }
    }

    return sessionDuration;
  } catch (error) {
    console.error('❌ Failed to initialize session:', error.message);
    return 8 * 60 * 60 * 1000; // Default 8 hours
  }
}

/**
 * Get session info for a user (useful for frontend)
 */
async function getSessionInfo(userId) {
  try {
    const user = await User.findById(userId);
    if (!user) return null;

    const now = Date.now();
    const lastActivity = user.lastActivity ? new Date(user.lastActivity).getTime() : now;
    const sessionStarted = user.sessionStarted ? new Date(user.sessionStarted).getTime() : now;

    const timeSinceActivity = now - lastActivity;
    const sessionDuration = now - sessionStarted;

    const timeoutDuration = user.isAdmin
      ? SESSION_CONFIG.ADMIN_INACTIVITY
      : SESSION_CONFIG.CUSTOMER_INACTIVITY;

    return {
      userId,
      email: user.email,
      isAdmin: user.isAdmin,
      rememberMe: user.rememberMe,
      lastActivity: user.lastActivity,
      sessionStarted: user.sessionStarted,
      timeSinceActivity: Math.floor(timeSinceActivity / 1000), // in seconds
      sessionDuration: Math.floor(sessionDuration / 1000), // in seconds
      timeoutIn: Math.floor((timeoutDuration - timeSinceActivity) / 1000), // in seconds
      willTimeout: timeSinceActivity > timeoutDuration * 0.8 // Warning threshold at 80%
    };
  } catch (error) {
    console.error('Error getting session info:', error);
    return null;
  }
}

module.exports = {
  checkSessionTimeout,
  requireUser,
  requireAdmin,
  initializeSession,
  getSessionInfo,
  SESSION_CONFIG
};