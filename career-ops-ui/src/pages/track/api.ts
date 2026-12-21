// Data for the Inbox, Applications and Reports pages: types that mirror the
// server routes, and the React Query hooks every page in this area uses.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.ts';
import { invalidateData } from '../../lib/queries.ts';

export type StateDef = { id: string; label: string; description: string; terminal: boolean; aliases: string[] };

export type TrackerRow = {
  num: number;
  date: string;
  company: string;
  role: string;
  score: string;
  scoreValue: number | null;
  status: string;
  statusRaw: string;
  statusKnown: boolean;
  pdf: boolean;
  reportNum: string | null;
  reportPath: string | null;
  notes: string;
  url: string;
  location: string;
  via: string;
  reqId: string | null;
  identity: string;
};

export type PendingAddition = { file: string; company: string; role: string; status: string };
export type TrackerData = { exists: boolean; path: string; columns: string[]; rows: TrackerRow[]; states: StateDef[]; pendingAdditions: PendingAddition[] };

export type StatusEvent = { date: string; from: string | null; to: string | null; source: string; note: string; retracted?: boolean };
export type DocumentFile = { path: string; name: string; size: number; mtime: string; kind: string; why: string };
export type ApplicationDetail = { row: TrackerRow; states: StateDef[]; history: StatusEvent[]; documents: DocumentFile[] };

export type InboxItem = {
  line: number;
  url: string | null;
  localRef: string | null;
  company: string;
  role: string;
  location: string;
  comp: string;
  posted: string;
  tags: Array<{ label: string; value: string }>;
  host: string;
  trackedNum: number | null;
};
export type InboxError = { line: number; url: string | null; error: string };
export type InboxProcessed = { line: number; url: string | null; report: string | null; company: string; role: string; score: string; note: string; expired: boolean };
export type PipelineData = { exists: boolean; path: string; pending: InboxItem[]; skipped: InboxItem[]; errors: InboxError[]; processed: InboxProcessed[]; processedTotal: number };

export type ReportDigest = {
  decision: string | null;
  riskLevel: string | null;
  confidence: string | null;
  strengths: string[];
  gaps: string[];
  hardStops: string[];
  comp: string | null;
  location: string | null;
  positioning: string | null;
  nextAction: string | null;
  workAuth: string | null;
};

export type ReportMeta = {
  num: string;
  number: number;
  file: string;
  path: string;
  slug: string;
  date: string;
  company: string;
  role: string;
  score: number | null;
  decision: string | null;
  legitimacy: string | null;
  archetype: string | null;
  url: string | null;
  workAuth: string | null;
  via: string | null;
  verification: string | null;
  pdf: string | null;
  hasSummary: boolean;
  digest: ReportDigest;
  application: { num: number; status: string } | null;
};

export type ReportSection = { id: string; title: string; markdown: string };
export type ReportDetail = ReportMeta & { sections: ReportSection[]; summary: Record<string, unknown> | null; jd: string | null; jdCapture: string | null };

export type TrackSummary = {
  inbox: { exists: boolean; pending: number; errors: number };
  trackerExists: boolean;
  total: number;
  evaluated: number;
  active: number;
  offers: number;
  pendingAdditions: number;
  closingSoon: Array<{ num: number; company: string; role: string; closes: string; daysLeft: number }>;
  overdue: Array<{ num: number; company: string; role: string; closes: string; daysLeft: number }>;
};

// ---- reads -------------------------------------------------------------------

export function useTracker() {
  return useQuery({ queryKey: ['tracker', 'list'], queryFn: () => api.get<TrackerData>('/tracker'), staleTime: 5_000 });
}

export function useApplication(num: string | undefined) {
  return useQuery({
    queryKey: ['tracker', 'one', num],
    queryFn: () => api.get<ApplicationDetail>(`/tracker/${num}`),
    enabled: Boolean(num) && /^\d+$/.test(num ?? ''),
    staleTime: 5_000,
    retry: false,
  });
}

export function usePipeline() {
  return useQuery({ queryKey: ['pipeline', 'list'], queryFn: () => api.get<PipelineData>('/pipeline'), staleTime: 5_000 });
}

export function useReports() {
  return useQuery({ queryKey: ['reports', 'list'], queryFn: () => api.get<{ exists: boolean; reports: ReportMeta[] }>('/reports'), staleTime: 10_000 });
}

export function useReport(num: string | null | undefined) {
  return useQuery({
    queryKey: ['reports', 'one', num],
    queryFn: () => api.get<ReportDetail>(`/reports/${num}`),
    enabled: Boolean(num) && /^\d+$/.test(num ?? ''),
    staleTime: 30_000,
    retry: false,
  });
}

export function useTrackSummary() {
  return useQuery({ queryKey: ['tracker', 'summary'], queryFn: () => api.get<TrackSummary>('/track/summary'), staleTime: 15_000, retry: false });
}

// ---- writes ------------------------------------------------------------------

export type StatusChange = {
  row: Pick<TrackerRow, 'num' | 'identity' | 'status' | 'statusKnown'>;
  status?: string;
  note?: string;
  replaceNote?: string;
  on?: string;
  undo?: boolean;
};

export type StatusResult = {
  changed: boolean;
  num: number;
  oldStatus: string | null;
  newStatus: string | null;
  note: string | null;
  undone: { from: string; to: string; date: string } | null;
  followupSeeded: boolean;
  warning: string | null;
};

/** Change a status, add or replace a note, or undo: all through career-ops' set-status. */
export function useSetStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: StatusChange) =>
      api.post<StatusResult>('/tracker/status', {
        num: change.row.num,
        status: change.status,
        note: change.note,
        replaceNote: change.replaceNote,
        on: change.on,
        undo: change.undo,
        // The row as it was shown: career-ops refuses the change if it is no longer that row.
        expectRow: change.undo ? undefined : change.row.identity,
        expectStatus: change.undo || !change.row.statusKnown ? undefined : change.row.status,
      }),
    // Refresh on failure too: "it changed since it was shown" is fixed by showing it again.
    onSettled: () => invalidateData(qc),
  });
}

export type NewApplication = { company: string; role: string; url: string; status: string; notes: string; date: string; allowDuplicate?: boolean };

export function useAddApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewApplication) => api.post<{ num: number; row: TrackerRow | null }>('/tracker/add', input),
    onSettled: () => invalidateData(qc),
  });
}

export function useSkipPosting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { url: string; undo?: boolean }) => api.post<{ changed: boolean; undo: boolean }>('/pipeline/skip', input),
    onSettled: () => invalidateData(qc),
  });
}

export type AddUrlsResult = { results: Array<{ url: string; added: boolean; duplicate: boolean; error: string | null }>; added: number; duplicates: number; failed: number };
export type CaptureResult = { url: string | null; added: boolean; duplicate: boolean; company: string; role: string; reference: string | null; savedText: boolean };

export function useAddPostings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (urls: string[]) => api.post<AddUrlsResult>('/pipeline/add', { urls }),
    onSettled: () => invalidateData(qc),
  });
}

export function useCapturePosting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { text: string; url?: string; company?: string; role?: string }) => api.post<CaptureResult>('/pipeline/capture', input),
    onSettled: () => invalidateData(qc),
  });
}

// ---- small shared helpers ----------------------------------------------------

/** Lifecycle order for filters and the board (states.yml lists Hired last; it belongs after Offer). */
const ORDER = ['evaluated', 'speculative', 'applied', 'responded', 'assessment', 'interview', 'offer', 'hired', 'rejected', 'discarded', 'skip'];

export function orderedStates(states: StateDef[]): StateDef[] {
  const rank = (s: StateDef) => {
    const i = ORDER.indexOf(s.id.toLowerCase());
    return i < 0 ? ORDER.length : i;
  };
  return [...states].sort((a, b) => rank(a) - rank(b));
}

export const ACTIVE_STATES = ['Applied', 'Responded', 'Assessment', 'Interview'];

/** career-ops recommends against applying below this score unless there is a specific reason. */
export const APPLY_BAR = 4.0;

export function padReport(num: number | string): string {
  return String(num).padStart(3, '0');
}

/** Notes are one cell, with "; " between entries. */
export function noteEntries(notes: string): string[] {
  return notes.split(/;\s+/).map((n) => n.trim()).filter((n) => n && n !== '—' && n !== '-');
}
