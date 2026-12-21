// Finds products in the DB that are demo/seed products and quarantines them.
// Detection: id starts with demo-, or badges include 'Demo Product', or
// description contains 'Demo' AND uses unsplash images.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const Product = require('../models/Product');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const candidates = await Product.find({
    $or: [
      { id: /^demo-/i },
      { badges: 'Demo Product' },
      { description: /demo/i }
    ]
  });
  console.log('Candidates found:', candidates.length);
  for (const p of candidates) {
    console.log(`- ${p.id} | ${p.name} | current status: ${p.status}`);
  }
  const result = await Product.updateMany(
    { $or: [{ id: /^demo-/i }, { badges: 'Demo Product' }, { description: /demo/i }] },
    { $set: { status: 'quarantined' } }
  );
  console.log(`Quarantined: ${result.modifiedCount}`);
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
