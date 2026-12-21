#!/usr/bin/env node
// Build a throwaway data root from career-ops' own example files.
//
// Development and tests run against this folder (via CAREER_OPS_ROOT), so
// nothing done while building or testing the UI can touch a real CV, profile
// or tracker. The tracker is created by career-ops' own merge-tracker.mjs
// from tracker-addition files, the same path a real evaluation takes.
//
//   node scripts/make-sandbox.mjs              rebuild from scratch
//   node scripts/make-sandbox.mjs --if-missing keep an existing sandbox
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const UI_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE = path.resolve(process.env.CAREER_OPS_CODE_ROOT || path.join(UI_ROOT, '..', 'career-ops'));
// CAREER_OPS_UI_SANDBOX lets several sandboxes exist side by side (one per parallel task).
const SANDBOX = path.resolve(UI_ROOT, process.env.CAREER_OPS_UI_SANDBOX || '.sandbox');
const DATA = path.join(SANDBOX, 'data');

if (!existsSync(path.join(CODE, 'doctor.mjs'))) {
  console.error(`career-ops checkout not found at ${CODE}. Set CAREER_OPS_CODE_ROOT.`);
  process.exit(1);
}
if (process.argv.includes('--if-missing') && existsSync(path.join(DATA, 'cv.md'))) {
  console.log(`Sandbox already exists: ${DATA}`);
  process.exit(0);
}

rmSync(SANDBOX, { recursive: true, force: true });
for (const dir of ['config', 'modes', 'data', 'reports', 'output', 'jds', 'interview-prep/sessions', 'documents', 'writing-samples', 'batch/tracker-additions']) {
  mkdirSync(path.join(DATA, dir), { recursive: true });
}

function copy(from, to) {
  const src = path.join(CODE, from);
  if (!existsSync(src)) {
    console.warn(`  (skipped, not in this checkout: ${from})`);
    return;
  }
  cpSync(src, path.join(DATA, to));
}

copy('examples/cv-example.md', 'cv.md');
copy('examples/article-digest-example.md', 'article-digest.md');
copy('config/profile.example.yml', 'config/profile.yml');
copy('templates/portals.example.yml', 'portals.yml');
copy('modes/_profile.template.md', 'modes/_profile.md');
copy('modes/_brief.template.md', 'modes/_brief.md');
copy('templates/story-bank.template.md', 'interview-prep/story-bank.md');
copy('config/plugins.example.yml', 'config/plugins.yml');

// Sample evaluations: the shipped sample report, re-issued for several fictional companies.
const sample = existsSync(path.join(CODE, 'examples/sample-report.md'))
  ? readFileSync(path.join(CODE, 'examples/sample-report.md'), 'utf8')
  : '# Evaluation: Acme AI — Senior AI Platform Engineer\n\n**Date:** 2026-10-29\n**URL:** https://jobs.example.com/acme\n**Score:** 4.5/5\n**Legitimacy:** High Confidence\n';

const rows = [
  { num: 1, date: '2026-11-18', company: 'Acme AI', role: 'Senior AI Platform Engineer', status: 'Interview', score: '4.5', pdf: '✅', note: 'Technical round booked' },
  { num: 2, date: '2026-11-21', company: 'Northwind Labs', role: 'Staff ML Engineer', status: 'Applied', score: '4.2', pdf: '✅', note: 'Applied via careers page' },
  { num: 3, date: '2026-11-25', company: 'Globex Data', role: 'Data Platform Engineer', status: 'Evaluated', score: '3.9', pdf: '❌', note: 'closes 2026-12-24' },
  { num: 4, date: '2026-11-28', company: 'Initech', role: 'Senior Backend Engineer', status: 'Rejected', score: '3.6', pdf: '✅', note: 'Rejected after screen' },
  { num: 5, date: '2026-12-02', company: 'Umbrella Health', role: 'AI Solutions Architect', status: 'Responded', score: '4.4', pdf: '✅', note: 'Recruiter replied, scheduling' },
  { num: 6, date: '2026-12-05', company: 'Hooli', role: 'Machine Learning Engineer', status: 'SKIP', score: '2.8', pdf: '❌', note: 'On-site only' },
  { num: 7, date: '2026-12-09', company: 'Stark Robotics', role: 'Principal AI Engineer', status: 'Offer', score: '4.7', pdf: '✅', note: 'Offer received, reviewing' },
  { num: 8, date: '2026-12-12', company: 'Wayne Analytics', role: 'Analytics Engineer', status: 'Evaluated', score: '4.1', pdf: '❌', note: 'Strong match, decide this week' },
  { num: 9, date: '2026-12-15', company: 'Soylent Systems', role: 'LLMOps Engineer', status: 'Applied', score: '4.0', pdf: '✅', note: 'Applied, follow up due' },
];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pad = (n) => String(n).padStart(3, '0');

for (const r of rows) {
  const file = `${pad(r.num)}-${slug(r.company)}-${r.date}.md`;
  const url = `https://jobs.example.com/${slug(r.company)}/${slug(r.role)}`;
  const report = sample
    .replace(/^# Evaluation: .*$/m, `# Evaluation: ${r.company} — ${r.role}`)
    .replace(/^\*\*Date:\*\* .*$/m, `**Date:** ${r.date}`)
    .replace(/^\*\*URL:\*\* .*$/m, `**URL:** ${url}`)
    .replace(/^\*\*Score:\*\* .*$/m, `**Score:** ${r.score}/5`)
    .replace(/^company: .*$/m, `company: ${r.company}`)
    .replace(/^role: .*$/m, `role: ${r.role}`)
    .replace(/^score: .*$/m, `score: ${r.score}`);
  writeFileSync(path.join(DATA, 'reports', file), report, 'utf8');
  const tsv = [
    ['num', 'date', 'company', 'role', 'status', 'score', 'pdf', 'report', 'notes', 'url'].join('\t'),
    [r.num, r.date, r.company, r.role, r.status, `${r.score}/5`, r.pdf, `[${pad(r.num)}](reports/${file})`, r.note, url].join('\t'),
  ].join('\n') + '\n';
  writeFileSync(path.join(DATA, 'batch/tracker-additions', `${pad(r.num)}-${slug(r.company)}.tsv`), tsv, 'utf8');
}

writeFileSync(
  path.join(DATA, 'data/pipeline.md'),
  [
    '# Pipeline — Pending URLs',
    '',
    'Paste job URLs below as `- [ ] {url}` then run `/career-ops pipeline`.',
    '',
    '## Pending',
    '',
    '- [ ] https://jobs.example.com/tyrell/senior-data-engineer | Tyrell Corp | Senior Data Engineer | Remote · United States | 180000-220000 USD | posted: 2026-12-14',
    '- [ ] https://jobs.example.com/cyberdyne/ml-platform-engineer | Cyberdyne | ML Platform Engineer | Austin, TX | posted: 2026-12-16 | yrs: pref 5+',
    '- [ ] https://jobs.example.com/massive-dynamic/ai-engineer | Massive Dynamic | AI Engineer | New York, NY | posted: 2026-12-17',
    '- [ ] https://jobs.example.com/oscorp/staff-backend-engineer | Oscorp | Staff Backend Engineer | Remote | posted: 2026-12-18',
    '- [!] https://jobs.example.com/aperture/research-engineer — Error: page needs a login',
    '',
    '## Processed',
    '',
    '- [x] #001 | https://jobs.example.com/acme-ai/senior-ai-platform-engineer | Acme AI | Senior AI Platform Engineer | 4.5/5 | PDF ✅',
    '',
  ].join('\n'),
  'utf8',
);

// Build the tracker the way career-ops does.
const env = { ...process.env, CAREER_OPS_ROOT: DATA };
delete env.CAREER_OPS_DATA_DIR;
const merge = spawnSync(process.execPath, [path.join(CODE, 'merge-tracker.mjs')], { cwd: CODE, env, encoding: 'utf8', windowsHide: true });
if (merge.status !== 0) {
  console.error('merge-tracker.mjs failed while building the sandbox tracker:');
  console.error(merge.stdout, merge.stderr);
  process.exit(1);
}
console.log(`Sandbox ready: ${DATA}`);
console.log(`  ${rows.length} sample applications, 5 inbox items, example CV and profile.`);
