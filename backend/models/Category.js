const mongoose = require('mongoose');

const subcategoryItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, lowercase: true, trim: true, default: '' },
    image: { type: String, default: '' },
    description: { type: String, default: '' },
    active: { type: Boolean, default: true }
  },
  { _id: true }
);

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    gender: { type: String, enum: ['Men', 'Women', 'Unisex', 'All'], default: 'All', index: true },
    subcategories: [{ type: String }], // Kept synced for backward compatibility
    subcategoryItems: [subcategoryItemSchema],
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

// Allow the same category name (e.g. "Clothing", "Accessories") under both Men and Women
categorySchema.index({ slug: 1, gender: 1 }, { unique: true });

// Keep legacy `subcategories` string array synced with `subcategoryItems`
categorySchema.pre('save', function () {
  if (Array.isArray(this.subcategoryItems)) {
    for (const sub of this.subcategoryItems) {
      if (sub.name && !sub.slug) {
        sub.slug = String(sub.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      }
    }
    this.subcategories = this.subcategoryItems.map((s) => s.name).filter(Boolean);
  }
});

module.exports = mongoose.model('Category', categorySchema);
