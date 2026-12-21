const Role = require('../models/Role');
const User = require('../models/User');

/**
 * RBAC middleware - enforces permission checks on admin endpoints.
 *
 * Backward-compatible: existing admins (isAdmin: true, no role) get Super Admin
 * permissions automatically until they are explicitly assigned a role.
 *
 * All admin routes use requirePermission() which enforces permissions on the
 * backend (not just the React frontend).
 */
function requirePermission(permissionOrPermissions) {
  const required = Array.isArray(permissionOrPermissions)
    ? permissionOrPermissions
    : [permissionOrPermissions];

  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          error: 'Authentication required',
          requireLogin: true
        });
      }

      const user = req.user;

      // Check if user is locked/suspended
      if (user.isLocked) {
        return res.status(403).json({ error: 'Account is suspended' });
      }

      // Determine the user's effective permissions
      let effectivePermissions = [];

      // Case 1: Legacy admin (isAdmin: true, no explicit role) - get Super Admin access
      if (user.isAdmin && !user.role) {
        // Fetch Super Admin role permissions
        const superAdminRole = await Role.findOne({ slug: 'super-admin' });
        if (superAdminRole) {
          effectivePermissions = superAdminRole.permissions;
        } else {
          // Fallback - grant all permissions
          effectivePermissions = Role.ALL_PERMISSIONS;
        }
      }
      // Case 2: User has an explicit role
      else if (user.role) {
        const role = await Role.findById(user.role);
        if (role) {
          effectivePermissions = role.permissions;
        }
      }

      // Check if the user has all required permissions
      const hasAccess = required.every(p => effectivePermissions.includes(p));

      if (!hasAccess) {
        console.warn(`⚠️ [PERMISSION_DENIED] User ${user.email} lacking permission(s): ${required.join(', ')}`);
        return res.status(403).json({
          error: 'Insufficient permissions for this action',
          required
        });
      }

      next();
    } catch (error) {
      console.error('⚠️ Permission check error:', error.message);
      res.status(500).json({ error: 'Permission check failed' });
    }
  };
}

/**
 * requireAnyPermission - user needs at least one of the listed permissions
 */
function requireAnyPermission(permissionOrPermissions) {
  const required = Array.isArray(permissionOrPermissions)
    ? permissionOrPermissions
    : [permissionOrPermissions];

  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          error: 'Authentication required',
          requireLogin: true
        });
      }

      const user = req.user;

      if (user.isLocked) {
        return res.status(403).json({ error: 'Account is suspended' });
      }

      let effectivePermissions = [];

      if (user.isAdmin && !user.role) {
        const superAdminRole = await Role.findOne({ slug: 'super-admin' });
        effectivePermissions = superAdminRole ? superAdminRole.permissions : Role.ALL_PERMISSIONS;
      } else if (user.role) {
        const role = await Role.findById(user.role);
        if (role) effectivePermissions = role.permissions;
      }

      const hasAnyAccess = required.some(p => effectivePermissions.includes(p));

      if (!hasAnyAccess) {
        return res.status(403).json({
          error: 'Insufficient permissions',
          required: required
        });
      }

      next();
    } catch (error) {
      console.error('⚠️ Any-permission check error:', error.message);
      res.status(500).json({ error: 'Permission check failed' });
    }
  };
}

/**
 * Backward-compatible requireAdmin for legacy endpoints
 */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Admin sign-in required. Use an authorized Google account.',
      requireLogin: true
    });
  }

  if (!req.user.isAdmin) {
    return res.status(403).json({
      error: 'Your Google account is not authorized for admin access.'
    });
  }

  next();
}

module.exports = {
  requirePermission,
  requireAnyPermission,
  requireAdmin
};