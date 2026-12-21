const mongoose = require('mongoose');

const supportMessageSchema = new mongoose.Schema(
  {
    ticketReference: { type: String, required: true, index: true },

    senderId: { type: String, required: true },

    senderType: { type: String, enum: ['customer', 'admin', 'system'], required: true },

    content: { type: String, required: true },

    internalNote: { type: Boolean, default: false }, // Private admin note indicator

    attachments: [{ filename: String, url: String, uploadedAt: Date }],

    read: { type: Boolean, default: false },

    createdAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

supportMessageSchema.index({ ticketReference: 1, createdAt: 1 });

module.exports = mongoose.model('SupportMessage', supportMessageSchema);