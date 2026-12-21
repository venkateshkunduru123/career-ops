// The inbox (data/pipeline.md): postings waiting to be evaluated.
// Registered under /api by server/index.ts.
//
// Read with career-ops' own parser (lib/pipeline-md.mjs). Written only by
// career-ops' own writers: capture-jd.mjs adds a posting (it dedupes by URL
// and takes the pipeline lock), inbox-skip.mjs skips one or puts it back.
import type { FastifyInstance } from 'fastify';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSnapshot } from '../core/files.ts';
import { HttpError, codeRoot, dataRoot } from '../core/paths.ts';
import { runScript } from '../core/run-script.ts';
import { upstream } from '../core/upstream.ts';
import { lastJson, readTracker } from './tracker.ts';

export type InboxItem = {
  /** Line number in the file: stable until the file changes. */
  line: number;
  url: string | null;
  /** `local:jds/…` when the posting text is saved locally instead of a URL. */
  localRef: string | null;
  company: string;
  role: string;
  location: string;
  comp: string;
  posted: string;
  tags: Array<{ label: string; value: string }>;
  host: string;
  /** Tracker # when this posting's address is already in the applications table. */
  trackedNum: number | null;
};

export type InboxError = { line: number; url: string | null; error: string };
export type InboxProcessed = { line: number; url: string | null; report: string | null; company: string; role: string; score: string; note: string; expired: boolean };

const LABEL = /^(posted|trust|yrs|note|rank):\s*(.*)$/i;
const URL_RE = /https?:\/\/[^\s|]+/;

function hostOf(url: string | null): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function pipelineFile(): Promise<{ abs: string; rel: string }> {
  const root = await dataRoot();
  const resolver = await upstream('path-resolver.mjs');
  const abs = path.resolve(typeof resolver.resolvePipelinePath === 'function' ? resolver.resolvePipelinePath(root) : path.join(root, 'data', 'pipeline.md'));
  return { abs, rel: path.relative(root, abs).replace(/\\/g, '/') };
}

type Parsed = { exists: boolean; path: string; pending: InboxItem[]; skipped: InboxItem[]; errors: InboxError[]; processed: InboxProcessed[] };

async function parsePipeline(): Promise<Parsed> {
  const file = await pipelineFile();
  const snap = readSnapshot(file.abs);
  const out: Parsed = { exists: snap.exists, path: file.rel, pending: [], skipped: [], errors: [], processed: [] };
  if (!snap.exists) return out;
  if (snap.truncated) throw new HttpError(413, 'too_large', 'The inbox file is too large to show here.');
  const pm = await upstream('lib/pipeline-md.mjs');
  const text = snap.content.replace(/\r\n/g, '\n');

  // "- [!] url — Error: …" marks a posting that could not be fetched. The parser skips it on purpose.
  text.split('\n').forEach((line, index) => {
    const m = /^\s*- \[!\]\s+(.*)$/.exec(line);
    if (!m) return;
    const url = URL_RE.exec(m[1])?.[0] ?? null;
    const rest = (url ? m[1].replace(url, '') : m[1]).replace(/^[\s—–|-]+/, '').replace(/^Error:\s*/i, '').trim();
    out.errors.push({ line: index + 1, url, error: rest || 'The page could not be read.' });
  });

  for (const entry of pm.pipelineEntries(text) as any[]) {
    const url = pm.entryUrl(entry) as string | null;
    const localRef = pm.entryLocalRef(entry) as string | null;
    const cells: string[] = entry.cells;
    const done = entry.section === 'processed' || (entry.checked && entry.section !== 'pending') || entry.expired;
    if (done) {
      const lead = cells[0] ?? '';
      const report = /^#(\d+)$/.exec(lead)?.[1] ?? /^\[(\d+)\]/.exec(lead)?.[1] ?? null;
      const at = cells.findIndex((c) => URL_RE.test(c) || pm.LOCAL_JD_REF.test(c));
      const after = at >= 0 ? cells.slice(at + 1) : cells.slice(1);
      const discarded = lead.startsWith('#--');
      out.processed.push({
        line: entry.index + 1,
        url,
        report: report ? report.padStart(3, '0') : null,
        company: discarded ? '' : after[0] ?? '',
        role: discarded ? '' : after[1] ?? '',
        score: after.find((c) => /^\d+(\.\d+)?\/5$/.test(c)) ?? '',
        note: entry.expired ? 'Posting expired' : discarded ? after.join(' · ') : '',
        expired: entry.expired,
      });
      continue;
    }
    const posting = pm.entryPosting(entry) as { company: string; role: string; location: string } | null;
    const at = cells.findIndex((c) => URL_RE.test(c) || pm.LOCAL_JD_REF.test(c));
    const after = at >= 0 ? cells.slice(at + 1) : [];
    const positional = after.filter((c) => !LABEL.test(c));
    const tags: Array<{ label: string; value: string }> = [];
    let posted = '';
    for (const cell of after) {
      const m = LABEL.exec(cell);
      if (!m) continue;
      if (m[1].toLowerCase() === 'posted') posted = m[2].trim();
      else if (m[2].trim()) tags.push({ label: m[1].toLowerCase(), value: m[2].trim() });
    }
    const item: InboxItem = {
      line: entry.index + 1,
      url,
      localRef,
      company: posting?.company ?? positional[0] ?? '',
      role: posting?.role ?? positional[1] ?? '',
      location: positional[2] ?? '',
      comp: positional[3] ?? '',
      posted,
      tags,
      host: hostOf(url),
      trackedNum: null,
    };
    if (!url && !localRef) continue;
    (entry.checked ? out.skipped : out.pending).push(item);
  }
  return out;
}

export async function pipelineCounts(): Promise<{ exists: boolean; pending: number; errors: number }> {
  const p = await parsePipeline();
  return { exists: p.exists, pending: p.pending.length, errors: p.errors.length };
}

function postingUrl(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  let ok = false;
  try {
    const u = new URL(text);
    ok = (u.protocol === 'http:' || u.protocol === 'https:') && Boolean(u.hostname);
  } catch {
    ok = false;
  }
  if (!ok || /[\s|]/.test(text) || text.length > 2000) throw new HttpError(400, 'bad_url', `"${text.slice(0, 80)}" is not a web address. A posting address starts with http:// or https://.`);
  return text;
}

function label(value: unknown, name: string): string {
  const text = typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ').trim() : '';
  if (text.length > 160) throw new HttpError(400, 'too_long', `${name} is too long.`);
  return text;
}

const MAX_JD_CHARS = 200_000;

type CaptureResult = { url: string | null; added: boolean; duplicate: boolean; company: string; role: string; reference: string | null; savedText: boolean };

async function captureByUrl(url: string, opts: { text?: string; company?: string; role?: string; title?: string } = {}): Promise<CaptureResult> {
  const args = ['--url', url];
  // "--flag=value" so a label that starts with "--" is still read as a value.
  if (opts.company) args.push(`--company=${opts.company}`);
  if (opts.role) args.push(`--role=${opts.role}`);
  if (opts.title) args.push(`--title=${opts.title}`);
  args.push('--json');
  // capture-jd.mjs reads the posting text from stdin; an empty stdin is the "just the address" path.
  const res = await runScript('capture-jd.mjs', args, { stdin: opts.text ?? '', timeoutMs: 45_000 });
  const json = lastJson(res.stdout);
  if (res.code !== 0 || !json) {
    const said = res.stderr.split(/\r?\n/).map((l) => l.replace(/^capture-jd:\s*/, '').trim()).filter(Boolean)[0];
    throw new HttpError(res.code === 2 ? 400 : 502, 'capture_failed', said || 'career-ops could not add this posting.');
  }
  return { url, added: json.appended === true, duplicate: json.duplicate === true, company: String(json.company ?? ''), role: String(json.role ?? ''), reference: null, savedText: json.hasText === true };
}

/**
 * A pasted job description with no address. career-ops' capture-jd.mjs has
 * this path (`captureJd({ source: 'pasted' })`) but not on its command line, so
 * the function is imported: the module only runs its CLI when it is the
 * process entry point, and the data root is passed in explicitly.
 */
async function capturePasted(text: string, company: string, role: string): Promise<CaptureResult> {
  const file = path.join(codeRoot(), 'capture-jd.mjs');
  if (!existsSync(file)) throw new HttpError(502, 'no_capture', 'career-ops does not have capture-jd.mjs. Is the checkout up to date?');
  let mod: any;
  try {
    mod = await import(pathToFileURL(file).href);
  } catch (err) {
    throw new HttpError(502, 'no_capture', `Could not load career-ops capture-jd.mjs: ${err instanceof Error ? err.message : String(err)}`);
  }
  const result = await mod.captureJd({ source: 'pasted', text, company, role, dataRoot: await dataRoot(), pipeline: true });
  if (!result?.ok) throw new HttpError(400, 'capture_failed', String(result?.error ?? 'career-ops could not save this job description.'));
  return { url: null, added: result.appended === true, duplicate: result.duplicate === true, company: String(result.company ?? ''), role: String(result.role ?? ''), reference: String(result.reference ?? ''), savedText: true };
}

export default async function pipelineRoutes(app: FastifyInstance): Promise<void> {
  app.get('/pipeline', async () => {
    const parsed = await parsePipeline();
    // Mark postings that already have an application, so they are not evaluated twice.
    try {
      const key = (u: string) => u.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
      const tracked = new Map<string, number>();
      for (const row of (await readTracker()).rows) if (row.url) tracked.set(key(row.url), row.num);
      for (const item of [...parsed.pending, ...parsed.skipped]) if (item.url) item.trackedNum = tracked.get(key(item.url)) ?? null;
    } catch {
      // The inbox still works without the tracker.
    }
    return { ...parsed, processed: parsed.processed.slice(-300).reverse(), processedTotal: parsed.processed.length };
  });

  // Add one or many posting addresses.
  app.post('/pipeline/add', async (req) => {
    const body = (req.body ?? {}) as any;
    const raw: unknown[] = Array.isArray(body.urls) ? body.urls : [];
    const urls = [...new Set(raw.map((u) => (typeof u === 'string' ? u.trim() : '')).filter(Boolean))];
    if (urls.length === 0) throw new HttpError(400, 'missing', 'Paste at least one posting address.');
    if (urls.length > 50) throw new HttpError(400, 'too_many', 'Add at most 50 addresses at a time.');
    const results: Array<{ url: string; added: boolean; duplicate: boolean; error: string | null }> = [];
    for (const candidate of urls) {
      try {
        const done = await captureByUrl(postingUrl(candidate));
        results.push({ url: candidate, added: done.added, duplicate: done.duplicate, error: null });
      } catch (err) {
        results.push({ url: candidate, added: false, duplicate: false, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return { results, added: results.filter((r) => r.added).length, duplicates: results.filter((r) => r.duplicate).length, failed: results.filter((r) => r.error).length };
  });

  // Save a pasted job description (with or without its address) and queue it.
  app.post('/pipeline/capture', async (req) => {
    const body = (req.body ?? {}) as any;
    const text = typeof body.text === 'string' ? body.text.replace(/\r\n/g, '\n') : '';
    if (text.trim().length < 80) throw new HttpError(400, 'too_short', 'Paste the full job description (at least a few lines).');
    if (text.length > MAX_JD_CHARS) throw new HttpError(413, 'too_long', 'That text is too long for one job description.');
    if (text.includes('\0')) throw new HttpError(400, 'bad_text', 'The text contains characters that cannot be saved.');
    const company = label(body.company, 'Company');
    const role = label(body.role, 'Role');
    const hasUrl = typeof body.url === 'string' && body.url.trim() !== '';
    return hasUrl ? captureByUrl(postingUrl(body.url), { text, company, role }) : capturePasted(text, company, role);
  });

  // Skip one pending posting, or put a skipped one back.
  app.post('/pipeline/skip', async (req) => {
    const body = (req.body ?? {}) as any;
    const url = postingUrl(body.url);
    const undo = body.undo === true;
    const res = await runScript('inbox-skip.mjs', ['--url', url, ...(undo ? ['--undo'] : [])], { timeoutMs: 30_000 });
    if (res.code === 0) return { changed: true, undo };
    if (res.code === 3) return { changed: false, undo };
    if (res.code === 4) throw new HttpError(404, 'not_pending', 'That posting is no longer waiting in the inbox. The list has been refreshed.');
    if (/being written by another command/i.test(res.stderr)) throw new HttpError(503, 'busy', 'career-ops is busy writing the inbox, try again in a moment.');
    throw new HttpError(502, 'skip_failed', res.stderr.split(/\r?\n/).filter(Boolean)[0] ?? 'career-ops could not change this posting.');
  });
}
