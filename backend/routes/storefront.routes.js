const express = require('express');
const { read } = require('../utils/catalog');

// Public, unauthenticated storefront data (file-based catalog).
const router = express.Router();

// Freshly generate the catalog JS from data/ on every request so the storefront
// always reflects admin edits. (A static seed copy of js/products.js also exists
// on disk as a fallback for direct-open / first paint, but this route wins when
// served through Express.)
router.get('/js/products.js', (req, res) => {
  const products = read('products.json', []).map(p => ({ ...p, images: (p.images || []).filter(Boolean) }));
  const settings = read('settings.json', {});
  res.type('application/javascript').send(
    'window.SWAH_PRODUCTS = ' + JSON.stringify(products) +
    '; window.SWAH_CATALOG = ' + JSON.stringify(settings.catalog || {}) +
    '; window.SWAH_CATALOG_IMAGES = ' + JSON.stringify(settings.catalogImages || {}) +
    '; window.SWAH_CATALOG_TYPES = ' + JSON.stringify(settings.catalogTypes || {}) +
    ';'
  );
});

router.get('/api/storefront', (req, res) => {
  const s = read('settings.json', {});
  res.json({ settings: s, reviews: read('reviews.json', []).filter(x => x.visible) });
});

// Returns the raw product list as JSON. The React app fetches this to build
// the storefront, so admin edits to products.json are picked up live.
router.get('/api/products', (req, res) => {
  res.json(read('products.json', []).map(p => ({ ...p, images: (p.images || []).filter(Boolean) })));
});

module.exports = router;
