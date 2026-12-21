const mongoose = require('mongoose');

const inventoryReservationSchema = new mongoose.Schema(
  {
    cartId: { type: String, required: true, index: true },
    userId: { type: String, index: true }, // Null for guest carts
    items: [{
      productId: { type: String, required: true },
      quantity: { type: Number, required: true, min: 1 },
      reserved: { type: Number, default: 0, min: 0 }
    }],
    expiresAt: { type: Date, required: true },
    status: { type: String, enum: ['active', 'released', 'confirmed', 'expired'], default: 'active' },
    releasedAt: { type: Date },
    confirmedOrderId: { type: String, default: null }
  },
  { timestamps: true }
);

// Index for sweeper queries; auto-delete only already-released records after 7 days
// so active expired reservations are never deleted before reserved stock is released.
inventoryReservationSchema.index({ status: 1, expiresAt: 1 });
inventoryReservationSchema.index({ releasedAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

module.exports = mongoose.model('InventoryReservation', inventoryReservationSchema);