import { spawn } from 'child_process';
import path from 'path';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

/**
 * Obtém informações detalhadas do vídeo via ffprobe.
 * Retorna streams de áudio/vídeo e metadados do container.
 */
export async function probeVideo(inputPath) {
  return new Promise((resolve, reject) => {
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      inputPath,
    ];

    const proc = spawn(config.processing.ffprobePath, args);
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d) => (stdout += d));
    proc.stderr.on('data', (d) => (stderr += d));

    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`ffprobe falhou (code ${code}): ${stderr}`));
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        reject(new Error(`Falha ao parsear saída do ffprobe: ${e.message}`));
      }
    });

    proc.on('error', (err) => reject(new Error(`ffprobe não encontrado: ${err.message}`)));
  });
}

/**
 * Processador de vídeo usando FFmpeg.
 *
 * Estratégia de re-encode inteligente:
 * 1. Primeiro tenta "stream copy" (-c copy) que apenas remonta o container
 *    sem re-encodar. Isso é instantâneo e sem NENHUMA perda de qualidade.
 * 2. O stream copy funciona para a maioria dos casos onde só precisamos
 *    limpar metadados.
 * 3. Sempre remove todos os metadados do container (-map_metadata -1).
 * 4. Gera novos timestamps.
 *
 * Por que stream copy em vez de re-encode?
 * - Re-encodar SEMPRE introduz alguma perda (mesmo com CRF 0/lossless)
 * - Stream copy é 100x mais rápido
 * - O arquivo resultante tem a mesma qualidade bit-a-bit do original
 * - Apenas o container (mp4/mkv) é reescrito, não os frames
 */
export async function processVideo(inputPath, outputPath, onProgress) {
  const startTime = Date.now();
  const filename = path.basename(inputPath);

  logger.info(`Processando vídeo: ${filename}`);

  // 1. Analisa o vídeo original
  const probeData = await probeVideo(inputPath);
  const format = probeData.format;
  const videoStream = probeData.streams.find((s) => s.codec_type === 'video');
  const audioStream = probeData.streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    throw new Error('Nenhuma stream de vídeo encontrada no arquivo');
  }

  logger.debug('Info do vídeo original:', {
    codec: videoStream.codec_name,
    resolution: `${videoStream.width}x${videoStream.height}`,
    fps: videoStream.r_frame_rate,
    bitrate: format.bit_rate,
    duration: format.duration,
    audioCodec: audioStream?.codec_name,
  });

  // 2. Monta argumentos do FFmpeg
  const args = buildFFmpegArgs(inputPath, outputPath, probeData);

  // 3. Executa FFmpeg
  await runFFmpeg(args, format.duration, onProgress);

  const duration = Date.now() - startTime;
  logger.info(`Vídeo processado em ${duration}ms: ${filename}`);

  return {
    codec: videoStream.codec_name,
    width: videoStream.width,
    height: videoStream.height,
    fps: videoStream.r_frame_rate,
    bitrate: format.bit_rate,
    audiCodec: audioStream?.codec_name,
    duration,
    method: 'stream_copy', // Sempre stream copy para máxima qualidade
  };
}

/**
 * Comprime vídeo reduzindo o tamanho do arquivo sem perda perceptível de qualidade.
 *
 * Estratégia adaptativa baseada no tamanho do arquivo:
 *
 * - Arquivos <= 200MB: H.265 (HEVC) com CRF 23, preset medium
 *   → Melhor compressão (~40-50% menor), mais lento
 *
 * - Arquivos > 200MB: H.264 com CRF 23, preset fast
 *   → Compressão boa (~20-35% menor), 5-10x mais rápido que H.265
 *   → Evita timeout em vídeos longos
 *
 * Em todos os casos:
 * - Áudio é copiado sem re-encode (zero perda)
 * - Metadados são removidos
 * - Qualidade visualmente idêntica ao original (CRF 23 é "visually lossless")
 */
export async function compressVideo(inputPath, outputPath, onProgress) {
  const startTime = Date.now();
  const filename = path.basename(inputPath);

  logger.info(`Comprimindo vídeo: ${filename}`);

  const probeData = await probeVideo(inputPath);
  const format = probeData.format;
  const videoStream = probeData.streams.find((s) => s.codec_type === 'video');
  const audioStream = probeData.streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    throw new Error('Nenhuma stream de vídeo encontrada no arquivo');
  }

  const fileSizeMB = parseInt(format.size || '0', 10) / (1024 * 1024);
  const durationSec = parseFloat(format.duration || '0');
  const useH265 = fileSizeMB <= 200;
  const codecLabel = useH265 ? 'H.265' : 'H.264';

  logger.info(`Compressão: codec=${codecLabel}, tamanho=${fileSizeMB.toFixed(0)}MB, duração=${Math.round(durationSec)}s, resolução=${videoStream.width}x${videoStream.height}`);

  const args = buildCompressArgs(inputPath, outputPath, probeData, useH265);

  // Timeout proporcional: 3x a duração do vídeo, mínimo 5min, máximo 3h
  const timeoutMs = Math.max(5 * 60 * 1000, Math.min(3 * 60 * 60 * 1000, durationSec * 3 * 1000));
  logger.info(`Timeout configurado: ${Math.round(timeoutMs / 60000)} minutos`);

  await runFFmpeg(args, format.duration, onProgress, timeoutMs);

  const duration = Date.now() - startTime;
  logger.info(`Vídeo comprimido em ${(duration / 1000).toFixed(1)}s: ${filename}`);

  return {
    codec: useH265 ? 'hevc' : 'h264',
    width: videoStream.width,
    height: videoStream.height,
    fps: videoStream.r_frame_rate,
    originalBitrate: format.bit_rate,
    audiCodec: audioStream?.codec_name,
    duration,
    method: useH265 ? 'compress_h265' : 'compress_h264',
  };
}

/**
 * Constrói argumentos do FFmpeg para compressão.
 *
 * Decisões de codec:
 * - H.265: melhor compressão, mas 5-10x mais lento. Ideal para arquivos pequenos/médios.
 * - H.264: compressão boa, muito mais rápido. Ideal para arquivos grandes (>200MB).
 *
 * CRF 23 em ambos os codecs produz qualidade visualmente idêntica ao original.
 * Áudio é sempre copiado sem alteração (zero perda).
 */
function buildCompressArgs(inputPath, outputPath, probeData, useH265) {
  const fileSizeMB = parseInt(probeData.format.size || '0', 10) / (1024 * 1024);
  const videoStream = probeData.streams.find((s) => s.codec_type === 'video');
  const audioStream = probeData.streams.find((s) => s.codec_type === 'audio');

  // Calcula bitrate do vídeo (total - áudio) para limitar a saída
  const totalBitrate = parseInt(probeData.format.bit_rate || '0', 10);
  const audioBitrate = parseInt(audioStream?.bit_rate || '128000', 10);
  const videoBitrate = totalBitrate - audioBitrate;

  // Usa 90% do bitrate original como teto — garante que NUNCA fica maior
  const maxrate = Math.max(100000, Math.round(videoBitrate * 0.9));
  const bufsize = maxrate * 2;

  logger.info(`Bitrate: original=${Math.round(videoBitrate/1000)}kbps, maxrate=${Math.round(maxrate/1000)}kbps`);

  const args = [
    '-y',
    '-i', inputPath,
    '-map', '0:v',               // Mapeia stream de vídeo
    '-map', '0:a?',              // Mapeia áudio se existir (? = opcional)
  ];

  if (useH265) {
    // H.265 para arquivos <= 200MB (melhor compressão)
    const preset = fileSizeMB > 100 ? 'fast' : 'medium';
    args.push(
      '-c:v', 'libx265',
      '-crf', '23',
      '-maxrate', `${maxrate}`,    // Limita bitrate ao original
      '-bufsize', `${bufsize}`,
      '-preset', preset,
      '-tag:v', 'hvc1',
      '-x265-params', 'pools=2:frame-threads=2:lookahead-slices=2',
    );
  } else {
    // H.264 para arquivos > 200MB (muito mais rápido)
    args.push(
      '-c:v', 'libx264',
      '-crf', '23',
      '-maxrate', `${maxrate}`,    // Limita bitrate ao original
      '-bufsize', `${bufsize}`,
      '-preset', 'fast',
      '-profile:v', 'high',
      '-level', '4.1',
    );
  }

  args.push(
    '-c:a', 'copy',              // Áudio: cópia exata (sem perda)
    '-map_metadata', '-1',       // Remove metadados
    '-map_chapters', '-1',       // Remove capítulos
    '-movflags', '+faststart',   // Otimiza para streaming
    outputPath,
  );

  return args;
}

/**
 * Acelera vídeo mantendo o pitch original da voz.
 *
 * Estratégia:
 * - Vídeo: filtro setpts=PTS/speed para alterar velocidade dos frames
 * - Áudio: filtro atempo para acelerar sem alterar pitch (preserva tom da voz)
 *   - atempo aceita 0.5 a 100.0, mas para melhor qualidade encadeamos filtros
 *     em fatores de no máximo 2.0 (ex: 3x = atempo=2.0,atempo=1.5)
 * - Re-encode necessário (filtros exigem decodificação)
 * - Usa CRF 18 (visually lossless) para preservar qualidade máxima
 * - Áudio re-encodado em AAC com bitrate alto para não perder qualidade
 */
export async function speedUpVideo(inputPath, outputPath, speed, onProgress) {
  const startTime = Date.now();
  const filename = path.basename(inputPath);

  logger.info(`Acelerando vídeo ${speed}x: ${filename}`);

  const probeData = await probeVideo(inputPath);
  const format = probeData.format;
  const videoStream = probeData.streams.find((s) => s.codec_type === 'video');
  const audioStream = probeData.streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    throw new Error('Nenhuma stream de vídeo encontrada no arquivo');
  }

  const durationSec = parseFloat(format.duration || '0');

  logger.info(`SpeedUp: velocidade=${speed}x, duração original=${Math.round(durationSec)}s, nova duração~${Math.round(durationSec / speed)}s`);

  const args = buildSpeedUpArgs(inputPath, outputPath, probeData, speed);

  // Timeout: baseado na duração ORIGINAL (é isso que o FFmpeg processa)
  const timeoutMs = Math.max(5 * 60 * 1000, Math.min(3 * 60 * 60 * 1000, durationSec * 3 * 1000));

  await runFFmpeg(args, format.duration, onProgress, timeoutMs);

  const duration = Date.now() - startTime;
  logger.info(`Vídeo acelerado ${speed}x em ${(duration / 1000).toFixed(1)}s: ${filename}`);

  return {
    codec: 'h264',
    width: videoStream.width,
    height: videoStream.height,
    fps: videoStream.r_frame_rate,
    originalBitrate: format.bit_rate,
    audiCodec: audioStream ? 'aac' : null,
    duration,
    speed,
    method: 'speedup',
  };
}

/**
 * Constrói filtro atempo encadeado para velocidades > 2.0.
 * O filtro atempo do FFmpeg aceita 0.5-100.0 mas qualidade é melhor
 * quando limitamos cada estágio a 2.0x.
 * Ex: 3x = "atempo=2.0,atempo=1.5" | 4x = "atempo=2.0,atempo=2.0"
 */
function buildAtempoFilter(speed) {
  const filters = [];
  let remaining = speed;
  while (remaining > 1.001) {
    const factor = Math.min(2.0, remaining);
    filters.push(`atempo=${factor}`);
    remaining /= factor;
  }
  return filters.join(',');
}

/**
 * Constrói argumentos do FFmpeg para speed up.
 * - Vídeo: setpts + re-encode com CRF 18 (qualidade máxima)
 * - Áudio: atempo (preserva pitch) + AAC alta qualidade
 */
function buildSpeedUpArgs(inputPath, outputPath, probeData, speed) {
  const audioStream = probeData.streams.find((s) => s.codec_type === 'audio');
  const audioBitrate = parseInt(audioStream?.bit_rate || '128000', 10);
  // Mantém bitrate de áudio original, mínimo 128kbps
  const targetAudioBitrate = Math.max(128000, audioBitrate);

  const args = [
    '-y',
    '-i', inputPath,
    // Filtro de vídeo: acelera alterando timestamps dos frames
    '-filter:v', `setpts=PTS/${speed}`,
    // Codec de vídeo: H.264 CRF 18 (visually lossless)
    '-c:v', 'libx264',
    '-crf', '18',
    '-preset', 'fast',
    '-profile:v', 'high',
  ];

  if (audioStream) {
    // Filtro de áudio: atempo preserva pitch naturalmente
    args.push(
      '-filter:a', buildAtempoFilter(speed),
      '-c:a', 'aac',
      '-b:a', `${targetAudioBitrate}`,
    );
  } else {
    args.push('-an'); // Sem áudio
  }

  args.push(
    '-map_metadata', '-1',
    '-map_chapters', '-1',
    '-movflags', '+faststart',
    outputPath,
  );

  return args;
}

/**
 * Constrói os argumentos do FFmpeg.
 * Usa stream copy (sem re-encode) + limpeza completa de metadados.
 */
function buildFFmpegArgs(inputPath, outputPath, probeData) {
  const ext = path.extname(outputPath).toLowerCase();

  const args = [
    '-y',                    // Sobrescreve sem perguntar
    '-i', inputPath,         // Arquivo de entrada
    '-map', '0',             // Copia todas as streams (vídeo, áudio, legendas)
    '-c', 'copy',            // Stream copy: sem re-encode
    '-map_metadata', '-1',   // Remove TODOS os metadados do container
    '-fflags', '+bitexact',  // Não adiciona metadados do encoder
    '-flags:v', '+bitexact', // Saída determinística para vídeo
    '-flags:a', '+bitexact', // Saída determinística para áudio
  ];

  // Para MP4: move o moov atom para o início (melhor streaming)
  if (ext === '.mp4' || ext === '.mov') {
    args.push('-movflags', '+faststart');
  }

  // Remove capítulos (metadado frequentemente esquecido)
  args.push('-map_chapters', '-1');

  args.push(outputPath);
  return args;
}

/**
 * Executa o FFmpeg como processo filho.
 * - Monitora stderr para extrair progresso
 * - Limita acumulação de stderr para evitar consumo excessivo de memória
 * - Timeout de 30 minutos para evitar processos zumbis
 */
function runFFmpeg(args, totalDuration, onProgress, timeoutMs) {
  const TIMEOUT_MS = timeoutMs || 30 * 60 * 1000; // Default 30 min

  return new Promise((resolve, reject) => {
    const proc = spawn(config.processing.ffmpegPath, args);
    let stderrTail = '';  // Guarda apenas as últimas linhas do stderr
    let killed = false;

    // Timeout para evitar processos zumbis
    const timer = setTimeout(() => {
      killed = true;
      proc.kill('SIGKILL');
      reject(new Error(`FFmpeg timeout: processo levou mais de ${Math.round(TIMEOUT_MS / 60000)} minutos`));
    }, TIMEOUT_MS);

    proc.stderr.on('data', (data) => {
      const chunk = data.toString();

      // Guarda apenas os últimos 4KB do stderr para diagnóstico
      stderrTail = (stderrTail + chunk).slice(-4096);

      // Extrai progresso do FFmpeg (time=HH:MM:SS.ms)
      if (onProgress && totalDuration) {
        const timeMatch = chunk.match(/time=(\d+):(\d+):(\d+\.\d+)/);
        if (timeMatch) {
          const currentSeconds =
            parseInt(timeMatch[1]) * 3600 +
            parseInt(timeMatch[2]) * 60 +
            parseFloat(timeMatch[3]);
          const progress = Math.min(
            99,
            Math.round((currentSeconds / parseFloat(totalDuration)) * 100)
          );
          onProgress(progress);
        }
      }
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return; // Já rejeitou pelo timeout
      if (code !== 0) {
        logger.error(`FFmpeg falhou (code ${code}):\n${stderrTail}`);
        return reject(new Error(`FFmpeg saiu com código ${code}`));
      }
      resolve();
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`FFmpeg não encontrado: ${err.message}. Instale com: brew install ffmpeg`));
    });
  });
}
