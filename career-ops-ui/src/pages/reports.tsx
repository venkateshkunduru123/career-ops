// Reports: every evaluation, with or without an application, and a
// side-by-side comparison built from the reports' own summaries.
import { ArrowUpRight, FileText, ScrollText } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, Route, Routes, useParams, useSearchParams } from 'react-router';
import { ModeButton } from '../components/agent.tsx';
import { ScoreBadge, StatusBadge } from '../components/status.tsx';
import {
  Button, Callout, Checkbox, EmptyState, ErrorBlock, LinkButton, LoadingBlock, Page, PageHeader, Select, Table, Tabs, Td, Th,
} from '../components/ui.tsx';
import { formatDate, plural, safeHref } from '../lib/format.ts';
import { useReport, useReports, type ReportMeta } from './track/api.ts';
import { JobDescription, ReportFacts, ReportSections, SummaryPanel } from './track/report-view.tsx';
import { DecisionBadge, FilterChip, LegitimacyBadge, SearchInput, SortTh, useSort } from './track/widgets.tsx';

type SortKey = 'num' | 'company' | 'score' | 'decision' | 'date';
const MAX_COMPARE = 4;
const DECISION_ORDER = ['apply', 'consider', 'research first', 'skip'];

// ---- comparison --------------------------------------------------------------

function CompareTable({ reports }: { reports: ReportMeta[] }) {
  const lines = (items: string[], empty: string) =>
    items.length ? <ul className="list-disc space-y-1 pl-4">{items.slice(0, 5).map((s, i) => <li key={i}>{s}</li>)}</ul> : <span className="text-muted">{empty}</span>;
  const rows: Array<[string, (r: ReportMeta) => ReactNode]> = [
    ['Score', (r) => <ScoreBadge score={r.score} />],
    ['Decision', (r) => <DecisionBadge decision={r.digest.decision ?? r.decision} />],
    ['Advertised pay', (r) => r.digest.comp ?? <span className="text-muted">Not stated</span>],
    ['Location', (r) => r.digest.location ?? <span className="text-muted">Not stated</span>],
    ['Risk', (r) => r.digest.riskLevel ?? <span className="text-muted">—</span>],
    ['Posting looks', (r) => <LegitimacyBadge tier={r.legitimacy} />],
    ['Strengths', (r) => lines(r.digest.strengths, 'None listed')],
    ['Gaps', (r) => lines(r.digest.gaps, 'None listed')],
    ['Hard stops', (r) => (r.digest.hardStops.length ? <span className="text-danger">{lines(r.digest.hardStops, '')}</span> : <span className="text-muted">None</span>)],
    ['Suggested next step', (r) => r.digest.nextAction ?? <span className="text-muted">—</span>],
    ['Your status', (r) => (r.application ? <Link to={`/applications/${r.application.num}`}><StatusBadge status={r.application.status} /></Link> : <span className="text-muted">Not in your applications</span>)],
  ];
  const best = Math.max(...reports.map((r) => r.score ?? -1));
  return (
    <Table>
      <thead>
        <tr>
          <Th className="w-[150px]" />
          {reports.map((r) => (
            <Th key={r.num} className="min-w-[220px]">
              <div className="normal-case tracking-normal">
              <Link to={`/reports/${r.num}`} className="block text-[13.5px] font-semibold text-ink hover:text-accent">{r.company}</Link>
              <span className="block text-[12.5px] font-normal text-muted">{r.role} · report {r.num}{r.score != null && r.score === best && reports.length > 1 ? ' · highest score' : ''}</span>
              </div>
            </Th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, render]) => (
          <tr key={label}>
            <Td className="whitespace-nowrap text-[13px] font-medium text-muted">{label}</Td>
            {reports.map((r) => <Td key={r.num} className="text-[13.5px]">{render(r)}</Td>)}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function ComparePage() {
  const [params] = useSearchParams();
  const reports = useReports();
  const wanted = (params.get('r') ?? '').split(',').filter((n) => /^\d+$/.test(n)).slice(0, MAX_COMPARE);
  const chosen = wanted.map((n) => reports.data?.reports.find((r) => r.number === Number(n))).filter((r): r is ReportMeta => Boolean(r));
  const noSummary = chosen.filter((r) => !r.hasSummary);
  return (
    <Page width="wide">
      <PageHeader
        back={{ to: '/reports', label: 'Reports' }}
        title="Compare roles"
        description="Side by side, from each report's own summary. For a reasoned ranking that weighs them against your goals, ask the assistant."
        actions={chosen.length >= 2 ? (
          <ModeButton modeId="ofertas" variant="primary" preset={{ which: chosen.map((r) => `Report ${r.num} (${r.company} — ${r.role})`).join('\n') }}>Ask the assistant to rank them</ModeButton>
        ) : undefined}
      />
      {reports.isLoading && <LoadingBlock />}
      {reports.error && <ErrorBlock error={reports.error} onRetry={() => void reports.refetch()} />}
      {reports.data && chosen.length < 2 && (
        <EmptyState title="Pick at least two reports" action={<LinkButton to="/reports" variant="primary">Choose reports</LinkButton>}>
          Tick two to four reports in the list, then choose Compare.
        </EmptyState>
      )}
      {chosen.length >= 2 && (
        <>
          {noSummary.length > 0 && (
            <Callout tone="info" className="mb-3">
              {noSummary.map((r) => `Report ${r.num}`).join(' and ')} {noSummary.length === 1 ? 'has' : 'have'} no structured summary, so some cells are empty. Open the report to read it in full.
            </Callout>
          )}
          <CompareTable reports={chosen} />
        </>
      )}
    </Page>
  );
}

// ---- list --------------------------------------------------------------------

function ReportsList() {
  const reports = useReports();
  const [query, setQuery] = useState('');
  const [decision, setDecision] = useState<string | null>(null);
  const [minScore, setMinScore] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const { sort, onSort } = useSort<SortKey>({ key: 'num', dir: 'desc' }, ['num', 'score', 'date']);
  const all = reports.data?.reports ?? [];

  const base = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = minScore ? Number(minScore) : null;
    return all.filter((r) => (!q || `${r.company} ${r.role} ${r.num} ${r.archetype ?? ''}`.toLowerCase().includes(q)) && (min == null || (r.score != null && r.score >= min)));
  }, [all, query, minScore]);

  const decisions = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of base) if (r.decision) seen.set(r.decision, (seen.get(r.decision) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => DECISION_ORDER.indexOf(a[0].toLowerCase()) - DECISION_ORDER.indexOf(b[0].toLowerCase()));
  }, [base]);

  const shown = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    const value = (r: ReportMeta): string | number => {
      switch (sort.key) {
        case 'company': return `${r.company} ${r.role}`.toLowerCase();
        case 'score': return r.score ?? -1;
        case 'decision': return DECISION_ORDER.indexOf((r.decision ?? '').toLowerCase()) < 0 ? 9 : DECISION_ORDER.indexOf((r.decision ?? '').toLowerCase());
        case 'date': return r.date;
        default: return r.number;
      }
    };
    return (decision ? base.filter((r) => r.decision === decision) : base).slice().sort((a, b) => {
      const x = value(a);
      const y = value(b);
      return (x < y ? -1 : x > y ? 1 : b.number - a.number) * dir;
    });
  }, [base, decision, sort]);

  const toggle = (num: string, on: boolean) => setSelected((s) => (on ? (s.length >= MAX_COMPARE ? s : [...s, num]) : s.filter((n) => n !== num)));
  const filtering = Boolean(query.trim() || decision || minScore);

  return (
    <Page width="wide">
      <PageHeader
        title="Reports"
        description="Every evaluation: the score, the verdict and the reasoning behind it."
        actions={
          <>
            {selected.length > 0 && <Button variant="ghost" onClick={() => setSelected([])}>Clear selection</Button>}
            {selected.length >= 2 ? (
              <LinkButton to={`/reports/compare?r=${selected.join(',')}`} variant="primary">Compare {selected.length}</LinkButton>
            ) : (
              <Button disabled title="Tick two to four reports in the list to compare them">Compare</Button>
            )}
          </>
        }
      />
      {reports.isLoading && <LoadingBlock label="Loading your reports…" />}
      {reports.error && <ErrorBlock error={reports.error} onRetry={() => void reports.refetch()} />}
      {reports.data && all.length === 0 && (
        <EmptyState
          icon={<ScrollText />}
          title="No reports yet"
          action={
            <>
              <ModeButton modeId="auto-pipeline" variant="primary">Evaluate a posting</ModeButton>
              <LinkButton to="/inbox">Open the inbox</LinkButton>
            </>
          }
        >
          Evaluating a posting writes a report: how well it matches your CV, pay, the level, whether the posting looks genuine, and a verdict.
        </EmptyState>
      )}
      {all.length > 0 && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search company, role or number" className="w-72" />
            <div className="w-36"><Select value={minScore} onChange={(e) => setMinScore(e.target.value)} aria-label="Minimum score">
              <option value="">Any score</option>
              <option value="4.5">4.5 and up</option>
              <option value="4">4.0 and up</option>
              <option value="3.5">3.5 and up</option>
              <option value="3">3.0 and up</option>
            </Select></div>
            <div className="flex flex-wrap gap-1.5">
              <FilterChip active={!decision} onClick={() => setDecision(null)} count={base.length}>All</FilterChip>
              {decisions.map(([d, count]) => <FilterChip key={d} active={decision === d} onClick={() => setDecision(decision === d ? null : d)} count={count}>{d}</FilterChip>)}
            </div>
            <span className="ml-auto text-[13px] text-muted">
              {selected.length > 0 ? `${selected.length} of ${MAX_COMPARE} selected to compare` : shown.length === all.length ? plural(all.length, 'report') : `${shown.length} of ${all.length}`}
            </span>
          </div>
          {shown.length === 0 ? (
            <EmptyState title="No report matches these filters" action={filtering ? <Button onClick={() => { setQuery(''); setDecision(null); setMinScore(''); }}>Clear filters</Button> : undefined}>Try a different search or score.</EmptyState>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th className="w-8" />
                  <SortTh label="No." sortKey="num" sort={sort} onSort={onSort} />
                  <SortTh label="Company and role" sortKey="company" sort={sort} onSort={onSort} />
                  <SortTh label="Score" sortKey="score" sort={sort} onSort={onSort} />
                  <SortTh label="Decision" sortKey="decision" sort={sort} onSort={onSort} />
                  <Th>Posting looks</Th>
                  <SortTh label="Evaluated" sortKey="date" sort={sort} onSort={onSort} />
                  <Th>Your status</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const picked = selected.includes(r.num);
                  return (
                    <tr key={r.file} className="hover:bg-surface-2/50">
                      <Td><Checkbox checked={picked} disabled={!picked && selected.length >= MAX_COMPARE} onChange={(on) => toggle(r.num, on)} label={<span className="sr-only">Compare report {r.num}</span>} /></Td>
                      <Td className="tabular text-muted">{r.num}</Td>
                      <Td className="max-w-[360px]">
                        <Link to={`/reports/${r.num}`} className="block truncate font-semibold hover:text-accent">{r.company}</Link>
                        <div className="truncate text-[13px] text-muted">{r.role}{r.archetype ? ` · ${r.archetype}` : ''}</div>
                      </Td>
                      <Td><ScoreBadge score={r.score} /></Td>
                      <Td><DecisionBadge decision={r.decision} /></Td>
                      <Td><LegitimacyBadge tier={r.legitimacy} /></Td>
                      <Td className="whitespace-nowrap text-ink-2">{formatDate(r.date)}</Td>
                      <Td>{r.application ? <Link to={`/applications/${r.application.num}`} title={`Application #${r.application.num}`}><StatusBadge status={r.application.status} /></Link> : <span className="text-[13px] text-muted">Not tracked</span>}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </>
      )}
    </Page>
  );
}

// ---- one report --------------------------------------------------------------

function ReportPage() {
  const { num } = useParams();
  const report = useReport(num);
  const [tab, setTab] = useState<'report' | 'jd'>('report');
  const back = { to: '/reports', label: 'Reports' };
  if (!num || !/^\d+$/.test(num)) {
    return <Page width="narrow"><Callout tone="danger" title="Not a report number">A report number is digits only, for example 012. <Link className="text-accent hover:underline" to="/reports">See all reports</Link>.</Callout></Page>;
  }
  if (report.isLoading) return <Page><LoadingBlock label="Loading the report…" /></Page>;
  if (report.error || !report.data) {
    return (
      <Page width="narrow">
        <PageHeader title={`Report ${num}`} back={back} />
        <ErrorBlock error={report.error ?? 'Not found'} onRetry={() => void report.refetch()} />
      </Page>
    );
  }
  const r = report.data;
  const href = safeHref(r.url);
  return (
    <Page width="wide">
      <PageHeader
        back={back}
        title={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">{r.company}<ScoreBadge score={r.score} /></span>}
        description={`${r.role || 'Evaluation'} · report ${r.num}`}
        actions={
          <>
            <LinkButton to={`/files?path=${encodeURIComponent(r.path)}`} icon={<FileText className="size-4" />}>Raw file</LinkButton>
            {href && <a href={href} target="_blank" rel="noopener noreferrer"><Button icon={<ArrowUpRight className="size-4" />}>Open the posting</Button></a>}
            {r.application ? (
              <LinkButton to={`/applications/${r.application.num}`} variant="primary">Open application</LinkButton>
            ) : (
              <ModeButton modeId="tracker" preset={{ __text: `Add report ${r.num} (${r.company} — ${r.role}) to my applications tracker.` }}>Add to applications</ModeButton>
            )}
          </>
        }
      />
      {!r.application && (
        <Callout tone="info" className="mb-4">
          This report is not linked to an application. That is normal for a role you only looked at, or when the tracker row is still waiting to be merged (see Applications).
        </Callout>
      )}
      <div className="mb-4"><ReportFacts report={r} /></div>
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ value: 'report', label: 'Report' }, { value: 'jd', label: 'Job description' }]} />
      {tab === 'report' ? (
        <div className="space-y-4">
          <SummaryPanel report={r} />
          <ReportSections report={r} />
        </div>
      ) : (
        <JobDescription report={r} />
      )}
    </Page>
  );
}

export default function ReportsPage() {
  return (
    <Routes>
      <Route index element={<ReportsList />} />
      <Route path="compare" element={<ComparePage />} />
      <Route path=":num" element={<ReportPage />} />
    </Routes>
  );
}
