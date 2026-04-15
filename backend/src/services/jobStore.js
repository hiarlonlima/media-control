/**
 * Store em memória para jobs de processamento.
 * Em produção, seria substituído por Redis/banco de dados.
 *
 * Mantém o estado de cada arquivo enviado pelo usuário,
 * permitindo consulta de status em tempo real.
 */

const jobs = new Map();

export const JobStatus = {
  QUEUED: 'queued',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  ERROR: 'error',
};

export function createJob(fileId, fileInfo) {
  const job = {
    id: fileId,
    originalName: fileInfo.originalName,
    filename: fileInfo.filename,
    mimetype: fileInfo.mimetype,
    size: fileInfo.size,
    mediaType: fileInfo.mediaType,
    status: JobStatus.QUEUED,
    progress: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    processedFilename: null,
    processingInfo: null,
    error: null,
  };
  jobs.set(fileId, job);
  return job;
}

export function getJob(fileId) {
  return jobs.get(fileId) || null;
}

export function getAllJobs() {
  return Array.from(jobs.values()).sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
}

export function updateJob(fileId, updates) {
  const job = jobs.get(fileId);
  if (!job) return null;

  Object.assign(job, updates, { updatedAt: new Date().toISOString() });
  jobs.set(fileId, job);
  return job;
}

export function deleteJob(fileId) {
  return jobs.delete(fileId);
}

export function clearCompletedJobs() {
  for (const [id, job] of jobs) {
    if (job.status === JobStatus.COMPLETED || job.status === JobStatus.ERROR) {
      jobs.delete(id);
    }
  }
}

export function getStats() {
  const all = Array.from(jobs.values());
  return {
    total: all.length,
    queued: all.filter((j) => j.status === JobStatus.QUEUED).length,
    processing: all.filter((j) => j.status === JobStatus.PROCESSING).length,
    completed: all.filter((j) => j.status === JobStatus.COMPLETED).length,
    error: all.filter((j) => j.status === JobStatus.ERROR).length,
  };
}
