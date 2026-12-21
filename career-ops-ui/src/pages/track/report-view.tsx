// One evaluation report, shown the same way on the application page and on
// the report page: key facts, the Machine Summary as a readable panel, a
// section jump list, and the sections themselves.
//
// A report is Markdown written by a model that read a job posting, so every
// piece of it goes through the kit's Markdown component (no raw HTML).
import { AlertOctagon, ArrowUpRight, CheckCircle2, CircleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DataView } from '../../components/data-view.tsx';
import { FileViewer } from '../../components/file-viewer.tsx';
import { Markdown } from '../../components/markdown.tsx';
import { ScoreBadge } from '../../components/status.tsx';
import { Badge, Callout, Card, CardHeader, cx, EmptyState, ErrorBlock, ExternalLink, LoadingBlock, Table, Td, Th, type Tone } from '../../components/ui.tsx';
import { formatDate, safeHref } from '../../lib/format.ts';
import { useReport, type ReportDetail } from './api.ts';
import { DecisionBadge, LegitimacyBadge } from './widgets.tsx';

function str(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(str).filter((v): v is string => Boolean(v)) : [];
}

const pretty = (value: string) => value.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

const LEVEL_TONE: Record<string, Tone> = { low: 'ok', medium: 'warn', high: 'danger' };
const MATCH_TONE: Record<string, Tone> = { strong: 'ok', supported: 'ok', pass: 'ok', partial: 'warn', weak: 'danger', missing: 'danger', none: 'danger', gap: 'danger' };
const IMPORTANCE_TONE: Record<string, Tone> = { critical: 'danger', high: 'warn', meaningful: 'info' };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="mt-0.5 text-[13.5px] font-medium">{children}</div>
    </div>
  );
}

function BulletList({ title, items, icon, empty }: { title: string; items: string[]; icon: ReactNode; empty: string }) {
  return (
    <div className="min-w-0">
      <div className="mb-1.5 text-[13px] font-semibold">{title}</div>
      {items.length === 0 ? (
        <p className="text-[13px] text-muted">{empty}</p>
      ) : (
        <ul className="space-y-1.5">
          {items.map((item, i) => (
            <li key={i} className="flex gap-2 text-[13.5px] leading-snug">
              <span className="mt-0.5 shrink-0">{icon}</span>
              <span className="min-w-0 break-words">{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const SHOWN_KEYS = new Set([
  'company', 'role', 'score', 'legitimacy_tier', 'archetype', 'final_decision', 'hard_stops', 'soft_gaps', 'top_strengths', 'risk_level', 'confidence',
  'score_evidence', 'next_action', 'requirement_importance', 'risk_summary', 'advertised_comp', 'posting_location', 'positioning_band', 'work_auth', 'confidence_gaps',
]);

/** The report's Machine Summary: the decision and the reasons, without reading the whole report. */
export function SummaryPanel({ report }: { report: ReportDetail }) {
  const s = report.summary;
  const [showAll, setShowAll] = useState(false);
  if (!s) {
    return (
      <Callout tone="info" title="This report has no summary block">
        Older or hand-written reports may lack the structured summary. The full text is below.
      </Callout>
    );
  }
  const requirements = (Array.isArray(s.requirement_importance) ? s.requirement_importance : []).filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object');
  const evidence = s.score_evidence && typeof s.score_evidence === 'object' && !Array.isArray(s.score_evidence) ? Object.entries(s.score_evidence as Record<string, unknown>) : [];
  const risks = s.risk_summary && typeof s.risk_summary === 'object' && !Array.isArray(s.risk_summary) ? Object.entries(s.risk_summary as Record<string, unknown>) : [];
  const hardStops = strList(s.hard_stops);
  const rest = Object.fromEntries(Object.entries(s).filter(([k, v]) => !SHOWN_KEYS.has(k) && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)));
  const risk = str(s.risk_level);
  const confidence = str(s.confidence);
  return (
    <Card>
      <CardHeader title="At a glance" description="The evaluation's own summary of its verdict." />
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Decision"><DecisionBadge decision={str(s.final_decision) ?? report.decision} /></Fact>
        <Fact label="Risk">{risk ? <Badge tone={LEVEL_TONE[risk.toLowerCase()] ?? 'neutral'}>{risk}</Badge> : '—'}</Fact>
        <Fact label="Confidence in this evaluation">{confidence ? <Badge>{confidence}</Badge> : '—'}</Fact>
        <Fact label="Advertised pay">{str(s.advertised_comp) ?? <span className="font-normal text-muted">Not stated</span>}</Fact>
        {str(s.posting_location) && <Fact label="Location">{str(s.posting_location)}</Fact>}
        {str(s.positioning_band) && <Fact label="Positioning">{pretty(str(s.positioning_band)!)}</Fact>}
        {str(s.work_auth) && <Fact label="Work authorization">{pretty(str(s.work_auth)!)}</Fact>}
      </div>
      {str(s.next_action) && (
        <div className="mt-4 rounded-lg bg-accent-soft px-3 py-2 text-[13.5px] text-accent-soft-ink">
          <span className="font-semibold">Suggested next step: </span>{str(s.next_action)}
        </div>
      )}
      {hardStops.length > 0 && (
        <Callout tone="danger" className="mt-4" title={hardStops.length === 1 ? 'Hard stop' : `${hardStops.length} hard stops`}>
          <ul className="list-disc space-y-0.5 pl-4">{hardStops.map((h, i) => <li key={i}>{h}</li>)}</ul>
        </Callout>
      )}
      <div className="mt-4 grid gap-5 md:grid-cols-2">
        <BulletList title="Strengths" items={strList(s.top_strengths)} icon={<CheckCircle2 className="size-4 text-ok" />} empty="None listed." />
        <BulletList title="Gaps" items={strList(s.soft_gaps)} icon={<CircleAlert className="size-4 text-warn" />} empty="None listed." />
      </div>
      {strList(s.confidence_gaps).length > 0 && (
        <div className="mt-4">
          <BulletList title="What the posting did not say" items={strList(s.confidence_gaps)} icon={<AlertOctagon className="size-4 text-muted" />} empty="" />
        </div>
      )}
      {requirements.length > 0 && (
        <div className="mt-5">
          <div className="mb-1.5 text-[13px] font-semibold">Requirements and how you match</div>
          <Table className="shadow-none">
            <thead>
              <tr><Th>Requirement</Th><Th>Importance</Th><Th>Your match</Th></tr>
            </thead>
            <tbody>
              {requirements.map((r, i) => {
                const importance = str(r.importance);
                const match = str(r.match);
                return (
                  <tr key={i}>
                    <Td>
                      <div className="font-medium">{str(r.requirement) ?? '—'}</div>
                      {str(r.jd_signal) && <div className="text-[12.5px] text-muted">{str(r.jd_signal)}</div>}
                    </Td>
                    <Td>{importance ? <Badge tone={IMPORTANCE_TONE[importance.toLowerCase()] ?? 'neutral'}>{pretty(importance)}</Badge> : '—'}</Td>
                    <Td>{match ? <Badge tone={MATCH_TONE[match.toLowerCase()] ?? 'neutral'}>{pretty(match)}</Badge> : '—'}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}
      {(evidence.length > 0 || risks.length > 0) && (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {evidence.length > 0 && <KeyValues title="How well each part of the score is evidenced" entries={evidence} />}
          {risks.length > 0 && <KeyValues title="Risk checks" entries={risks} />}
        </div>
      )}
      {Object.keys(rest).length > 0 && (
        <div className="mt-4">
          <button type="button" className="text-[13px] font-medium text-accent hover:underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Hide the other fields' : `Show ${Object.keys(rest).length} more fields`}
          </button>
          {showAll && <div className="mt-2 rounded-lg border border-line p-3"><DataView data={rest} /></div>}
        </div>
      )}
    </Card>
  );
}

function KeyValues({ title, entries }: { title: string; entries: Array<[string, unknown]> }) {
  return (
    <div>
      <div className="mb-1.5 text-[13px] font-semibold">{title}</div>
      <div className="flex flex-wrap gap-1.5">
        {entries.map(([key, value]) => {
          const text = str(value) ?? (typeof value === 'boolean' ? (value ? 'yes' : 'no') : null);
          if (!text) return null;
          const tone = MATCH_TONE[text.toLowerCase()] ?? (/(high_confidence|clear|consistent)/i.test(text) ? 'ok' : /(suspicious|fail|inconsistent)/i.test(text) ? 'danger' : 'neutral');
          return (
            <span key={key} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-[12.5px]">
              <span className="text-muted">{pretty(key)}</span>
              <Badge tone={tone}>{pretty(text)}</Badge>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Header facts of a report, for the top of the report page. */
export function ReportFacts({ report }: { report: ReportDetail }) {
  const href = safeHref(report.url);
  return (
    <Card>
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Score"><ScoreBadge score={report.score} /></Fact>
        <Fact label="Decision"><DecisionBadge decision={report.decision} /></Fact>
        <Fact label="Posting looks"><LegitimacyBadge tier={report.legitimacy} /></Fact>
        <Fact label="Evaluated">{formatDate(report.date)}</Fact>
        {report.archetype && <Fact label="Role type">{report.archetype}</Fact>}
        {report.workAuth && <Fact label="Work authorization">{report.workAuth}</Fact>}
        {report.via && !/^[—-]$/.test(report.via) && <Fact label="Via">{report.via}</Fact>}
        {report.verification && <Fact label="Posting check">{report.verification}</Fact>}
        {href && (
          <Fact label="Posting">
            <ExternalLink href={href} className="inline-flex items-center gap-1 break-all font-normal">Open the posting<ArrowUpRight className="size-3.5 shrink-0" /></ExternalLink>
          </Fact>
        )}
      </div>
    </Card>
  );
}

/** The sections of the report with a jump list. */
export function ReportSections({ report }: { report: ReportDetail }) {
  if (report.sections.length === 0) {
    return <EmptyState title="This report has no sections">Open the raw file to see what it contains.</EmptyState>;
  }
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="grid gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
      <nav aria-label="Report sections" className="no-print lg:sticky lg:top-4 lg:self-start">
        <div className="mb-1.5 hidden text-[11.5px] font-semibold uppercase tracking-wide text-muted lg:block">In this report</div>
        <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {report.sections.map((s) => (
            <button key={s.id} type="button" onClick={() => jump(s.id)} className="shrink-0 truncate rounded-lg px-2 py-1 text-left text-[13px] text-ink-2 hover:bg-surface-2 hover:text-ink" title={s.title}>
              {s.title}
            </button>
          ))}
        </div>
      </nav>
      <div className="min-w-0 space-y-3">
        {report.sections.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-4 rounded-xl border border-line bg-surface p-4 shadow-card">
            <h2 className="mb-2 text-[15px] font-semibold">{s.title}</h2>
            <Markdown>{s.markdown}</Markdown>
          </section>
        ))}
      </div>
    </div>
  );
}

/** The posting as it was when evaluated: the report's archived copy, or the capture saved in jds/. */
export function JobDescription({ report }: { report: ReportDetail }) {
  if (report.jd) {
    return (
      <Card>
        <CardHeader title="Job description" description="Saved word for word when the role was evaluated, so it stays readable after the posting closes." />
        <Markdown>{report.jd}</Markdown>
      </Card>
    );
  }
  if (report.jdCapture) {
    return (
      <div>
        <p className="mb-2 text-[13px] text-muted">Saved copy of the posting: <span className="font-mono text-[12.5px]">{report.jdCapture}</span></p>
        <FileViewer path={report.jdCapture} height="calc(100vh - 320px)" />
      </div>
    );
  }
  const href = safeHref(report.url);
  return (
    <EmptyState title="No saved copy of the posting">
      This report does not include the job description and no capture was found for it.
      {href && <> The live posting may still be online: <ExternalLink href={href}>open it</ExternalLink>.</>}
    </EmptyState>
  );
}

/** Loads a report by number and renders summary + sections. Used inside the application page. */
export function ReportTab({ num, part }: { num: string; part: 'report' | 'jd' }) {
  const report = useReport(num);
  if (report.isLoading) return <LoadingBlock label="Loading the report…" />;
  if (report.error || !report.data) return <ErrorBlock error={report.error ?? 'Report not found'} onRetry={() => void report.refetch()} />;
  if (part === 'jd') return <JobDescription report={report.data} />;
  return (
    <div className="space-y-4">
      <div className={cx('flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted')}>
        <span>Report {report.data.num} · evaluated {formatDate(report.data.date)}{report.data.archetype ? ` · ${report.data.archetype}` : ''}</span>
        <Link to={`/reports/${report.data.num}`} className="font-medium text-accent hover:underline">Open the report on its own page</Link>
      </div>
      <SummaryPanel report={report.data} />
      <ReportSections report={report.data} />
    </div>
  );
}
