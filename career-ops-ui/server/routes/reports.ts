// Evaluation reports (reports/{NNN}-{company-slug}-{YYYY-MM-DD}.md).
// Registered under /api by server/index.ts. Read-only: reports are written by
// the evaluation workflows, never by this app.
import type { FastifyInstance } from 'fastify';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { readSnapshot } from '../core/files.ts';
import { HttpError, dataRoot, isDir } from '../core/paths.ts';
import { upstream } from '../core/upstream.ts';
import { readTracker } from './tracker.ts';

const REPORT_FILE = /^(\d{1,6})-(.+)-(\d{4}-\d{2}-\d{2})\.md$/i;

export type ReportRef = { num: string; number: number; file: string; path: string; slug: string; date: string };

/** The Machine Summary fields the list and the comparison need. */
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

export type ReportMeta = ReportRef & {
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
};

/** Every report file, by report number. When two files share a number the newest date wins. */
export async function reportIndex(): Promise<Map<number, ReportRef>> {
  const root = await dataRoot();
  const dir = path.join(root, 'reports');
  const out = new Map<number, ReportRef>();
  if (!isDir(dir)) return out;
  for (const file of readdirSync(dir)) {
    const m = REPORT_FILE.exec(file);
    if (!m || /-RESERVED\.md$/i.test(file)) continue;
    const number = Number(m[1]);
    const ref: ReportRef = { num: m[1].padStart(3, '0'), number, file, path: `reports/${file}`, slug: m[2], date: m[3] };
    const seen = out.get(number);
    if (!seen || seen.date < ref.date) out.set(number, ref);
  }
  return out;
}

function text(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function list(value: unknown): string[] {
  if (!Array.isArray(value)) return text(value) ? [text(value)!] : [];
  return value.map((v) => (v && typeof v === 'object' ? Object.values(v as object).map((x) => text(x)).filter(Boolean).join(' — ') : text(v))).filter((v): v is string => Boolean(v));
}

/** `**Label:** value` lines of the report header (everything before the first section). */
function headerFields(markdown: string): { title: string; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  let title = '';
  for (const line of markdown.split(/\r?\n/).slice(0, 60)) {
    if (/^##\s/.test(line)) break;
    const h = /^#\s+(.*)$/.exec(line);
    if (h && !title) title = h[1].trim();
    const m = /^\*\*([^*:]+):\*\*\s*(.*)$/.exec(line.trim());
    if (m && !(m[1].toLowerCase() in fields)) fields[m[1].trim().toLowerCase()] = m[2].trim();
  }
  return { title, fields };
}

function splitTitle(title: string, slug: string): { company: string; role: string } {
  const bare = title.replace(/^Evaluation:\s*/i, '').trim();
  const parts = bare.split(/\s+[—–]\s+|\s+-\s+/);
  if (parts.length >= 2) return { company: parts[0].trim(), role: parts.slice(1).join(' — ').trim() };
  return { company: bare || slug.replace(/-/g, ' '), role: '' };
}

function plainUrl(value: string | undefined): string | null {
  if (!value) return null;
  const m = /https?:\/\/[^\s)>\]]+/.exec(value);
  return m ? m[0] : null;
}

const cache = new Map<string, { stamp: string; meta: ReportMeta; summary: Record<string, unknown> | null }>();

async function loadReport(root: string, ref: ReportRef): Promise<{ meta: ReportMeta; summary: Record<string, unknown> | null; markdown: string | null }> {
  const abs = path.join(root, 'reports', ref.file);
  const st = statSync(abs);
  const stamp = `${st.mtimeMs}:${st.size}`;
  const hit = cache.get(abs);
  if (hit?.stamp === stamp) return { ...hit, markdown: null };
  const snap = readSnapshot(abs);
  const markdown = snap.content;
  const ms = await upstream('lib/machine-summary.mjs');
  const summary = (snap.truncated ? null : ms.loadMachineSummary(markdown)) as Record<string, unknown> | null;
  const { title, fields } = headerFields(markdown);
  const named = splitTitle(title, ref.slug);
  const scoreText = fields.score ?? text(summary?.score) ?? '';
  const score = Number.parseFloat(scoreText);
  const meta: ReportMeta = {
    ...ref,
    company: text(summary?.company) ?? named.company,
    role: text(summary?.role) ?? named.role,
    score: Number.isFinite(score) && score >= 0 && score <= 5 ? score : null,
    decision: fields.decision || text(summary?.final_decision),
    legitimacy: fields.legitimacy || text(summary?.legitimacy_tier),
    archetype: fields.archetype || text(summary?.archetype),
    url: plainUrl(fields.url),
    workAuth: fields['work auth'] || text(summary?.work_auth),
    via: fields.via || null,
    verification: fields.verification || null,
    pdf: fields.pdf || null,
    hasSummary: Boolean(summary),
    digest: {
      decision: text(summary?.final_decision) ?? (fields.decision || null),
      riskLevel: text(summary?.risk_level),
      confidence: text(summary?.confidence),
      strengths: list(summary?.top_strengths),
      gaps: list(summary?.soft_gaps),
      hardStops: list(summary?.hard_stops),
      comp: text(summary?.advertised_comp),
      location: text(summary?.posting_location),
      positioning: text(summary?.positioning_band),
      nextAction: text(summary?.next_action),
      workAuth: text(summary?.work_auth) ?? (fields['work auth'] || null),
    },
  };
  cache.set(abs, { stamp, meta, summary });
  return { meta, summary, markdown };
}

type Section = { id: string; title: string; markdown: string };

const slugId = (title: string, i: number) => `s${i}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}`;

/** Split Markdown at its `## ` headings, ignoring headings inside code fences. */
function splitSections(markdown: string): { head: string; sections: Section[] } {
  const lines = markdown.split('\n');
  let fence: string | null = null;
  let head: string[] = [];
  const sections: Array<{ title: string; lines: string[] }> = [];
  for (const line of lines) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (mark) {
      if (!fence) fence = mark[1][0];
      else if (mark[1][0] === fence) fence = null;
    }
    const heading = !fence && /^##\s+(.+?)\s*$/.exec(line);
    if (heading) sections.push({ title: heading[1].replace(/\r$/, ''), lines: [] });
    else if (sections.length) sections[sections.length - 1].lines.push(line);
    else head.push(line);
  }
  return { head: head.join('\n'), sections: sections.map((s, i) => ({ id: slugId(s.title, i), title: s.title, markdown: s.lines.join('\n').trim() })) };
}

/**
 * A report in the pieces the page shows: the analysis sections, the archived
 * posting, and the Machine Summary. The posting is untrusted text that can
 * carry its own headings, so it is cut out as one block before anything is
 * split: from its heading to the report's own Machine Summary (which career-ops'
 * parser locates), or to the end of the file.
 */
async function dissect(markdown: string): Promise<{ sections: Section[]; jd: string | null }> {
  const mss = await upstream('lib/machine-summary-section.mjs');
  let body = markdown;
  const sumStart = mss.machineSummaryStart(markdown) as number;
  if (sumStart >= 0) {
    const fence = mss.machineSummaryFence(markdown) as { end: number } | null;
    // The summary runs to the next section heading after its YAML block, or to the end.
    const from = fence ? fence.end : sumStart + 1;
    const next = /\n##[ \t]/.exec(markdown.slice(from));
    const sumEnd = next ? from + next.index + 1 : markdown.length;
    body = markdown.slice(0, sumStart) + markdown.slice(sumEnd);
  }
  let jd: string | null = null;
  const lines = body.split('\n');
  let fence: string | null = null;
  let offset = 0;
  for (const line of lines) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (mark) {
      if (!fence) fence = mark[1][0];
      else if (mark[1][0] === fence) fence = null;
    } else if (!fence && /^##[ \t]+Job Description\b/i.test(line)) {
      jd = body.slice(offset + line.length + 1).trim();
      body = body.slice(0, offset);
      break;
    }
    offset += line.length + 1;
  }
  return { sections: splitSections(body).sections.filter((s) => s.markdown), jd: jd || null };
}

function reportNumber(value: unknown): number {
  const raw = String(value ?? '').trim();
  if (!/^\d{1,6}$/.test(raw) || Number(raw) < 1) throw new HttpError(400, 'bad_report', 'A report number is digits only, for example 012.');
  return Number(raw);
}

type Linked = { num: number; status: string } | null;

async function applicationsByReport(): Promise<Map<number, { num: number; status: string }>> {
  const map = new Map<number, { num: number; status: string }>();
  try {
    for (const row of (await readTracker()).rows) if (row.reportNum) map.set(Number(row.reportNum), { num: row.num, status: row.status });
  } catch {
    // The reports list still works when the tracker cannot be read.
  }
  return map;
}

export default async function reportsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/reports', async () => {
    const root = await dataRoot();
    const [index, linked] = await Promise.all([reportIndex(), applicationsByReport()]);
    const reports: Array<ReportMeta & { application: Linked }> = [];
    for (const ref of [...index.values()].sort((a, b) => b.number - a.number)) {
      try {
        const { meta } = await loadReport(root, ref);
        reports.push({ ...meta, application: linked.get(ref.number) ?? null });
      } catch {
        // A file that vanished or cannot be read is left out rather than failing the list.
      }
    }
    return { exists: isDir(path.join(root, 'reports')), reports };
  });

  app.get('/reports/:num', async (req) => {
    const number = reportNumber((req.params as any).num);
    const root = await dataRoot();
    const ref = (await reportIndex()).get(number);
    if (!ref) throw new HttpError(404, 'not_found', `There is no report number ${String(number).padStart(3, '0')}.`);
    const loaded = await loadReport(root, ref);
    const snap = readSnapshot(path.join(root, 'reports', ref.file));
    if (snap.truncated) throw new HttpError(413, 'too_large', 'This report is too large to show here. Open it from the Files page.');
    const { sections, jd } = await dissect(snap.content);
    // No embedded posting: look for a capture in jds/ named for this report.
    let capture: string | null = null;
    if (!jd) {
      const jc = await upstream('jd-capture.mjs');
      const found = jc.findCaptureForReport(path.join(root, 'jds'), number, { companySlug: ref.slug }) ?? jc.findCaptureForReport(path.join(root, 'jds'), number);
      if (found?.filename) capture = `jds/${found.filename}`;
    }
    const linked = await applicationsByReport();
    return { ...loaded.meta, application: linked.get(number) ?? null, sections, summary: loaded.summary, jd, jdCapture: capture };
  });
}
