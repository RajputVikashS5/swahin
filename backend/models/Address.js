const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    label: { type: String, default: 'Home' },
    recipientName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    line1: { type: String, required: true, trim: true },
    line2: { type: String, default: '' },
    landmark: { type: String, default: '' },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pin: { type: String, required: true, match: /^[0-9]{6}$/, trim: true },
    country: { type: String, default: 'IN' },
    isDefault: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

addressSchema.index({ userId: 1, isDefault: 1 });

// Only one default address per user
addressSchema.pre('save', async function() {
  if (this.isDefault && this.userId) {
    await mongoose.model('Address').updateMany(
      { userId: this.userId, _id: { $ne: this._id }, isDefault: true },
      { $set: { isDefault: false } }
    );
  }
});

module.exports = mongoose.model('Address', addressSchema);