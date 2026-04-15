import { v4 as uuidv4 } from 'uuid';
import { getMediaType, formatBytes } from '../utils/fileHelpers.js';
import { createJob, getAllJobs, getJob, getStats } from '../services/jobStore.js';
import { processingQueue } from '../services/processingService.js';
import { logger } from '../utils/logger.js';

/**
 * POST /api/upload
 * Recebe múltiplos arquivos, cria jobs e enfileira para processamento.
 */
export function handleUpload(req, res) {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ error: 'Nenhum arquivo enviado' });
  }

  const jobs = [];

  for (const file of req.files) {
    const fileId = uuidv4();
    const mediaType = getMediaType(file.mimetype);

    const job = createJob(fileId, {
      originalName: file.originalname,
      filename: file.filename,
      mimetype: file.mimetype,
      size: file.size,
      mediaType,
    });

    jobs.push(job);

    logger.info(`Upload recebido: ${file.originalname} (${formatBytes(file.size)}) -> ${fileId}`);
  }

  res.status(200).json({
    message: `${jobs.length} arquivo(s) enviado(s) com sucesso`,
    files: jobs,
  });
}

/**
 * POST /api/process
 * Inicia o processamento de todos os arquivos na fila.
 */
export function handleProcessAll(req, res) {
  const allJobs = getAllJobs();
  const queued = allJobs.filter((j) => j.status === 'queued');

  if (queued.length === 0) {
    return res.status(200).json({ message: 'Nenhum arquivo na fila para processar' });
  }

  for (const job of queued) {
    processingQueue.add(job.id);
  }

  res.status(200).json({
    message: `${queued.length} arquivo(s) enfileirado(s) para processamento`,
  });
}

/**
 * POST /api/process/:id
 * Inicia o processamento de um arquivo específico.
 */
export function handleProcessOne(req, res) {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({ error: 'Arquivo não encontrado' });
  }

  if (job.status !== 'queued') {
    return res.status(400).json({ error: `Arquivo já está com status: ${job.status}` });
  }

  processingQueue.add(job.id);

  res.status(200).json({ message: 'Processamento iniciado', job });
}

/**
 * POST /api/compress
 * Comprime todos os vídeos na fila (reduz tamanho sem perda perceptível).
 */
export function handleCompressAll(req, res) {
  const allJobs = getAllJobs();
  const queued = allJobs.filter((j) => j.status === 'queued' && j.mediaType === 'video');

  if (queued.length === 0) {
    return res.status(200).json({ message: 'Nenhum vídeo na fila para comprimir' });
  }

  for (const job of queued) {
    processingQueue.add(job.id, 'compress');
  }

  // Processa imagens normalmente (limpeza de metadados)
  const images = allJobs.filter((j) => j.status === 'queued' && j.mediaType === 'image');
  for (const job of images) {
    processingQueue.add(job.id, 'clean');
  }

  res.status(200).json({
    message: `${queued.length} vídeo(s) enfileirado(s) para compressão${images.length > 0 ? `, ${images.length} imagem(ns) para limpeza` : ''}`,
  });
}

/**
 * POST /api/compress/:id
 * Comprime um vídeo específico.
 */
export function handleCompressOne(req, res) {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({ error: 'Arquivo não encontrado' });
  }

  if (job.status !== 'queued') {
    return res.status(400).json({ error: `Arquivo já está com status: ${job.status}` });
  }

  if (job.mediaType !== 'video') {
    return res.status(400).json({ error: 'Compressão disponível apenas para vídeos' });
  }

  processingQueue.add(job.id, 'compress');

  res.status(200).json({ message: 'Compressão iniciada', job });
}

/**
 * POST /api/transcribe
 * Transcreve todos os vídeos na fila e gera PDFs.
 */
export function handleTranscribeAll(req, res) {
  const allJobs = getAllJobs();
  const queued = allJobs.filter((j) => j.status === 'queued' && j.mediaType === 'video');

  if (queued.length === 0) {
    return res.status(200).json({ message: 'Nenhum vídeo na fila para transcrever' });
  }

  for (const job of queued) {
    processingQueue.add(job.id, 'transcribe');
  }

  res.status(200).json({
    message: `${queued.length} vídeo(s) enfileirado(s) para transcrição`,
  });
}

/**
 * POST /api/transcribe/:id
 * Transcreve um vídeo específico.
 */
export function handleTranscribeOne(req, res) {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({ error: 'Arquivo não encontrado' });
  }
  if (job.status !== 'queued') {
    return res.status(400).json({ error: `Arquivo já está com status: ${job.status}` });
  }
  if (job.mediaType !== 'video') {
    return res.status(400).json({ error: 'Transcrição disponível apenas para vídeos' });
  }

  processingQueue.add(job.id, 'transcribe');
  res.status(200).json({ message: 'Transcrição iniciada', job });
}

/**
 * POST /api/speedup
 * Acelera todos os vídeos na fila. Body: { speed: 1.5 }
 */
export function handleSpeedUpAll(req, res) {
  const speed = parseFloat(req.body?.speed);
  if (!speed || speed < 1.0 || speed > 10) {
    return res.status(400).json({ error: 'Velocidade inválida. Use um valor entre 1.0 e 10.' });
  }

  const allJobs = getAllJobs();
  const queued = allJobs.filter((j) => j.status === 'queued' && j.mediaType === 'video');

  if (queued.length === 0) {
    return res.status(200).json({ message: 'Nenhum vídeo na fila para acelerar' });
  }

  for (const job of queued) {
    processingQueue.add(job.id, 'speedup', { speed });
  }

  // Processa imagens normalmente
  const images = allJobs.filter((j) => j.status === 'queued' && j.mediaType === 'image');
  for (const job of images) {
    processingQueue.add(job.id, 'clean');
  }

  res.status(200).json({
    message: `${queued.length} vídeo(s) enfileirado(s) para aceleração ${speed}x`,
  });
}

/**
 * POST /api/speedup/:id
 * Acelera um vídeo específico. Body: { speed: 1.5 }
 */
export function handleSpeedUpOne(req, res) {
  const speed = parseFloat(req.body?.speed);
  if (!speed || speed < 1.0 || speed > 10) {
    return res.status(400).json({ error: 'Velocidade inválida. Use um valor entre 1.0 e 10.' });
  }

  const job = getJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Arquivo não encontrado' });
  }
  if (job.status !== 'queued') {
    return res.status(400).json({ error: `Arquivo já está com status: ${job.status}` });
  }
  if (job.mediaType !== 'video') {
    return res.status(400).json({ error: 'Aceleração disponível apenas para vídeos' });
  }

  processingQueue.add(job.id, 'speedup', { speed });
  res.status(200).json({ message: `Aceleração ${speed}x iniciada`, job });
}

/**
 * GET /api/status
 * Retorna o status de todos os jobs.
 */
export function handleStatus(_req, res) {
  const jobs = getAllJobs();
  const stats = getStats();
  res.status(200).json({ stats, files: jobs });
}

/**
 * GET /api/status/:id
 * Retorna o status de um job específico.
 */
export function handleStatusOne(req, res) {
  const job = getJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Arquivo não encontrado' });
  }
  res.status(200).json(job);
}
