const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema({
  expenseReference: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true },
  category: {
    type: String,
    enum: ['Product procurement', 'Packaging', 'Courier and shipping', 'Payment gateway fees',
           'Hosting and infrastructure', 'Domain renewal', 'Software subscriptions',
           'Marketing and advertising', 'Salaries and contractor expenses', 'Office expenses',
           'Professional services', 'Other operating expenses'],
    required: true
  },
  description: { type: String, trim: true },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR' },
  expenseDate: { type: Date, required: true, index: true },
  paymentMethod: { type: String, enum: ['Cash', 'UPI', 'Bank transfer', 'Credit card', 'Other'], default: 'Bank transfer' },
  paymentStatus: { type: String, enum: ['Pending', 'Paid', 'Approved'], default: 'Pending' },
  vendor: { type: String, trim: true },
  invoiceReference: { type: String },
  receiptUrl: { type: String },
  associatedOrderId: { type: String, index: true },
  associatedShipmentId: { type: String, index: true },
  isRecurring: { type: Boolean, default: false },
  createdBy: { type: String, required: true },
  approvalStatus: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
  approvedBy: { type: String },
  approvedAt: { type: Date },
  deletedAt: { type: Date }
}, { timestamps: true });

expenseSchema.index({ category: 1, expenseDate: 1 });
expenseSchema.index({ paymentStatus: 1 });

module.exports = mongoose.model('Expense', expenseSchema);