// Results: every posting the scanners have seen, and what happened to it.
// The history file can be tens of megabytes, so the server filters and pages it.
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, InboxIcon, Search, X } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/toast.tsx';
import {
  Badge, Button, Callout, cx, EmptyState, ErrorBlock, ExternalLink, Input, LinkButton, LoadingBlock, Segmented, Spinner, Table, Td, Th,
} from '../../components/ui.tsx';
import { errorMessage } from '../../lib/api.ts';
import { formatBytes, formatDate, hostOf, safeHref } from '../../lib/format.ts';
import { execTool, invalidateData } from '../../lib/queries.ts';
import { fmt, statusInfo, useHistory, useHistoryFacets, type HistoryFilters, type HistoryRow } from './shared.ts';

const EMPTY: HistoryFilters = { q: '', status: '', company: '', from: '', to: '', sort: 'newest', page: 1, pageSize: 50 };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Pill({ active, onClick, label, count, title }: { active: boolean; onClick: () => void; label: string; count: number; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={cx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-medium transition-colors', active ? 'border-accent bg-accent-soft text-accent-soft-ink' : 'border-line-strong bg-surface text-ink-2 hover:bg-surface-2')}
    >
      {label}
      <span className="tabular text-muted">{fmt(count)}</span>
    </button>
  );
}

function Detail({ row }: { row: HistoryRow }) {
  const info = statusInfo(row.statusKey);
  const cooldown = /^cooldown:(.*):(\d{4}-\d{2}-\d{2})$/.exec(row.status);
  const facts: Array<[string, string]> = [];
  if (row.postedAt) facts.push(['Published', formatDate(row.postedAt)]);
  if (row.closesAt) facts.push(['Closes', formatDate(row.closesAt)]);
  if (row.workMode) facts.push(['Work mode', row.workMode]);
  if (row.employmentType) facts.push(['Type', row.employmentType.replace(/_/g, ' ')]);
  if (row.trustScore) facts.push(['Trust score', `${row.trustScore}/100${row.trustFlags ? ` (${row.trustFlags})` : ''}`]);
  return (
    <div className="grid gap-3 text-[13.5px] md:grid-cols-[minmax(0,1fr)_260px]">
      <div>
        <div className="font-medium">{row.statusKey === 'added' ? 'Why it was added' : 'Why it was skipped'}</div>
        <p className="mt-0.5 text-ink-2">{info.why}{cooldown ? ` The cooldown for ${cooldown[1]} ends on ${formatDate(cooldown[2])}.` : ''}</p>
        {info.again && <p className="mt-1 text-muted">{info.again}</p>}
        <p className="mt-1.5 break-all font-mono text-[12px] text-muted">{row.url}</p>
      </div>
      {facts.length > 0 && (
        <dl className="space-y-0.5 text-[13px]">
          {facts.map(([k, v]) => (
            <div key={k} className="flex gap-2"><dt className="w-24 shrink-0 text-muted">{k}</dt><dd className="min-w-0">{v}</dd></div>
          ))}
        </dl>
      )}
    </div>
  );
}

export default function Results() {
  const qc = useQueryClient();
  const toast = useToast();
  const facets = useHistoryFacets();
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY);
  const [search, setSearch] = useState('');
  const [company, setCompany] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  const q = useDebounced(search, 300);
  const companyQ = useDebounced(company, 300);
  const applied = useMemo(() => ({ ...filters, q, company: companyQ }), [filters, q, companyQ]);
  const history = useHistory(applied);

  // A new search starts on the first page.
  useEffect(() => setFilters((f) => (f.page === 1 ? f : { ...f, page: 1 })), [q, companyQ]);
  const set = (patch: Partial<HistoryFilters>) => {
    setOpen(null);
    setFilters((f) => ({ ...f, page: 1, ...patch }));
  };
  const dirty = Boolean(search || company || filters.status || filters.from || filters.to);
  const clear = () => {
    setSearch('');
    setCompany('');
    setFilters(EMPTY);
  };

  const addToInbox = async (row: HistoryRow) => {
    setAdding(row.url);
    try {
      const res = await execTool('scan-add-to-inbox', { url: row.url, company: row.company, role: row.title });
      if (!res.ok) throw new Error(res.stderr.trim().split('\n').pop() || 'The posting could not be added.');
      const out = (res.json ?? {}) as { appended?: boolean; pipeline?: { appended?: boolean } };
      const fresh = out.appended ?? out.pipeline?.appended;
      toast.ok(fresh === false ? 'That posting is already in your inbox.' : `Added "${row.title}" to your inbox.`);
      setAdded((s) => new Set(s).add(row.url));
      invalidateData(qc);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setAdding(null);
    }
  };

  if (facets.isLoading) return <LoadingBlock label="Reading the scan history…" />;
  if (facets.error) return <ErrorBlock error={facets.error} onRetry={() => void facets.refetch()} />;
  if (!facets.data?.exists || facets.data.total === 0) {
    return (
      <EmptyState icon={<Search />} title="No scan history yet" action={<LinkButton to="/scan" variant="primary">Go to Scan</LinkButton>}>
        Every posting a scan looks at is recorded here, with the reason it was kept or skipped. Run your first scan to fill it.
      </EmptyState>
    );
  }

  const data = history.data;
  const counts = data?.statusCounts ?? [];
  const totalForFilter = counts.reduce((s, c) => s + c.count, 0);
  const addedCount = counts.find((c) => c.status === 'added')?.count ?? 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
        <span><strong className="tabular text-ink">{fmt(facets.data.total)}</strong> postings seen across <strong className="tabular text-ink">{fmt(facets.data.companyCount)}</strong> companies</span>
        {facets.data.firstSeenMin && <span>{formatDate(facets.data.firstSeenMin)} to {formatDate(facets.data.firstSeenMax)}</span>}
        <span>{formatBytes(facets.data.size)} on disk</span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-[2]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search job title or company" className="pl-8" aria-label="Search job title or company" />
        </div>
        <div className="min-w-[170px] flex-1">
          <Input value={company} onChange={(e) => setCompany(e.target.value)} list="scan-history-companies" placeholder="Exact company" aria-label="Company" autoComplete="off" />
          <datalist id="scan-history-companies">{facets.data.companies.map((c) => <option key={c.name} value={c.name}>{`${c.count} postings`}</option>)}</datalist>
        </div>
        <label className="flex items-center gap-1.5 text-[13px] text-muted">From<Input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} className="w-[150px]" /></label>
        <label className="flex items-center gap-1.5 text-[13px] text-muted">to<Input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} className="w-[150px]" /></label>
        <div className="flex items-center gap-2">
          <Segmented size="sm" value={filters.sort} onChange={(sort) => set({ sort })} options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
          {dirty && <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={clear}>Clear</Button>}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1.5" aria-label="Result">
        <Pill active={!filters.status} onClick={() => set({ status: '' })} label="Everything" count={totalForFilter} />
        <Pill active={filters.status === 'added'} onClick={() => set({ status: 'added' })} label="Added to inbox" count={addedCount} />
        <Pill active={filters.status === 'skipped'} onClick={() => set({ status: 'skipped' })} label="All skipped" count={totalForFilter - addedCount} />
        <span className="mx-1 h-5 w-px bg-line-strong" aria-hidden />
        {counts.filter((c) => c.status !== 'added').map((c) => {
          const info = statusInfo(c.status);
          return <Pill key={c.status} active={filters.status === c.status} onClick={() => set({ status: filters.status === c.status ? '' : c.status })} label={info.label} count={c.count} title={info.why} />;
        })}
      </div>

      {history.error && <ErrorBlock error={history.error} onRetry={() => void history.refetch()} />}
      {!data && history.isLoading && <LoadingBlock />}
      {data && data.rows.length === 0 && !history.error && (
        <EmptyState title="Nothing matches" action={<Button onClick={clear}>Clear the filters</Button>}>No posting in the history fits this search, company, date range and result.</EmptyState>
      )}
      {data && data.rows.length > 0 && (
        <>
          <Table className={cx(history.isFetching && 'opacity-70')}>
            <thead>
              <tr>
                <Th className="w-8" />
                <Th>First seen</Th>
                <Th>Posting</Th>
                <Th>Company</Th>
                <Th>Result</Th>
                <Th className="hidden xl:table-cell">Found through</Th>
                <Th align="right" />
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, i) => {
                const key = `${row.url}|${row.status}|${i}`;
                const info = statusInfo(row.statusKey);
                const href = safeHref(row.url);
                const isOpen = open === key;
                return (
                  <Fragment key={key}>
                    <tr className="hover:bg-surface-2/50">
                      <Td className="pr-0">
                        <button type="button" aria-expanded={isOpen} aria-label={isOpen ? 'Hide the explanation' : 'Why was this the result?'} title="Why?" onClick={() => setOpen(isOpen ? null : key)} className="flex size-6 items-center justify-center rounded text-muted hover:bg-surface-3 hover:text-ink">
                          {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                        </button>
                      </Td>
                      <Td className="tabular whitespace-nowrap text-ink-2">{formatDate(row.firstSeen)}</Td>
                      <Td className="max-w-[420px]">
                        {href ? <ExternalLink href={href} className="font-medium">{row.title || hostOf(row.url)}</ExternalLink> : <span className="font-medium">{row.title || row.url}</span>}
                        {row.location && <div className="truncate text-[12.5px] text-muted">{row.location}</div>}
                      </Td>
                      <Td className="max-w-[220px]"><button type="button" className="truncate text-left hover:text-accent hover:underline" title="Show only this company" onClick={() => setCompany(row.company)}>{row.company || '—'}</button></Td>
                      <Td><Badge tone={info.tone} title={info.why}>{info.label}</Badge></Td>
                      <Td className="hidden text-[12.5px] text-muted xl:table-cell">{row.portal || '—'}</Td>
                      <Td align="right" className="whitespace-nowrap">
                        {row.statusKey !== 'added' && href && (
                          added.has(row.url)
                            ? <span className="text-[12.5px] text-ok">In your inbox</span>
                            : <Button size="sm" variant="ghost" loading={adding === row.url} icon={<InboxIcon className="size-3.5" />} title="Adds one line to your inbox so you can evaluate it anyway" onClick={() => void addToInbox(row)}>Add to inbox</Button>
                        )}
                      </Td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={7} className="border-b border-line bg-surface-2/60 px-4 py-3"><Detail row={row} /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </Table>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[13px] text-muted">
            <span><strong className="tabular text-ink">{fmt(data.matched)}</strong> {data.matched === 1 ? 'match' : 'matches'}</span>
            {history.isFetching ? <Spinner label="Updating…" /> : <span>read in {data.tookMs} ms</span>}
            <div className="ml-auto flex items-center gap-2">
              <Button size="sm" disabled={data.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Previous</Button>
              <span className="tabular">Page {fmt(data.page)} of {fmt(data.pages)}</span>
              <Button size="sm" disabled={data.page >= data.pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Next</Button>
            </div>
          </div>
          {data.capped && <Callout tone="info" className="mt-3">Only the first 10,000 matches can be paged through. Narrow the search, the company or the dates to reach the rest.</Callout>}
        </>
      )}
    </div>
  );
}
