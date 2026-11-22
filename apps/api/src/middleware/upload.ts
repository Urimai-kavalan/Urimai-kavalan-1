import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';

const STORAGE_DIR = process.env.DOCUMENT_STORAGE_DIR ||
  path.resolve(process.cwd(), 'storage', 'documents');

fs.mkdirSync(STORAGE_DIR, { recursive: true });

const allowedTypes: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, STORAGE_DIR);
  },

  filename: (_req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    cb(null, `${randomUUID()}${extension}`);
  },
});

const fileFilter: multer.Options['fileFilter'] = (
  _req,
  file,
  cb
) => {
  const extension = path.extname(file.originalname).toLowerCase();
  const expectedMime = allowedTypes[extension];

  if (!expectedMime || file.mimetype !== expectedMime) {
    return cb(new Error('Only PDF, JPG and PNG files are allowed'));
  }

  cb(null, true);
};

export const uploadDocument = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
  },
});