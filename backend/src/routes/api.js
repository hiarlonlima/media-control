import { Router } from 'express';
import { upload } from '../middleware/upload.js';
import {
  handleUpload,
  handleProcessAll,
  handleProcessOne,
  handleCompressAll,
  handleCompressOne,
  handleSpeedUpAll,
  handleSpeedUpOne,
  handleTranscribeAll,
  handleTranscribeOne,
  handleStatus,
  handleStatusOne,
} from '../controllers/uploadController.js';
import {
  handleDownload,
  handleDownloadAll,
} from '../controllers/downloadController.js';

const router = Router();

// Upload
router.post('/upload', upload.array('files', 20), handleUpload);

// Processamento
router.post('/process', handleProcessAll);
router.post('/process/:id', handleProcessOne);

// Compressão
router.post('/compress', handleCompressAll);
router.post('/compress/:id', handleCompressOne);

// Aceleração
router.post('/speedup', handleSpeedUpAll);
router.post('/speedup/:id', handleSpeedUpOne);

// Transcrição
router.post('/transcribe', handleTranscribeAll);
router.post('/transcribe/:id', handleTranscribeOne);

// Status
router.get('/status', handleStatus);
router.get('/status/:id', handleStatusOne);

// Download
router.get('/download/:id', handleDownload);
router.get('/download-all', handleDownloadAll);

export default router;
