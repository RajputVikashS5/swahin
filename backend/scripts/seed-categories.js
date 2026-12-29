const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { syncCatalogFromDb } = require('../utils/syncCatalog');
const TableGroup = require('../models/TableGroup');
const Category = require('../models/Category');

async function dropLegacyCategoryIndexes() {
  const col = Category.collection;
  const indexes = await col.indexes().catch(() => []);
  for (const idx of indexes) {
    // Drop legacy single-field unique indexes (name_1 / slug_1) so both Men and Women can have Clothing/Accessories
    if (idx.unique && (idx.name === 'name_1' || idx.name === 'slug_1')) {
      console.log(`Dropping legacy unique index: ${idx.name}`);
      await col.dropIndex(idx.name).catch((e) => {
        console.warn(`Could not drop index ${idx.name}:`, e.message);
      });
    }
  }
  await Category.syncIndexes().catch((e) => {
    console.warn('Category.syncIndexes warning:', e.message);
  });
}

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is missing in backend/.env');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  await dropLegacyCategoryIndexes();

  const result = await syncCatalogFromDb({ onlyIfEmpty: false });
  console.log('Sync result:', result);

  const [groups, categories] = await Promise.all([
    TableGroup.find({}).sort({ order: 1, name: 1 }).lean(),
    Category.find({}).sort({ gender: 1, name: 1 }).lean()
  ]);

  console.log(`\nTable Groups (${groups.length}):`, groups.map((g) => g.name).join(', '));
  console.log(`Categories (${categories.length}):`);
  for (const c of categories) {
    const subs = (c.subcategoryItems || []).map((s) => s.name).join(', ');
    console.log(`  - ${c.gender} -> ${c.name} (${(c.subcategoryItems || []).length}): ${subs}`);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
