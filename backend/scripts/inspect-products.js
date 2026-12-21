const fs = require('fs');
const path = require('path');

const prods = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/products.json'), 'utf8'));
console.log('Total products:', prods.length);

const csvRows = ['id,name,category,price,stock,isUnsplash,isDemoPattern,classification,action'];

prods.forEach((p) => {
  const isUnsplash = (p.images || []).some(img => String(img).includes('unsplash'));
  const isDemo = /^(tee-|hoodie-|jeans-|acc-|cap-|sunglasses-|perfume-|wallet-|pendant-|lighter-)/.test(p.id);

  let classification = 'Real Product';
  let action = 'Publish';

  if (isDemo && isUnsplash) {
    classification = 'Demo/Seed Product';
    action = 'Quarantine (Draft)';
  } else if (isUnsplash) {
    classification = 'Uncertain (Unsplash image)';
    action = 'Review / Draft';
  }

  csvRows.push(`"${p.id}","${(p.name || '').replace(/"/g, '""')}","${p.category || ''}",${p.price || 0},${p.stockQuantity ?? 0},${isUnsplash},${isDemo},"${classification}","${action}"`);
});

fs.writeFileSync(path.join(__dirname, '../PRODUCT_MIGRATION_REVIEW.csv'), csvRows.join('\n'), 'utf8');
console.log('Generated backend/PRODUCT_MIGRATION_REVIEW.csv successfully.');
