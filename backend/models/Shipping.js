const mongoose = require('mongoose');

/**
 * Shipment model — tracks delivery of orders.
 * Shipment status is independent of order and payment status.
 */
const shipmentSchema = new mongoose.Schema(
  {
    // Unique human-readable shipment ID (AWB-like)
    shipmentId: { type: String, required: true, unique: true, index: true },
    orderId: { type: String, required: true, index: true },
    userId: { type: String, index: true, default: null },

    // Shipping provider
    provider: { type: String, default: 'manual' },
    carrier: { type: String, default: '' },
    awbNumber: { type: String, default: '', index: true },
    trackingNumber: { type: String, default: '', index: true },
    trackingUrl: { type: String, default: '' },

    // Shipping address snapshot (immutable)
    shippingAddress: {
      name: String,
      phone: String,
      line1: String,
      line2: String,
      landmark: String,
      city: String,
      state: String,
      pin: { type: String, match: /^[0-9]{6}$/ },
      country: String,
    },

    // Financial snapshot
    shippingCharge: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'INR' },

    // Delivery zone info
    deliveryZone: { type: String, default: '' },
    codEligible: { type: Boolean, default: true },

    // Status
    status: {
      type: String,
      enum: [
        'pending',           // Order placed, shipment not created
        'ready_to_ship',     // Order confirmed, shipment ready
        'packed',            // Items packed
        'dispatched',        // Handed over to carrier
        'in_transit',        // In transit
        'out_for_delivery',  // Out for delivery
        'delivered',         // Successfully delivered
        'delivery_failed',   // Delivery attempt failed
        'delivery_rescheduled', // Delivery rescheduled
        'rto_initiated',     // Return to origin initiated
        'rto_in_transit',    // Return to origin in transit
        'rto_delivered',     // Return to origin delivered
        'cancelled',         // Shipment cancelled
      ],
      default: 'pending',
      index: true,
    },

    // Estimated delivery date
    estimatedDelivery: { type: Date, default: null },
    actualDelivery: { type: Date, default: null },

    // Delivery attempts
    deliveryAttemptCount: { type: Number, default: 0, min: 0 },
    lastDeliveryAttempt: { type: Date, default: null },
    failureReason: { type: String, default: '' },

    // Timeline history
    statusHistory: [{
      status: { type: String, required: true },
      timestamp: { type: Date, default: Date.now },
      note: { type: String, default: '' },
      updatedBy: { type: String, default: '' },
    }],

    // Admin notes (internal, not exposed to customers)
    adminNotes: [{
      note: String,
      by: String,
      timestamp: { type: Date, default: Date.now },
    }],

    // Timestamps
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Indexes for efficient queries
shipmentSchema.index({ userId: 1, status: 1 });
shipmentSchema.index({ orderId: 1 }, { unique: true });

// Instance method to update status with history
shipmentSchema.methods.updateStatus = async function(newStatus, actor, note) {
  if (!this.statusHistory) this.statusHistory = [];
  this.statusHistory.push({
    status: newStatus,
    timestamp: new Date(),
    note: note || '',
    updatedBy: actor || '',
  });
  this.status = newStatus;
  this.updatedAt = new Date();
  if (newStatus === 'delivered') this.actualDelivery = new Date();
  await this.save();
  return this;
};

module.exports = mongoose.model('Shipping', shipmentSchema);