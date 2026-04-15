// Chama o backend diretamente para evitar o limite de 10MB do proxy Next.js
// e permitir upload de arquivos grandes (até 500MB).
// Usa o hostname atual para funcionar tanto em localhost quanto via rede local.
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined"
    ? `http://${window.location.hostname}:3001/api`
    : "http://localhost:3001/api");

export interface FileJob {
  id: string;
  originalName: string;
  filename: string;
  mimetype: string;
  size: number;
  mediaType: "image" | "video";
  status: "queued" | "processing" | "completed" | "error";
  progress: number;
  createdAt: string;
  updatedAt: string;
  processedFilename: string | null;
  processedSize?: number;
  processingInfo: Record<string, unknown> | null;
  error: string | null;
}

export interface StatusResponse {
  stats: {
    total: number;
    queued: number;
    processing: number;
    completed: number;
    error: number;
  };
  files: FileJob[];
}

export async function uploadFiles(
  files: File[],
  onProgress?: (percent: number) => void
): Promise<{ files: FileJob[] }> {
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/upload`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err.error || "Upload falhou"));
        } catch {
          reject(new Error("Upload falhou"));
        }
      }
    };

    xhr.onerror = () => reject(new Error("Erro de rede no upload"));
    xhr.send(formData);
  });
}

export async function processAll(): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/process`, { method: "POST" });
  if (!res.ok) throw new Error("Falha ao iniciar processamento");
  return res.json();
}

export async function processOne(id: string): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/process/${id}`, { method: "POST" });
  if (!res.ok) throw new Error("Falha ao iniciar processamento");
  return res.json();
}

export async function compressAll(): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/compress`, { method: "POST" });
  if (!res.ok) throw new Error("Falha ao iniciar compressão");
  return res.json();
}

export async function compressOne(id: string): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/compress/${id}`, { method: "POST" });
  if (!res.ok) throw new Error("Falha ao iniciar compressão");
  return res.json();
}

export async function transcribeAll(): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/transcribe`, { method: "POST" });
  if (!res.ok) throw new Error("Falha ao iniciar transcrição");
  return res.json();
}

export async function speedUpAll(speed: number): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/speedup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ speed }),
  });
  if (!res.ok) throw new Error("Falha ao iniciar aceleração");
  return res.json();
}

export async function speedUpOne(
  id: string,
  speed: number
): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/speedup/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ speed }),
  });
  if (!res.ok) throw new Error("Falha ao iniciar aceleração");
  return res.json();
}

export async function getStatus(): Promise<StatusResponse> {
  const res = await fetch(`${API_BASE}/status`);
  if (!res.ok) throw new Error("Falha ao obter status");
  return res.json();
}

export function getDownloadUrl(id: string): string {
  return `${API_BASE}/download/${id}`;
}

export function getDownloadAllUrl(): string {
  return `${API_BASE}/download-all`;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}
