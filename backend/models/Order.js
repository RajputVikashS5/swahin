const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    key: { type: String, default: '' },
    id: { type: String, required: true },
    name: { type: String, default: '' },
    price: { type: Number, default: 0 },
    unitCost: { type: Number, default: null },
    qty: { type: Number, default: 1 },
    size: { type: String, default: '' },
    color: { type: String, default: '' },
  },
  { _id: false }
);

const orderCustomerSchema = new mongoose.Schema(
  {
    name: { type: String, default: '' },
    email: { type: String, default: '' },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    pin: { type: String, default: '' },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    // Human readable order id (SW...). Mongo also keeps its own _id.
    id: { type: String, unique: true, sparse: true },
    // Linked Google account that placed the order, if authenticated.
    userId: { type: String, index: true, default: null },
    items: [orderItemSchema],
    customer: orderCustomerSchema,
    subtotal: { type: Number, default: 0 },
    shipping: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    gst: { type: Number, default: 0 },
    gstRate: { type: Number, default: 7.5 },
    coupon: { type: String, default: '' },
    total: { type: Number, default: 0 },
    // Profit analytics (only populated when every item had a cost price).
    costOfGoods: { type: Number, default: null },
    grossProfit: { type: Number, default: null },
    costDataComplete: { type: Boolean, default: false },
    paymentMethod: { type: String, default: 'COD' },
    paymentStatus: { type: String, default: 'Pending' },
    status: { type: String, default: 'New' },
    razorpayOrderId: { type: String, default: null },
    razorpayPaymentId: { type: String, default: null },
    inventoryWarning: { type: Boolean, default: false },

    // Order status tracking
    statusHistory: [{
      status: { type: String, required: true },
      timestamp: { type: Date, default: Date.now },
      note: { type: String, default: '' },
      updatedBy: { type: String, default: '' } // admin email
    }],

    // Shipping and tracking
    trackingNumber: { type: String, default: '' },
    carrier: { type: String, default: '' },
    estimatedDelivery: { type: Date, default: null },
    cancelledReason: { type: String, default: '' },
    returnStatus: { type: String, default: '' },
    returnReason: { type: String, default: '' },
    adminNotes: [{
      note: { type: String, default: '' },
      by: { type: String, default: '' },
      timestamp: { type: Date, default: Date.now }
    }],

    // Customer notifications
    confirmationEmailSent: { type: Boolean, default: false },
    statusUpdateEmailSent: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', orderSchema);
