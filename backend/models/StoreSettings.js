const mongoose = require('mongoose');
const Mixed = mongoose.Schema.Types.Mixed;

const storeSettingsSchema = new mongoose.Schema(
  {
    heroImage: { type: String, default: '' },
    backgroundImage: { type: String, default: '' },
    heroEyebrow: { type: String, default: '' },
    heroTitle: { type: String, default: '' },
    heroDescription: { type: String, default: '' },
    shippingRules: [{ type: Object }], // [{ prefix: string, charge: number, label: string }]
    freeShippingAbove: { type: Number, default: 1999 },
    categories: { type: Mixed, default: [] },
    subcategories: { type: Mixed, default: [] },
    catalog: { type: Mixed, default: {} },
    catalogImages: { type: Mixed, default: {} },
    catalogTypes: { type: Mixed, default: {} },
    shippingCost: { type: Number, default: 99 },
    currency: { type: String, default: 'INR' },
    locale: { type: String, default: 'en-IN' },

    // Delivery zone & serviceability management
    deliveryZones: [{
      type: new mongoose.Schema(
        {
          zoneName: { type: String, required: true },
          pinPrefix: { type: String, default: '' }, // 1-3 digit prefix, empty = default
          states: [{ type: String }],
          cities: [{ type: String }],
          active: { type: Boolean, default: true },
          codEligible: { type: Boolean, default: true },
          freeShippingAbove: { type: Number, default: null }, // override global threshold
          estimatedDeliveryDays: { type: Number, default: 3 },
          handlingCharge: { type: Number, default: 0, min: 0 }
        },
        { _id: false }
      )
    }],
    defaultDeliveryDays: { type: Number, default: 3 },
    defaultCodEligible: { type: Boolean, default: true },
    remoteAreaSurcharge: { type: Number, default: 0, min: 0 },

    // Homepage "Reviews & Feedback" section visibility (controlled from the admin panel)
    showHomeReviews: { type: Boolean, default: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('StoreSettings', storeSettingsSchema);