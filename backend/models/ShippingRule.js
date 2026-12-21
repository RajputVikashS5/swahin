const mongoose = require('mongoose');

const shippingRuleSchema = new mongoose.Schema(
  {
    prefix: { type: String, required: true, default: '', index: true }, // Empty prefix = default rule
    charge: { type: Number, required: true, min: 0 },
    label: { type: String, default: 'Standard shipping' },
    active: { type: Boolean, default: true },
    deliveryZone: { type: String, default: 'default' },
    codEligible: { type: Boolean, default: true },
    estimatedDeliveryDays: { type: Number, default: 3, min: 0 },
    handlingCharge: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ShippingRule', shippingRuleSchema);