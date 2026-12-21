const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const Product = require('../models/Product');
const StoreSettings = require('../models/StoreSettings');
const { getImageKitStatus, getImageKitConfig, uploadFileToImageKit } = require('../utils/imagekitService');

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']);

function walkImages(dir, baseDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkImages(full, baseDir, out);
    } else if (IMAGE_EXT.has(path.extname(entry.name).toLowerCase())) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      out.push({
        fullPath: full,
        relKey: rel,
        dir: path.posix.dirname(rel),
        fileName: path.posix.basename(rel)
      });
    }
  }
  return out;
}

function rewriteValue(val, urlMap) {
  if (!val || typeof val !== 'string') return val;
  if (/^https?:\/\//i.test(val)) return val;
  const normalized = val.replace(/^\.?\//, '');
  return urlMap.get(val) || urlMap.get(`/${normalized}`) || urlMap.get(normalized) || val;
}

function rewriteNestedObject(obj, urlMap) {
  if (!obj || typeof obj !== 'object') return { value: obj, changed: false };
  let changed = false;
  if (Array.isArray(obj)) {
    const next = obj.map((item) => {
      if (typeof item === 'string') {
        const r = rewriteValue(item, urlMap);
        if (r !== item) changed = true;
        return r;
      }
      const sub = rewriteNestedObject(item, urlMap);
      if (sub.changed) changed = true;
      return sub.value;
    });
    return { value: next, changed };
  }
  const next = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string') {
      const r = rewriteValue(v, urlMap);
      if (r !== v) changed = true;
      next[k] = r;
    } else if (v && typeof v === 'object') {
      const sub = rewriteNestedObject(v, urlMap);
      if (sub.changed) changed = true;
      next[k] = sub.value;
    } else {
      next[k] = v;
    }
  }
  return { value: next, changed };
}

/**
 * Migrate all existing images from backend/uploads/ and frontend/public/assets/
 * to ImageKit, and rewrite matching URLs in MongoDB (Product + StoreSettings).
 */
async function runMigration({ dryRun = false } = {}) {
  const status = getImageKitStatus();
  if (!dryRun && !status.configured) {
    throw new Error(
      `ImageKit is not fully configured. Missing env: ${status.missingEnv.join(', ')}`
    );
  }

  const cfg = getImageKitConfig();
  const root = path.join(__dirname, '..', '..');
  const uploadsDir = path.join(root, 'backend', 'uploads');
  const assetsDir = path.join(root, 'frontend', 'public', 'assets');

  const files = [
    ...walkImages(uploadsDir, path.join(root, 'backend')),        // uploads/...
    ...walkImages(assetsDir, path.join(root, 'frontend', 'public')) // assets/...
  ];

  const urlMap = new Map();
  let uploadedCount = 0;
  const errors = [];

  for (const f of files) {
    const folder = `${cfg.baseFolder}/${f.dir === '.' ? '' : f.dir}`.replace(/\/+/g, '/').replace(/\/$/, '');
    if (dryRun) {
      const targetUrl = `${cfg.urlEndpoint || '<IMAGEKIT_URL_ENDPOINT>'}${folder}/${f.fileName}`;
      urlMap.set(`/${f.relKey}`, targetUrl);
      urlMap.set(f.relKey, targetUrl);
      uploadedCount++;
      continue;
    }
    try {
      const res = await uploadFileToImageKit(f.fullPath, f.fileName, folder);
      urlMap.set(`/${f.relKey}`, res.url);
      urlMap.set(f.relKey, res.url);
      uploadedCount++;
    } catch (err) {
      errors.push({ file: f.relKey, error: err.message });
    }
  }

  let productsUpdated = 0;
  let settingsUpdated = false;

  if (mongoose.connection.readyState === 1) {
    const products = await Product.find({});
    for (const p of products) {
      let changed = false;
      if (Array.isArray(p.images)) {
        const nextImages = p.images.map((img) => rewriteValue(img, urlMap));
        if (JSON.stringify(nextImages) !== JSON.stringify(p.images)) {
          p.images = nextImages;
          changed = true;
        }
      }
      if (p.primaryImage) {
        const nextPrimary = rewriteValue(p.primaryImage, urlMap);
        if (nextPrimary !== p.primaryImage) {
          p.primaryImage = nextPrimary;
          changed = true;
        }
      }
      if (changed) {
        if (!dryRun) await p.save();
        productsUpdated++;
      }
    }

    const settings = await StoreSettings.findOne();
    if (settings) {
      let changed = false;
      for (const field of ['heroImage', 'backgroundImage']) {
        if (settings[field]) {
          const next = rewriteValue(settings[field], urlMap);
          if (next !== settings[field]) {
            settings[field] = next;
            changed = true;
          }
        }
      }
      if (settings.catalogImages && typeof settings.catalogImages === 'object') {
        const rewritten = rewriteNestedObject(settings.catalogImages, urlMap);
        if (rewritten.changed) {
          settings.catalogImages = rewritten.value;
          settings.markModified('catalogImages');
          changed = true;
        }
      }
      if (changed) {
        if (!dryRun) await settings.save();
        settingsUpdated = true;
      }
    }
  }

  return {
    dryRun,
    totalImagesFound: files.length,
    uploadedCount,
    productsUpdated,
    settingsUpdated,
    errors
  };
}

if (require.main === module) {
  const dryRun = process.argv.includes('--dry-run');
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  (async () => {
    try {
      if (uri) await mongoose.connect(uri);
      console.log(dryRun ? 'Running ImageKit migration (DRY RUN)...' : 'Running ImageKit migration...');
      const summary = await runMigration({ dryRun });
      console.log(JSON.stringify(summary, null, 2));
      process.exit(summary.errors.length ? 1 : 0);
    } catch (err) {
      console.error('Migration failed:', err.message);
      process.exit(1);
    } finally {
      await mongoose.disconnect().catch(() => {});
    }
  })();
}

module.exports = { runMigration };
