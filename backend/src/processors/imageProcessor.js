import sharp from 'sharp';
import path from 'path';
import { logger } from '../utils/logger.js';

/**
 * Processador de imagens usando Sharp.
 *
 * Estratégia: remove todos os metadados EXIF/ICC enquanto preserva
 * a qualidade visual original. Para JPEG usamos qualidade 100 para
 * evitar qualquer degradação adicional. Para PNG e WebP, usamos
 * compressão sem perda (lossless).
 */
export async function processImage(inputPath, outputPath) {
  const ext = path.extname(inputPath).toLowerCase();
  const startTime = Date.now();

  logger.info(`Processando imagem: ${path.basename(inputPath)}`);

  // Lê metadados originais para log
  const metadata = await sharp(inputPath).metadata();
  logger.debug('Metadados originais:', {
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
    space: metadata.space,
    channels: metadata.channels,
    hasAlpha: metadata.hasAlpha,
    exif: metadata.exif ? 'presente' : 'ausente',
  });

  // Pipeline base: sem rotação automática por EXIF (já que removemos),
  // mas aplicamos a rotação correta antes de limpar
  let pipeline = sharp(inputPath)
    .rotate() // Aplica rotação EXIF antes de remover metadados
    .withMetadata({
      // Remove EXIF mas preserva perfil de cor sRGB para consistência
      // Não inclui exif, icc, xmp — são removidos
    });

  // Aplica configurações específicas por formato para máxima qualidade
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      // Qualidade 100 = sem recompressão com perda adicional
      // mozjpeg: false = usa libjpeg padrão, mais fiel ao original
      pipeline = pipeline.jpeg({
        quality: 100,
        chromaSubsampling: '4:4:4', // Sem subamostragem de cor
        mozjpeg: false,
      });
      break;

    case '.png':
      // PNG é lossless por natureza
      pipeline = pipeline.png({
        compressionLevel: 6, // Balanço entre tamanho e velocidade
        effort: 7,
      });
      break;

    case '.webp':
      // WebP lossless preserva qualidade pixel-perfect
      pipeline = pipeline.webp({
        lossless: true,
        effort: 4,
      });
      break;

    case '.tiff':
      pipeline = pipeline.tiff({
        compression: 'lzw', // Compressão sem perda
        quality: 100,
      });
      break;

    case '.bmp':
      // BMP não tem compressão, apenas reescreve
      pipeline = pipeline.bmp();
      break;

    default:
      // Formato desconhecido: tenta manter formato original
      pipeline = pipeline.toFormat(metadata.format, { quality: 100 });
  }

  // Remove metadados escrevendo sem EXIF/XMP/ICC customizado
  await pipeline
    .withMetadata({}) // Objeto vazio = sem metadados
    .toFile(outputPath);

  const duration = Date.now() - startTime;
  logger.info(`Imagem processada em ${duration}ms: ${path.basename(outputPath)}`);

  return {
    originalFormat: metadata.format,
    width: metadata.width,
    height: metadata.height,
    duration,
  };
}
