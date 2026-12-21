// Scanner routes: what the scans found, how the runs went, which boards are
// healthy, and the in-app schedule. Registered under /api by server/index.ts.
//
// Everything here READS career-ops data. The scanner's own files are written
// only by the scanner scripts (started through the tool catalogue); schedules
// live in this app's state folder.
import type { FastifyInstance } from 'fastify';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { HttpError, resolveUserFile } from '../core/paths.ts';
import { upstream } from '../core/upstream.ts';
import {
  createSchedule, deleteSchedule, listSchedules, runningScan, runScheduleNow, schedulerInfo, startScheduler, stopScheduler, updateSchedule,
} from '../core/scheduler.ts';

type Stat = { exists: boolean; size: number; mtime: string | null; mtimeMs: number };

function statOf(abs: string): Stat {
  try {
    const s = statSync(abs);
    if (!s.isFile()) return { exists: false, size: 0, mtime: null, mtimeMs: 0 };
    return { exists: true, size: s.size, mtime: s.mtime.toISOString(), mtimeMs: s.mtimeMs };
  } catch {
    return { exists: false, size: 0, mtime: null, mtimeMs: 0 };
  }
}

const publicStat = (s: Stat) => ({ exists: s.exists, size: s.size, mtime: s.mtime });

// ---- scan history (large: streamed, never loaded whole) -------------------------

type HistoryLib = {
  SCAN_HISTORY_COLUMNS: readonly string[];
  forEachScanHistoryLine: (filePath: string, fn: (line: string) => void) => void;
  parseScanHistoryLine: (line: string) => Record<string, string>;
};

const HISTORY_FILE = 'data/scan-history.tsv';
/** How deep paging may go. Past this the person narrows the filters instead. */
const MAX_DEPTH = 10_000;

/** `cooldown:{company}:{until}` rows share one bucket. */
function statusKey(raw: string): string {
  if (!raw) return 'unknown';
  return raw.startsWith('cooldown:') ? 'cooldown' : raw;
}

/** Cells are stored with a leading apostrophe when they could be read as a spreadsheet formula. */
const bare = (cell: string | undefined) => (cell && cell.charCodeAt(0) === 39 ? cell.slice(1) : cell ?? '');

type Facets = {
  total: number;
  statuses: Array<{ status: string; count: number }>;
  companies: Array<{ name: string; count: number }>;
  companyCount: number;
  firstSeenMin: string | null;
  firstSeenMax: string | null;
};

const facetCache = new Map<string, Facets>();
const queryCache = new Map<string, unknown>();

function remember<T>(cache: Map<string, T>, key: string, value: T, max: number): T {
  cache.set(key, value);
  while (cache.size > max) cache.delete(cache.keys().next().value as string);
  return value;
}

async function historyFacets(abs: string, stat: Stat): Promise<Facets> {
  const key = `${abs}:${stat.mtimeMs}:${stat.size}`;
  const hit = facetCache.get(key);
  if (hit) return hit;
  const lib = await upstream<HistoryLib>('lib/scan-history-columns.mjs');
  const statuses = new Map<string, number>();
  const companies = new Map<string, number>();
  let total = 0;
  let min: string | null = null;
  let max: string | null = null;
  lib.forEachScanHistoryLine(abs, (line) => {
    if (!line) return;
    const cells = line.split('\t', 6);
    if (!cells[0]) return;
    total++;
    const status = statusKey(cells[5] ?? '');
    statuses.set(status, (statuses.get(status) ?? 0) + 1);
    const company = bare(cells[4]).trim();
    if (company) companies.set(company, (companies.get(company) ?? 0) + 1);
    const seen = cells[1] ?? '';
    if (/^\d{4}-\d{2}-\d{2}/.test(seen)) {
      const day = seen.slice(0, 10);
      if (min === null || day < min) min = day;
      if (max === null || day > max) max = day;
    }
  });
  const facets: Facets = {
    total,
    statuses: [...statuses].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    companies: [...companies].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 400),
    companyCount: companies.size,
    firstSeenMin: min,
    firstSeenMax: max,
  };
  facetCache.clear();
  return remember(facetCache, key, facets, 2);
}

type HistoryQuery = { q: string; status: string; company: string; from: string; to: string; sort: 'newest' | 'oldest'; page: number; pageSize: number };

function readHistoryQuery(raw: any): HistoryQuery {
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const day = (v: unknown, label: string) => {
    const s = text(v, 10);
    if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new HttpError(400, 'bad_date', `${label} must be a date like 2026-07-01.`);
    return s;
  };
  const pageSize = Math.min(200, Math.max(10, Number(raw?.pageSize) || 50));
  const page = Math.max(1, Math.floor(Number(raw?.page) || 1));
  if (page * pageSize > MAX_DEPTH) {
    throw new HttpError(400, 'too_deep', `Only the first ${MAX_DEPTH.toLocaleString('en-US')} matches can be paged through. Narrow the search or the dates to see the rest.`);
  }
  return {
    q: text(raw?.q, 120).toLowerCase(),
    status: text(raw?.status, 60),
    company: text(raw?.company, 160).toLowerCase(),
    from: day(raw?.from, 'The start date'),
    to: day(raw?.to, 'The end date'),
    sort: raw?.sort === 'oldest' ? 'oldest' : 'newest',
    page,
    pageSize,
  };
}

async function historyPage(abs: string, stat: Stat, query: HistoryQuery) {
  const key = `${abs}:${stat.mtimeMs}:${stat.size}:${JSON.stringify(query)}`;
  const hit = queryCache.get(key);
  if (hit) return hit;
  const started = Date.now();
  const lib = await upstream<HistoryLib>('lib/scan-history-columns.mjs');
  const { q, status, company, from, to, sort, page, pageSize } = query;
  const keep = page * pageSize;
  const newest = sort === 'newest';
  // Best `keep` rows so far, as raw lines: memory stays bounded by the page
  // depth, whatever the size of the file.
  type Cand = { seen: string; n: number; line: string };
  let best: Cand[] = [];
  let worst: Cand | null = null;
  const better = (a: Cand, b: Cand) => (a.seen !== b.seen ? (newest ? a.seen > b.seen : a.seen < b.seen) : newest ? a.n > b.n : a.n < b.n);
  const order = (a: Cand, b: Cand) => (better(a, b) ? -1 : 1);
  const counts = new Map<string, number>();
  let matched = 0;
  let n = 0;
  lib.forEachScanHistoryLine(abs, (line) => {
    if (!line) return;
    n++;
    const cells = line.split('\t', 6);
    if (!cells[0]) return;
    const seen = cells[1] ?? '';
    if (from && seen.slice(0, 10) < from) return;
    if (to && seen.slice(0, 10) > to) return;
    if (company && bare(cells[4]).trim().toLowerCase() !== company) return;
    if (q && !(cells[3] ?? '').toLowerCase().includes(q) && !(cells[4] ?? '').toLowerCase().includes(q)) return;
    const s = statusKey(cells[5] ?? '');
    counts.set(s, (counts.get(s) ?? 0) + 1);
    if (status && (status === 'skipped' ? s === 'added' : s !== status)) return;
    matched++;
    const cand: Cand = { seen, n, line };
    if (worst && !better(cand, worst)) return;
    best.push(cand);
    if (best.length >= keep * 2 + 64) {
      best.sort(order);
      best.length = keep;
      worst = best[keep - 1];
    }
  });
  best.sort(order);
  const rows = best.slice((page - 1) * pageSize, page * pageSize).map((c) => {
    const row = lib.parseScanHistoryLine(c.line);
    return {
      url: row.url, firstSeen: row.first_seen, portal: row.portal, title: row.title, company: row.company,
      status: row.status, statusKey: statusKey(row.status), location: row.location, postedAt: row.posted_at,
      closesAt: row.closes_at, workMode: row.work_mode, employmentType: row.employment_type,
      trustScore: row.trust_score, trustFlags: row.trust_flags,
    };
  });
  const result = {
    exists: true,
    matched,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(Math.min(matched, MAX_DEPTH) / pageSize)),
    capped: matched > MAX_DEPTH,
    rows,
    /** Totals by status for the current search, company and dates (the status filter itself is not applied). */
    statusCounts: [...counts].map(([s, count]) => ({ status: s, count })).sort((a, b) => b.count - a.count),
    tookMs: Date.now() - started,
  };
  return remember(queryCache, key, result, 40);
}

// ---- small TSV files ---------------------------------------------------------------

/** Columns scan.mjs writes to scan-runs.tsv today. Newer ones were always appended at the end. */
const RUN_COLUMNS = [
  'timestamp', 'status', 'companies', 'boards', 'found', 'filtered_title', 'filtered_tier', 'filtered_location', 'filtered_posting_age',
  'filtered_salary', 'filtered_content', 'filtered_cooldown', 'dupes', 'new_added', 'errors', 'filtered_blacklist', 'filtered_visa',
  'filtered_posted_date', 'filtered_country_eligibility', 'boards_failed', 'boards_recovered',
];

function readLines(abs: string): string[] {
  return readFileSync(abs, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
}

type Run = { timestamp: string; status: string } & Record<string, number | string>;

function readRuns(abs: string): { header: string[]; headerOutdated: boolean; runs: Run[] } {
  const lines = readLines(abs);
  if (lines.length === 0) return { header: [], headerOutdated: false, runs: [] };
  let header = lines[0].split('\t').map((h) => h.trim());
  let body = lines.slice(1);
  if (header[0] !== 'timestamp') {
    // No header at all: the rows are in the order the scanner writes them.
    header = RUN_COLUMNS;
    body = lines;
  }
  // An older, shorter header is a prefix of today's: the scanner only ever
  // appended columns, so cells past the header are named from today's list.
  const isPrefix = header.every((name, i) => RUN_COLUMNS[i] === name);
  const runs: Run[] = [];
  for (const line of body) {
    const cells = line.split('\t');
    if (!cells[0] || Number.isNaN(Date.parse(cells[0]))) continue;
    const run: Run = { timestamp: cells[0], status: 'completed' };
    for (let i = 1; i < cells.length; i++) {
      const name = header[i] ?? (isPrefix ? RUN_COLUMNS[i] : undefined);
      if (!name) continue;
      if (name === 'status') run.status = cells[i].trim() || 'completed';
      else {
        const num = Number(cells[i]);
        run[name] = Number.isFinite(num) ? num : cells[i];
      }
    }
    runs.push(run);
  }
  runs.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return { header, headerOutdated: header.length < RUN_COLUMNS.length && body.some((l) => l.split('\t').length > header.length), runs: runs.slice(-400) };
}

const HEALTHY = new Set(['reachable', 'empty', 'partial']);

type HealthRow = {
  company: string; status: string; checkedAt: string; failStreak: number; partialStreak: number; checks: number;
  lastHealthyAt: string | null; recent: string[]; tracked: boolean | null; enabled: boolean | null;
};

function readHealth(abs: string): { rows: HealthRow[]; lastRunAt: string | null; checks: number } {
  const byCompany = new Map<string, HealthRow>();
  let lastRunAt: string | null = null;
  let checks = 0;
  for (const line of readLines(abs)) {
    const [timestamp, company, status] = line.split('\t').map((c) => c.trim());
    if (!company || !status || timestamp === 'timestamp') continue;
    checks++;
    if (!lastRunAt || timestamp > lastRunAt) lastRunAt = timestamp;
    let row = byCompany.get(company);
    if (!row) {
      row = { company, status, checkedAt: timestamp, failStreak: 0, partialStreak: 0, checks: 0, lastHealthyAt: null, recent: [], tracked: null, enabled: null };
      byCompany.set(company, row);
    }
    // Same rules as the scanner's own streak count: reachable, empty and partial are healthy.
    row.failStreak = HEALTHY.has(status) ? 0 : row.failStreak + 1;
    row.partialStreak = status === 'partial' ? row.partialStreak + 1 : 0;
    if (HEALTHY.has(status)) row.lastHealthyAt = timestamp;
    row.status = status;
    row.checkedAt = timestamp;
    row.checks++;
    row.recent.push(status);
    if (row.recent.length > 12) row.recent.shift();
  }
  const rows = [...byCompany.values()].sort((a, b) => b.failStreak - a.failStreak || b.partialStreak - a.partialStreak || a.company.localeCompare(b.company));
  return { rows, lastRunAt, checks };
}

// ---- scanner configuration (names only) ----------------------------------------------

type PortalsInfo = {
  exists: boolean; error: string | null;
  companies: Array<{ name: string; enabled: boolean }>;
  healthThreshold: number;
  map: 'on' | 'off' | 'ask';
};

let portalsCache: { key: string; value: PortalsInfo } | null = null;

async function portalsInfo(): Promise<PortalsInfo> {
  const { abs } = await resolveUserFile('portals.yml');
  const stat = statOf(abs);
  if (!stat.exists) return { exists: false, error: null, companies: [], healthThreshold: 3, map: 'ask' };
  const key = `${abs}:${stat.mtimeMs}:${stat.size}`;
  if (portalsCache?.key === key) return portalsCache.value;
  let value: PortalsInfo;
  try {
    const config = parseYaml(readFileSync(abs, 'utf8')) as any;
    const list = Array.isArray(config?.tracked_companies) ? config.tracked_companies : [];
    const seen = new Set<string>();
    const companies: PortalsInfo['companies'] = [];
    for (const entry of list) {
      const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      companies.push({ name, enabled: entry.enabled !== false });
    }
    const raw = config?.index;
    const mapSetting = raw === true ? 'on' : raw === false ? 'off' : typeof raw === 'string' && ['on', 'off', 'ask'].includes(raw.trim().toLowerCase()) ? (raw.trim().toLowerCase() as 'on' | 'off' | 'ask') : raw === undefined || raw === null ? 'ask' : 'off';
    const threshold = Number(config?.portal_health_threshold);
    value = { exists: true, error: null, companies, healthThreshold: Number.isInteger(threshold) && threshold > 0 ? threshold : 3, map: mapSetting };
  } catch (err) {
    value = { exists: true, error: err instanceof Error ? err.message.split('\n')[0] : String(err), companies: [], healthThreshold: 3, map: 'ask' };
  }
  portalsCache = { key, value };
  return value;
}

async function mapConsent(): Promise<'yes' | 'no' | null> {
  const { abs } = await resolveUserFile('data/.career-ops-index.json');
  if (!existsSync(abs)) return null;
  try {
    const consent = JSON.parse(readFileSync(abs, 'utf8'))?.consent;
    return consent === 'yes' || consent === 'no' ? consent : null;
  } catch {
    return null;
  }
}

const EXTRA_TSV: Record<string, string> = {
  'dead-boards': 'data/dead-boards.tsv',
  'coverage-misses': 'data/coverage-misses.tsv',
};

// ---- routes ------------------------------------------------------------------------

export default async function scanRoutes(app: FastifyInstance): Promise<void> {
  startScheduler();
  app.addHook('onClose', async () => {
    stopScheduler();
  });

  // Everything the Scan tab needs at a glance.
  app.get('/scan/overview', async () => {
    const [history, runsFile, health, portals, consent] = await Promise.all([
      resolveUserFile(HISTORY_FILE), resolveUserFile('data/scan-runs.tsv'), resolveUserFile('data/portal-health.tsv'), portalsInfo(), mapConsent(),
    ]);
    const runsStat = statOf(runsFile.abs);
    const runs = runsStat.exists ? readRuns(runsFile.abs).runs : [];
    return {
      files: { history: publicStat(statOf(history.abs)), runs: publicStat(runsStat), health: publicStat(statOf(health.abs)) },
      lastRun: runs.length ? runs[runs.length - 1] : null,
      runCount: runs.length,
      running: runningScan(),
      portals: { exists: portals.exists, error: portals.error, companies: portals.companies, enabledCount: portals.companies.filter((c) => c.enabled).length },
      map: { setting: portals.map, consent },
    };
  });

  app.get('/scan/history/facets', async () => {
    const { abs } = await resolveUserFile(HISTORY_FILE);
    const stat = statOf(abs);
    if (!stat.exists) return { exists: false, size: 0, mtime: null, total: 0, statuses: [], companies: [], companyCount: 0, firstSeenMin: null, firstSeenMax: null };
    return { exists: true, size: stat.size, mtime: stat.mtime, ...(await historyFacets(abs, stat)) };
  });

  app.get('/scan/history', async (req) => {
    const query = readHistoryQuery(req.query);
    const { abs } = await resolveUserFile(HISTORY_FILE);
    const stat = statOf(abs);
    if (!stat.exists) return { exists: false, matched: 0, page: 1, pageSize: query.pageSize, pages: 1, capped: false, rows: [], statusCounts: [], tookMs: 0 };
    return historyPage(abs, stat, query);
  });

  app.get('/scan/runs', async () => {
    const { abs } = await resolveUserFile('data/scan-runs.tsv');
    const stat = statOf(abs);
    if (!stat.exists) return { exists: false, header: [], headerOutdated: false, runs: [] };
    return { exists: true, mtime: stat.mtime, ...readRuns(abs) };
  });

  app.get('/scan/health', async () => {
    const [{ abs }, portals] = await Promise.all([resolveUserFile('data/portal-health.tsv'), portalsInfo()]);
    const stat = statOf(abs);
    if (!stat.exists) return { exists: false, rows: [], lastRunAt: null, checks: 0, threshold: portals.healthThreshold, untracked: 0 };
    const health = readHealth(abs);
    const tracked = new Map(portals.companies.map((c) => [c.name.toLowerCase(), c.enabled]));
    for (const row of health.rows) {
      const enabled = tracked.get(row.company.toLowerCase());
      row.tracked = portals.exists && !portals.error ? enabled !== undefined : null;
      row.enabled = enabled ?? null;
    }
    return { exists: true, mtime: stat.mtime, ...health, threshold: portals.healthThreshold };
  });

  // dead-boards.tsv and coverage-misses.tsv: small ledgers shown as they are.
  app.get('/scan/ledger/:name', async (req) => {
    const rel = EXTRA_TSV[(req.params as any).name];
    if (!rel) throw new HttpError(404, 'no_ledger', 'There is no such list.');
    const { abs } = await resolveUserFile(rel);
    if (!statOf(abs).exists) return { exists: false, path: rel, header: [], rows: [], total: 0 };
    const lines = readLines(abs);
    const header = (lines[0] ?? '').split('\t');
    const body = lines.slice(1);
    return { exists: true, path: rel, header, rows: body.slice(-200).reverse().map((l) => l.split('\t')), total: body.length };
  });

  // ---- schedule ----
  app.get('/scan/schedules', async () => ({ schedules: listSchedules(), info: schedulerInfo(), running: runningScan(), now: new Date().toISOString() }));

  app.post('/scan/schedules', async (req) => createSchedule(req.body ?? {}));

  app.patch('/scan/schedules/:id', async (req) => updateSchedule(String((req.params as any).id), req.body ?? {}));

  app.delete('/scan/schedules/:id', async (req) => {
    deleteSchedule(String((req.params as any).id));
    return { deleted: true };
  });

  app.post('/scan/schedules/:id/run', async (req) => runScheduleNow(String((req.params as any).id)));
}
