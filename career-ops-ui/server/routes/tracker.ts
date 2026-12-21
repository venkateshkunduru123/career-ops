// Applications (data/applications.md): read the table, change a status, add a
// note, add a row by hand. Registered under /api by server/index.ts.
//
// The table is parsed with career-ops' own tracker-parse.mjs and is never
// written here: status and notes go through set-status.mjs (with its
// --expect-* guards, so a row that changed since it was shown is not
// overwritten), new rows through a tracker-addition file + merge-tracker.mjs.
import type { FastifyInstance } from 'fastify';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { readSnapshot, writeTextFile } from '../core/files.ts';
import { HttpError, codeRoot, dataRoot, isDir, isFile, resolveUserFile } from '../core/paths.ts';
import { runScript, type RunResult } from '../core/run-script.ts';
import { upstream } from '../core/upstream.ts';
import { invalidateDoctor } from './system.ts';
import { pipelineCounts } from './pipeline.ts';
import { reportIndex } from './reports.ts';

export type StateDef = { id: string; label: string; description: string; terminal: boolean; aliases: string[] };

export type TrackerRow = {
  num: number;
  date: string;
  company: string;
  role: string;
  /** The score cell as written ("4.2/5", "N/A"). */
  score: string;
  scoreValue: number | null;
  /** Canonical label when the cell resolves to one, otherwise the cell text. */
  status: string;
  statusRaw: string;
  statusKnown: boolean;
  pdf: boolean;
  /** Zero-padded report number this row links, or null. */
  reportNum: string | null;
  reportPath: string | null;
  notes: string;
  url: string;
  location: string;
  via: string;
  reqId: string | null;
  /** trackerRowIdentity(): passed back as --expect-row when the row is changed. */
  identity: string;
};

export type PendingAddition = { file: string; company: string; role: string; status: string };

export type TrackerData = {
  exists: boolean;
  path: string;
  columns: string[];
  rows: TrackerRow[];
  states: StateDef[];
  pendingAdditions: PendingAddition[];
};

// ---- canonical states --------------------------------------------------------

let statesCache: { key: string; states: StateDef[] } | null = null;

export async function loadStates(): Promise<StateDef[]> {
  const file = path.join(codeRoot(), 'templates', 'states.yml');
  let key: string;
  try {
    key = `${file}:${statSync(file).mtimeMs}`;
  } catch {
    throw new HttpError(502, 'no_states', 'career-ops does not have templates/states.yml. Is the checkout up to date?');
  }
  if (statesCache?.key === key) return statesCache.states;
  const { loadYaml } = await upstream('lib/yaml-document.mjs');
  const doc = loadYaml(readFileSync(file, 'utf8')) as any;
  const states: StateDef[] = (Array.isArray(doc?.states) ? doc.states : [])
    .filter((s: any) => s && typeof s.id === 'string' && typeof s.label === 'string')
    .map((s: any) => ({
      id: String(s.id),
      label: String(s.label),
      description: String(s.description ?? ''),
      terminal: s.terminal === true,
      aliases: Array.isArray(s.aliases) ? s.aliases.map(String) : [],
    }));
  if (states.length === 0) throw new HttpError(502, 'no_states', 'templates/states.yml lists no states.');
  statesCache = { key, states };
  return states;
}

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[_\s]+/g, ' ').trim();

/** The canonical label for an id, label or alias; null when it is none of them. */
export function canonicalLabel(input: string, states: StateDef[]): string | null {
  const key = fold(input);
  if (!key) return null;
  for (const s of states) {
    if (fold(s.id) === key || fold(s.label) === key || s.aliases.some((a) => fold(a) === key)) return s.label;
  }
  return null;
}

/** A status cell as people write it: "**Applied**", "Applied 2026-11-02". */
function statusOfCell(cell: string, states: StateDef[]): { label: string; known: boolean } {
  const bare = cell.replace(/\*\*/g, '').trim();
  const direct = canonicalLabel(bare, states);
  if (direct) return { label: direct, known: true };
  const undated = bare.replace(/\s*\(?\d{4}-\d{2}-\d{2}\)?\s*$/, '').trim();
  const again = canonicalLabel(undated, states);
  return again ? { label: again, known: true } : { label: bare, known: false };
}

// ---- reading -----------------------------------------------------------------

const pad = (n: number | string) => String(n).padStart(3, '0');

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function trackerFile(): Promise<{ root: string; abs: string; rel: string }> {
  const root = await dataRoot();
  const resolver = await upstream('path-resolver.mjs');
  const abs = path.resolve(resolver.resolveTrackerPath(root));
  return { root, abs, rel: path.relative(root, abs).replace(/\\/g, '/') };
}

function pendingAdditions(root: string): PendingAddition[] {
  const dir = path.join(root, 'batch', 'tracker-additions');
  if (!isDir(dir)) return [];
  const out: PendingAddition[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!/\.tsv$/i.test(name) || !isFile(path.join(dir, name))) continue;
    let company = '';
    let role = '';
    let status = '';
    try {
      const lines = readFileSync(path.join(dir, name), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
      const header = (lines[0] ?? '').split('\t').map((c) => c.trim().toLowerCase());
      if (header.includes('company') && lines[1]) {
        const cells = lines[1].split('\t');
        company = cells[header.indexOf('company')] ?? '';
        role = cells[header.indexOf('role')] ?? '';
        status = cells[header.indexOf('status')] ?? '';
      } else if (lines[0]) {
        const cells = lines[0].split('\t');
        company = cells[2] ?? '';
        role = cells[3] ?? '';
      }
    } catch {
      // Listed by name only; merge-tracker.mjs reports what is wrong with it.
    }
    out.push({ file: name, company: company.trim(), role: role.trim(), status: status.trim() });
  }
  return out;
}

export async function readTracker(): Promise<TrackerData> {
  const [{ root, abs, rel }, states, tp] = await Promise.all([trackerFile(), loadStates(), upstream('tracker-parse.mjs')]);
  const base = { path: rel, states, pendingAdditions: pendingAdditions(root) };
  if (!isFile(abs)) return { exists: false, columns: [], rows: [], ...base };
  const snap = readSnapshot(abs);
  if (snap.truncated) throw new HttpError(413, 'too_large', 'The applications file is too large to show here.');
  const lines = snap.content.split(/\r?\n/);
  const colmap = tp.resolveColumns(lines) as Record<string, number>;
  const reports = await reportIndex();
  const rows: TrackerRow[] = [];
  for (const line of lines) {
    const row = tp.parseTrackerRow(line, colmap);
    if (!row) continue;
    const status = statusOfCell(String(row.status ?? ''), states);
    const links = tp.extractTrackerReportLinks(row.report, row.notes) as Array<{ target: number }>;
    const reportNumber = links[0]?.target ?? null;
    const report = reportNumber != null ? reports.get(reportNumber) : undefined;
    const scoreValue = tp.parseScore(row.score);
    rows.push({
      num: row.num,
      date: row.date,
      company: row.company,
      role: row.role,
      score: row.score,
      scoreValue: typeof scoreValue === 'number' && Number.isFinite(scoreValue) && /\d/.test(row.score) ? scoreValue : null,
      status: status.label,
      statusRaw: row.status,
      statusKnown: status.known,
      pdf: /✅/.test(row.pdf),
      reportNum: reportNumber != null ? (report?.num ?? pad(reportNumber)) : null,
      reportPath: report?.path ?? null,
      notes: row.notes,
      url: row.url ?? '',
      location: row.location ?? '',
      via: row.via ?? '',
      reqId: tp.extractReqNumber(row.notes) ?? null,
      identity: tp.trackerRowIdentity(row),
    });
  }
  const columns = Object.entries(colmap).sort((a, b) => a[1] - b[1]).map(([name]) => name);
  return { exists: true, columns, rows, ...base };
}

// ---- running the writers -----------------------------------------------------

/** The JSON document a career-ops CLI printed last (diagnostics may precede it). */
export function lastJson(stdout: string): Record<string, any> | null {
  const lines = String(stdout ?? '').split('\n');
  const asObject = (text: string) => {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, any>) : null;
    } catch {
      return null;
    }
  };
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].startsWith('{')) continue;
    const found = asObject(lines[i].trim()) ?? asObject(lines.slice(i).join('\n'));
    if (found) return found;
  }
  return null;
}

/** Turn a failed set-status.mjs run into a message for the person. */
function statusFailure(res: RunResult): HttpError {
  const parsed = lastJson(res.stdout);
  const said = typeof parsed?.error === 'string' ? parsed.error : '';
  if (res.timedOut) return new HttpError(504, 'timeout', 'career-ops took too long to answer. Check the Applications page before trying again.');
  switch (res.code) {
    case 4:
      return new HttpError(503, 'busy', 'career-ops is busy writing the tracker, try again in a moment.');
    case 3:
      return new HttpError(409, 'changed', `${(said || 'This application changed since it was shown').replace(/[.;]\s*$/, '')}. The list has been refreshed: check it and try again.`);
    case 2:
      return new HttpError(404, 'not_found', said || 'That application is no longer in the tracker.');
    default:
      return new HttpError(400, parsed?.code ? String(parsed.code) : 'set_status_failed', said || 'career-ops refused the change.');
  }
}

function oneLine(value: unknown, label: string, max: number, required = false): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) {
    if (required) throw new HttpError(400, 'missing', `${label} is required.`);
    return '';
  }
  if (/[\r\n\t\0]/.test(text)) throw new HttpError(400, 'bad_value', `${label} must be a single line.`);
  if (text.length > max) throw new HttpError(400, 'too_long', `${label} is too long (${max} characters at most).`);
  return text;
}

function trackerNumber(value: unknown): number {
  const text = String(value ?? '').trim();
  if (!/^\d{1,6}$/.test(text) || Number(text) < 1) throw new HttpError(400, 'bad_num', 'Not an application number.');
  return Number(text);
}

function isoDate(value: unknown, label: string): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text) throw new HttpError(400, 'bad_date', `${label} must be a real date (YYYY-MM-DD).`);
  if (text > localToday()) throw new HttpError(400, 'bad_date', `${label} cannot be in the future.`);
  return text;
}

// ---- one application: history and documents -----------------------------------

type StatusEvent = { date: string; from: string | null; to: string | null; source: string; note: string; retracted?: boolean };

function statusHistory(trackerAbs: string, num: number): StatusEvent[] {
  const file = path.join(path.dirname(trackerAbs), 'status-log.tsv');
  if (!isFile(file)) return [];
  const snap = readSnapshot(file);
  if (snap.truncated) return [];
  const out: StatusEvent[] = [];
  for (const line of snap.content.split(/\r?\n/)) {
    const cells = line.split('\t');
    if (!/^\d+$/.test((cells[0] ?? '').trim()) || Number(cells[0]) !== num) continue;
    const to = (cells[3] ?? '').trim();
    const from = (cells[2] ?? '').trim();
    // A "-" to-state is set-status --undo retracting the change before it.
    if (to === '-') {
      const last = [...out].reverse().find((e) => !e.retracted);
      if (last) last.retracted = true;
      continue;
    }
    out.push({ date: (cells[1] ?? '').trim(), from: from && from !== '-' ? from : null, to: to || null, source: (cells[4] ?? '').trim(), note: (cells[5] ?? '').trim() });
  }
  return out;
}

type DocumentFile = { path: string; name: string; size: number; mtime: string; kind: string; why: string };

function documentKind(name: string): string {
  if (/(^|-)cover(-|\.)/i.test(name)) return 'Cover letter';
  if (/(^|-)cv(-|\.)/i.test(name) || /resume/i.test(name)) return 'CV';
  return 'Document';
}

function documentsFor(root: string, row: TrackerRow): DocumentFile[] {
  const found = new Map<string, DocumentFile>();
  const add = (rel: string, why: string) => {
    const clean = rel.replace(/\\/g, '/').replace(/^\.\//, '');
    if (found.has(clean.toLowerCase()) || clean.includes('..')) return;
    const abs = path.resolve(root, clean);
    if (!abs.startsWith(path.resolve(root) + path.sep) || !isFile(abs)) return;
    const st = statSync(abs);
    found.set(clean.toLowerCase(), { path: clean, name: path.basename(clean), size: st.size, mtime: st.mtime.toISOString(), kind: documentKind(path.basename(clean)), why });
  };
  const report = row.reportNum ? Number(row.reportNum) : null;
  const outDir = path.join(root, 'output');
  if (report != null && isDir(outDir)) {
    for (const name of readdirSync(outDir)) {
      const m = /^(\d{1,6})-/.exec(name);
      if (m && Number(m[1]) === report) add(`output/${name}`, 'Named for this report');
    }
  }
  // data/pdf-index.tsv links PDFs to a report number, or to "tracker:<#>" when the row has no report.
  const index = path.join(root, 'data', 'pdf-index.tsv');
  if (isFile(index)) {
    const snap = readSnapshot(index);
    for (const line of snap.truncated ? [] : snap.content.split(/\r?\n/)) {
      const cells = line.split('\t').map((c) => c.trim());
      const mine = cells.some((c) => c === `tracker:${row.num}` || (report != null && /^\d+$/.test(c) && Number(c) === report));
      if (!mine) continue;
      for (const c of cells) if (/\.(pdf|html?|docx?|tex|md)$/i.test(c) && !/^https?:/i.test(c)) add(path.isAbsolute(c) ? path.relative(root, c) : c, 'Linked in the PDF index');
    }
  }
  return [...found.values()].sort((a, b) => b.mtime.localeCompare(a.mtime));
}

// ---- summary for Today --------------------------------------------------------

type ClosingItem = { num: number; company: string; role: string; closes: string; daysLeft: number };
let closingCache: { key: string; at: number; items: ClosingItem[]; overdue: ClosingItem[] } | null = null;

async function closingSoon(trackerAbs: string): Promise<{ items: ClosingItem[]; overdue: ClosingItem[] }> {
  let key: string;
  try {
    key = `${trackerAbs}:${statSync(trackerAbs).mtimeMs}:${localToday()}`;
  } catch {
    return { items: [], overdue: [] };
  }
  if (closingCache?.key === key && Date.now() - closingCache.at < 5 * 60_000) return closingCache;
  try {
    const res = await runScript('closing-soon.mjs', ['--within', '7'], { timeoutMs: 10_000 });
    const json = res.code === 0 ? lastJson(res.stdout) : null;
    const pick = (list: unknown): ClosingItem[] =>
      (Array.isArray(list) ? list : []).slice(0, 8).map((r: any) => ({ num: Number(r.num), company: String(r.company ?? ''), role: String(r.role ?? ''), closes: String(r.closes ?? ''), daysLeft: Number(r.daysLeft ?? 0) }));
    closingCache = { key, at: Date.now(), items: pick(json?.closingSoon), overdue: pick(json?.overdue) };
  } catch {
    closingCache = { key, at: Date.now(), items: [], overdue: [] };
  }
  return closingCache;
}

const ACTIVE = new Set(['Applied', 'Responded', 'Assessment', 'Interview']);

export default async function trackerRoutes(app: FastifyInstance): Promise<void> {
  app.get('/tracker', async (): Promise<TrackerData> => readTracker());

  app.get('/tracker/:num', async (req) => {
    const num = trackerNumber((req.params as any).num);
    const [data, file] = await Promise.all([readTracker(), trackerFile()]);
    const row = data.rows.find((r) => r.num === num);
    if (!row) throw new HttpError(404, 'not_found', `There is no application #${num} in your tracker.`);
    return { row, states: data.states, history: statusHistory(file.abs, num), documents: documentsFor(file.root, row) };
  });

  // Change a status, add or replace a note, or undo the last status change.
  app.post('/tracker/status', async (req) => {
    const body = (req.body ?? {}) as any;
    const num = trackerNumber(body.num);
    const states = await loadStates();
    const args = ['--row', String(num)];
    const note = oneLine(body.note, 'The note', 500);
    const replaceNote = oneLine(body.replaceNote, 'The note to replace', 2000);
    if (/\|/.test(note)) throw new HttpError(400, 'bad_value', 'A note cannot contain the "|" character: it separates the columns of the table.');
    const guards: string[] = [];
    if (typeof body.expectRow === 'string' && /^[a-f0-9]{64}$/.test(body.expectRow)) guards.push('--expect-row', body.expectRow);
    if (body.undo === true) {
      args.push('--undo');
    } else {
      const requested = typeof body.status === 'string' && body.status.trim() ? canonicalLabel(body.status, states) : null;
      if (typeof body.status === 'string' && body.status.trim() && !requested) {
        throw new HttpError(400, 'bad_status', `"${body.status}" is not one of the statuses career-ops knows: ${states.map((s) => s.label).join(', ')}.`);
      }
      if (!requested && !note) throw new HttpError(400, 'nothing', 'Choose a status or write a note.');
      if (replaceNote && !note) throw new HttpError(400, 'missing', 'Write the new text of the note.');
      const expectStatus = typeof body.expectStatus === 'string' ? canonicalLabel(body.expectStatus, states) : null;
      if (requested) {
        args.push(requested);
        if (expectStatus) guards.push('--expect-status', expectStatus);
        const on = isoDate(body.on, 'The date');
        if (on) args.push('--on', on);
        // Moving into Interview makes career-ops save the posting; that can take a while, so it is not waited for.
        args.push('--detach-jd-archive');
      } else if (replaceNote) {
        // set-status needs a state next to --replace-note; the current one leaves the status as it is.
        if (!expectStatus) throw new HttpError(400, 'missing', 'Reload the page and try again.');
        args.push(expectStatus);
      } else {
        args.push('--keep-status');
      }
      if (replaceNote) args.push('--replace-note', replaceNote);
      if (note) args.push(`--note=${note}`);
    }
    args.push(...guards, '--json');
    const res = await runScript('set-status.mjs', args, { timeoutMs: 45_000 });
    if (res.code !== 0) throw statusFailure(res);
    invalidateDoctor();
    const result = lastJson(res.stdout) ?? {};
    const warning = res.stderr.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith('⚠')) ?? null;
    return {
      changed: result.changed === true,
      num,
      oldStatus: result.oldStatus ?? null,
      newStatus: result.newStatus ?? null,
      note: result.note ?? null,
      undone: result.undone ?? null,
      followupSeeded: Boolean(result.followupSeeded?.seeded),
      warning: warning ? warning.replace(/^⚠\s*/, '') : null,
    };
  });

  // Add an application by hand: a tracker-addition file, merged by merge-tracker.mjs.
  app.post('/tracker/add', async (req) => {
    const body = (req.body ?? {}) as any;
    const states = await loadStates();
    const company = oneLine(body.company, 'Company', 120, true);
    const role = oneLine(body.role, 'Role', 160, true);
    const notes = oneLine(body.notes, 'Notes', 500);
    const url = oneLine(body.url, 'The posting address', 2000);
    const date = isoDate(body.date, 'The date') || localToday();
    const status = canonicalLabel(String(body.status ?? 'Applied'), states);
    if (!status) throw new HttpError(400, 'bad_status', `"${body.status}" is not one of the statuses career-ops knows.`);
    for (const [label, value] of [['Company', company], ['Role', role], ['Notes', notes]] as const) {
      if (/\|/.test(value)) throw new HttpError(400, 'bad_value', `${label} cannot contain the "|" character: it separates the columns of the table.`);
    }
    const addition = await upstream('lib/tracker-addition.mjs');
    if (url && !addition.isPostingUrl(url)) throw new HttpError(400, 'bad_url', 'The posting address must start with http:// or https://.');

    const before = await readTracker();
    const same = before.rows.find((r) => fold(r.company) === fold(company) && fold(r.role) === fold(role));
    if (same && body.allowDuplicate !== true) {
      throw new HttpError(409, 'duplicate', `${company} — ${role} is already in your tracker as #${same.num} (${same.status}). Change that one instead of adding it twice.`);
    }

    // career-ops hands out the number, so it never collides with an evaluation in progress.
    const reserved = await runScript('reserve-report-num.mjs', [], { timeoutMs: 20_000 });
    const num = reserved.stdout.trim().split(/\s+/).pop() ?? '';
    if (reserved.code !== 0 || !/^\d{3,6}$/.test(num)) throw new HttpError(502, 'reserve_failed', 'career-ops could not reserve a number for the new row. Try again.');
    try {
      const labels = ['num', 'date', 'company', 'role', 'status', 'score', 'pdf', 'report', 'notes'];
      const fields = [String(Number(num)), date, addition.tsvSafe(company), addition.tsvSafe(role), status, 'N/A', '❌', '—', addition.tsvSafe(notes)];
      if (url) {
        labels.push('url');
        fields.push(url);
      }
      const target = await resolveUserFile(`batch/tracker-additions/${num}-${addition.slugifyCompany(company)}.tsv`);
      writeTextFile(target.rel, target.abs, `${labels.join('\t')}\n${fields.join('\t')}\n`, '', { backup: false });
      const merged = await runScript('merge-tracker.mjs', [], { timeoutMs: 60_000 });
      if (merged.code !== 0 || existsSync(target.abs)) {
        const detail = `${merged.stdout}\n${merged.stderr}`.split(/\r?\n/).map((l) => l.trim()).filter((l) => /⚠|❌|error|skip/i.test(l)).slice(0, 3).join(' ');
        throw new HttpError(merged.code === 4 ? 503 : 502, 'merge_failed', merged.code === 4
          ? 'career-ops is busy writing the tracker. The new row is saved and waiting: use "Merge" on the Applications page in a moment.'
          : `career-ops did not merge the new row. It is waiting in batch/tracker-additions. ${detail}`.trim());
      }
    } finally {
      await runScript('reserve-report-num.mjs', ['--release', num], { timeoutMs: 20_000 }).catch(() => undefined);
    }
    invalidateDoctor();
    const after = await readTracker();
    const row = after.rows.find((r) => r.num === Number(num)) ?? after.rows.find((r) => fold(r.company) === fold(company) && fold(r.role) === fold(role)) ?? null;
    return { num: row?.num ?? Number(num), row };
  });

  // The numbers on Today: one request, tolerant of every file being absent.
  app.get('/track/summary', async () => {
    const empty = { trackerExists: false, total: 0, evaluated: 0, active: 0, offers: 0, pendingAdditions: 0, closingSoon: [] as ClosingItem[], overdue: [] as ClosingItem[] };
    const inbox = await pipelineCounts().catch(() => ({ exists: false, pending: 0, errors: 0 }));
    let tracker = empty;
    try {
      const [data, file] = await Promise.all([readTracker(), trackerFile()]);
      const closing = data.exists ? await closingSoon(file.abs) : { items: [], overdue: [] };
      tracker = {
        trackerExists: data.exists,
        total: data.rows.length,
        evaluated: data.rows.filter((r) => r.status === 'Evaluated').length,
        active: data.rows.filter((r) => ACTIVE.has(r.status)).length,
        offers: data.rows.filter((r) => r.status === 'Offer').length,
        pendingAdditions: data.pendingAdditions.length,
        closingSoon: closing.items,
        overdue: closing.overdue,
      };
    } catch {
      tracker = empty;
    }
    return { inbox, ...tracker };
  });
}
