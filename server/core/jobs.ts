// Job manager: every script run and every agent turn is a job with an
// append-only event log. Logs live in `.state/jobs/<id>.ndjson`, so a page
// reload (or a server restart) never loses what a run printed.
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ensureStateDir } from '../config.ts';
import type { JobEvent, JobEventType, JobKind, JobRecord, JobStatus } from '../../shared/types.ts';

type Listener = (event: JobEvent) => void;
type EndListener = (job: JobRecord) => void;

const MAX_JOBS_KEPT = 300;
const jobsDir = () => ensureStateDir('jobs');
const indexFile = () => path.join(jobsDir(), 'index.json');

const jobs = new Map<string, JobRecord>();
const seqs = new Map<string, number>();
const listeners = new Map<string, Set<Listener>>();
const endListeners = new Map<string, Set<EndListener>>();
const cancellers = new Map<string, () => void>();
let loaded = false;
let saveTimer: NodeJS.Timeout | null = null;

function load(): void {
  if (loaded) return;
  loaded = true;
  if (!existsSync(indexFile())) return;
  try {
    const stored = JSON.parse(readFileSync(indexFile(), 'utf8')) as JobRecord[];
    for (const job of stored) {
      // A job that was running when the server stopped did not finish; say so
      // instead of showing a spinner forever.
      if (job.status === 'running' || job.status === 'queued') {
        job.status = 'interrupted';
        job.endedAt = job.endedAt ?? new Date().toISOString();
        job.summary = 'The app was restarted while this was running.';
      }
      jobs.set(job.id, job);
    }
  } catch {
    // Unreadable index: start empty. The per-job logs are still on disk.
  }
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 250);
  saveTimer.unref?.();
}

function saveNow(): void {
  const all = [...jobs.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const dropped = all.slice(0, Math.max(0, all.length - MAX_JOBS_KEPT));
  for (const job of dropped) {
    if (job.status === 'running' || job.status === 'queued') continue;
    jobs.delete(job.id);
    rmSync(logFile(job.id), { force: true });
  }
  const tmp = `${indexFile()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify([...jobs.values()], null, 1), 'utf8');
  renameSync(tmp, indexFile());
}

function logFile(id: string): string {
  return path.join(jobsDir(), `${id}.ndjson`);
}

export function createJob(kind: JobKind, title: string, meta: Record<string, any> = {}): JobRecord {
  load();
  const job: JobRecord = {
    id: randomUUID(),
    kind,
    title,
    status: 'queued',
    createdAt: new Date().toISOString(),
    startedAt: null,
    endedAt: null,
    exitCode: null,
    summary: null,
    meta,
  };
  jobs.set(job.id, job);
  seqs.set(job.id, 0);
  scheduleSave();
  return job;
}

export function getJob(id: string): JobRecord | null {
  load();
  return jobs.get(id) ?? null;
}

export function listJobs(filter?: { kind?: JobKind; limit?: number }): JobRecord[] {
  load();
  let all = [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (filter?.kind) all = all.filter((j) => j.kind === filter.kind);
  return filter?.limit ? all.slice(0, filter.limit) : all;
}

export function markRunning(id: string): void {
  const job = jobs.get(id);
  if (!job) return;
  job.status = 'running';
  job.startedAt = new Date().toISOString();
  scheduleSave();
}

export function patchMeta(id: string, patch: Record<string, any>): void {
  const job = jobs.get(id);
  if (!job) return;
  job.meta = { ...job.meta, ...patch };
  scheduleSave();
}

/**
 * Record an event. Transient events (streamed partial text) reach live
 * subscribers but are not stored: the finished block that follows replaces them.
 */
export function emit(id: string, type: JobEventType, data: any, opts: { transient?: boolean } = {}): void {
  const job = jobs.get(id);
  if (!job) return;
  const seq = (seqs.get(id) ?? 0) + (opts.transient ? 0 : 1);
  if (!opts.transient) seqs.set(id, seq);
  const event: JobEvent = { seq: opts.transient ? -1 : seq, t: new Date().toISOString(), type, data };
  if (!opts.transient) {
    try {
      appendFileSync(logFile(id), JSON.stringify(event) + '\n', 'utf8');
    } catch {
      // A full disk must not crash the run; live subscribers still see it.
    }
  }
  for (const fn of listeners.get(id) ?? []) {
    try {
      fn(event);
    } catch {
      // One broken subscriber must not stop the others.
    }
  }
}

export function finishJob(id: string, status: JobStatus, extra: { exitCode?: number | null; summary?: string | null } = {}): void {
  const job = jobs.get(id);
  if (!job || job.endedAt) return;
  job.status = status;
  job.endedAt = new Date().toISOString();
  if (extra.exitCode !== undefined) job.exitCode = extra.exitCode;
  if (extra.summary !== undefined) job.summary = extra.summary;
  cancellers.delete(id);
  scheduleSave();
  for (const fn of endListeners.get(id) ?? []) {
    try {
      fn(job);
    } catch {
      /* ignore */
    }
  }
  listeners.delete(id);
  endListeners.delete(id);
}

export function readEvents(id: string, afterSeq = 0): JobEvent[] {
  const file = logFile(id);
  if (!existsSync(file)) return [];
  const out: JobEvent[] = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      const event = JSON.parse(line) as JobEvent;
      if (event.seq > afterSeq) out.push(event);
    } catch {
      // A torn final line from a crash is skipped.
    }
  }
  return out;
}

/** Live events for a running job. Returns an unsubscribe function. */
export function subscribe(id: string, onEvent: Listener, onEnd: EndListener): () => void {
  const job = jobs.get(id);
  if (!job || job.endedAt) {
    if (job) queueMicrotask(() => onEnd(job));
    return () => {};
  }
  if (!listeners.has(id)) listeners.set(id, new Set());
  if (!endListeners.has(id)) endListeners.set(id, new Set());
  listeners.get(id)!.add(onEvent);
  endListeners.get(id)!.add(onEnd);
  return () => {
    listeners.get(id)?.delete(onEvent);
    endListeners.get(id)?.delete(onEnd);
  };
}

export function onCancel(id: string, fn: () => void): void {
  cancellers.set(id, fn);
}

export function cancelJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job || job.endedAt) return false;
  const fn = cancellers.get(id);
  if (fn) {
    fn();
    return true;
  }
  // Still queued: nothing is running yet, so end it here.
  finishJob(id, 'cancelled', { summary: 'Cancelled before it started.' });
  return true;
}

export function waitForJob(id: string, timeoutMs: number): Promise<JobRecord | null> {
  return new Promise((resolve) => {
    const job = jobs.get(id);
    if (!job) return resolve(null);
    if (job.endedAt) return resolve(job);
    const timer = setTimeout(() => {
      off();
      resolve(jobs.get(id) ?? null);
    }, timeoutMs);
    const off = subscribe(id, () => {}, (done) => {
      clearTimeout(timer);
      resolve(done);
    });
  });
}

export function flushJobs(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (loaded) saveNow();
}
