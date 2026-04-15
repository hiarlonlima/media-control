import path from 'path';
import fs from 'fs';
import archiver from 'archiver';
import { config } from '../config/index.js';
import { getJob, getAllJobs } from '../services/jobStore.js';
import { logger } from '../utils/logger.js';

/**
 * GET /api/download/:id
 * Download individual de um arquivo processado.
 */
export function handleDownload(req, res) {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({ error: 'Arquivo não encontrado' });
  }

  if (job.status !== 'completed' || !job.processedFilename) {
    return res.status(400).json({ error: 'Arquivo ainda não foi processado' });
  }

  const filePath = path.join(config.storage.processedDir, job.processedFilename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Arquivo processado não encontrado no disco' });
  }

  // Nome amigável para download baseado na ação realizada
  const method = job.processingInfo?.method || '';
  let downloadName;
  if (method === 'transcription') {
    const baseName = job.originalName.replace(/\.[^.]+$/, '');
    downloadName = `transcricao_${baseName}.pdf`;
  } else {
    let prefix = 'clean_';
    if (method.startsWith('compress_')) prefix = 'compressed_';
    if (method === 'speedup') prefix = `speed${job.processingInfo?.speed || 2}x_`;
    downloadName = `${prefix}${job.originalName}`;
  }

  res.download(filePath, downloadName, (err) => {
    if (err) {
      logger.error(`Erro no download de ${job.id}:`, err);
    }
  });
}

/**
 * GET /api/download-all
 * Download de todos os arquivos processados como ZIP.
 * Usa streaming para não carregar tudo em memória.
 */
export function handleDownloadAll(_req, res) {
  const completedJobs = getAllJobs().filter(
    (j) => j.status === 'completed' && j.processedFilename
  );

  if (completedJobs.length === 0) {
    return res.status(400).json({ error: 'Nenhum arquivo processado disponível' });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const zipName = `metadados_clean_${timestamp}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);

  const archive = archiver('zip', { zlib: { level: 1 } }); // Level 1: rápido, arquivos já comprimidos

  archive.on('error', (err) => {
    logger.error('Erro ao criar ZIP:', err);
    res.status(500).end();
  });

  // Pipe do archive direto para a response (streaming)
  archive.pipe(res);

  for (const job of completedJobs) {
    const filePath = path.join(config.storage.processedDir, job.processedFilename);
    if (fs.existsSync(filePath)) {
      const m = job.processingInfo?.method || '';
      let dlName;
      if (m === 'transcription') {
        const baseName = job.originalName.replace(/\.[^.]+$/, '');
        dlName = `transcricao_${baseName}.pdf`;
      } else {
        let dlPrefix = 'clean_';
        if (m.startsWith('compress_')) dlPrefix = 'compressed_';
        if (m === 'speedup') dlPrefix = `speed${job.processingInfo?.speed || 2}x_`;
        dlName = `${dlPrefix}${job.originalName}`;
      }
      archive.file(filePath, { name: dlName });
    }
  }

  archive.finalize();
}
