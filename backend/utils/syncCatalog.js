const TableGroup = require('../models/TableGroup');
const Category = require('../models/Category');
const Product = require('../models/Product');
const StoreSettings = require('../models/StoreSettings');

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toSlug = (s) =>
  String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Idempotently syncs Table Groups, Categories, and Subcategories from both
 * StoreSettings.catalog (legacy storefront map) and live Product documents
 * into the TableGroup and Category MongoDB collections.
 */
async function syncCatalogFromDb({ onlyIfEmpty = false } = {}) {
  if (onlyIfEmpty) {
    const [tgCount, catCount] = await Promise.all([
      TableGroup.countDocuments({}),
      Category.countDocuments({})
    ]);
    if (tgCount > 0 && catCount > 0) {
      return { skipped: true, createdGroups: 0, createdCategories: 0, addedSubcategories: 0 };
    }
  }

  const [products, settingsDoc] = await Promise.all([
    Product.find({}).select('gender category subcategory images').lean(),
    StoreSettings.findOne({}).lean()
  ]);

const fs = require('fs');
const path = require('path');

let fileSettings = {};
try {
  const settingsPath = path.join(__dirname, '..', 'data', 'settings.json');
  if (fs.existsSync(settingsPath)) {
    fileSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) || {};
  }
} catch {
  fileSettings = {};
}

const catalog =
  settingsDoc?.catalog && Object.keys(settingsDoc.catalog).length > 0
    ? settingsDoc.catalog
    : (fileSettings.catalog || {});
const catalogImages =
  settingsDoc?.catalogImages && Object.keys(settingsDoc.catalogImages).length > 0
    ? settingsDoc.catalogImages
    : (fileSettings.catalogImages || {});

  let createdGroups = 0;
  let createdCategories = 0;
  let addedSubcategories = 0;

  // 1. Collect all Table Group names (Men, Women, plus any in settings.catalog or products)
  const groupNames = new Set(['Men', 'Women']);
  for (const g of Object.keys(catalog)) {
    const name = String(g || '').trim();
    if (name && name.toLowerCase() !== 'all' && name.toLowerCase() !== 'unisex') groupNames.add(name);
  }
  for (const p of products) {
    const g = String(p.gender || '').trim();
    if (g && g.toLowerCase() !== 'all' && g.toLowerCase() !== 'unisex') groupNames.add(g);
  }

  let orderIdx = 0;
  for (const gName of groupNames) {
    const gSlug = toSlug(gName);
    if (!gSlug) continue;
    const existing = await TableGroup.findOne({
      $or: [{ slug: gSlug }, { name: new RegExp('^' + escapeRegex(gName) + '$', 'i') }]
    });
    if (!existing) {
      const sampleProd = products.find(
        (p) => String(p.gender || '').toLowerCase() === gName.toLowerCase() && Array.isArray(p.images) && p.images[0]
      );
      await TableGroup.create({
        name: gName,
        slug: gSlug,
        image: catalogImages[gName] || sampleProd?.images?.[0] || '',
        order: orderIdx,
        active: true
      });
      createdGroups += 1;
    }
    orderIdx += 1;
  }

  // 2. Build (gender, category) -> subcategories map from StoreSettings.catalog + live Products
  const bucket = new Map();
  const ensureBucket = (gender, catName, image = '') => {
    const g = String(gender || '').trim();
    const name = String(catName || '').trim();
    if (!g || !name) return null;
    const key = `${g.toLowerCase()}::${name.toLowerCase()}`;
    if (!bucket.has(key)) {
      bucket.set(key, { gender: g, name, slug: toSlug(name), image: image || '', subs: new Map() });
    }
    const entry = bucket.get(key);
    if (!entry.image && image) entry.image = image;
    return entry;
  };

  // 2a. From StoreSettings.catalog
  for (const [genderKey, catMap] of Object.entries(catalog)) {
    if (!catMap || typeof catMap !== 'object') continue;
    const gName = String(genderKey).trim();
    if (!gName || gName.toLowerCase() === 'all' || gName.toLowerCase() === 'unisex') continue;
    for (const [catName, subList] of Object.entries(catMap)) {
      const catImg = catalogImages[`${gName}-${catName}`] || '';
      const entry = ensureBucket(gName, catName, catImg);
      if (!entry) continue;
      if (Array.isArray(subList)) {
        for (const s of subList) {
          const sName = String(s || '').trim();
          if (!sName) continue;
          const sk = sName.toLowerCase();
          if (!entry.subs.has(sk)) {
            entry.subs.set(sk, {
              name: sName,
              slug: toSlug(sName),
              image: catalogImages[`${gName}-${catName}-${sName}`] || ''
            });
          }
        }
      }
    }
  }

  // 2b. From live Product documents
  for (const p of products) {
    const catName = String(p.category || '').trim();
    if (!catName) continue;
    const rawGender = String(p.gender || '').trim();
    const targetGenders =
      !rawGender || rawGender.toLowerCase() === 'unisex' || rawGender.toLowerCase() === 'all'
        ? ['Men', 'Women']
        : [rawGender];
    const subName = String(p.subcategory || '').trim();
    const img = Array.isArray(p.images) ? p.images.find(Boolean) || '' : '';

    for (const g of targetGenders) {
      const entry = ensureBucket(g, catName, img);
      if (!entry) continue;
      if (subName) {
        const sk = subName.toLowerCase();
        if (!entry.subs.has(sk)) {
          entry.subs.set(sk, { name: subName, slug: toSlug(subName), image: img });
        } else if (!entry.subs.get(sk).image && img) {
          entry.subs.get(sk).image = img;
        }
      }
    }
  }

  // 3. Upsert into Category collection
  for (const entry of bucket.values()) {
    let cat = await Category.findOne({ slug: entry.slug, gender: entry.gender });
    if (!cat) {
      cat = new Category({
        name: entry.name,
        slug: entry.slug,
        gender: entry.gender,
        image: entry.image || '',
        subcategoryItems: [],
        active: true
      });
      createdCategories += 1;
    } else if (!cat.image && entry.image) {
      cat.image = entry.image;
    }

    const existingSubs = new Set((cat.subcategoryItems || []).map((s) => String(s.name || '').toLowerCase()));
    let modified = false;
    for (const sub of entry.subs.values()) {
      if (!existingSubs.has(sub.name.toLowerCase())) {
        cat.subcategoryItems.push({
          name: sub.name,
          slug: sub.slug,
          image: sub.image || '',
          description: '',
          active: true
        });
        existingSubs.add(sub.name.toLowerCase());
        addedSubcategories += 1;
        modified = true;
      }
    }
    if (cat.isNew || modified) {
      await cat.save();
    }
  }

  return { skipped: false, createdGroups, createdCategories, addedSubcategories };
}

module.exports = { syncCatalogFromDb };
