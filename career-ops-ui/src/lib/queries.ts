// Data hooks. Pages read server state through these so caching, refetching
// and invalidation behave the same everywhere.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from './api.ts';
import type {
  AgentScope, AgentSession, DoctorReport, FileContent, FileState, JobEvent, JobRecord, ModeDef, SystemStatus, ToolDef, ToolRunResult,
} from '../../shared/types.ts';

export type ToolValues = Record<string, string | number | boolean | null | undefined>;
export type ModeInfo = ModeDef & { available: boolean };
export type ToolInfo = ToolDef & { available: boolean };
export type ScopeInfo = { label: string; summary: string; tools: string[] };

export const keys = {
  status: ['system', 'status'] as const,
  doctor: ['system', 'doctor'] as const,
  settings: ['settings'] as const,
  files: ['files'] as const,
  file: (path: string) => ['file', path] as const,
  dir: (dir: string) => ['dir', dir] as const,
  tools: ['tools'] as const,
  tool: (id: string, values: ToolValues) => ['tool', id, values] as const,
  modes: ['modes'] as const,
  jobs: ['jobs'] as const,
  job: (id: string) => ['job', id] as const,
  sessions: ['sessions'] as const,
  session: (id: string) => ['session', id] as const,
  env: ['env'] as const,
};

export function useSystemStatus() {
  return useQuery({ queryKey: keys.status, queryFn: () => api.get<SystemStatus>('/system/status'), staleTime: 30_000 });
}

export function useDoctor(enabled = true) {
  return useQuery({ queryKey: keys.doctor, queryFn: () => api.get<DoctorReport>('/system/doctor'), staleTime: 15_000, enabled, retry: false });
}

export function useFilesIndex() {
  return useQuery({ queryKey: keys.files, queryFn: () => api.get<FileState[]>('/files'), staleTime: 5_000 });
}

export function useFileContent(path: string | null) {
  return useQuery({
    queryKey: keys.file(path ?? ''),
    queryFn: () => api.get<FileContent>('/files/read', { path: path! }),
    enabled: Boolean(path),
    // An editor must not have its text swapped underneath it by a background refetch.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export type DirListing = { dir: string; exists: boolean; entries: Array<{ name: string; rel: string; kind: 'file' | 'dir'; size: number; mtime: string }> };

export function useDir(dir: string | null) {
  return useQuery({ queryKey: keys.dir(dir ?? ''), queryFn: () => api.get<DirListing>('/fs/list', { dir: dir! }), enabled: Boolean(dir), staleTime: 3_000 });
}

export function useTools() {
  return useQuery({ queryKey: keys.tools, queryFn: () => api.get<ToolInfo[]>('/tools'), staleTime: 5 * 60_000 });
}

export function useModes() {
  return useQuery({
    queryKey: keys.modes,
    queryFn: () => api.get<{ modes: ModeInfo[]; scopes: Record<AgentScope, ScopeInfo> }>('/modes'),
    staleTime: 5 * 60_000,
  });
}

/**
 * Run a read-only tool and cache its result, for pages that render a script's
 * JSON (stats, analytics, checks). Never use this for a tool that writes.
 */
export function useToolResult<T = unknown>(id: string, values: ToolValues = {}, opts: { enabled?: boolean; staleTime?: number } = {}) {
  return useQuery({
    queryKey: keys.tool(id, values),
    queryFn: async () => {
      const res = await api.post<ToolRunResult>('/tools/exec', { id, values });
      return { ...res, data: res.json as T | undefined };
    },
    enabled: opts.enabled ?? true,
    staleTime: opts.staleTime ?? 30_000,
    retry: false,
  });
}

/** Run a tool and wait for the result (for actions). */
export function execTool(id: string, values: ToolValues = {}): Promise<ToolRunResult> {
  return api.post<ToolRunResult>('/tools/exec', { id, values });
}

/** Start a tool in the background; follow it with useJobStream or on the Activity page. */
export function startTool(id: string, values: ToolValues = {}, title?: string): Promise<JobRecord> {
  return api.post<JobRecord>('/tools/start', { id, values, title });
}

export function useJobs(opts: { kind?: 'tool' | 'agent'; refetchMs?: number } = {}) {
  return useQuery({
    queryKey: [...keys.jobs, opts.kind ?? 'all'],
    queryFn: () => api.get<JobRecord[]>('/jobs', { kind: opts.kind, limit: 200 }),
    refetchInterval: opts.refetchMs ?? 4000,
  });
}

export function useJob(id: string | null) {
  return useQuery({
    queryKey: keys.job(id ?? ''),
    queryFn: () => api.get<{ job: JobRecord; events: JobEvent[] }>(`/jobs/${id}`),
    enabled: Boolean(id),
    staleTime: Infinity,
  });
}

export function useSessions() {
  return useQuery({ queryKey: keys.sessions, queryFn: () => api.get<AgentSession[]>('/agent/sessions'), refetchInterval: 5000 });
}

export type SessionDetail = { session: AgentSession; turns: Array<{ job: JobRecord; events: JobEvent[] }> };

export function useSession(id: string | null) {
  return useQuery({
    queryKey: keys.session(id ?? ''),
    queryFn: () => api.get<SessionDetail>(`/agent/sessions/${id}`),
    enabled: Boolean(id),
    staleTime: Infinity,
  });
}

export type StartSessionInput = { modeId?: string | null; inputs?: Record<string, string>; text?: string; scope?: AgentScope; title?: string };

export function useStartSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StartSessionInput) => api.post<{ session: AgentSession; job: JobRecord }>('/agent/sessions', input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.sessions });
      void qc.invalidateQueries({ queryKey: keys.jobs });
    },
  });
}

/** After anything that may have changed career-ops files, refresh what pages show. */
export function invalidateData(qc: QueryClient): void {
  for (const key of [keys.files, keys.doctor, ['file'], ['dir'], ['tool'], ['tracker'], ['pipeline'], ['reports'], ['scan'], ['config'], ['documents'], ['interview'], ['network'], ['insights']]) {
    void qc.invalidateQueries({ queryKey: key as readonly unknown[] });
  }
}
