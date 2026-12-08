// Authentication guards. With passport sessions, req.user is the deserialized
// User document (from the database) on any request where the visitor is signed in.

// Requires a signed-in Google user. Used to gate order placement.
function requireUser(req, res, next) {
  if (req.user) return next();
  return res.status(401).json({ error: 'Please sign in with Google to continue.', requireLogin: true });
}

// Requires a signed-in Google user whose account is on the admin allowlist.
function requireAdmin(req, res, next) {
  if (req.user && req.user.isAdmin) return next();
  return res.status(401).json({
    error: req.user
      ? 'Your Google account is not authorized for admin access.'
      : 'Admin sign-in required. Use an authorized Google account.',
  });
}

module.exports = { requireUser, requireAdmin };
