"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import DropZone from "@/components/DropZone";
import FileList from "@/components/FileList";
import {
  uploadFiles,
  processAll,
  compressAll,
  speedUpAll,
  transcribeAll,
  getStatus,
  getDownloadAllUrl,
  FileJob,
} from "@/lib/api";

export default function Home() {
  const [files, setFiles] = useState<FileJob[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [selectedSpeed, setSelectedSpeed] = useState(1.5);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Polling de status enquanto houver jobs ativos
  const startPolling = useCallback(() => {
    if (pollingRef.current) return;
    pollingRef.current = setInterval(async () => {
      try {
        const data = await getStatus();
        setFiles(data.files);

        // Para o polling se não há mais jobs em andamento
        const hasActive = data.files.some(
          (f) => f.status === "queued" || f.status === "processing"
        );
        if (!hasActive && pollingRef.current) {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
        }
      } catch {
        // Silencia erros de rede no polling
      }
    }, 800);
  }, []);

  // Limpa polling ao desmontar
  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, []);

  // Carrega status inicial
  useEffect(() => {
    getStatus()
      .then((data) => {
        setFiles(data.files);
        const hasActive = data.files.some(
          (f) => f.status === "queued" || f.status === "processing"
        );
        if (hasActive) startPolling();
      })
      .catch(() => {});
  }, [startPolling]);

  const handleUpload = useCallback(
    async (selectedFiles: File[]) => {
      setUploading(true);
      setUploadProgress(0);
      setError(null);

      try {
        const result = await uploadFiles(selectedFiles, setUploadProgress);
        setFiles((prev) => [...result.files, ...prev]);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro no upload");
      } finally {
        setUploading(false);
        setUploadProgress(0);
      }
    },
    []
  );

  const handleProcessAll = useCallback(async () => {
    setError(null);
    try {
      await processAll();
      startPolling();
      const data = await getStatus();
      setFiles(data.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao processar");
    }
  }, [startPolling]);

  const handleCompressAll = useCallback(async () => {
    setError(null);
    try {
      await compressAll();
      startPolling();
      const data = await getStatus();
      setFiles(data.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao comprimir");
    }
  }, [startPolling]);

  const handleTranscribeAll = useCallback(async () => {
    setError(null);
    try {
      await transcribeAll();
      startPolling();
      const data = await getStatus();
      setFiles(data.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao transcrever");
    }
  }, [startPolling]);

  const handleSpeedUpAll = useCallback(async () => {
    setError(null);
    try {
      await speedUpAll(selectedSpeed);
      startPolling();
      const data = await getStatus();
      setFiles(data.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao acelerar");
    }
  }, [startPolling, selectedSpeed]);

  const queuedCount = files.filter((f) => f.status === "queued").length;
  const queuedVideoCount = files.filter((f) => f.status === "queued" && f.mediaType === "video").length;
  const processingCount = files.filter((f) => f.status === "processing").length;
  const completedCount = files.filter((f) => f.status === "completed").length;

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="border-b border-zinc-800">
        <div className="max-w-4xl mx-auto px-6 py-5 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Metadados</h1>
            <p className="text-sm text-zinc-500 mt-0.5">
              Limpeza de metadados sem perda de qualidade
            </p>
          </div>
          {files.length > 0 && (
            <div className="flex items-center gap-3 text-xs text-zinc-500">
              <span>{files.length} arquivo(s)</span>
              {processingCount > 0 && (
                <span className="text-blue-400">
                  {processingCount} processando
                </span>
              )}
              {completedCount > 0 && (
                <span className="text-green-400">
                  {completedCount} pronto(s)
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        {/* Drop Zone */}
        <DropZone onFilesSelected={handleUpload} disabled={uploading} />

        {/* Upload progress */}
        {uploading && (
          <div className="space-y-2">
            <div className="flex justify-between text-sm text-zinc-400">
              <span>Enviando arquivos...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 rounded-full transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center justify-between">
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              className="text-red-500 hover:text-red-300"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        {/* Action buttons */}
        {files.length > 0 && (
          <div className="flex flex-wrap gap-3">
            {queuedCount > 0 && (
              <button
                onClick={handleProcessAll}
                disabled={processingCount > 0}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
              >
                Limpar metadados ({queuedCount})
              </button>
            )}

            {queuedVideoCount > 0 && (
              <button
                onClick={handleCompressAll}
                disabled={processingCount > 0}
                className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                  />
                </svg>
                Comprimir vídeos ({queuedVideoCount})
              </button>
            )}

            {queuedVideoCount > 0 && (
              <button
                onClick={handleTranscribeAll}
                disabled={processingCount > 0}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
                Transcrever ({queuedVideoCount})
              </button>
            )}

            {queuedVideoCount > 0 && (
              <div className="flex items-center gap-3">
                <button
                  onClick={handleSpeedUpAll}
                  disabled={processingCount > 0}
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2 shrink-0"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M13 5l7 7-7 7M5 5l7 7-7 7"
                    />
                  </svg>
                  Acelerar {selectedSpeed.toFixed(1)}x
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-500">1.0x</span>
                  <input
                    type="range"
                    min="1.0"
                    max="1.9"
                    step="0.1"
                    value={selectedSpeed}
                    onChange={(e) => setSelectedSpeed(parseFloat(e.target.value))}
                    className="w-28 h-1.5 accent-amber-500 cursor-pointer"
                  />
                  <span className="text-xs text-zinc-500">1.9x</span>
                </div>
              </div>
            )}

            {completedCount > 0 && (
              <a
                href={getDownloadAllUrl()}
                className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
                Baixar tudo ({completedCount})
              </a>
            )}
          </div>
        )}

        {/* File list */}
        <FileList files={files} />

        {/* Empty state */}
        {files.length === 0 && !uploading && (
          <div className="text-center py-12 text-zinc-600">
            <p>Nenhum arquivo enviado ainda.</p>
            <p className="text-sm mt-1">
              Arraste imagens ou vídeos para começar.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
