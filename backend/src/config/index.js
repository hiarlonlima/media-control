import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';
import { createRequire } from 'module';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

// Resolve paths para ffmpeg/ffprobe empacotados via npm (ffmpeg-static, ffprobe-static)
// Isso evita depender do ffmpeg instalado no sistema
const require = createRequire(import.meta.url);
let ffmpegPath, ffprobePath;
try {
  ffmpegPath = require('ffmpeg-static');
  ffprobePath = require('ffprobe-static').path;
} catch {
  ffmpegPath = 'ffmpeg';
  ffprobePath = 'ffprobe';
}

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  env: process.env.NODE_ENV || 'development',

  storage: {
    uploadDir: path.resolve(ROOT, process.env.UPLOAD_DIR || './uploads'),
    processedDir: path.resolve(ROOT, process.env.PROCESSED_DIR || './processed'),
    maxFileSizeMB: parseInt(process.env.MAX_FILE_SIZE_MB || '500', 10),
    maxFilesPerUpload: parseInt(process.env.MAX_FILES_PER_UPLOAD || '20', 10),
  },

  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
  },

  processing: {
    maxConcurrentJobs: parseInt(process.env.MAX_CONCURRENT_JOBS || '3', 10),
    ffmpegPath: process.env.FFMPEG_PATH || ffmpegPath,
    ffprobePath: process.env.FFPROBE_PATH || ffprobePath,
  },

  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
  },
};
