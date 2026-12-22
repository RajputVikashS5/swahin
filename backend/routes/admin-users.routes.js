const express = require('express');
const mongoose = require('mongoose');
const { requirePermission } = require('../middleware/permissions');
const User = require('../models/User');
const Role = require('../models/Role');
const AuditLog = require('../models/AuditLog');

const router = express.Router();
const dbReady = () => mongoose.connection.readyState === 1;

/**
 * GET /api/admin/users
 * List admin accounts (users with isAdmin or a role)
 */
router.get('/users', requirePermission('admin.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const users = await User.find({ $or: [{ isAdmin: true }, { role: { $ne: null } }] })
      .populate('role')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      admins: users.map(u => ({
        id: u._id,
        googleId: u.googleId,
        email: u.email,
        name: u.name,
        isAdmin: u.isAdmin,
        role: u.role ? { slug: u.role.slug, name: u.role.name, permissions: u.role.permissions } : null,
        isLocked: u.isLocked,
        lastActivity: u.lastActivity,
        lastLogin: u.loginHistory && u.loginHistory.length > 0
          ? u.loginHistory[u.loginHistory.length - 1]
          : null,
        createdAt: u.createdAt
      }))
    });
  } catch (e) {
    console.error('Admin users list error:', e);
    res.status(500).json({ error: 'Could not load admin users.' });
  }
});

/**
 * POST /api/admin/users
 * Create/invite an admin account (verified Google account required)
 */
router.post('/users', requirePermission('roles.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { email, roleSlug } = req.body || {};
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }

    // Look up user by email
    let user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      // Auto-create placeholder for invited user
      user = new User({
        email: email.toLowerCase(),
        googleId: 'invite-' + email.toLowerCase(),
        isAdmin: true,
        name: email.split('@')[0],
      });
    }

    // Assign role if provided
    if (roleSlug) {
      const role = await Role.findOne({ slug: roleSlug });
      if (!role) return res.status(404).json({ error: 'Role not found' });
      user.role = role._id;
    }

    user.isAdmin = true;
    await user.save();

    // Audit log
    await AuditLog.create({
      action: 'admin.invite',
      entity: 'User',
      entityId: user._id.toString(),
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { email: user.email, roleSlug }
    }).catch(() => {});

    res.json({
      ok: true,
      admin: {
        id: user._id,
        email: user.email,
        isAdmin: user.isAdmin,
        role: roleSlug
      }
    });
  } catch (e) {
    console.error('Admin create error:', e);
    res.status(500).json({ error: 'Could not create admin.' });
  }
});

/**
 * PATCH /api/admin/users/:id/role
 * Assign a role to an admin account
 */
router.patch('/users/:id/role', requirePermission('roles.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { roleSlug } = req.body || {};
    if (!roleSlug) return res.status(400).json({ error: 'roleSlug is required.' });

    const role = await Role.findOne({ slug: roleSlug });
    if (!role) return res.status(404).json({ error: 'Role not found' });

    // Prevent removing the final active Super Admin
    const targetUser = await User.findById(req.params.id).populate('role');
    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    if (role.slug !== 'super-admin' && targetUser.role && targetUser.role.slug === 'super-admin') {
      const superAdminCount = await User.countDocuments({
        role: targetUser.role._id,
        isLocked: false
      });
      if (superAdminCount <= 1) {
        return res.status(400).json({ error: 'Cannot change role of the final active Super Admin.' });
      }
    }

    targetUser.role = role._id;
    targetUser.isAdmin = true;
    await targetUser.save();

    // Audit log
    await AuditLog.create({
      action: 'admin.role_change',
      entity: 'User',
      entityId: req.params.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { targetEmail: targetUser.email, roleSlug }
    }).catch(() => {});

    res.json({ ok: true, user: { id: targetUser._id, email: targetUser.email, roleSlug } });
  } catch (e) {
    console.error('Role assignment error:', e);
    res.status(500).json({ error: 'Could not assign role.' });
  }
});

/**
 * PATCH /api/admin/users/:id/suspend
 * Suspend or activate an admin account
 */
router.patch('/users/:id/suspend', requirePermission('admin.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { isLocked } = req.body || {};
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Prevent suspending the final active Super Admin
    if (isLocked === true) {
      const superAdminCount = await User.countDocuments({
        isAdmin: true,
        role: user.role,
        isLocked: false
      });
      const hasSuperRole = user.role && (await Role.findById(user.role).lean())?.name === 'Super Admin';
      if (hasSuperRole && superAdminCount <= 1) {
        return res.status(400).json({ error: 'Cannot suspend the final active Super Admin.' });
      }
    }

    user.isLocked = isLocked;
    user.lockedUntil = isLocked ? null : user.lockedUntil;
    await user.save();

    // Audit log
    await AuditLog.create({
      action: isLocked ? 'admin.suspend' : 'admin.activate',
      entity: 'User',
      entityId: req.params.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { targetEmail: user.email }
    }).catch(() => {});

    res.json({ ok: true, user: { id: user._id, isLocked: user.isLocked } });
  } catch (e) {
    console.error('Suspend error:', e);
    res.status(500).json({ error: 'Could not update account status.' });
  }
});

/**
 * POST /api/admin/users/:id/revoke-session
 * Revoke a user's active session
 */
router.post('/users/:id/revoke-session', requirePermission('admin.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Remove all active sessions for this user from MongoDB session store
    const uid = String(user._id);
    const sessionsCol = mongoose.connection.collection('sessions');
    const delResult = await sessionsCol.deleteMany({
      $or: [
        { 'session.passport.user': uid },
        { session: { $regex: `"passport":\\s*\\{"user":\\s*"${uid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"` } }
      ]
    });

    await User.findByIdAndUpdate(uid, { lastActivity: null, sessionStarted: null });

    await AuditLog.create({
      action: 'admin.revoke_session',
      entity: 'User',
      entityId: uid,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { targetEmail: user.email, deletedSessions: delResult.deletedCount }
    }).catch(() => {});

    res.json({ ok: true, message: 'Session revoked for user', deletedSessions: delResult.deletedCount });
  } catch (e) {
    res.status(500).json({ error: 'Could not revoke session.' });
  }
});

/**
 * GET /api/admin/roles
 * List all roles
 */
router.get('/roles', requirePermission('roles.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const roles = await Role.find().sort({ priority: -1, name: 1 }).lean();
    res.json({ roles });
  } catch (e) {
    console.error('Roles list error:', e);
    res.status(500).json({ error: 'Could not load roles.' });
  }
});

/**
 * POST /api/admin/roles
 * Create a custom role
 */
router.post('/roles', requirePermission('roles.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { name, description, permissions, priority } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Role name is required.' });

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const role = new Role({
      name,
      slug,
      description,
      permissions,
      priority: priority || 0,
      isSystem: false,
      createdBy: req.user.email
    });

    await role.save();

    // Audit log
    await AuditLog.create({
      action: 'role.create',
      entity: 'Role',
      entityId: role._id.toString(),
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { name, permissionCount: (permissions || []).length }
    }).catch(() => {});

    res.json({ ok: true, role });
  } catch (e) {
    console.error('Role create error:', e);
    res.status(500).json({ error: 'Could not create role.' });
  }
});

/**
 * PATCH /api/admin/roles/:id
 * Update role permissions
 */
router.patch('/roles/:id', requirePermission('roles.manage'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const { permissions, description, priority } = req.body || {};
    const update = {};
    if (permissions !== undefined) update.permissions = permissions;
    if (description !== undefined) update.description = description;
    if (priority !== undefined) update.priority = priority;
    update.updatedBy = req.user.email;

    const role = await Role.findByIdAndUpdate(req.params.id, { $set: update }, { new: true });
    if (!role) return res.status(404).json({ error: 'Role not found' });

    // Audit log
    await AuditLog.create({
      action: 'role.update',
      entity: 'Role',
      entityId: req.params.id,
      userId: req.user._id?.toString() || req.user.id,
      userEmail: req.user.email,
      details: { role: role.name, updatedFields: Object.keys(update) }
    }).catch(() => {});

    res.json({ ok: true, role });
  } catch (e) {
    console.error('Role update error:', e);
    res.status(500).json({ error: 'Could not update role.' });
  }
});

/**
 * GET /api/admin/audit-logs
 * View admin activity audit logs
 */
router.get('/audit-logs', requirePermission('audit.read'), async (req, res) => {
  try {
    if (!dbReady()) return res.status(503).json({ error: 'Database unavailable.' });

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const filter = {};
    if (req.query.action) filter.action = req.query.action;
    if (req.query.entity) filter.entity = req.query.entity;

    const [logs, total] = await Promise.all([
      AuditLog.find(filter).sort({ timestamp: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      AuditLog.countDocuments(filter)
    ]);

    res.json({ logs, page, total, pages: Math.ceil(total / limit) });
  } catch (e) {
    console.error('Audit logs error:', e);
    res.status(500).json({ error: 'Could not load audit logs.' });
  }
});

module.exports = router;