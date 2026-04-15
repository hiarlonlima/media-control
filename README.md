# Metadados

Aplicação web para limpeza de metadados de imagens e vídeos sem perda de qualidade.

## Requisitos

- **Node.js** 20+
- **FFmpeg** (para processamento de vídeo)

```bash
# macOS
brew install ffmpeg

# Ubuntu/Debian
sudo apt install ffmpeg
```

## Instalação

```bash
# Backend
cd backend && npm install

# Frontend
cd frontend && npm install
```

## Execução

Terminal 1 - Backend:
```bash
cd backend
npm run dev
# Roda em http://localhost:3001
```

Terminal 2 - Frontend:
```bash
cd frontend
npm run dev
# Roda em http://localhost:3000
```

Abra http://localhost:3000 no navegador.

## Configuração

Edite `backend/.env`:

| Variável | Default | Descrição |
|---|---|---|
| `PORT` | 3001 | Porta do backend |
| `MAX_FILE_SIZE_MB` | 500 | Tamanho máximo por arquivo |
| `MAX_FILES_PER_UPLOAD` | 20 | Máximo de arquivos por upload |
| `MAX_CONCURRENT_JOBS` | 3 | Jobs paralelos de processamento |

## Como funciona

### Imagens (Sharp)
- Remove todos os metadados EXIF, XMP, ICC
- Aplica rotação EXIF antes de limpar (preserva orientação)
- JPEG: qualidade 100, sem subamostragem de cor (4:4:4)
- PNG: compressão lossless
- WebP: modo lossless

### Vídeos (FFmpeg)
- **Stream copy** (sem re-encode): copia streams bit-a-bit
- Remove metadados do container (`-map_metadata -1`)
- Remove capítulos
- Flags `bitexact` para saída determinística
- MP4: `faststart` para melhor streaming

### Por que stream copy?
Re-encodar vídeo SEMPRE introduz alguma perda, mesmo com CRF 0. O stream copy remonta o container sem tocar nos frames, resultando em qualidade idêntica ao original.

## Estrutura

```
backend/
  src/
    config/          # Configuração centralizada
    controllers/     # Handlers de rota
    middleware/      # Multer upload
    processors/      # imageProcessor, videoProcessor
    routes/          # Definição de rotas
    services/        # Job store, fila de processamento
    utils/           # Logger, helpers
  uploads/           # Arquivos enviados (gitignored)
  processed/         # Arquivos processados (gitignored)

frontend/
  app/               # Next.js App Router
  components/        # React components
  lib/               # API client
```
