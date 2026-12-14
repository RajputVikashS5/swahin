const fs = require('fs');
const path = require('path');

// Catalog + store config stay in local JSON (admin-managed). User accounts and
// orders live in MongoDB. This module is the single place that reads/writes the
// on-disk catalog so the routes don't each re-implement the path logic.
const DATA = path.join(__dirname, '..', 'data');

// Read a JSON file from data/. Returns the default (d) if the file is missing or invalid.
const read = (f, d) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
  } catch {
    return d;
  }
};

// Atomically-enough write (write-then-fsync is overkill for a local catalog).
const save = (f, v) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(v, null, 2));

module.exports = { DATA, read, save };
