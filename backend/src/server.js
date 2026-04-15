import express from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import apiRoutes from './routes/api.js';

const app = express();

// CORS: aceita qualquer origem em dev para funcionar via localhost e rede local
app.use(cors({
  origin: config.env === 'development'
    ? true  // Aceita qualquer origem em dev
    : ['http://localhost:3000', 'http://localhost:3002'],
  methods: ['GET', 'POST', 'DELETE'],
}));

app.use(express.json());

// Rotas da API
app.use('/api', apiRoutes);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handler global
app.use((err, _req, res, _next) => {
  logger.error('Erro não tratado:', err);

  // Erros do Multer
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: `Arquivo excede o tamanho máximo de ${config.storage.maxFileSizeMB}MB`,
    });
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({
      error: `Máximo de ${config.storage.maxFilesPerUpload} arquivos por vez`,
    });
  }
  if (err.message?.includes('Tipo de arquivo não suportado')) {
    return res.status(400).json({ error: err.message });
  }

  res.status(500).json({ error: 'Erro interno do servidor' });
});

app.listen(config.port, () => {
  logger.info(`Servidor rodando em http://localhost:${config.port}`);
  logger.info(`Ambiente: ${config.env}`);
  logger.info(`Upload dir: ${config.storage.uploadDir}`);
  logger.info(`Processed dir: ${config.storage.processedDir}`);
  logger.info(`Max concurrent jobs: ${config.processing.maxConcurrentJobs}`);
});
