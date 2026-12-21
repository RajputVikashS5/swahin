const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true }, // e.g., 'order.status_update', 'product.create'
    entity: { type: String, required: true }, // e.g., 'Order', 'Product'
    entityId: { type: String, default: '' },
    userId: { type: String, index: true },
    userEmail: { type: String, index: true },
    ip: { type: String, default: '' },
    details: { type: Object, default: {} },
    timestamp: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

module.exports = mongoose.model('AuditLog', auditLogSchema);