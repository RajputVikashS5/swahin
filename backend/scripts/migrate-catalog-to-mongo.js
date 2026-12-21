const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const fs = require('fs');

const Product = require('../models/Product');
const Category = require('../models/Category');
const Coupon = require('../models/Coupon');
const Review = require('../models/Review');
const StoreSettings = require('../models/StoreSettings');
const ShippingRule = require('../models/ShippingRule');

const APPLY = process.argv.includes('--apply');
const VERIFY = process.argv.includes('--verify');
const DRY_RUN = !APPLY && !VERIFY;

function loadJSON(file) {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, `../data/${file}`), 'utf8'));
  } catch (err) {
    console.error(`Failed to read ${file}:`, err.message);
    return null;
  }
}

async function verifyCounts() {
  console.log('--- Verification ---');
  const count = await Product.countDocuments({});
  console.log(`Products in MongoDB: ${count}`);
  const active = await Product.countDocuments({ status: 'active' });
  console.log(`Active products: ${active}`);
  const draft = await Product.countDocuments({ status: 'draft' });
  console.log(`Draft/quarantined products: ${draft}`);
  console.log('Verification complete.');
}

async function main() {
  if (DRY_RUN) {
    console.log('DRY-RUN MODE: No database writes will occur.');
    const prods = loadJSON('products.json') || [];
    console.log(`Would migrate ${prods.length} products (preserving legacy IDs).`);
    console.log(` Would migrate ${ (loadJSON('coupons.json') || []).length } coupons.`);
    console.log(` Would migrate ${ (loadJSON('reviews.json') || []).length } reviews.`);
    console.log('Use --apply to write to MongoDB.');
    return;
  }

  if (VERIFY) {
    await mongoose.connect(process.env.MONGODB_URI);
    await verifyCounts();
    await mongoose.disconnect();
    return;
  }

  if (APPLY) {
    console.log('APPLY MODE: Writing to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);

    const products = loadJSON('products.json') || [];
    const coupons = loadJSON('coupons.json') || [];
    const reviews = loadJSON('reviews.json') || [];
    const settings = loadJSON('settings.json') || {};

    let inserted = 0, skipped = 0, failed = 0;

    for (const p of products) {
      try {
        const exists = await Product.findOne({ id: p.id });
        if (exists) { skipped++; continue; }

        const isDemo = /^(tee-|hoodie-|jeans-)/.test(p.id) && (p.images || []).some(img => String(img).includes('unsplash'));
        const status = isDemo ? 'quarantined' : 'active';

        await Product.create({
          id: p.id,
          legacyId: p.id,
          name: p.name,
          slug: p.slug || p.id,
          description: p.description || '',
          category: p.category || 'Uncategorized',
          subcategory: p.subcategory || '',
          productType: p.productType || '',
          gender: p.gender || 'Unisex',
          sizes: Array.isArray(p.sizes) ? p.sizes.filter(Boolean) : [],
          colors: Array.isArray(p.colors) ? p.colors.filter(Boolean) : [],
          images: (p.images || []).filter(Boolean),
          primaryImage: (p.images && p.images[0]) || '',
          price: Number(p.price) || 0,
          originalPrice: Number(p.originalPrice) || 0,
          pricePaise: Math.round((Number(p.price) || 0) * 100),
          mrpPaise: Math.round((Number(p.originalPrice) || Number(p.price) || 0) * 100),
          costPrice: p.costPrice !== null && p.costPrice !== undefined ? Number(p.costPrice) : null,
          stockQuantity: Number(p.stockQuantity) || 0,
          stockStatus: p.stockStatus || 'In stock',
          status: status,
          rating: isDemo ? 0 : (Number(p.rating) || 0),
          reviewCount: isDemo ? 0 : (Number(p.reviewCount) || 0),
          salesCount: Number(p.salesCount) || 0,
          badges: p.badges || [],
          variants: (p.sizes || []).map((size, idx) => ({
            sku: `${p.id}-${size}-${idx}`,
            size: size,
            color: (p.colors && p.colors[idx]) || '',
            pricePaise: Math.round((Number(p.price) || 0) * 100),
            mrpPaise: Math.round((Number(p.originalPrice) || Number(p.price) || 0) * 100),
            stock: Number(p.stockQuantity) || 0
          }))
        });
        inserted++;
      } catch (err) {
        console.error(`Failed product ${p.id}:`, err.message);
        failed++;
      }
    }

    for (const c of coupons) {
      try {
        await Coupon.findOneAndUpdate(
          { code: c.code.toLowerCase() },
          { $setOnInsert: { ...c, code: c.code.toLowerCase() } },
          { upsert: true }
        );
      } catch (err) { console.error('Failed coupon', c.code, err.message); }
    }

    for (const r of reviews) {
      try {
        if (r.isSample) continue; // Skip demo reviews per spec
        await Review.findOneAndUpdate(
          { id: r.id },
          { $setOnInsert: { ...r } },
          { upsert: true }
        );
      } catch (err) { console.error('Failed review', r.id, err.message); }
    }

    try {
      const shippingRules = settings.shippingRules || [];
      for (const rule of shippingRules) {
        await ShippingRule.findOneAndUpdate(
          { prefix: rule.prefix || '' },
          { $setOnInsert: rule },
          { upsert: true }
        );
      }

      // Upsert the StoreSettings singleton document from settings.json
      const storeDoc = {
        heroImage: settings.heroImage || '',
        heroEyebrow: settings.heroEyebrow || '',
        heroTitle: settings.heroTitle || '',
        heroDescription: settings.heroDescription || '',
        freeShippingAbove: Number(settings.freeShippingAbove) || 1999,
        categories: settings.categories || [],
        subcategories: settings.subcategories || [],
        catalog: settings.catalog || {},
        catalogImages: settings.catalogImages || {},
        catalogTypes: settings.catalogTypes || {}
      };
      await StoreSettings.updateOne({}, { $set: storeDoc }, { upsert: true });
    } catch (err) { console.error('Failed settings migration', err.message); }

    console.log(`Migration complete. Inserted: ${inserted}, Skipped (existing): ${skipped}, Failed: ${failed}`);
    await mongoose.disconnect();
  }
}

main().catch(err => {
  console.error('Migration error:', err);
  process.exit(1);
});
