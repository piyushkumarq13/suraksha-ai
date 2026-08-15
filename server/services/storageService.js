import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { db } from '../models/db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.join(__dirname, '../uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

/**
 * Local disk storage for citizen/reporter media.
 *
 * PRODUCTION: swap this for an S3-compatible bucket. With @aws-sdk/client-s3
 * + multer-s3 you would replace `storage` below with something like:
 *
 *   import multerS3 from 'multer-s3';
 *   const s3 = new S3Client({ region, credentials: { accessKeyId, secretAccessKey } });
 *   const storage = multerS3({
 *     s3,
 *     bucket: process.env.S3_BUCKET,
 *     key: (_req, file, cb) => cb(null, `media/${Date.now()}-${file.originalname}`),
 *   });
 *
 * `storage_url` would then be the object key / CDN URL instead of /uploads/<file>.
 */
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25 MB
  fileFilter: (_req, file, cb) => {
    const allowed = /image\/(jpeg|png|webp|heic|gif)|video\/(mp4|webm|quicktime)/;
    if (!allowed.test(file.mimetype)) {
      return cb(new Error('Only photos (jpeg/png/webp) and short videos (mp4/webm) are allowed'));
    }
    cb(null, true);
  },
});

/** URL a stored file is served at. */
export function fileUrl(filename) {
  return `/uploads/${filename}`;
}

/** Record a row in media_files (called after a post row exists so it can be linked). */
export async function recordMedia({ uploaded_by, file_type, storage_url, linked_to }) {
  const { lastInsertRowid: id } = await db.execute({
    sql: `INSERT INTO media_files (uploaded_by, file_type, storage_url, linked_to, created_at)
          VALUES (?,?,?,?,?)`,
    args: [uploaded_by, file_type, storage_url, linked_to, new Date().toISOString()],
  });
  return Number(id);
}