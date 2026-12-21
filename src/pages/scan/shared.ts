// Scanner area: server types, data hooks, and the plain-language vocabulary
// for scan statuses and board health.
import { useQuery } from '@tanstack/react-query';
import type { JobEvent, JobRecord } from '../../../shared/types.ts';
import type { Tone } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';

// ---- server shapes -----------------------------------------------------------

export type FileStat = { exists: boolean; size: number; mtime: string | null };
export type ScanRun = { timestamp: string; status: string } & Record<string, number | string>;

export type Overview = {
  files: { history: FileStat; runs: FileStat; health: FileStat };
  lastRun: ScanRun | null;
  runCount: number;
  running: JobRecord | null;
  portals: { exists: boolean; error: string | null; companies: Array<{ name: string; enabled: boolean }>; enabledCount: number };
  map: { setting: 'on' | 'off' | 'ask'; consent: 'yes' | 'no' | null };
};

export type HistoryRow = {
  url: string; firstSeen: string; portal: string; title: string; company: string; status: string; statusKey: string;
  location: string; postedAt: string; closesAt: string; workMode: string; employmentType: string; trustScore: string; trustFlags: string;
};
export type StatusCount = { status: string; count: number };
export type HistoryPage = {
  exists: boolean; matched: number; page: number; pageSize: number; pages: number; capped: boolean;
  rows: HistoryRow[]; statusCounts: StatusCount[]; tookMs: number;
};
export type HistoryFacets = {
  exists: boolean; size: number; mtime: string | null; total: number; statuses: StatusCount[];
  companies: Array<{ name: string; count: number }>; companyCount: number; firstSeenMin: string | null; firstSeenMax: string | null;
};
export type HistoryFilters = { q: string; status: string; company: string; from: string; to: string; sort: 'newest' | 'oldest'; page: number; pageSize: number };

export type RunsData = { exists: boolean; mtime?: string | null; header: string[]; headerOutdated: boolean; runs: ScanRun[] };

export type HealthRow = {
  company: string; status: string; checkedAt: string; failStreak: number; partialStreak: number; checks: number;
  lastHealthyAt: string | null; recent: string[]; tracked: boolean | null; enabled: boolean | null;
};
export type HealthData = { exists: boolean; mtime?: string | null; rows: HealthRow[]; lastRunAt: string | null; checks: number; threshold: number };

export type Ledger = { exists: boolean; path: string; header: string[]; rows: string[][]; total: number };

export type ScheduleTiming =
  | { kind: 'interval'; every: number; unit: 'minutes' | 'hours' | 'days' }
  | { kind: 'weekly'; weekdays: number[]; time: string };
export type ScheduleOptions = { company?: string; since?: number; verify?: boolean; dryRun?: boolean };
export type Schedule = {
  id: string; name: string; enabled: boolean; timing: ScheduleTiming; options: ScheduleOptions; createdAt: string;
  lastRunAt: string | null; lastJobId: string | null; lastNote: string | null; nextRunAt: string | null;
  lastJob: Pick<JobRecord, 'id' | 'status' | 'summary' | 'endedAt'> | null;
};
export type SchedulesData = { schedules: Schedule[]; info: { minIntervalMinutes: number; tickSeconds: number; running: boolean }; running: JobRecord | null; now: string };

// ---- hooks -------------------------------------------------------------------
// Keys start with 'scan' so invalidateData() refreshes them after any run.

export function useOverview(refetchMs?: number) {
  return useQuery({ queryKey: ['scan', 'overview'], queryFn: () => api.get<Overview>('/scan/overview'), staleTime: 3_000, refetchInterval: refetchMs });
}

export function useHistoryFacets() {
  return useQuery({ queryKey: ['scan', 'facets'], queryFn: () => api.get<HistoryFacets>('/scan/history/facets'), staleTime: 30_000 });
}

export function useHistory(filters: HistoryFilters) {
  return useQuery({
    queryKey: ['scan', 'history', filters],
    queryFn: () => api.get<HistoryPage>('/scan/history', filters),
    staleTime: 30_000,
    // Keep the previous page on screen while the next one loads.
    placeholderData: (prev) => prev,
  });
}

export function useRuns() {
  return useQuery({ queryKey: ['scan', 'runs'], queryFn: () => api.get<RunsData>('/scan/runs'), staleTime: 15_000 });
}

export function useHealth() {
  return useQuery({ queryKey: ['scan', 'health'], queryFn: () => api.get<HealthData>('/scan/health'), staleTime: 15_000 });
}

export function useLedger(name: 'dead-boards' | 'coverage-misses') {
  return useQuery({ queryKey: ['scan', 'ledger', name], queryFn: () => api.get<Ledger>(`/scan/ledger/${name}`), staleTime: 15_000 });
}

export function useSchedules() {
  return useQuery({ queryKey: ['scan', 'schedules'], queryFn: () => api.get<SchedulesData>('/scan/schedules'), refetchInterval: 10_000 });
}

// ---- what each scan status means ---------------------------------------------------

export type StatusInfo = {
  label: string; tone: Tone;
  /** Why the posting ended up here. */
  why: string;
  /** Whether a later scan can offer it again, and what brings it back. */
  again: string;
};

const STATUS: Record<string, StatusInfo> = {
  added: { label: 'Added to inbox', tone: 'ok', why: 'It passed every filter and was added to your inbox.', again: 'It will not be added twice.' },
  skipped_title: {
    label: 'Title did not match', tone: 'neutral',
    why: 'The job title did not contain any of your title keywords, or it contained one you excluded.',
    again: 'Comes back on the next scan if you change the title keywords in the scanner configuration.',
  },
  skipped_location: {
    label: 'Outside your locations', tone: 'neutral',
    why: 'The posting\'s location is not on your list of allowed places.',
    again: 'Comes back on the next scan if you widen the location filter.',
  },
  skipped_age: {
    label: 'Posted too long ago', tone: 'neutral',
    why: 'It was posted longer ago than the maximum posting age you allow (45 days unless you changed it).',
    again: 'Comes back if you raise the maximum posting age.',
  },
  skipped_expired: {
    label: 'Posting closed', tone: 'warn',
    why: 'A check found the posting closed or removed.',
    again: 'Not offered again, unless you set a re-check window in the scanner configuration.',
  },
  skipped_dup: {
    label: 'Already seen', tone: 'neutral',
    why: 'The same posting was already in your scan history, inbox or applications.',
    again: 'Stays skipped for as long as the original entry exists.',
  },
  skipped_experience: {
    label: 'Asks for more experience', tone: 'neutral',
    why: 'The description states a minimum number of years above your range, and your experience filter is set to drop such postings.',
    again: 'Comes back if you change your years of experience or the stretch you allow.',
  },
  skipped_content: {
    label: 'Description filter', tone: 'neutral',
    why: 'The description did not pass your content filter (words that must or must not appear).',
    again: 'Comes back if you change the content filter.',
  },
  skipped_visa: {
    label: 'Visa filter', tone: 'neutral',
    why: 'The posting says it does not sponsor visas, and your visa filter drops those.',
    again: 'Comes back if you change the visa filter.',
  },
  skipped_country_eligibility: {
    label: 'Not open to your country', tone: 'neutral',
    why: 'The posting limits who may apply to countries that do not include yours.',
    again: 'Comes back if you change the country eligibility filter.',
  },
  skipped_no_apply_control: {
    label: 'No apply button found', tone: 'warn',
    why: 'The page loaded but the check did not find a way to apply. That is not proof the job is closed.',
    again: 'Checked again on the next scan that verifies postings.',
  },
  skipped_date: {
    label: 'Covered by an earlier scan', tone: 'neutral',
    why: 'It was published before the previous scan of that site, which had already looked at it.',
    again: 'Counts as seen.',
  },
  skipped_invalid_url: {
    label: 'Unusable address', tone: 'warn',
    why: 'The posting\'s address was not a normal web address, so it was not kept.',
    again: 'Not offered again.',
  },
  skipped_blocked_host: {
    label: 'Blocked site', tone: 'warn',
    why: 'The address points at a site the scanner refuses to open for safety (for example a private network address).',
    again: 'Not offered again.',
  },
  skipped_error: {
    label: 'Could not be read', tone: 'warn',
    why: 'The page failed to load or could not be understood during an AI-assisted scan.',
    again: 'Not retried automatically. Add it to the inbox by hand if it looks interesting.',
  },
  cooldown: {
    label: 'Company on cooldown', tone: 'info',
    why: 'You applied to or were turned down by this company recently, and a cooldown window holds its postings back.',
    again: 'Offered again once the cooldown date has passed.',
  },
  unknown: { label: 'No status recorded', tone: 'neutral', why: 'The row carries no status.', again: '' },
};

export function statusInfo(key: string): StatusInfo {
  return STATUS[key] ?? {
    label: key.replace(/^skipped_/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), tone: 'neutral',
    why: `Recorded by a scanner as "${key}". This app has no description for it yet.`, again: '',
  };
}

// ---- what each board-health status means ------------------------------------------

export type HealthInfo = { label: string; tone: Tone; healthy: boolean; meaning: string; fix: string };

const HEALTH: Record<string, HealthInfo> = {
  reachable: { label: 'Working', tone: 'ok', healthy: true, meaning: 'The board answered and listed jobs.', fix: '' },
  empty: { label: 'No jobs listed', tone: 'neutral', healthy: true, meaning: 'The board answered but lists no jobs right now. Normal between hiring rounds.', fix: 'If it stays empty for weeks, audit the board: the company may have moved to another job site.' },
  partial: { label: 'Only partly read', tone: 'warn', healthy: true, meaning: 'The board answered, but the scan stopped before reading all of it, often because of a page limit.', fix: 'Raise the page limit for this company in the scanner configuration if you need all of its jobs.' },
  slug_gone: { label: 'Board not found', tone: 'danger', healthy: false, meaning: 'The board address no longer exists. The company probably renamed its board or moved to another job site.', fix: 'Run "Check that every board answers", then "Repair board addresses".' },
  network: { label: 'Could not connect', tone: 'warn', healthy: false, meaning: 'The request never got an answer: no internet, a timeout, or the site was down.', fix: 'Usually clears by itself. If it repeats, check the address.' },
  auth: { label: 'Refused', tone: 'danger', healthy: false, meaning: 'The site refused the scanner (it wants a login, or blocks automated visitors).', fix: 'Audit the board. It may need a different address, or the AI-assisted scan instead.' },
  server: { label: 'Site error', tone: 'warn', healthy: false, meaning: 'The job site itself failed while answering.', fix: 'Usually temporary. Check again later.' },
  rate_limit: { label: 'Asked too often', tone: 'warn', healthy: false, meaning: 'The job site told the scanner to slow down, and still refused after the retries.', fix: 'Scan less often, or scan this company on its own.' },
  unverified_zero: { label: 'Zero jobs, unconfirmed', tone: 'warn', healthy: false, meaning: 'The scan got zero jobs without a single successful answer from the site, so "no jobs" cannot be trusted.', fix: 'Run "Check that every board answers".' },
  unknown: { label: 'Unknown problem', tone: 'warn', healthy: false, meaning: 'The scan failed for a reason it could not classify.', fix: 'Scan this company alone on the Scan tab and read the log.' },
};

export function healthInfo(status: string): HealthInfo {
  return HEALTH[status] ?? { label: status, tone: 'warn', healthy: false, meaning: `Recorded by the scanner as "${status}".`, fix: '' };
}

// ---- reading a finished scan's own summary -----------------------------------------

/** The line every career-ops scanner prints right above its summary. */
const SUMMARY_MARKER = '::career-ops:scan-summary::';

export type ScanSummary = {
  title: string | null;
  counters: Array<{ label: string; value: number; note: string }>;
  added: number | null;
  found: number | null;
  dryRun: boolean;
  offers: Array<{ company: string; title: string; location: string }>;
  /** Warning lines the scanner printed (boards that failed, and so on). */
  notices: string[];
};

export function jobStdout(events: JobEvent[]): string {
  const out: string[] = [];
  for (const e of events) if (e.type === 'stdout') out.push(...(e.data?.lines ?? []));
  return out.join('\n');
}

/** Parse the summary block of a scan log. Returns null when the run never reached its summary. */
export function parseScanSummary(text: string): ScanSummary | null {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.trim() === SUMMARY_MARKER);
  if (at === -1) return null;
  const summary: ScanSummary = { title: null, counters: [], added: null, found: null, dryRun: false, offers: [], notices: [] };
  let inOffers = false;
  for (const raw of lines.slice(at + 1)) {
    const line = raw.trimEnd();
    const t = line.trim();
    if (!t || /^━+$/.test(t)) continue;
    if (/dry run/i.test(t)) summary.dryRun = true;
    if (t === 'New offers:') {
      inOffers = true;
      continue;
    }
    if (inOffers && t.startsWith('+ ')) {
      const [company = '', title = '', location = ''] = t.slice(2).split(' | ').map((s) => s.trim());
      summary.offers.push({ company, title, location: location.replace(/\s*\[.*$/, '') });
      continue;
    }
    if (inOffers && !line.startsWith(' ')) inOffers = false;
    if (!summary.title && / — \d{4}-\d{2}-\d{2}$/.test(t)) {
      summary.title = t;
      continue;
    }
    if (/^(⚠️|🚨|❌|🟡|🔁)/u.test(t)) {
      summary.notices.push(t.replace(/^(⚠️|🚨|❌|🟡|🔁)\s*/u, ''));
      continue;
    }
    const m = /^([A-Z][A-Za-z ,()/-]{2,40}):\s+(\d+)\b(.*)$/.exec(line);
    if (m) {
      const label = m[1].trim();
      const value = Number(m[2]);
      const note = m[3].trim();
      if (label === 'New offers added') summary.added = value;
      else if (label === 'Total jobs found') summary.found = value;
      summary.counters.push({ label, value, note });
    }
  }
  return summary;
}

// ---- small helpers -----------------------------------------------------------------

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function describeTiming(t: ScheduleTiming): string {
  if (t.kind === 'interval') {
    const unit = t.every === 1 ? t.unit.replace(/s$/, '') : t.unit;
    return t.every === 1 ? `Every ${unit}` : `Every ${t.every} ${unit}`;
  }
  const days = t.weekdays.length === 7 ? 'Every day' : t.weekdays.join(',') === '1,2,3,4,5' ? 'Weekdays' : t.weekdays.map((d) => WEEKDAYS[d]).join(', ');
  return `${days} at ${t.time}`;
}

export function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function fmt(n: number): string {
  return n.toLocaleString();
}
