// Before you send: the checks career-ops runs on a generated document, shown
// as plain results. Every check only reads; none of them changes a file.
import { CheckCircle2, CircleAlert, CircleSlash, Play, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Callout, Card, cx, EmptyState, ErrorBlock, Field, LinkButton, Page, Select, Spinner, type Tone } from '../../components/ui.tsx';
import { api } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { DocHeader, fileKindLabel, ReportSelect, useOutputDocs } from './shared.tsx';
import type { CheckId, CheckRun, ChecksResult } from './types.ts';

type Status = 'pass' | 'warn' | 'fail' | 'skipped' | 'error';
type Item = { tone: 'ok' | 'warn' | 'danger' | 'muted'; text: ReactNode; detail?: ReactNode };
type View = { status: Status; summary: ReactNode; items: Item[]; extra?: ReactNode };

const TITLES: Record<CheckId, { title: string; what: string }> = {
  facts: { title: 'Fact check', what: 'Every number, employer, title and tool in the document must be found in your CV or proof points.' },
  ats: { title: 'ATS readability', what: 'Whether an applicant tracking system can read the file: layout, fonts, contact details, hidden text.' },
  titles: { title: 'Job titles', what: 'Each job title must match the title your CV gives for the same company and dates.' },
  structure: { title: 'Structure', what: 'Jobs in the same order as your CV, and no company description dropped.' },
  keywords: { title: 'Keyword coverage', what: 'How many of the job\'s keywords the document already contains.' },
  skills: { title: 'Skill gap', what: 'The skills the job asks for, sorted by whether your CV backs them.' },
};

const STATUS: Record<Status, { label: string; tone: Tone; icon: typeof CheckCircle2; color: string }> = {
  pass: { label: 'Passed', tone: 'ok', icon: CheckCircle2, color: 'text-ok' },
  warn: { label: 'Worth a look', tone: 'warn', icon: CircleAlert, color: 'text-warn' },
  fail: { label: 'Fix before sending', tone: 'danger', icon: XCircle, color: 'text-danger' },
  skipped: { label: 'Not run', tone: 'neutral', icon: CircleSlash, color: 'text-muted' },
  error: { label: 'Could not run', tone: 'danger', icon: XCircle, color: 'text-danger' },
};

function firstLines(text: string, n = 4): string {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, n).join(' ');
}

function Chips({ items, tone }: { items: string[]; tone: Tone }) {
  if (!items.length) return <span className="text-muted">none</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {items.map((k) => <Badge key={k} tone={tone}>{k}</Badge>)}
    </span>
  );
}

function ChipRow({ label, items, tone, hint }: { label: string; items: string[]; tone: Tone; hint?: string }) {
  return (
    <div className="grid gap-1 py-1.5 sm:grid-cols-[170px_1fr]">
      <div className="text-[13px] text-muted" title={hint}>{label} <span className="tabular">({items.length})</span></div>
      <div><Chips items={items} tone={tone} /></div>
    </div>
  );
}

/** Turn one script's answer into a status, a sentence and a list. */
function interpret(run: CheckRun, result: ChecksResult): View {
  if (!run.ran) return { status: 'skipped', summary: run.reason ?? 'This check does not apply to this file.', items: [] };
  const j = run.json;
  const failed = (): View => ({ status: 'error', summary: firstLines(run.stderr || run.stdout) || `The script stopped with code ${String(run.exitCode)}.`, items: [] });

  if (run.id === 'facts') {
    if (!j || typeof j.verdict !== 'string') return failed();
    const items: Item[] = [];
    for (const e of j.errors ?? []) items.push({ tone: 'danger', text: String(e) });
    for (const claim of j.invented ?? []) items.push({ tone: 'danger', text: <>Number not found in your CV or proof points: <strong>{String(claim)}</strong></> });
    for (const f of j.unsupportedFacts ?? []) {
      items.push({
        tone: 'danger',
        text: <>{String(f.kind)} not backed: <strong>{String(f.value)}</strong></>,
        detail: <>{f.line && f.line !== f.value && <div>In the document: {String(f.line)}</div>}{f.sourceLine && <div>Your CV says: {String(f.sourceLine)}</div>}</>,
      });
    }
    for (const phrase of j.forbidden ?? []) items.push({ tone: 'danger', text: <>Phrase you have forbidden: <strong>{String(phrase)}</strong></> });
    for (const phrase of j.warnings ?? []) items.push({ tone: 'warn', text: <>Phrase you asked to be warned about: <strong>{String(phrase)}</strong></> });
    for (const f of j.advisoryFacts ?? []) items.push({ tone: 'warn', text: <>{String(f.kind)} to double-check: <strong>{String(f.value)}</strong></>, detail: f.sourceLine ? <>Your CV says: {String(f.sourceLine)}</> : undefined });
    if (j.coverage?.message) items.push({ tone: 'warn', text: <>Not checked: {String(j.coverage.message)}</>, detail: (j.coverage.spans ?? []).slice(0, 6).join(' · ') || undefined });
    if (j.configMissing) items.push({ tone: 'muted', text: <>You have no fact rules yet, so the forbidden and advisory phrase lists did not run. <Link className="text-accent hover:underline" to="/settings/file/cv-facts">Set them up</Link>.</> });
    const checked = (j.evidence ?? []).length;
    const status: Status = j.verdict === 'block' ? 'fail' : j.verdict === 'warn' ? 'warn' : 'pass';
    const summary = status === 'fail'
      ? 'This document states things your CV does not back. Remove them, or add the evidence to your CV first.'
      : status === 'warn' ? 'Nothing is blocked, but a few items deserve a second look.'
        : `Every claim traces to your CV or proof points${checked ? ` (${plural(checked, 'claim')} checked)` : ''}.`;
    return { status, summary, items };
  }

  if (run.id === 'ats') {
    if (!j || typeof j.score !== 'number') return failed();
    const issues: Array<{ severity: string; message: string }> = j.issues ?? [];
    const items: Item[] = issues.map((i) => ({ tone: i.severity === 'critical' ? 'danger' : i.severity === 'warning' ? 'warn' : 'muted', text: i.message }));
    const status: Status = !j.pass ? 'fail' : issues.length ? 'warn' : 'pass';
    return {
      status,
      summary: j.pass
        ? `Readable by applicant tracking systems: ${j.score} out of 100 (grade ${j.grade}). The pass mark is ${j.minScore}.`
        : `Scored ${j.score} out of 100 (grade ${j.grade}); the pass mark is ${j.minScore}${issues.some((i) => i.severity === 'critical') ? ', and there is a critical problem' : ''}.`,
      items,
    };
  }

  if (run.id === 'titles') {
    if (!j || !Array.isArray(j.matched)) return failed();
    const items: Item[] = [];
    for (const m of j.mismatches ?? []) items.push({ tone: 'warn', text: <>{String(m.company)} ({String(m.dates)})</>, detail: <>Your CV says "{String(m.cvTitle)}". This document says "{String(m.tailoredTitle)}".</> });
    for (const a of j.ambiguous ?? []) items.push({ tone: 'warn', text: <>{String(a.company)} ({String(a.dates)}): more than one entry shares this company and dates, so the titles were not compared.</> });
    const loose = (j.unmatchedTailored ?? []).length;
    if (loose) items.push({ tone: 'muted', text: `${plural(loose, 'job')} in this document ${loose === 1 ? 'has' : 'have'} no entry with the same company and dates in your CV, so ${loose === 1 ? 'it was' : 'they were'} not compared.` });
    if (j.unverified?.message) return { status: 'warn', summary: String(j.unverified.message), items };
    const compared = j.matched.length + (j.mismatches ?? []).length;
    if ((j.mismatches ?? []).length || (j.ambiguous ?? []).length) return { status: 'warn', summary: 'A job title differs from your CV. That can be deliberate framing; make sure it is one you would confirm if asked.', items };
    return { status: 'pass', summary: `${compared === 1 ? 'The job title matches' : `All ${compared} job titles match`} your CV.`, items };
  }

  if (run.id === 'structure') {
    const text = `${run.stdout}\n${run.stderr}`;
    const bullets = text.split('\n').filter((l) => /^\s+-\s+/.test(l)).map((l) => l.replace(/^\s+-\s+/, ''));
    if (/check passed/i.test(text)) return { status: 'pass', summary: 'Jobs are in the same order as your CV and no company description was dropped.', items: [] };
    if (/UNVERIFIED/.test(text)) {
      return { status: 'warn', summary: /None of the tailored CV/.test(text) ? 'None of the jobs in this document matched a company in your CV, so nothing was compared.' : 'career-ops could not find "Company — Location" job headings in your CV, so nothing was compared.', items: [] };
    }
    if (/possible regressions/i.test(text)) return { status: 'warn', summary: 'Something your CV has may have been lost or reordered. Review it; this is a warning, not a block.', items: bullets.map((b) => ({ tone: 'warn', text: b })) };
    return failed();
  }

  if (run.id === 'keywords') {
    if (!j || typeof j.coveragePct !== 'number') return failed();
    const pct: number = j.coveragePct;
    return {
      status: pct >= 60 ? 'pass' : 'warn',
      summary: `${j.presentCount ?? (j.present ?? []).length} of ${j.total} keywords from the job appear in this document (${pct}%).`,
      items: [],
      extra: (
        <div>
          <div className="mb-2 h-2 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={`${pct}% covered`}>
            <div className={cx('h-full rounded-full', pct >= 60 ? 'bg-ok' : 'bg-warn')} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
          </div>
          <ChipRow label="Present" items={j.present ?? []} tone="ok" />
          {(j.thin ?? []).length > 0 && <ChipRow label="Thin" items={j.thin} tone="warn" hint="Mentioned only once or in passing" />}
          <ChipRow label="Missing" items={j.missing ?? []} tone="neutral" />
          <p className="mt-2 text-[12.5px] text-muted">
            Diagnostic only. Keywords are never added to a document for you. Add a missing one only where your experience really backs it, in your own wording.
            {j.keywordSource === 'archived-jd' && ' The report has no keyword list, so these were read from its saved job description.'}
          </p>
        </div>
      ),
    };
  }

  // skills
  if (!j || !Array.isArray(j.gap)) return failed();
  const items: Item[] = [];
  if (j.lowConfidence?.message) items.push({ tone: 'warn', text: <>Low confidence: {String(j.lowConfidence.message)}</> });
  if (j.partialCoverage?.message) items.push({ tone: 'warn', text: <>Not every requirement was read: {String(j.partialCoverage.message)}</>, detail: (j.partialCoverage.unreadLines ?? []).slice(0, 5).join(' · ') || undefined });
  const total = j.existing.length + j.supportedByResume.length + j.gap.length;
  return {
    status: j.gap.length || j.lowConfidence ? 'warn' : 'pass',
    summary: total === 0 ? 'No skills could be read from the job description.' : j.gap.length ? `${plural(j.gap.length, 'skill')} the job asks for ${j.gap.length === 1 ? 'is' : 'are'} not in your CV at all.` : `Your CV backs all ${total} skills read from the job description.`,
    items,
    extra: (
      <div>
        <ChipRow label="In your Skills section" items={j.existing} tone="ok" />
        <ChipRow label="Mentioned elsewhere" items={j.supportedByResume} tone="info" hint="In your CV's text, but not listed as a skill" />
        <ChipRow label="Not in your CV" items={j.gap} tone="warn" />
        <p className="mt-2 text-[12.5px] text-muted">
          Compared with your own CV (cv.md), not with this document{result.jdSource ? `, using ${result.jdSource}` : ''}. Nothing is ever added to your CV for you.
        </p>
      </div>
    ),
  };
}

function CheckCard({ run, result }: { run: CheckRun; result: ChecksResult }) {
  const view = interpret(run, result);
  const s = STATUS[view.status];
  const params = new URLSearchParams(run.toolPreset).toString();
  return (
    <Card>
      <div className="flex items-start gap-3">
        <s.icon className={cx('mt-0.5 size-5 shrink-0', s.color)} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold">{TITLES[run.id].title}</h2>
            <Badge tone={s.tone}>{s.label}</Badge>
            <Link to={`/tools/${run.tool}${params ? `?${params}` : ''}`} className="ml-auto text-[12.5px] font-medium text-accent hover:underline" title="The full form for this check, with every option">Open as a tool</Link>
          </div>
          <p className="mt-0.5 text-[12.5px] text-muted">{TITLES[run.id].what}</p>
          <p className="mt-2 text-[13.5px] text-ink-2">{view.summary}</p>
          {view.items.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {view.items.map((item, i) => (
                <li key={i} className="flex gap-2 text-[13.5px]">
                  <span className={cx('mt-[7px] size-1.5 shrink-0 rounded-full', item.tone === 'danger' ? 'bg-danger' : item.tone === 'warn' ? 'bg-warn' : item.tone === 'ok' ? 'bg-ok' : 'bg-line-strong')} />
                  <div className="min-w-0">
                    <div className={cx('break-words', item.tone === 'muted' && 'text-muted')}>{item.text}</div>
                    {item.detail && <div className="mt-0.5 break-words text-[12.5px] text-muted">{item.detail}</div>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {view.extra && <div className="mt-3">{view.extra}</div>}
        </div>
      </div>
    </Card>
  );
}

export function ChecksPage() {
  const docs = useOutputDocs();
  const [params, setParams] = useSearchParams();
  const [path, setPath] = useState(params.get('path') ?? '');
  const [report, setReport] = useState(params.get('report') ?? '');
  // What was last asked for; the checks run when this is set.
  const [asked, setAsked] = useState<{ path: string; report: string } | null>(params.get('path') ? { path: params.get('path')!, report: params.get('report') ?? '' } : null);

  const options = useMemo(() => {
    const groups: Array<{ label: string; report: string; files: Array<{ path: string; label: string }> }> = [];
    for (const g of docs.data?.groups ?? []) {
      const files = g.files
        .filter((f) => ['html', 'htm', 'md', 'tex'].includes(f.ext) && !f.folder.startsWith('diagnostics') && !f.folder.startsWith('upload'))
        .map((f) => ({ path: f.path, label: `${fileKindLabel(f).label} — ${f.name}` }));
      if (files.length) groups.push({ label: g.report ? `${g.report.num} · ${g.report.company}` : g.title, report: g.report?.num ?? '', files });
    }
    return groups;
  }, [docs.data]);

  const choose = (next: string) => {
    setPath(next);
    const owner = options.find((g) => g.files.some((f) => f.path === next));
    if (owner?.report) setReport(owner.report);
  };

  const checks = useQuery({
    queryKey: ['documents', 'checks', asked?.path ?? '', asked?.report ?? ''],
    queryFn: () => api.get<ChecksResult>('/documents/checks', { path: asked!.path, report: asked!.report }),
    enabled: Boolean(asked?.path),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    if (!asked) return;
    const next = new URLSearchParams({ path: asked.path });
    if (asked.report) next.set('report', asked.report);
    setParams(next, { replace: true });
  }, [asked, setParams]);

  const runNow = () => {
    if (!path) return;
    if (asked && asked.path === path && asked.report === report) void checks.refetch();
    else setAsked({ path, report });
  };

  const views = checks.data ? checks.data.checks.map((c) => interpret(c, checks.data!).status) : [];
  const count = (s: Status) => views.filter((v) => v === s).length;
  const reports = docs.data?.reports ?? [];

  return (
    <Page>
      <DocHeader
        title="Before you send"
        description="Run the same checks career-ops applies before it lets a CV out: facts, readability by applicant tracking systems, job titles, structure, and how well the document covers the job."
      />
      <Card className="mb-5">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <Field label="Document to check" help="The checks read text, so a PDF is checked through the HTML it was made from.">
            <Select value={path} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose a document…</option>
              <option value="cv.md">Your CV (cv.md)</option>
              {options.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.files.map((f) => <option key={f.path} value={f.path}>{f.label}</option>)}
                </optgroup>
              ))}
              {path && path !== 'cv.md' && !options.some((g) => g.files.some((f) => f.path === path)) && <option value={path}>{path}</option>}
            </Select>
          </Field>
          <Field label="Compare with the job in" help="Needed for keyword coverage and the skill gap.">
            <ReportSelect value={report} onChange={setReport} reports={reports} emptyLabel="No job (skip the two job checks)" />
          </Field>
          <Button variant="primary" icon={<Play className="size-4" />} disabled={!path} loading={checks.isFetching} onClick={runNow} className="md:mb-[22px]">
            {checks.data && asked?.path === path ? 'Run again' : 'Run the checks'}
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[12.5px] text-muted">
          <span>Nothing is changed by these checks, and nothing leaves your computer.</span>
          <Link className="font-medium text-accent hover:underline" to="/settings/file/cv-facts">Fact rules (forbidden and advisory phrases)</Link>
        </div>
      </Card>

      {docs.error && <ErrorBlock error={docs.error} onRetry={() => void docs.refetch()} />}
      {!asked && docs.data && options.length === 0 && (
        <EmptyState title="No generated document to check yet" action={<LinkButton to="/documents">Generated documents</LinkButton>}>
          Make a tailored CV first. You can still check your own CV against a job: choose "Your CV" above and the job to compare with.
        </EmptyState>
      )}
      {!asked && docs.data && options.length > 0 && (
        <EmptyState title="Choose a document, then run the checks">
          Six checks run together and take a few seconds. Each result says in plain words what was found and what to do about it.
        </EmptyState>
      )}
      {asked && checks.isFetching && !checks.data && <div className="flex justify-center py-16"><Spinner label="Running six checks…" /></div>}
      {asked && checks.error && <ErrorBlock error={checks.error} onRetry={() => void checks.refetch()} />}
      {checks.data && (
        <div className={cx(checks.isFetching && 'opacity-60')}>
          <Callout
            tone={count('fail') + count('error') ? 'danger' : count('warn') ? 'warn' : 'ok'}
            className="mb-4"
            title={count('fail') + count('error') ? 'Not ready to send yet' : count('warn') ? 'Nearly there: a few things to look at' : 'Ready to send'}
          >
            <span className="font-mono text-[12.5px]">{checks.data.path}</span>
            {checks.data.report && <> for {checks.data.report.company}{checks.data.report.role ? `, ${checks.data.report.role}` : ''}</>}
            : {count('pass')} passed, {count('warn')} worth a look, {count('fail') + count('error')} to fix, {count('skipped')} not run.
          </Callout>
          <div className="grid gap-3 lg:grid-cols-2">
            {checks.data.checks.map((run) => <CheckCard key={run.id} run={run} result={checks.data!} />)}
          </div>
        </div>
      )}
    </Page>
  );
}
