"use client";

import { FileJob, formatBytes, getDownloadUrl } from "@/lib/api";

interface FileListProps {
  files: FileJob[];
}

const STATUS_CONFIG = {
  queued: {
    label: "Na fila",
    color: "text-zinc-400",
    bg: "bg-zinc-800",
    dot: "bg-zinc-400",
  },
  processing: {
    label: "Processando",
    color: "text-blue-400",
    bg: "bg-blue-500/10",
    dot: "bg-blue-400 animate-pulse",
  },
  completed: {
    label: "Concluído",
    color: "text-green-400",
    bg: "bg-green-500/10",
    dot: "bg-green-400",
  },
  error: {
    label: "Erro",
    color: "text-red-400",
    bg: "bg-red-500/10",
    dot: "bg-red-400",
  },
};

function FileIcon({ type }: { type: string }) {
  if (type === "video") {
    return (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
          d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
        />
      </svg>
    );
  }
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
        d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  );
}

export default function FileList({ files }: FileListProps) {
  if (files.length === 0) return null;

  return (
    <div className="space-y-2">
      {files.map((file) => {
        const status = STATUS_CONFIG[file.status];

        return (
          <div
            key={file.id}
            className={`flex items-center gap-4 p-4 rounded-lg ${status.bg} border border-zinc-800 transition-colors`}
          >
            {/* Ícone do tipo */}
            <div className="text-zinc-500 shrink-0">
              <FileIcon type={file.mediaType} />
            </div>

            {/* Info do arquivo */}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-zinc-200 truncate">
                {file.originalName}
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">
                {file.processingInfo?.method === "transcription" ? (
                  <span className="text-emerald-400">PDF gerado</span>
                ) : (
                  <>
                    {formatBytes(file.size)}
                    {file.processedSize
                      ? ` → ${formatBytes(file.processedSize)}`
                      : ""}
                    {file.processedSize && file.processedSize < file.size && (
                      <span className="text-green-400 ml-1">
                        (-{Math.round((1 - file.processedSize / file.size) * 100)}%)
                      </span>
                    )}
                  </>
                )}
              </p>
            </div>

            {/* Barra de progresso */}
            {file.status === "processing" && (
              <div className="w-24 shrink-0">
                <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded-full transition-all duration-300"
                    style={{ width: `${file.progress}%` }}
                  />
                </div>
                <p className="text-xs text-zinc-500 mt-1 text-right">
                  {file.progress}%
                </p>
              </div>
            )}

            {/* Status */}
            <div className="flex items-center gap-2 shrink-0">
              <span className={`w-2 h-2 rounded-full ${status.dot}`} />
              <span className={`text-xs font-medium ${status.color}`}>
                {status.label}
              </span>
            </div>

            {/* Ação */}
            <div className="shrink-0 w-9">
              {file.status === "completed" && (
                <a
                  href={getDownloadUrl(file.id)}
                  className="p-1.5 rounded-md hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors inline-block"
                  title="Baixar"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                    />
                  </svg>
                </a>
              )}
              {file.status === "error" && (
                <span
                  className="p-1.5 text-red-400 cursor-help"
                  title={file.error || "Erro desconhecido"}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z"
                    />
                  </svg>
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
