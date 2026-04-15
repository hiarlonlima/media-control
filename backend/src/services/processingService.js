import path from 'path';
import fs from 'fs/promises';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { getMediaType, generateUniqueFilename, ensureDir } from '../utils/fileHelpers.js';
import { processImage } from '../processors/imageProcessor.js';
import { processVideo, compressVideo, speedUpVideo } from '../processors/videoProcessor.js';
import { transcribeVideo } from '../processors/transcriptionProcessor.js';
import { getJob, updateJob, JobStatus } from './jobStore.js';

/**
 * Fila simples de processamento em memória.
 *
 * Implementa processamento paralelo controlado:
 * - Máximo de N jobs simultâneos (config.processing.maxConcurrentJobs)
 * - Novos jobs aguardam na fila até haver slot disponível
 * - Evita sobrecarga de CPU/memória no servidor
 *
 * Em produção, substituir por BullMQ + Redis para:
 * - Persistência de fila
 * - Retry automático
 * - Múltiplos workers
 * - Monitoramento (Bull Board)
 */
class ProcessingQueue {
  constructor() {
    this.queue = [];
    this.activeCount = 0;
    this.activeCompressCount = 0;
    this.maxConcurrent = config.processing.maxConcurrentJobs;
    // Compressão H.265 é CPU-intensiva: máximo 1 simultâneo
    // Evita travamento do sistema em arquivos grandes
    this.maxConcurrentCompress = 1;
  }

  add(fileId, action = 'clean', params = {}) {
    this.queue.push({ fileId, action, params });
    this._processNext();
  }

  async _processNext() {
    if (this.activeCount >= this.maxConcurrent || this.queue.length === 0) {
      return;
    }

    // Encontra próximo job elegível (respeita limite de encode pesado)
    // Ações pesadas (CPU ou API com rate limit): máximo 1 simultâneo
    const heavyActions = ['compress', 'speedup', 'transcribe'];
    let idx = this.queue.findIndex((item) => {
      if (heavyActions.includes(item.action) && this.activeCompressCount >= this.maxConcurrentCompress) {
        return false;
      }
      return true;
    });

    if (idx === -1) return;

    const { fileId, action, params } = this.queue.splice(idx, 1)[0];
    this.activeCount++;
    const isHeavy = heavyActions.includes(action);
    if (isHeavy) this.activeCompressCount++;

    try {
      await processFile(fileId, action, params);
    } catch (err) {
      logger.error(`Erro fatal no processamento de ${fileId}:`, err);
    } finally {
      this.activeCount--;
      if (isHeavy) this.activeCompressCount--;
      this._processNext();
    }
  }
}

export const processingQueue = new ProcessingQueue();

/**
 * Processa um arquivo individual.
 * Detecta tipo (imagem/vídeo) e roteia para o processador correto.
 */
async function processFile(fileId, action = 'clean', params = {}) {
  const job = getJob(fileId);
  if (!job) {
    logger.error(`Job não encontrado: ${fileId}`);
    return;
  }

  const inputPath = path.join(config.storage.uploadDir, job.filename);
  // Transcrição gera PDF, não vídeo
  const isTranscription = action === 'transcribe';
  const prefixMap = { compress: 'compressed_', speedup: `speed${params.speed || 2}x_`, transcribe: 'transcricao_', clean: 'clean_' };
  const prefix = prefixMap[action] || 'clean_';
  const ext = isTranscription ? '.pdf' : path.extname(job.filename);
  const baseName = isTranscription ? job.filename.replace(/\.[^.]+$/, '') : job.filename;
  const outputFilename = `${prefix}${baseName}${isTranscription ? '.pdf' : ''}`;
  const outputPath = isTranscription
    ? path.join(config.storage.processedDir, outputFilename)
    : path.join(config.storage.processedDir, `${prefix}${job.filename}`);

  await ensureDir(config.storage.processedDir);

  updateJob(fileId, { status: JobStatus.PROCESSING, progress: 5 });

  try {
    const mediaType = getMediaType(job.mimetype);
    let processingInfo;

    if (mediaType === 'image') {
      updateJob(fileId, { progress: 20 });
      processingInfo = await processImage(inputPath, outputPath);
      updateJob(fileId, { progress: 90 });
    } else if (mediaType === 'video' && action === 'transcribe') {
      processingInfo = await transcribeVideo(inputPath, outputPath, (progress) => {
        updateJob(fileId, { progress: Math.max(5, progress) });
      });
    } else if (mediaType === 'video' && action === 'speedup') {
      processingInfo = await speedUpVideo(inputPath, outputPath, params.speed || 2, (progress) => {
        updateJob(fileId, { progress: Math.max(5, progress) });
      });
    } else if (mediaType === 'video' && action === 'compress') {
      processingInfo = await compressVideo(inputPath, outputPath, (progress) => {
        updateJob(fileId, { progress: Math.max(5, progress) });
      });
    } else if (mediaType === 'video') {
      processingInfo = await processVideo(inputPath, outputPath, (progress) => {
        updateJob(fileId, { progress: Math.max(5, progress) });
      });
    } else {
      throw new Error(`Tipo de mídia não suportado: ${job.mimetype}`);
    }

    // Verifica se o arquivo de saída foi gerado
    await fs.access(outputPath);
    const outputStat = await fs.stat(outputPath);

    updateJob(fileId, {
      status: JobStatus.COMPLETED,
      progress: 100,
      processedFilename: outputFilename,
      processedSize: outputStat.size,
      processingInfo,
    });

    logger.info(`Arquivo processado com sucesso: ${job.originalName} -> ${outputFilename}`);

    // Remove arquivo original após processamento para economizar espaço
    // Em produção, manter ambos e limpar via cron/TTL
    // await fs.unlink(inputPath);
  } catch (err) {
    logger.error(`Erro ao processar ${job.originalName}:`, err);
    updateJob(fileId, {
      status: JobStatus.ERROR,
      progress: 0,
      error: err.message,
    });
  }
}
