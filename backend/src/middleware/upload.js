import multer from 'multer';
import path from 'path';
import { config } from '../config/index.js';
import { isAllowedType, generateUniqueFilename, ensureDir } from '../utils/fileHelpers.js';

// Garante que o diretório de upload existe
await ensureDir(config.storage.uploadDir);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, config.storage.uploadDir);
  },
  filename: (_req, file, cb) => {
    // Gera nome único mantendo extensão original
    const uniqueName = generateUniqueFilename(file.originalname);
    cb(null, uniqueName);
  },
});

const fileFilter = (_req, file, cb) => {
  if (isAllowedType(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`Tipo de arquivo não suportado: ${file.mimetype}`), false);
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.storage.maxFileSizeMB * 1024 * 1024,
    files: config.storage.maxFilesPerUpload,
  },
});
