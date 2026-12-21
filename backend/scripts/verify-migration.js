const mongoose = require('mongoose');
const Product = require('../models/Product');
const StoreSettings = require('../models/StoreSettings');
const Review = require('../models/Review');
const Coupon = require('../models/Coupon');

async function verify() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const [productCount, activeCount, draftCount, reviewCount, couponCount, settingsCount] = await Promise.all([
      Product.countDocuments({}),
      Product.countDocuments({ status: 'active' }),
      Product.countDocuments({ status: 'draft' }),
      Review.countDocuments({ isSample: false }),
      Coupon.countDocuments({ active: true }),
      StoreSettings.countDocuments({})
    ]);

    console.log('--- Migration Verification ---');
    console.log(`Total products in MongoDB: ${productCount}`);
    console.log(`Active products: ${activeCount}`);
    console.log(`Draft/quarantined products: ${draftCount}`);
    console.log(`Reviews (non-sample): ${reviewCount}`);
    console.log(`Coupons (active): ${couponCount}`);
    console.log(`StoreSettings documents: ${settingsCount}`);

    // Check if demo products (Unsplash images) were migrated
    const unsplashProducts = await Product.countDocuments({
      'images.0': { $regex: /unsplash/ }
    });
    console.log(`Products with Unsplash images in DB: ${unsplashProducts}`);

    await mongoose.disconnect();
  } catch (err) {
    console.error('Verification failed:', err.message);
  }
}

verify();