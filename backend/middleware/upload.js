const multer = require('multer');
const fs = require('fs');
const path = require('path');

// Multer config for admin image uploads. Files land in <root>/uploads and are
// served at /uploads (see server.js). Kept here so the upload route (routes/admin)
// and anything else that needs it share one instance.
const ROOT = path.join(__dirname, '..');
const UPLOADS = path.join(ROOT, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'))
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype))
});

module.exports = upload;
module.exports.UPLOADS = UPLOADS;
