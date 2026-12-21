// ============================================================
// ImageKit Storage Service (zero external dependencies)
//
// Add these to backend/.env when ready to enable ImageKit:
//   IMAGEKIT_PUBLIC_KEY=public_xxxxxxxxxxxxx
//   IMAGEKIT_PRIVATE_KEY=private_xxxxxxxxxxxxx
//   IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_id
//
// Optional:
//   IMAGEKIT_FOLDER=/swah    (default root folder in ImageKit)
//
// When credentials are not yet present, uploads fall back
// seamlessly to local backend/uploads/ so nothing breaks.
// ============================================================

const fs = require('fs');
const path = require('path');

const IMAGEKIT_UPLOAD_URL = 'https://upload.imagekit.io/api/v1/files/upload';

function getImageKitConfig() {
  const publicKey = (process.env.IMAGEKIT_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.IMAGEKIT_PRIVATE_KEY || '').trim();
  const urlEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim().replace(/\/+$/, '');
  const baseFolder = ('/' + String(process.env.IMAGEKIT_FOLDER || 'swah').trim().replace(/^\/+|\/+$/g, '')) || '/swah';
  return { publicKey, privateKey, urlEndpoint, baseFolder };
}

function isImageKitConfigured() {
  const cfg = getImageKitConfig();
  return Boolean(cfg.publicKey && cfg.privateKey && cfg.urlEndpoint);
}

function getImageKitStatus() {
  const cfg = getImageKitConfig();
  const missingEnv = [
    !cfg.publicKey && 'IMAGEKIT_PUBLIC_KEY',
    !cfg.privateKey && 'IMAGEKIT_PRIVATE_KEY',
    !cfg.urlEndpoint && 'IMAGEKIT_URL_ENDPOINT'
  ].filter(Boolean);

  return {
    configured: missingEnv.length === 0,
    urlEndpoint: cfg.urlEndpoint || null,
    baseFolder: cfg.baseFolder,
    missingEnv
  };
}

/**
 * Upload a local image file to ImageKit using the REST Upload API.
 * @param {string} localPath - Absolute path to the image file on disk
 * @param {string} fileName - Destination file name
 * @param {string} [folder='/swah/uploads'] - ImageKit folder path
 * @returns {Promise<{url: string, fileId: string, filePath: string}>}
 */
async function uploadFileToImageKit(localPath, fileName, folder = '/swah/uploads') {
  const cfg = getImageKitConfig();
  if (!isImageKitConfigured()) {
    throw new Error('ImageKit is not configured. Set IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY, and IMAGEKIT_URL_ENDPOINT in .env');
  }

  const buffer = fs.readFileSync(localPath);
  const base64File = buffer.toString('base64');
  const auth = Buffer.from(`${cfg.privateKey}:`).toString('base64');

  const form = new FormData();
  form.append('file', base64File);
  form.append('fileName', fileName);
  form.append('folder', folder.startsWith('/') ? folder : `/${folder}`);
  form.append('useUniqueFileName', 'false');

  const res = await fetch(IMAGEKIT_UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`
    },
    body: form
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || `ImageKit upload failed (HTTP ${res.status})`);
  }

  return {
    url: data.url,
    fileId: data.fileId || '',
    filePath: data.filePath || ''
  };
}

/**
 * Upload a multer req.file image to ImageKit if configured, else keep local /uploads/<filename>.
 * Removes temp local file after successful ImageKit upload.
 */
async function persistUploadedImage(file, subfolder = 'uploads') {
  if (!file) throw new Error('No image file provided');
  if (isImageKitConfigured()) {
    const cfg = getImageKitConfig();
    const folder = `${cfg.baseFolder}/${String(subfolder).replace(/^\/+|\/+$/g, '')}`;
    const uploaded = await uploadFileToImageKit(file.path, file.filename, folder);
    try { fs.unlinkSync(file.path); } catch { /* ignore cleanup error */ }
    return {
      url: uploaded.url,
      fileId: uploaded.fileId,
      storage: 'imagekit',
      mimetype: file.mimetype
    };
  }
  return {
    url: `/uploads/${file.filename}`,
    storage: 'local',
    mimetype: file.mimetype
  };
}

module.exports = {
  isImageKitConfigured,
  getImageKitStatus,
  getImageKitConfig,
  uploadFileToImageKit,
  persistUploadedImage
};
