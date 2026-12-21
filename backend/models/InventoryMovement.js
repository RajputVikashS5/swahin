const mongoose = require('mongoose');

const inventoryMovementSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true, index: true },
    event: { type: String, enum: ['sale', 'restock', 'return', 'damage', 'adjustment', 'reservation', 'reservation_expired', 'reservation_released'], required: true },
    quantity: { type: Number, required: true },
    reference: { type: String, default: '' }, // Order ID or reference
    updatedBy: { type: String, default: 'system' }, // Admin email or 'system'
    timestamp: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

// Index for querying movement history
inventoryMovementSchema.index({ productId: 1, timestamp: -1 });

module.exports = mongoose.model('InventoryMovement', inventoryMovementSchema);