const mongoose = require('mongoose');

const roleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: '' },
    permissions: [{ type: String }], // Array of permission strings
    isSystem: { type: Boolean, default: false }, // System roles cannot be deleted
    priority: { type: Number, default: 0 }, // Higher priority = more permissions
    createdBy: { type: String, default: 'system' },
    updatedBy: { type: String, default: 'system' }
  },
  { timestamps: true }
);

// Default permissions list for reference
roleSchema.statics.ALL_PERMISSIONS = [
  // Admin management
  'admin.read',
  'admin.manage',
  'roles.read',
  'roles.manage',
  // Product management
  'products.read',
  'products.create',
  'products.update',
  'products.archive',
  'products.publish',
  'products.import',
  'products.export',
  // Category management
  'categories.manage',
  // Inventory management
  'inventory.read',
  'inventory.adjust',
  'inventory.export',
  // Order management
  'orders.read',
  'orders.manage',
  'orders.export',
  // Customer management
  'customers.read',
  'customers.manage',
  // Reports, analytics & expenses
  'reports.read',
  'analytics.read',
  'analytics.sales',
  'analytics.financial',
  'analytics.products',
  'analytics.inventory',
  'analytics.customers',
  'analytics.marketing',
  'analytics.tax',
  'analytics.export',
  'expenses.read',
  'expenses.create',
  'expenses.update',
  'expenses.approve',
  'settings.manage',
  'notifications.manage',
  // Audit
  'audit.read'
];

// Predefined system roles
roleSchema.statics.SYSTEM_ROLES = [
  {
    name: 'Super Admin',
    slug: 'super-admin',
    description: 'Full access to all administrative functions',
    permissions: roleSchema.statics.ALL_PERMISSIONS,
    isSystem: true,
    priority: 100
  },
  {
    name: 'Store Manager',
    slug: 'store-manager',
    description: 'Manage store operations, products, orders, and inventory',
    permissions: [
      'admin.read',
      'products.read', 'products.create', 'products.update', 'products.archive', 'products.publish', 'products.import', 'products.export',
      'categories.manage',
      'inventory.read', 'inventory.adjust', 'inventory.export',
      'orders.read', 'orders.manage', 'orders.export',
      'customers.read', 'customers.manage',
      'reports.read',
      'analytics.read', 'analytics.sales', 'analytics.products', 'analytics.inventory', 'analytics.customers', 'analytics.export',
      'expenses.read',
      'settings.manage',
      'notifications.manage',
      'audit.read'
    ],
    isSystem: true,
    priority: 80
  },
  {
    name: 'Product Manager',
    slug: 'product-manager',
    description: 'Manage product catalog and categories',
    permissions: [
      'admin.read',
      'products.read', 'products.create', 'products.update', 'products.archive', 'products.publish', 'products.import', 'products.export',
      'categories.manage',
      'inventory.read',
      'reports.read'
    ],
    isSystem: true,
    priority: 60
  },
  {
    name: 'Inventory Manager',
    slug: 'inventory-manager',
    description: 'Manage inventory levels and stock movements',
    permissions: [
      'admin.read',
      'products.read',
      'inventory.read', 'inventory.adjust', 'inventory.export',
      'reports.read'
    ],
    isSystem: true,
    priority: 50
  },
  {
    name: 'Order Manager',
    slug: 'order-manager',
    description: 'Manage orders and customer communications',
    permissions: [
      'admin.read',
      'products.read',
      'orders.read', 'orders.manage',
      'customers.read', 'customers.manage',
      'notifications.manage',
      'reports.read'
    ],
    isSystem: true,
    priority: 50
  },
  {
    name: 'Customer Support',
    slug: 'customer-support',
    description: 'View and manage customer accounts and orders',
    permissions: [
      'admin.read',
      'products.read',
      'orders.read',
      'customers.read', 'customers.manage',
      'notifications.manage'
    ],
    isSystem: true,
    priority: 30
  },
  {
    name: 'Marketing Manager',
    slug: 'marketing-manager',
    description: 'Manage coupons, featured products, and promotions',
    permissions: [
      'admin.read',
      'products.read', 'products.update', 'products.publish',
      'orders.read',
      'customers.read',
      'reports.read',
      'notifications.manage'
    ],
    isSystem: true,
    priority: 30
  }
];

// Static method to initialize system roles
roleSchema.statics.initializeSystemRoles = async function() {
  for (const roleData of this.SYSTEM_ROLES) {
    await this.findOneAndUpdate(
      { slug: roleData.slug },
      { $setOnInsert: roleData },
      { upsert: true, new: true }
    );
  }
};

// Method to check if role has a permission
roleSchema.methods.hasPermission = function(permission) {
  return this.permissions.includes(permission);
};

// Method to add permission
roleSchema.methods.addPermission = function(permission) {
  if (!this.permissions.includes(permission)) {
    this.permissions.push(permission);
  }
};

// Method to remove permission
roleSchema.methods.removePermission = function(permission) {
  this.permissions = this.permissions.filter(p => p !== permission);
};

module.exports = mongoose.model('Role', roleSchema);