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

// Magic-byte signature validation for images (Step 0.5)
const imageSignatures = {
  'jpeg': [0xFF, 0xD8, 0xFF],
  'png': [0x89, 0x50, 0x4E, 0x47],
  'gif': [0x47, 0x49, 0x46],
  'webp': [0x52, 0x49, 0x46, 0x46] // RIFF....WEBP
};

function validateImageSignature(buffer) {
  if (buffer.length < 4) return false;
  // Check JPEG
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'jpeg';
  // Check PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return 'png';
  // Check GIF
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) return 'gif';
  // Check WebP (RIFF....WEBP header)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) return 'webp';
  return false;
}

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    // First check MIME type (basic filter)
    const allowedMimes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowedMimes.includes(file.mimetype)) {
      return cb(new Error('Invalid file type. Only JPEG, PNG, GIF, and WebP images are allowed.'));
    }
    // For deeper validation, we'd need to read the file buffer
    // Multer's fileFilter runs after disk storage, so we could check here too
    // For now, accept based on MIME + rely on the actual file read for signature
    cb(null, true);
  }
});

// Additional middleware to validate file content after multer processes it
function validateSingleFile(file) {
  const filePath = file.path;
  // Read first 12 bytes to check magic bytes (WebP needs bytes 0-3 and 8-11)
  const buffer = Buffer.alloc(12);
  const fd = fs.openSync(filePath, 'r');
  fs.readSync(fd, buffer, 0, 12, 0);
  fs.closeSync(fd);

  const signature = validateImageSignature(buffer);
  if (!signature) {
    fs.unlinkSync(filePath);
    throw new Error(`Invalid image content (${file.originalname}). File signature does not match a supported image format.`);
  }
  const mimeTypes = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
  file.mimetype = mimeTypes[signature];
}

function validateUploadContent(req, res, next) {
  const files = req.file ? [req.file] : (Array.isArray(req.files) ? req.files : []);
  if (files.length === 0) return next();

  try {
    for (const file of files) {
      validateSingleFile(file);
    }
    next();
  } catch (err) {
    // Clean up any remaining uploaded files in batch on error
    for (const file of files) {
      try { if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path); } catch { /* ignore */ }
    }
    next(err);
  }
}

module.exports = upload;
module.exports.UPLOADS = UPLOADS;
module.exports.validateUploadContent = validateUploadContent;
