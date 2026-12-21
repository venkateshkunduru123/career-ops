// CV & documents: what career-ops reads in the CV, everything in output/,
// the checks that run before a document is sent, CV templates and the
// writing-voice samples.
//
// Everything here is read-only except copying a shipped template into the
// user's own data/templates/ folder. Editing and deleting go through the
// generic file API, which already backs up and conflict-checks.
import type { FastifyInstance } from 'fastify';
import { closeSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { ensureStateDir } from '../config.ts';
import { writeTextFile } from '../core/files.ts';
import { HttpError, codeRoot, dataRoot, isDir, isFile, resolveCodeFile, resolveUserFile } from '../core/paths.ts';
import { parseJsonOutput, runScript } from '../core/run-script.ts';
import { upstream, upstreamOrNull } from '../core/upstream.ts';
import type {
  CheckRun, ChecksResult, CvJob, CvStructure, OutputFile, OutputGroup, OutputListing, ReportRef, SourceDoc, TemplateInfo,
  TemplateListing, VoiceListing, VoiceSample, WritingProfile,
} from '../../src/pages/documents/types.ts';

// ---- small helpers -----------------------------------------------------------

type Walked = { rel: string; name: string; folder: string; size: number; mtime: string };

/** Files under a folder, a few levels deep. Hidden files and this app's temp files are skipped. */
function walk(baseRel: string, baseAbs: string, maxDepth: number, cap: number): { files: Walked[]; truncated: boolean } {
  const files: Walked[] = [];
  let truncated = false;
  const visit = (abs: string, folder: string, depth: number): void => {
    let names: string[];
    try {
      names = readdirSync(abs).sort();
    } catch {
      return;
    }
    for (const name of names) {
      if (name.startsWith('.') || name.endsWith('.ui-tmp')) continue;
      let st;
      try {
        st = statSync(path.join(abs, name));
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (depth < maxDepth) visit(path.join(abs, name), folder ? `${folder}/${name}` : name, depth + 1);
        continue;
      }
      if (files.length >= cap) {
        truncated = true;
        return;
      }
      files.push({ rel: `${baseRel}/${folder ? `${folder}/` : ''}${name}`, name, folder, size: st.size, mtime: st.mtime.toISOString() });
    }
  };
  if (isDir(baseAbs)) visit(baseAbs, '', 0);
  return { files, truncated };
}

function readHead(abs: string, bytes: number): string {
  let fd: number | null = null;
  try {
    fd = openSync(abs, 'r');
    const buf = Buffer.alloc(bytes);
    const n = readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

function readText(abs: string): string {
  return readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
}

/**
 * Import a career-ops module that is not on the shared allow-list. Used for
 * verify-cv-facts.mjs (its exported reader for visibility markers) and
 * cv-templates.mjs (the placeholders a template must carry). Both were read
 * first: each runs its CLI only behind isMainModule(), so importing has no
 * side effects.
 */
async function importCode(rel: string): Promise<any | null> {
  try {
    const abs = path.join(codeRoot(), rel);
    const mtime = statSync(abs).mtimeMs;
    return await import(`${pathToFileURL(abs).href}?v=${Math.floor(mtime)}`);
  } catch {
    return null;
  }
}

function tmpFile(ext: string): string {
  return path.join(ensureStateDir('tmp'), `${randomUUID()}${ext}`);
}

function pad(num: number | string): string {
  return String(Number(num)).padStart(3, '0');
}

// ---- reports -----------------------------------------------------------------

const REPORT_FILE_RE = /^(\d{3,})-(.+)-(\d{4}-\d{2}-\d{2})\.md$/;

function prettySlug(slug: string): string {
  return slug.split('-').filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** Which tracker row links to which report, read with career-ops' own row parser. */
async function trackerByReport(root: string): Promise<Map<number, { num: number; status: string }>> {
  const map = new Map<number, { num: number; status: string }>();
  try {
    const [resolver, tp] = await Promise.all([upstream('path-resolver.mjs'), upstream('tracker-parse.mjs')]);
    const abs = path.resolve(resolver.resolveTrackerPath(root));
    if (!isFile(abs)) return map;
    const lines = readText(abs).split(/\r?\n/);
    const colmap = tp.resolveColumns(lines);
    for (const line of lines) {
      const row = tp.parseTrackerRow(line, colmap);
      if (!row) continue;
      const m = /reports\/0*(\d+)-/.exec(String(row.report ?? ''));
      const num = Number(row.num);
      if (m && Number.isInteger(num)) map.set(Number(m[1]), { num, status: String(row.status ?? '') });
    }
  } catch {
    // The links to Applications are a convenience; the listing works without them.
  }
  return map;
}

async function listReports(root: string): Promise<ReportRef[]> {
  const dir = path.join(root, 'reports');
  if (!isDir(dir)) return [];
  const tracker = await trackerByReport(root);
  const out: ReportRef[] = [];
  for (const name of readdirSync(dir)) {
    const m = REPORT_FILE_RE.exec(name);
    if (!m) continue;
    const abs = path.join(dir, name);
    if (!isFile(abs)) continue;
    const head = readHead(abs, 4096);
    const heading = /^#\s+(.+?)\s*$/m.exec(head)?.[1] ?? '';
    // "# Evaluation: Company — Role" (the label before the colon is translated in other markets).
    const body = heading.replace(/^[^:：]{1,40}[:：]\s*/, '');
    const split = /^(.+?)\s+(?:—|–|--|-)\s+(.+)$/.exec(body);
    const score = /^\*\*Score:\*\*\s*([0-9.]+)/m.exec(head)?.[1] ?? null;
    const row = tracker.get(Number(m[1]));
    out.push({
      num: m[1],
      company: (split ? split[1] : body).trim() || prettySlug(m[2]),
      role: split ? split[2].trim() : '',
      date: m[3],
      score,
      path: `reports/${name}`,
      slug: m[2].toLowerCase(),
      trackerNum: row?.num ?? null,
      status: row?.status ?? null,
    });
  }
  return out.sort((a, b) => Number(b.num) - Number(a.num));
}

// ---- generated documents -----------------------------------------------------

type IndexRow = { report: string | null; kind: 'cv' | 'cover' | null; html: string | null };

/** data/pdf-index.tsv: report \t pdf \t html \t format \t date \t kind (written by generate-pdf.mjs). */
function readPdfIndex(root: string): { byPdf: Map<string, IndexRow>; byHtml: Map<string, IndexRow> } {
  const byPdf = new Map<string, IndexRow>();
  const byHtml = new Map<string, IndexRow>();
  const abs = path.join(root, 'data', 'pdf-index.tsv');
  if (!isFile(abs)) return { byPdf, byHtml };
  for (const line of readText(abs).split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const f = line.split('\t');
    const pdf = (f[1] ?? '').trim().replace(/\\/g, '/');
    if (!pdf) continue;
    const html = (f[2] ?? '').trim().replace(/\\/g, '/') || null;
    const kindCell = (f[5] ?? '').trim();
    // A row with no kind column predates it and is a CV.
    const row: IndexRow = { report: /^\d+$/.test((f[0] ?? '').trim()) ? pad(f[0].trim()) : null, kind: kindCell === 'cover' ? 'cover' : 'cv', html };
    byPdf.set(pdf.toLowerCase(), row);
    if (html) byHtml.set(html.toLowerCase(), row);
  }
  return { byPdf, byHtml };
}

function kindFromName(stem: string): 'cv' | 'cover' | null {
  // The same two conventions generate-pdf.mjs reads: a cv- prefix, and
  // "cover" as the first or last token.
  if (stem.startsWith('cv-')) return 'cv';
  if (/^cover([-_]|$)/.test(stem) || /[-_]cover$/.test(stem)) return 'cover';
  return null;
}

const NO_REPORT_TITLES: Record<string, string> = {
  '': 'Other documents',
  diagnostics: 'Reports from tools',
  upload: 'Copies named for uploading',
};

async function listOutput(root: string): Promise<OutputListing> {
  const reports = await listReports(root);
  const abs = path.join(root, 'output');
  if (!isDir(abs)) return { exists: false, total: 0, truncated: false, groups: [], reports };
  const names = await upstreamOrNull('lib/output-names.mjs');
  const index = readPdfIndex(root);
  const byNum = new Map(reports.map((r) => [r.num, r] as const));
  const bySlugLength = [...reports].sort((a, b) => b.slug.length - a.slug.length);
  const { files: walked, truncated } = walk('output', abs, 3, 3000);
  const existing = new Set(walked.map((w) => w.rel.toLowerCase()));

  const groups = new Map<string, OutputGroup>();
  const groupFor = (report: ReportRef | null, folder: string): OutputGroup => {
    const top = folder.split('/')[0];
    const key = report ? `report:${report.num}` : `folder:${top}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, report, title: report ? `${report.company}${report.role ? ` — ${report.role}` : ''}` : NO_REPORT_TITLES[top] ?? `Folder: ${top}`, files: [] };
      groups.set(key, group);
    }
    return group;
  };

  for (const w of walked) {
    const ext = path.extname(w.name).slice(1).toLowerCase();
    const stem = w.name.slice(0, w.name.length - (ext ? ext.length + 1 : 0)).toLowerCase();
    const indexed = index.byPdf.get(w.rel.toLowerCase()) ?? index.byHtml.get(w.rel.toLowerCase()) ?? null;
    // An upload copy lives in output/upload/<name of the PDF it copies>/, so that folder names its application.
    const uploadStem = /^upload\/([^/]+)$/.exec(w.folder)?.[1] ?? null;
    const nameForParsing = uploadStem ? `${uploadStem}.pdf` : w.name;
    const leadingNum = /^(\d{3,})-/.exec(nameForParsing)?.[1] ?? null;
    const knownCompany = leadingNum ? byNum.get(pad(leadingNum))?.slug : undefined;
    let parsed: any = null;
    try {
      parsed = names?.parseOutputName(nameForParsing, knownCompany ? { company: knownCompany } : {}) ?? names?.parseOutputName(nameForParsing) ?? null;
    } catch {
      parsed = null;
    }

    let reportNum: string | null = indexed?.report ?? (parsed ? pad(parsed.report) : null);
    if (!reportNum && leadingNum && byNum.has(pad(leadingNum))) reportNum = pad(leadingNum);
    const nameDate = parsed?.date ?? /(\d{4}-\d{2}-\d{2})/.exec(stem)?.[1] ?? null;
    if (!reportNum) {
      // Older names carry the company but no report number: cv-jane-doe-acme-2026-10-29.pdf.
      const lower = nameForParsing.toLowerCase();
      const hit = bySlugLength.find((r) => new RegExp(`(^|-)${r.slug.replace(/[^a-z0-9-]/g, '')}(-|\\.|$)`).test(lower));
      if (hit) {
        const sameCompany = reports.filter((r) => r.slug === hit.slug);
        const exact = sameCompany.length === 1 ? sameCompany[0] : sameCompany.find((r) => r.date === nameDate);
        // Two applications at one company and no date to tell them apart: leave it ungrouped rather than guess.
        if (exact) reportNum = exact.num;
      }
    }
    const report = reportNum ? byNum.get(reportNum) ?? null : null;
    const variant = parsed?.variant ?? (/-ats$/.test(stem) ? 'ats' : /-canva$/.test(stem) ? 'canva' : null);
    const sourceHtml = ext === 'pdf' && indexed?.html && existing.has(indexed.html.toLowerCase()) ? indexed.html : null;
    const file: OutputFile = {
      path: w.rel,
      name: w.name,
      folder: w.folder,
      ext,
      size: w.size,
      mtime: w.mtime,
      kind: (parsed?.kind as 'cv' | 'cover' | undefined) ?? (indexed && index.byPdf.has(w.rel.toLowerCase()) ? indexed.kind : null) ?? kindFromName(uploadStem ? uploadStem.toLowerCase() : stem),
      variant,
      standardName: Boolean(parsed) && !uploadStem,
      nameDate,
      indexed: index.byPdf.has(w.rel.toLowerCase()),
      sourceHtml,
    };
    groupFor(report, report ? '' : w.folder).files.push(file);
  }

  const list = [...groups.values()];
  for (const g of list) g.files.sort((a, b) => b.mtime.localeCompare(a.mtime));
  list.sort((a, b) => {
    if (a.report && b.report) return Number(b.report.num) - Number(a.report.num);
    if (a.report) return -1;
    if (b.report) return 1;
    return a.title.localeCompare(b.title);
  });
  return { exists: true, total: walked.length, truncated, groups: list, reports };
}

// ---- what career-ops reads in cv.md ------------------------------------------

async function cvStructure(root: string): Promise<CvStructure> {
  const md = await upstream('lib/cv-markdown.mjs');
  const accepted: string[] = (md.EXPERIENCE_HEADING_NAMES ?? []).slice(0, 5);
  const abs = path.join(root, 'cv.md');
  const empty: CvStructure = { exists: false, experienceHeadings: [], jobs: [], unreadEntries: [], skillsHeading: null, sections: [], withheld: [], acceptedHeadings: accepted, words: 0 };
  if (!isFile(abs)) return empty;
  const text = readText(abs);
  const lines: string[] = text.replace(/\r\n/g, '\n').split('\n').map((l) => md.normalizePandocLine(l));

  const sections: string[] = [];
  const experienceHeadings: string[] = [];
  let skillsHeading: string | null = null;
  for (const line of lines) {
    const h2 = md.headingTextWithoutLinks(line, 2);
    if (h2 === null) continue;
    sections.push(h2);
    if (md.isExperienceHeading(h2)) experienceHeadings.push(h2);
    if (!skillsHeading && /skills|competenc/i.test(h2)) skillsHeading = h2;
  }

  const jobs: CvJob[] = [];
  const unreadEntries: string[] = [];
  for (const section of md.findExperienceSections(text) as string[][]) {
    for (let i = 0; i < section.length; i++) {
      const h3 = md.headingText(section[i], 3);
      if (h3 === null) continue;
      const head = md.parseCompanyHeading(section[i]);
      if (!head) {
        unreadEntries.push(h3);
        continue;
      }
      // The lines that belong to this entry, up to the next heading, without blanks or comments.
      const body: string[] = [];
      for (let j = i + 1; j < section.length && md.headingText(section[j], 3) === null && md.headingText(section[j], 4) === null; j++) {
        const l = section[j].trim();
        if (l && !/^<!--.*-->$/.test(l)) body.push(l);
        if (body.length >= 3) break;
      }
      const title: string | null = body.length ? md.boldLineText(body[0]) : null;
      const next = title ? body[1] : body[0];
      const dates = next && !/^[-*+]\s/.test(next) && /\d{4}|present|current|now/i.test(next) ? md.toPlainText(next) : null;
      const problems: string[] = [];
      if (!title) problems.push('No job title found. Put the title alone on the line under the heading, in bold: **Senior Engineer**');
      if (!dates) problems.push('No dates found. Put them on their own line under the title: 2020-2024');
      jobs.push({ company: head.company, location: head.location, title, dates, problems });
    }
  }

  let withheld: CvStructure['withheld'] = [];
  const facts = await importCode('verify-cv-facts.mjs');
  if (typeof facts?.withheldEntries === 'function') {
    try {
      withheld = facts.withheldEntries(text).map((e: any) => ({ id: String(e.id), title: String(e.title), visibility: e.visibility === 'ask' ? 'ask' : 'hidden', employment: Boolean(e.employment) }));
    } catch {
      withheld = [];
    }
  }
  return {
    exists: true, experienceHeadings, jobs, unreadEntries, skillsHeading, sections, withheld, acceptedHeadings: accepted,
    words: (text.match(/[\p{L}\p{N}]+/gu) ?? []).length,
  };
}

// ---- checks before sending ---------------------------------------------------

const CHECKABLE_EXT = new Set(['.html', '.htm', '.md', '.tex']);

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

/**
 * The job headers of a CV built by build-cv-html.mjs: its templates mark each
 * job's company, title and dates with the classes job-company, job-role and
 * job-period. The title and structure checks take those three fields as a
 * small JSON payload, which is all this builds; the comparing is theirs.
 */
function experienceFromHtml(html: string): Array<{ company: string; role: string; dates: string }> {
  const out: Array<{ company: string; role: string; dates: string }> = [];
  const re = /<([a-z0-9]+)\b[^>]*\bclass="[^"]*\bjob-(company|role|period)\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/gi;
  let current: { company: string; role: string; dates: string } | null = null;
  for (const m of html.replace(/<style[\s\S]*?<\/style>/gi, '').matchAll(re)) {
    const value = decodeEntities(m[3].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const field = m[2].toLowerCase();
    if (field === 'company') {
      current = { company: value, role: '', dates: '' };
      out.push(current);
    } else if (current) {
      if (field === 'role' && !current.role) current.role = value;
      if (field === 'period' && !current.dates) current.dates = value;
    }
  }
  return out.filter((e) => e.company && e.role && e.dates);
}

function archivedJd(reportText: string): string | null {
  const m = /^##\s+Job Description\b.*$/im.exec(reportText);
  if (!m) return null;
  const rest = reportText.slice(m.index + m[0].length);
  const next = /^##\s+\S/m.exec(rest);
  const body = (next ? rest.slice(0, next.index) : rest).trim();
  return body.length >= 80 ? body : null;
}

async function runChecks(root: string, rel: string, abs: string, report: ReportRef | null): Promise<ChecksResult> {
  const ext = path.extname(abs).toLowerCase();
  const isHtml = ext === '.html' || ext === '.htm';
  const isBaseCv = rel.toLowerCase() === 'cv.md';
  const temps: string[] = [];
  const skipped = (id: CheckRun['id'], tool: string, reason: string, toolPreset: Record<string, string> = {}): CheckRun => ({ id, ran: false, reason, exitCode: null, stdout: '', stderr: '', tool, toolPreset });
  const run = async (id: CheckRun['id'], tool: string, script: string, args: string[], toolPreset: Record<string, string>, json: boolean): Promise<CheckRun> => {
    try {
      const res = await runScript(script, args, { timeoutMs: 90_000 });
      return {
        id, ran: true, exitCode: res.code, stdout: res.stdout.slice(0, 20_000), stderr: res.stderr.slice(0, 8_000), tool, toolPreset,
        json: json ? parseJsonOutput(res.stdout) : undefined,
        ...(res.timedOut ? { reason: 'The check ran past its time limit and was stopped.' } : {}),
      };
    } catch (err) {
      return { id, ran: false, reason: err instanceof Error ? err.message : String(err), exitCode: null, stdout: '', stderr: '', tool, toolPreset };
    }
  };

  try {
    const jobs: Array<Promise<CheckRun>> = [];

    jobs.push(isBaseCv
      ? Promise.resolve(skipped('facts', 'verify-cv-facts', 'This is your own CV: it is the source the other documents are checked against.'))
      : run('facts', 'verify-cv-facts', 'verify-cv-facts.mjs', [abs, '--json'], { target: abs }, true));

    jobs.push(isHtml
      ? run('ats', 'verify-ats', 'verify-ats.mjs', [abs, '--json'], { target: abs }, true)
      : Promise.resolve(skipped('ats', 'verify-ats', 'The ATS check reads the HTML version of a CV. Pick the .html file of the same CV.')));

    const experience = isHtml ? experienceFromHtml(readText(abs)) : [];
    if (experience.length) {
      const payload = JSON.stringify({ experience }, null, 2);
      const file = tmpFile('.json');
      writeFileSync(file, payload, 'utf8');
      temps.push(file);
      jobs.push(run('titles', 'cv-title-check', 'cv-title-check.mjs', [file], { payload }, true));
      jobs.push(run('structure', 'verify-cv-structure', 'verify-cv-structure.mjs', [file], { payload }, false));
    } else {
      const why = isHtml
        ? 'No job headers were found in this file. These two checks read the company, title and dates the CV builder marks in its HTML.'
        : 'These two checks read the job headers of an HTML CV. Pick the .html file of the same CV.';
      jobs.push(Promise.resolve(skipped('titles', 'cv-title-check', why)));
      jobs.push(Promise.resolve(skipped('structure', 'verify-cv-structure', why)));
    }

    let jdSource: string | null = null;
    if (!report) {
      const why = 'Choose the application this document is for, so it can be compared with that job.';
      jobs.push(Promise.resolve(skipped('keywords', 'keyword-match', why)));
      jobs.push(Promise.resolve(skipped('skills', 'jd-skill-gap', why)));
    } else {
      const reportAbs = path.join(root, report.path);
      jobs.push(run('keywords', 'keyword-match', 'keyword-match.mjs', [reportAbs, '--cv', abs, '--json'], { report: report.path, cv: rel }, true));
      let jd = archivedJd(readText(reportAbs));
      if (jd) jdSource = `the job description saved in report ${report.num}`;
      if (!jd) {
        const capture = (await upstreamOrNull('jd-capture.mjs'))?.findCaptureForReport(path.join(root, 'jds'), report.num, { companySlug: report.slug });
        if (capture && /\.(md|txt)$/i.test(capture.filename)) {
          jd = readText(capture.path);
          jdSource = `jds/${capture.filename}`;
        }
      }
      if (jd) {
        const file = tmpFile('.md');
        writeFileSync(file, jd, 'utf8');
        temps.push(file);
        jobs.push(run('skills', 'jd-skill-gap', 'jd-skill-gap.mjs', [file], { jd }, true));
      } else {
        jobs.push(Promise.resolve(skipped('skills', 'jd-skill-gap', `Report ${report.num} has no saved job description to compare with.`)));
      }
    }

    const checks = await Promise.all(jobs);
    return { path: rel, report, checks, jdSource, factRulesExist: isFile(path.join(root, 'config', 'cv-facts.json')) };
  } finally {
    for (const file of temps) rmSync(file, { force: true });
  }
}

// ---- templates ---------------------------------------------------------------

const TEMPLATE_KINDS = {
  cv: { prefix: 'cv-template', required: ['NAME', 'EXPERIENCE', 'EDUCATION'], profileKey: ['cv', 'template'] },
  cover: { prefix: 'cover-letter-template', required: ['NAME', 'ROLE_TITLE', 'OPENING'], profileKey: ['cover_letter', 'template'] },
} as const;
type TemplateKind = keyof typeof TEMPLATE_KINDS;
const TEMPLATE_FILE_RE = /^(?:([A-Za-z0-9._-]+)\/)?(cv-template|cover-letter-template)(?:\.([a-z0-9-]+))?\.(html|tex)$/;
const TEMPLATE_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function kebab(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Flat template files plus one level of pack folders: the discovery rule of cv-templates.mjs. */
function scanTemplates(dirAbs: string, pathPrefix: string, layer: 'system' | 'user', required: Record<TemplateKind, readonly string[]>): TemplateInfo[] {
  const out: TemplateInfo[] = [];
  if (!isDir(dirAbs)) return out;
  const consider = (file: string, abs: string, pack: string | null): void => {
    const m = TEMPLATE_FILE_RE.exec(file);
    if (!m || !isFile(abs)) return;
    const kind: TemplateKind = m[2] === 'cv-template' ? 'cv' : 'cover';
    const name = m[3] ?? 'standard';
    const format = m[4] as 'html' | 'tex';
    const st = statSync(abs);
    const text = st.size < 2_000_000 ? readText(abs) : '';
    const manifest = /<!--\s*career-ops-template\s*([\s\S]*?)-->/.exec(text)?.[1] ?? '';
    const declared = /^\s*name\s*:\s*(.+?)\s*$/im.exec(manifest)?.[1];
    out.push({
      kind, name, format, layer, file, pack,
      displayName: declared || (name === 'standard' ? 'Standard' : prettySlug(name)),
      path: `${pathPrefix}/${file}`,
      size: st.size,
      mtime: st.mtime.toISOString(),
      missing: format === 'html' ? required[kind].filter((ph) => !text.includes(`{{${ph}}}`)) : [],
      active: false,
      overridden: false,
    });
  };
  for (const entry of readdirSync(dirAbs).sort()) {
    const abs = path.join(dirAbs, entry);
    if (isDir(abs)) {
      for (const inner of readdirSync(abs).sort()) consider(`${entry}/${inner}`, path.join(abs, inner), entry);
    } else {
      consider(entry, abs, null);
    }
  }
  return out;
}

async function listTemplates(root: string): Promise<TemplateListing> {
  const mod = await importCode('cv-templates.mjs');
  const required: Record<TemplateKind, readonly string[]> = {
    cv: mod?.KINDS?.cv?.required ?? TEMPLATE_KINDS.cv.required,
    cover: mod?.KINDS?.cover?.required ?? TEMPLATE_KINDS.cover.required,
  };
  const system = scanTemplates(path.join(codeRoot(), 'templates'), 'templates', 'system', required);
  const user = scanTemplates(path.join(root, 'data', 'templates'), 'data/templates', 'user', required);
  const problems: string[] = [];

  const selected: TemplateListing['selected'] = { cv: null, cover: null };
  const profileAbs = path.join(root, 'config', 'profile.yml');
  const profileExists = isFile(profileAbs);
  if (profileExists) {
    try {
      const doc = (parseYaml(readText(profileAbs)) ?? {}) as any;
      for (const kind of ['cv', 'cover'] as const) {
        const [a, b] = TEMPLATE_KINDS[kind].profileKey;
        const value = doc?.[a]?.[b];
        if (typeof value === 'string' && value.trim()) selected[kind] = kebab(value);
      }
    } catch {
      problems.push('Your profile file could not be read, so the selected template is unknown. Open Settings → Profile to fix it.');
    }
  }

  // One name must mean one file inside a layer; career-ops refuses to pick between two.
  for (const [label, list] of [['shipped', system], ['your own', user]] as const) {
    const seen = new Map<string, string>();
    for (const t of list) {
      const key = `${t.kind}:${t.format}:${t.name}`;
      const prior = seen.get(key);
      if (prior) problems.push(`The template name "${t.name}" is used by two of ${label} files: ${prior} and ${t.file}. career-ops will not choose between them. Rename or delete one.`);
      else seen.set(key, t.file);
    }
  }

  const userKeys = new Set(user.map((t) => `${t.kind}:${t.format}:${t.name}`));
  for (const t of system) t.overridden = userKeys.has(`${t.kind}:${t.format}:${t.name}`);
  const all = [...user, ...system];
  for (const kind of ['cv', 'cover'] as const) {
    const want = selected[kind] ?? 'standard';
    const candidates = all.filter((t) => t.kind === kind && t.format === 'html' && !t.overridden);
    const hit = candidates.find((t) => t.name === want);
    if (hit) hit.active = true;
    else if (selected[kind]) problems.push(`Your profile selects the ${kind === 'cv' ? 'CV' : 'cover letter'} template "${selected[kind]}", but no template has that name.`);
  }
  return { selected, profileExists, templates: all, problems };
}

/** Sample content for previewing a CV template. Fictional on purpose: a preview must never look like the person's real CV. */
const SAMPLE_PAYLOAD = {
  lang: 'en',
  page_format: 'letter',
  candidate: {
    name: 'Sample Candidate',
    title: 'Senior Product Engineer',
    phone: '+1 555 010 0199',
    email: 'sample.candidate@example.com',
    linkedin: { url: 'https://linkedin.com/in/sample-candidate', display: 'linkedin.com/in/sample-candidate' },
    github: { url: 'https://github.com/sample-candidate', display: 'github.com/sample-candidate' },
    portfolio: { url: 'https://sample-candidate.example.com', display: 'sample-candidate.example.com' },
    location: 'Sample City',
  },
  summary: 'This is sample text so you can judge the layout. Your own summary goes here: two or three sentences on what you do, the scale you have worked at, and the result you are best known for.',
  competencies: ['Sample competency', 'Product strategy', 'API design', 'Team leadership', 'Data analysis', 'Stakeholder management'],
  experience: [
    {
      company: 'Example Company', role: 'Senior Product Engineer', location: 'Sample City', dates: '2021 - Present',
      bullets: [
        'Sample bullet: led a team of four to rebuild the checkout flow, cutting drop-off by a third',
        'Sample bullet: introduced weekly releases, replacing a quarterly schedule',
        'Sample bullet: mentored two engineers who were promoted within the year',
      ],
    },
    {
      company: 'Another Example Ltd', role: 'Product Engineer', location: 'Remote', dates: '2018 - 2021',
      bullets: ['Sample bullet: built the reporting service used by every account manager', 'Sample bullet: reduced page load time from four seconds to one'],
    },
  ],
  projects: [{ name: 'Sample Project', badge: 'Open Source', tech: 'TypeScript, PostgreSQL', description: 'Sample description of a project, with one concrete result.' }],
  education: [{ title: 'BSc Computer Science', org: 'Example University', location: 'Sample City', year: '2018' }],
  certifications: [{ title: 'Sample Certification', org: 'Example Institute', year: '2022' }],
  awards: [{ title: 'Sample Award', org: 'Example Society', year: '2023' }],
  skills: [
    { category: 'Languages', items: 'TypeScript, Python, SQL' },
    { category: 'Tools', items: 'PostgreSQL, Docker, Figma' },
  ],
  interests: ['Sample interest', 'Cycling'],
};

function resolveTemplateFile(layer: unknown, file: unknown): { abs: string; kind: TemplateKind; name: string; format: 'html' | 'tex'; pack: string | null } {
  const rel = typeof file === 'string' ? file.replace(/\\/g, '/') : '';
  const m = TEMPLATE_FILE_RE.exec(rel);
  if (!m) throw new HttpError(400, 'bad_template', 'That is not a template file.');
  return {
    abs: layer === 'user' ? '' : resolveCodeFile(`templates/${rel}`).abs,
    kind: m[2] === 'cv-template' ? 'cv' : 'cover',
    name: m[3] ?? 'standard',
    format: m[4] as 'html' | 'tex',
    pack: m[1] ?? null,
  };
}

// ---- routes ------------------------------------------------------------------

export default async function documentsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/documents/reports', async (): Promise<ReportRef[]> => listReports(await dataRoot()));

  app.get('/documents/output', async (): Promise<OutputListing> => listOutput(await dataRoot()));

  app.get('/documents/cv/structure', async (): Promise<CvStructure> => cvStructure(await dataRoot()));

  // Source documents the person dropped in documents/ (README.md there is a career-ops file).
  app.get('/documents/sources', async (): Promise<SourceDoc[]> => {
    const root = await dataRoot();
    return walk('documents', path.join(root, 'documents'), 3, 500).files
      .filter((f) => f.name.toLowerCase() !== 'readme.md')
      .map((f) => ({ path: f.rel, name: f.name, folder: f.folder, size: f.size, mtime: f.mtime }));
  });

  // Run every pre-send check on one document. Read-only: each script only reads.
  app.get('/documents/checks', async (req): Promise<ChecksResult> => {
    const q = (req.query ?? {}) as any;
    const { rel, abs } = await resolveUserFile(q.path);
    const l = rel.toLowerCase();
    if (l !== 'cv.md' && !l.startsWith('output/')) throw new HttpError(400, 'bad_target', 'Choose your CV or a document from the generated documents.');
    if (!CHECKABLE_EXT.has(path.extname(l))) throw new HttpError(400, 'bad_target', 'The checks read text: choose the HTML, Markdown or LaTeX version of the document, not the PDF.');
    if (!isFile(abs)) throw new HttpError(404, 'not_found', `${rel} no longer exists.`);
    const root = await dataRoot();
    let report: ReportRef | null = null;
    const wanted = String(q.report ?? '').trim();
    if (wanted) {
      if (!/^\d{1,6}$/.test(wanted)) throw new HttpError(400, 'bad_report', 'The report number must be a number.');
      report = (await listReports(root)).find((r) => Number(r.num) === Number(wanted)) ?? null;
      if (!report) throw new HttpError(404, 'no_report', `There is no report number ${wanted}.`);
    }
    return runChecks(root, rel, abs, report);
  });

  app.get('/documents/templates', async (): Promise<TemplateListing> => listTemplates(await dataRoot()));

  // A template shown in a sandboxed frame: no scripts, no access to this app.
  app.get('/documents/templates/preview', async (req, reply) => {
    const q = (req.query ?? {}) as any;
    const layer = q.layer === 'user' ? 'user' : 'system';
    const info = resolveTemplateFile(layer, q.file);
    const abs = layer === 'user' ? (await resolveUserFile(`data/templates/${String(q.file).replace(/\\/g, '/')}`)).abs : info.abs;
    if (!isFile(abs)) throw new HttpError(404, 'not_found', 'That template no longer exists.');
    let body = readText(abs);
    let filled = false;
    if (info.format === 'html' && info.kind === 'cv' && q.sample === '1') {
      // Fill the placeholders with career-ops' own builder, writing only into this app's temp folder.
      const payload = tmpFile('.json');
      const out = tmpFile('.html');
      try {
        writeFileSync(payload, JSON.stringify(SAMPLE_PAYLOAD), 'utf8');
        const res = await runScript('build-cv-html.mjs', [payload, out, abs], { timeoutMs: 30_000 });
        if (res.code === 0 && isFile(out)) {
          body = readText(out);
          filled = true;
        }
      } catch {
        filled = false;
      } finally {
        rmSync(payload, { force: true });
        rmSync(out, { force: true });
      }
    }
    reply.header('Content-Type', info.format === 'html' ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8');
    reply.header('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:");
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Template-Filled', filled ? '1' : '0');
    return reply.send(body);
  });

  // "Make my own copy": a shipped template copied into data/templates/ under a new name.
  app.post('/documents/templates/copy', async (req) => {
    const body = (req.body ?? {}) as any;
    const source = resolveTemplateFile('system', body.file);
    if (!isFile(source.abs)) throw new HttpError(404, 'not_found', 'That template is not in this career-ops checkout.');
    const name = String(body.name ?? '').trim();
    if (!TEMPLATE_NAME_RE.test(name) || name.length > 40) {
      throw new HttpError(400, 'bad_name', 'Use lowercase letters, numbers and single dashes for the name, for example "my-modern".');
    }
    if (name === 'standard') throw new HttpError(400, 'bad_name', '"standard" is the name of the built-in template. Choose another name.');
    const root = await dataRoot();
    const existing = (await listTemplates(root)).templates.find((t) => t.layer === 'user' && t.kind === source.kind && t.format === source.format && t.name === name);
    if (existing) throw new HttpError(409, 'exists', `You already have a template called "${name}" (${existing.path}). Choose another name, or delete that one first.`);

    const prefix = TEMPLATE_KINDS[source.kind].prefix;
    const fileName = `${prefix}.${name}.${source.format}`;
    // A pack keeps its section files beside the template, so the copy gets its own folder.
    const targetRel = source.pack ? `data/templates/${name}/${fileName}` : `data/templates/${fileName}`;
    const target = await resolveUserFile(targetRel);
    if (isFile(target.abs)) throw new HttpError(409, 'exists', `${target.rel} already exists.`);
    const written: string[] = [];
    const first = writeTextFile(target.rel, target.abs, readText(source.abs), '');
    written.push(target.rel);
    if (source.pack) {
      const sectionsDir = path.join(path.dirname(source.abs), 'sections');
      if (isDir(sectionsDir)) {
        for (const section of readdirSync(sectionsDir).sort()) {
          if (!/^[a-z0-9-]+\.html$/i.test(section)) continue;
          const dest = await resolveUserFile(`data/templates/${name}/sections/${section}`);
          if (isFile(dest.abs)) continue;
          writeTextFile(dest.rel, dest.abs, readText(path.join(sectionsDir, section)), '');
          written.push(dest.rel);
        }
      }
    }
    return { path: target.rel, name, kind: source.kind, format: source.format, written, hash: first.hash };
  });

  // Writing samples and the numbers measured from them.
  app.get('/documents/voice', async (): Promise<VoiceListing> => {
    const root = await dataRoot();
    const samples: VoiceSample[] = walk('writing-samples', path.join(root, 'writing-samples'), 3, 500).files
      .filter((f) => f.name.toLowerCase() !== 'readme.md')
      .map((f) => ({ path: f.rel, name: f.folder ? `${f.folder}/${f.name}` : f.name, size: f.size, mtime: f.mtime, measured: /\.(txt|md)$/i.test(f.name) }));
    const profileAbs = path.join(root, 'data', 'writing-profile.json');
    let profile: WritingProfile | null = null;
    let profileMtime: string | null = null;
    if (isFile(profileAbs)) {
      try {
        profile = JSON.parse(readText(profileAbs)) as WritingProfile;
        profileMtime = statSync(profileAbs).mtime.toISOString();
      } catch {
        profile = null;
      }
    }
    const measured = samples.filter((s) => s.measured);
    const inProfile = new Set((profile?.files ?? []).map((f) => f.file));
    const stale = Boolean(profile) && (
      measured.length !== inProfile.size
      || measured.some((s) => !inProfile.has(s.name) || (profileMtime !== null && s.mtime > profileMtime))
    );
    return { samples, profile, profileMtime, stale };
  });
}
