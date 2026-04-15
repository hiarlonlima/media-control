import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { GoogleGenerativeAI } from '@google/generative-ai';
import PDFDocument from 'pdfkit';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { probeVideo } from './videoProcessor.js';

/**
 * Extrai o áudio de um vídeo como WAV temporário.
 * Mono 16kHz para reduzir tamanho.
 */
async function extractAudio(videoPath, outputWavPath) {
  return new Promise((resolve, reject) => {
    const args = [
      '-y',
      '-i', videoPath,
      '-vn',
      '-acodec', 'pcm_s16le',
      '-ar', '16000',
      '-ac', '1',
      outputWavPath,
    ];

    const proc = spawn(config.processing.ffmpegPath, args);
    let stderr = '';

    proc.stderr.on('data', (d) => { stderr += d.toString().slice(-2048); });

    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`Falha ao extrair áudio: ${stderr.slice(-500)}`));
      }
      resolve();
    });

    proc.on('error', (err) => reject(new Error(`FFmpeg não encontrado: ${err.message}`)));
  });
}

/**
 * Transcreve um arquivo de áudio usando a API Google Gemini.
 * Envia o áudio inline e pede transcrição em português.
 */
async function transcribeAudio(audioPath) {
  if (!config.gemini.apiKey) {
    throw new Error('GEMINI_API_KEY não configurada. Adicione no arquivo .env');
  }

  const genAI = new GoogleGenerativeAI(config.gemini.apiKey);
  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

  const audioBuffer = fs.readFileSync(audioPath);
  const audioBase64 = audioBuffer.toString('base64');
  const fileSizeMB = audioBuffer.length / (1024 * 1024);

  logger.info(`Enviando áudio para Gemini (${fileSizeMB.toFixed(1)}MB)...`);

  const content = [
    {
      inlineData: {
        mimeType: 'audio/wav',
        data: audioBase64,
      },
    },
    {
      text: 'Transcreva o áudio acima em português brasileiro. Retorne apenas o texto da transcrição, sem comentários adicionais, sem timestamps, sem formatação especial. Se não houver fala, retorne exatamente "SEM_FALA".',
    },
  ];

  // Retry com backoff para lidar com rate limits (429)
  let result;
  const maxRetries = 5;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      result = await model.generateContent(content);
      break;
    } catch (err) {
      if (err.status === 429 && attempt < maxRetries) {
        const waitSec = Math.min(30 * (attempt + 1), 120);
        logger.warn(`Rate limit atingido, aguardando ${waitSec}s antes de tentar novamente (tentativa ${attempt + 1}/${maxRetries})...`);
        await new Promise((r) => setTimeout(r, waitSec * 1000));
      } else {
        throw err;
      }
    }
  }

  const response = result.response;
  const text = response.text().trim();

  if (text === 'SEM_FALA') {
    throw new Error('Nenhuma fala detectada no vídeo');
  }

  return text;
}

/**
 * Gera um PDF formatado com a transcrição do vídeo.
 */
function generatePDF(outputPath, videoName, transcription, videoInfo) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 60, bottom: 60, left: 60, right: 60 },
    });

    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);

    // Header
    doc.fontSize(22).font('Helvetica-Bold')
      .text('Transcrição de Vídeo', { align: 'center' });
    doc.moveDown(0.5);

    // Linha separadora
    doc.moveTo(60, doc.y).lineTo(535, doc.y).stroke('#cccccc');
    doc.moveDown(0.8);

    // Informações do vídeo
    doc.fontSize(10).font('Helvetica').fillColor('#666666');
    doc.text(`Arquivo: ${videoName}`);

    if (videoInfo) {
      const durationMin = Math.floor(parseFloat(videoInfo.duration || 0) / 60);
      const durationSec = Math.round(parseFloat(videoInfo.duration || 0) % 60);
      doc.text(`Duração: ${durationMin}min ${durationSec}s`);
      doc.text(`Resolução: ${videoInfo.width}x${videoInfo.height}`);
    }

    doc.text(`Data: ${new Date().toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })}`);

    doc.moveDown(1);
    doc.moveTo(60, doc.y).lineTo(535, doc.y).stroke('#cccccc');
    doc.moveDown(1);

    // Transcrição
    doc.fontSize(12).font('Helvetica').fillColor('#222222');
    doc.text(transcription, {
      align: 'left',
      lineGap: 6,
    });

    // Footer
    doc.moveDown(2);
    doc.moveTo(60, doc.y).lineTo(535, doc.y).stroke('#cccccc');
    doc.moveDown(0.5);
    doc.fontSize(8).fillColor('#999999')
      .text('Gerado automaticamente por Metadados', { align: 'center' });

    doc.end();

    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

/**
 * Processa a transcrição completa de um vídeo:
 * 1. Extrai áudio (WAV)
 * 2. Envia para Gemini API
 * 3. Gera PDF com a transcrição
 * 4. Limpa arquivos temporários
 */
export async function transcribeVideo(inputPath, outputPdfPath, onProgress) {
  const startTime = Date.now();
  const filename = path.basename(inputPath);
  const tempWavPath = inputPath.replace(/\.[^.]+$/, '_temp_audio.wav');

  logger.info(`Iniciando transcrição: ${filename}`);

  try {
    // 1. Analisa o vídeo
    onProgress?.(5);
    const probeData = await probeVideo(inputPath);
    const videoStream = probeData.streams.find((s) => s.codec_type === 'video');
    const videoInfo = {
      duration: probeData.format.duration,
      width: videoStream?.width,
      height: videoStream?.height,
    };

    // 2. Extrai áudio
    onProgress?.(15);
    logger.info(`Extraindo áudio de ${filename}...`);
    await extractAudio(inputPath, tempWavPath);

    // 3. Transcreve
    onProgress?.(30);
    logger.info(`Enviando para Gemini API...`);
    const transcription = await transcribeAudio(tempWavPath);
    onProgress?.(80);

    if (!transcription || transcription.trim().length === 0) {
      throw new Error('Nenhuma fala detectada no vídeo');
    }

    logger.info(`Transcrição obtida: ${transcription.length} caracteres`);

    // 4. Gera PDF
    onProgress?.(90);
    const originalName = path.basename(inputPath).replace(/_[a-f0-9]{8}\.[^.]+$/, '');
    await generatePDF(outputPdfPath, originalName, transcription, videoInfo);

    const duration = Date.now() - startTime;
    logger.info(`Transcrição concluída em ${(duration / 1000).toFixed(1)}s: ${filename}`);

    return {
      method: 'transcription',
      transcriptionLength: transcription.length,
      duration,
    };
  } finally {
    // Limpa arquivo temporário
    try { fs.unlinkSync(tempWavPath); } catch {}
  }
}
