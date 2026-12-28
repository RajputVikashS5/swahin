const mongoose = require('mongoose');

const productVariantSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, unique: true, sparse: true },
    size: { type: String, default: '' },
    color: { type: String, default: '' },
    pricePaise: { type: Number, required: true, min: 0 }, // Integer minor units (paise)
    mrpPaise: { type: Number, default: 0, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
    reserved: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 }
  },
  { _id: true }
);

// Virtual for available stock on variant
productVariantSchema.virtual('available').get(function() {
  return Math.max(0, (this.stock || 0) - (this.reserved || 0));
});

productVariantSchema.set('toJSON', { virtuals: true });
productVariantSchema.set('toObject', { virtuals: true });

const productSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true }, // Legacy ID preservation
    legacyId: { type: String, default: '' },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, default: '' },
    brand: { type: String, default: 'SWAH.IN' },
    category: { type: String, required: true, index: true },
    subcategory: { type: String, default: '', index: true },
    productType: { type: String, default: '' },
    gender: { type: String, default: 'Unisex', index: true },
    tags: [{ type: String }],

    // Images
    images: [{ type: String }],
    primaryImage: { type: String, default: '' },

    // Pricing (in INR paise for precision; frontend can convert or API can supply both)
    price: { type: Number, required: true, min: 0 }, // Selling price in rupees (backward compatible)
    originalPrice: { type: Number, default: 0, min: 0 }, // MRP in rupees
    pricePaise: { type: Number, required: true, min: 0 },
    mrpPaise: { type: Number, default: 0, min: 0 },
    costPrice: { type: Number, default: null, min: 0 }, // Unit cost for profit analytics

    // Sizes & colours (top-level arrays, restored for the frontend contract).
    // The frontend detail page and quick-add read product.sizes / product.colors
    // directly, so we keep them alongside the embedded `variants`.
    // These are AUTO-GENERATED from variants on save - do not edit directly.
    sizes: [{ type: String }],
    colors: [{ type: String }],

    // Variants & Inventory - AUTHORITATIVE SOURCE for variant-level data
    variants: [productVariantSchema],
    stockQuantity: { type: Number, default: 0, min: 0 },
    reservedQuantity: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    stockStatus: { type: String, enum: ['In stock', 'Low stock', 'Out of stock'], default: 'In stock' },

    // Status & Visibility
    status: { type: String, enum: ['draft', 'active', 'archived', 'quarantined'], default: 'active', index: true },
    isFeatured: { type: Boolean, default: false, index: true },
    badges: [{ type: String }],

    // Metrics
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    salesCount: { type: Number, default: 0, min: 0 },

    // SEO
    seoTitle: { type: String, default: '' },
    seoDescription: { type: String, default: '' },

    // Related products
    relatedProductIds: [{ type: String }]
  },
  { timestamps: true }
);

// Pre-save hook to synchronize sizes/colors from variants
productSchema.pre('save', function() {
  if (this.variants && this.variants.length > 0) {
    // Extract unique sizes and colors from variants
    const uniqueSizes = [...new Set(this.variants.map(v => v.size).filter(Boolean))];
    const uniqueColors = [...new Set(this.variants.map(v => v.color).filter(Boolean))];

    // Also include legacy sizes/colors if they exist and aren't in variants
    if (this.sizes && this.sizes.length > 0) {
      for (const s of this.sizes) {
        if (s && !uniqueSizes.includes(s)) uniqueSizes.push(s);
      }
    }
    if (this.colors && this.colors.length > 0) {
      for (const c of this.colors) {
        if (c && !uniqueColors.includes(c)) uniqueColors.push(c);
      }
    }

    this.sizes = uniqueSizes;
    this.colors = uniqueColors;
  }

  // Recalculate aggregate stock from variants if variants exist
  if (this.variants && this.variants.length > 0) {
    const totalStock = this.variants.reduce((sum, v) => sum + (v.stock || 0), 0);
    const totalReserved = this.variants.reduce((sum, v) => sum + (v.reserved || 0), 0);
    this.stockQuantity = totalStock;
    this.reservedQuantity = totalReserved;
  }

  // Always keep integer paise fields in sync with rupee selling price / MRP
  if (this.price !== undefined && this.price !== null) {
    const expectedPricePaise = Math.round(Number(this.price) * 100);
    if (!Number.isNaN(expectedPricePaise) && expectedPricePaise >= 0) {
      this.pricePaise = expectedPricePaise;
    }
  }
  if (this.originalPrice !== undefined && this.originalPrice !== null) {
    const expectedMrpPaise = Math.round(Number(this.originalPrice) * 100);
    if (!Number.isNaN(expectedMrpPaise) && expectedMrpPaise >= 0) {
      this.mrpPaise = expectedMrpPaise;
    }
  }

  // Update stockStatus based on available stock
  const available = (this.stockQuantity || 0) - (this.reservedQuantity || 0);
  if (available <= 0) {
    this.stockStatus = 'Out of stock';
  } else if (available < (this.lowStockThreshold || 5)) {
    this.stockStatus = 'Low stock';
  } else {
    this.stockStatus = 'In stock';
  }
});

// Method to get variant by SKU
productSchema.methods.getVariantBySku = function(sku) {
  return this.variants.find(v => v.sku === sku);
};

// Method to get variant by size and color
productSchema.methods.getVariant = function(size, color) {
  return this.variants.find(v => v.size === size && v.color === color);
};

// Method to get available stock for a specific variant
productSchema.methods.getVariantAvailable = function(size, color) {
  const variant = this.getVariant(size, color);
  if (!variant) return 0;
  return Math.max(0, (variant.stock || 0) - (variant.reserved || 0));
};

// Method to check if product has any available stock
productSchema.methods.hasStock = function() {
  return this.variants.some(v => (v.stock || 0) - (v.reserved || 0) > 0);
};

// Method to recalculate and sync all aggregate fields from variants
productSchema.methods.recalculateFromVariants = function() {
  if (!this.variants || this.variants.length === 0) return;

  const uniqueSizes = [...new Set(this.variants.map(v => v.size).filter(Boolean))];
  const uniqueColors = [...new Set(this.variants.map(v => v.color).filter(Boolean))];

  this.sizes = uniqueSizes;
  this.colors = uniqueColors;
  this.stockQuantity = this.variants.reduce((sum, v) => sum + (v.stock || 0), 0);
  this.reservedQuantity = this.variants.reduce((sum, v) => sum + (v.reserved || 0), 0);

  const available = this.stockQuantity - this.reservedQuantity;
  if (available <= 0) this.stockStatus = 'Out of stock';
  else if (available < (this.lowStockThreshold || 5)) this.stockStatus = 'Low stock';
  else this.stockStatus = 'In stock';
};

// Indexes
productSchema.index({ category: 1, status: 1 });
productSchema.index({ price: 1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ 'variants.sku': 1 });

module.exports = mongoose.model('Product', productSchema);
