import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';

// Tipos MIME aceitos
const ALLOWED_TYPES = {
  // Imagens
  'image/jpeg': { ext: '.jpg', type: 'image' },
  'image/png': { ext: '.png', type: 'image' },
  'image/webp': { ext: '.webp', type: 'image' },
  'image/tiff': { ext: '.tiff', type: 'image' },
  'image/bmp': { ext: '.bmp', type: 'image' },
  // Vídeos
  'video/mp4': { ext: '.mp4', type: 'video' },
  'video/quicktime': { ext: '.mov', type: 'video' },
  'video/x-msvideo': { ext: '.avi', type: 'video' },
  'video/webm': { ext: '.webm', type: 'video' },
  'video/x-matroska': { ext: '.mkv', type: 'video' },
};

export function isAllowedType(mimetype) {
  return mimetype in ALLOWED_TYPES;
}

export function getFileInfo(mimetype) {
  return ALLOWED_TYPES[mimetype] || null;
}

export function getMediaType(mimetype) {
  return ALLOWED_TYPES[mimetype]?.type || null;
}

export function generateUniqueFilename(originalName) {
  const ext = path.extname(originalName);
  const base = path.basename(originalName, ext);
  const id = uuidv4().slice(0, 8);
  // Sanitiza o nome: remove caracteres especiais, mantém legível
  const sanitized = base.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50);
  return `${sanitized}_${id}${ext}`;
}

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function getFileSize(filePath) {
  const stat = await fs.stat(filePath);
  return stat.size;
}

export function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}
