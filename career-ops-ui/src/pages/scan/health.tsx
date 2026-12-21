// Companies health: did each company's job board answer on the latest scans?
import { HeartPulse, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ToolPanel } from '../../components/tool-form.tsx';
import { Badge, Button, Callout, Card, CardHeader, cx, EmptyState, ErrorBlock, Input, LinkButton, LoadingBlock, Stat, Table, Td, Th } from '../../components/ui.tsx';
import { formatDate, formatDateTime, timeAgo } from '../../lib/format.ts';
import { fmt, healthInfo, useHealth, useLedger, type HealthRow } from './shared.ts';

const DOT: Record<string, string> = { ok: 'bg-ok', neutral: 'bg-line-strong', warn: 'bg-warn', danger: 'bg-danger', info: 'bg-info', accent: 'bg-accent', violet: 'bg-violet' };

function streakText(row: HealthRow): string | null {
  if (row.failStreak > 0) return row.failStreak === 1 ? 'Failed on the last scan' : `Failed ${row.failStreak} scans in a row`;
  if (row.partialStreak > 1) return `Partly read ${row.partialStreak} scans in a row`;
  return null;
}

function Pill({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition-colors', active ? 'border-accent bg-accent-soft text-accent-soft-ink' : 'border-line-strong bg-surface text-ink-2 hover:bg-surface-2')}>
      {label}<span className="tabular text-muted">{fmt(count)}</span>
    </button>
  );
}

function DeadBoards() {
  const ledger = useLedger('dead-boards');
  if (!ledger.data?.exists || ledger.data.total === 0) return null;
  return (
    <Card>
      <CardHeader title="Boards the directory sweep stopped asking" description={`The "Sweep public job-board directories" tool keeps a list of boards that no longer answer, so it does not ask them again (${fmt(ledger.data.total)} in ${ledger.data.path}).`} />
      <div className="max-h-64 overflow-auto rounded-lg border border-line">
        <table className="w-full border-collapse text-[13px]">
          <thead><tr>{ledger.data.header.map((h) => <th key={h} className="sticky top-0 border-b border-line bg-surface-2 px-2.5 py-1.5 text-left text-[11.5px] font-semibold uppercase tracking-wide text-muted">{h.replace(/_/g, ' ')}</th>)}</tr></thead>
          <tbody>{ledger.data.rows.map((r, i) => <tr key={i}>{ledger.data!.header.map((_, c) => <td key={c} className="border-b border-line px-2.5 py-1.5 align-top break-words">{r[c] ?? ''}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </Card>
  );
}

export default function Health() {
  const health = useHealth();
  const [filter, setFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [audit, setAudit] = useState<string | null>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const rows = health.data?.rows ?? [];
  const threshold = health.data?.threshold ?? 3;

  const counts = useMemo(() => {
    const byStatus = new Map<string, number>();
    for (const r of rows) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    return {
      byStatus: [...byStatus].sort((a, b) => b[1] - a[1]),
      attention: rows.filter((r) => r.failStreak >= threshold).length,
      failing: rows.filter((r) => r.failStreak > 0).length,
      partial: rows.filter((r) => r.status === 'partial').length,
    };
  }, [rows, threshold]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (q && !r.company.toLowerCase().includes(q)) return false;
      if (filter === 'all') return true;
      if (filter === 'attention') return r.failStreak >= threshold;
      if (filter === 'failing') return r.failStreak > 0;
      return r.status === filter;
    });
  }, [rows, filter, search, threshold]);

  if (health.isLoading) return <LoadingBlock />;
  if (health.error) return <ErrorBlock error={health.error} onRetry={() => void health.refetch()} />;
  if (!health.data?.exists || rows.length === 0) {
    return (
      <div className="space-y-5">
        <EmptyState icon={<HeartPulse />} title="No health record yet" action={<LinkButton to="/scan" variant="primary">Go to Scan</LinkButton>}>
          After each saved scan, the scanner notes for every company whether its job board answered. Run a scan and the record appears here. You can check the boards directly below at any time.
        </EmptyState>
        <RepairTools audit={null} />
      </div>
    );
  }

  const pickAudit = (company: string) => {
    setAudit(company);
    window.setTimeout(() => toolsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Companies checked" value={fmt(rows.length)} hint={health.data.lastRunAt ? `last scan ${timeAgo(health.data.lastRunAt)}` : undefined} />
        <Stat label="Need a fix" value={fmt(counts.attention)} tone={counts.attention ? 'danger' : 'ok'} hint={`failed ${threshold} or more scans in a row`} />
        <Stat label="Failed on the last scan" value={fmt(counts.failing)} tone={counts.failing ? 'warn' : undefined} />
        <Stat label="Only partly read" value={fmt(counts.partial)} tone={counts.partial ? 'warn' : undefined} />
      </div>

      {counts.attention > 0 && (
        <Callout tone="danger" title={`${counts.attention} ${counts.attention === 1 ? 'company has' : 'companies have'} not been scanned for ${threshold}+ runs`} actions={<Button size="sm" onClick={() => setFilter('attention')}>Show them</Button>}>
          Their job boards stopped answering, so no new posting from them can reach your inbox. The repair tools below usually find the new address.
        </Callout>
      )}

      <div>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <Pill active={filter === 'all'} onClick={() => setFilter('all')} label="All" count={rows.length} />
          <Pill active={filter === 'attention'} onClick={() => setFilter('attention')} label="Need a fix" count={counts.attention} />
          <Pill active={filter === 'failing'} onClick={() => setFilter('failing')} label="Failed last scan" count={counts.failing} />
          <span className="mx-1 h-5 w-px bg-line-strong" aria-hidden />
          {counts.byStatus.map(([status, count]) => <Pill key={status} active={filter === status} onClick={() => setFilter(filter === status ? 'all' : status)} label={healthInfo(status).label} count={count} />)}
          <div className="relative ml-auto w-60">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a company" className="pl-8" aria-label="Find a company" />
          </div>
        </div>

        {shown.length === 0 ? (
          <EmptyState title="No company matches" action={<Button onClick={() => { setFilter('all'); setSearch(''); }}>Show all</Button>}>Nothing fits this status and search.</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr><Th>Company</Th><Th>Latest scan</Th><Th>Last 12 scans</Th><Th>Last worked</Th><Th>What to do</Th><Th align="right" /></tr>
            </thead>
            <tbody>
              {shown.slice(0, 300).map((row) => {
                const info = healthInfo(row.status);
                const streak = streakText(row);
                return (
                  <tr key={row.company} className="hover:bg-surface-2/50">
                    <Td className="max-w-[260px]">
                      <Link to={`/settings/portals?company=${encodeURIComponent(row.company)}`} className="font-medium hover:text-accent hover:underline" title="Open this company in the scanner configuration">{row.company}</Link>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {row.tracked === false && <Badge title="The record is from earlier scans; the company is no longer in your scanner configuration.">No longer in your configuration</Badge>}
                        {row.tracked && row.enabled === false && <Badge title="The company is in your scanner configuration but switched off.">Switched off</Badge>}
                      </div>
                    </Td>
                    <Td>
                      <Badge tone={info.tone} title={info.meaning}>{info.label}</Badge>
                      {streak && <div className={cx('mt-0.5 text-[12.5px]', row.failStreak >= threshold ? 'font-medium text-danger' : 'text-warn')}>{streak}</div>}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-[3px]" aria-label={`Last ${row.recent.length} scans: ${row.recent.map((s) => healthInfo(s).label).join(', ')}`}>
                        {row.recent.map((s, i) => <span key={i} title={healthInfo(s).label} className={cx('h-4 w-1.5 rounded-sm', DOT[healthInfo(s).tone])} />)}
                      </div>
                      <div className="mt-0.5 text-[12px] text-muted">{fmt(row.checks)} checks, latest {formatDate(row.checkedAt)}</div>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-2">{row.lastHealthyAt ? timeAgo(row.lastHealthyAt) : <span className="text-danger">Never</span>}</Td>
                    <Td className="max-w-[340px] text-[13px] text-ink-2">{info.healthy && !streak ? <span className="text-muted">{row.status === 'reachable' ? 'Nothing. It works.' : info.meaning}</span> : info.fix || info.meaning}</Td>
                    <Td align="right" className="whitespace-nowrap"><Button size="sm" variant="ghost" onClick={() => pickAudit(row.company)}>Audit</Button></Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {shown.length > 300 && <p className="mt-2 text-[12.5px] text-muted">Showing 300 of {fmt(shown.length)}. Use the search to find a company.</p>}
        <p className="mt-2 text-[12.5px] text-muted">Read from data/portal-health.tsv ({fmt(health.data.checks)} checks{health.data.lastRunAt ? `, latest ${formatDateTime(health.data.lastRunAt)}` : ''}). Previews do not add to it.</p>
      </div>

      <div ref={toolsRef} className="scroll-mt-4"><RepairTools audit={audit} /></div>

      <Card>
        <CardHeader title="What the statuses mean" />
        <dl className="grid gap-x-8 gap-y-2.5 text-[13.5px] md:grid-cols-2">
          {['reachable', 'empty', 'partial', 'slug_gone', 'auth', 'network', 'server', 'rate_limit', 'unverified_zero', 'unknown'].map((s) => {
            const info = healthInfo(s);
            return (
              <div key={s}>
                <dt><Badge tone={info.tone}>{info.label}</Badge></dt>
                <dd className="mt-0.5 text-ink-2">{info.meaning}</dd>
              </div>
            );
          })}
        </dl>
      </Card>

      <DeadBoards />
    </div>
  );
}

function RepairTools({ audit }: { audit: string | null }) {
  return (
    <section>
      <h2 className="mb-2 text-[15px] font-semibold">Check and repair</h2>
      <p className="mb-3 max-w-3xl text-[13.5px] text-muted">These ask the job boards directly, so they need the internet and can take a few minutes with a long company list. Only "Repair board addresses" changes your scanner configuration, and it asks first.</p>
      <div className="space-y-2.5">
        <ToolPanel id="verify-portals" description="Asks every company board whether it still answers, and suggests the right address when one has moved." />
        <ToolPanel key={`audit-${audit ?? ''}`} id="audit-portals" defaultOpen={Boolean(audit)} preset={audit ? { company: audit } : { summary: true }} description="Shows how many postings each board really has, with sample titles: the way to spot a board that answers but belongs to the wrong company, or an entry the scanner silently skips." />
        <ToolPanel id="fix-slugs" description="Shows the corrected board address for each company whose Greenhouse, Ashby or Lever board moved. Changes nothing." />
        <ToolPanel id="fix-slugs-apply" description="Writes those corrected addresses into your scanner configuration." runLabel="Repair" />
      </div>
    </section>
  );
}
