// Applications: the tracker (data/applications.md) as a table or a board.
// Every change goes through career-ops' own scripts on the server.
import { ArrowUpRight, Briefcase, Download, GripVertical, Inbox, MoreHorizontal, Plus, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Route, Routes } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ModeButton } from '../components/agent.tsx';
import { ScoreBadge, StatusBadge } from '../components/status.tsx';
import { useToast } from '../components/toast.tsx';
import { ToolPanel } from '../components/tool-form.tsx';
import {
  Button, Callout, cx, Dialog, EmptyState, ErrorBlock, Field, IconButton, Input, LinkButton, LoadingBlock, Page, PageHeader, Segmented, Select, Table, Td, Th,
} from '../components/ui.tsx';
import { errorMessage } from '../lib/api.ts';
import { formatDate, hostOf, plural, safeHref } from '../lib/format.ts';
import { execTool, invalidateData } from '../lib/queries.ts';
import { APPLY_BAR, orderedStates, useAddApplication, useTracker, type StateDef, type TrackerData, type TrackerRow } from './track/api.ts';
import ApplicationPage from './track/application.tsx';
import { FilterChip, Menu, MenuItem, SearchInput, SortTh, StatusPicker, useSort, useStatusChanger, useUndoBar } from './track/widgets.tsx';

type View = 'table' | 'board';
type SortKey = 'num' | 'company' | 'score' | 'status' | 'date';
type Changer = ReturnType<typeof useStatusChanger>['change'];

const VIEW_KEY = 'career-ops-ui:applications-view';

function csvCell(value: string): string {
  // A leading =, +, - or @ would be run as a formula by a spreadsheet.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function downloadCsv(rows: TrackerRow[]): void {
  const header = ['#', 'Date', 'Company', 'Role', 'Score', 'Status', 'PDF', 'Report', 'Notes', 'URL'];
  const lines = rows.map((r) => [String(r.num), r.date, r.company, r.role, r.scoreValue != null ? String(r.scoreValue) : '', r.status, r.pdf ? 'yes' : 'no', r.reportNum ?? '', r.notes, r.url].map(csvCell).join(','));
  const blob = new Blob([`\uFEFF${[header.join(','), ...lines].join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `applications-${new Date().toLocaleDateString('en-CA')}.csv`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---- add by hand -------------------------------------------------------------

function AddDialog({ states, onClose }: { states: StateDef[]; onClose: () => void }) {
  const today = new Date().toLocaleDateString('en-CA');
  const [form, setForm] = useState({ company: '', role: '', url: '', status: 'Applied', notes: '', date: today });
  const [error, setError] = useState<{ message: string; duplicate: boolean } | null>(null);
  const add = useAddApplication();
  const toast = useToast();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async (allowDuplicate = false) => {
    setError(null);
    try {
      const res = await add.mutateAsync({ ...form, allowDuplicate });
      toast.ok(`${form.company} — ${form.role} was added as #${res.num}.`);
      onClose();
    } catch (err) {
      setError({ message: errorMessage(err), duplicate: (err as { code?: string }).code === 'duplicate' });
    }
  };
  const ready = form.company.trim() && form.role.trim();
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Add an application by hand"
      description="For a role you applied to outside this app, or want to track without an evaluation. It gets no score and no report."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={add.isPending} disabled={!ready} onClick={() => void submit()}>Add to my applications</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company" required><Input value={form.company} onChange={set('company')} maxLength={120} autoFocus /></Field>
        <Field label="Role" required><Input value={form.role} onChange={set('role')} maxLength={160} /></Field>
        <Field label="Posting address" className="sm:col-span-2" help="Optional, but it is what stops the same job being added twice later.">
          <Input type="url" value={form.url} onChange={set('url')} placeholder="https://…" />
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={set('status')}>
            {orderedStates(states).map((s) => <option key={s.id} value={s.label}>{s.label === 'SKIP' ? 'Skip' : s.label} — {s.description}</option>)}
          </Select>
        </Field>
        <Field label="Date"><Input type="date" value={form.date} max={today} onChange={set('date')} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Input value={form.notes} onChange={set('notes')} maxLength={500} placeholder="e.g. Referred by Sam; req JR-10423" /></Field>
      </div>
      <p className="mt-3 text-[12.5px] text-muted">
        This writes a small addition file and lets career-ops merge it into your applications table (merge-tracker), together with any other rows that are waiting.
      </p>
      {error && (
        <Callout tone={error.duplicate ? 'warn' : 'danger'} className="mt-3" actions={error.duplicate ? <Button size="sm" loading={add.isPending} onClick={() => void submit(true)}>Add anyway</Button> : undefined}>
          {error.message}
        </Callout>
      )}
    </Dialog>
  );
}

// ---- maintenance -------------------------------------------------------------

function MaintenanceDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const done = () => invalidateData(qc);
  return (
    <Dialog open onClose={onClose} size="xl" title="Keep the tracker tidy" description="Checks and repairs for your applications table. Each one says what it changes; most can preview first.">
      <div className="space-y-2.5">
        <ToolPanel id="verify-pipeline" title="Health check" description="Looks for broken report links, non-standard statuses, duplicates and rows waiting to be merged. Changes nothing." runLabel="Run the check" defaultOpen />
        <ToolPanel id="merge-tracker" onDone={done} runLabel="Merge" />
        <ToolPanel id="dedup-tracker" onDone={done} preset={{ dryRun: true }} />
        <ToolPanel id="normalize-statuses" onDone={done} preset={{ dryRun: true }} />
        <ToolPanel id="fix-report-links" onDone={done} preset={{ dryRun: true }} />
        <ToolPanel id="close-stale" onDone={done} />
        <ToolPanel id="sync-pdf-flags" onDone={done} preset={{ dryRun: true }} />
        <ToolPanel id="reeval-candidates" />
        <ToolPanel id="import-tracker" onDone={done} />
        <ToolPanel id="tracker-delete" onDone={done} preset={{ dryRun: true }} />
      </div>
      <p className="mt-3 text-[12.5px] text-muted">More tracker tools are on the <Link to="/tools" className="text-accent hover:underline">Tools page</Link>.</p>
    </Dialog>
  );
}

function PendingBanner({ data }: { data: TrackerData }) {
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const n = data.pendingAdditions.length;
  if (n === 0) return null;
  const merge = async () => {
    setBusy(true);
    try {
      const res = await execTool('merge-tracker', {});
      if (res.ok) toast.ok('The waiting rows were merged into your applications.');
      else toast.error(res.stderr.trim().split('\n').pop() || 'career-ops could not merge the rows. Open Maintenance to see why.');
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
      invalidateData(qc);
    }
  };
  const names = data.pendingAdditions.slice(0, 3).map((p) => p.company || p.file).join(', ');
  return (
    <Callout tone="info" className="mb-4" title={`${plural(n, 'new row')} waiting`} actions={<Button size="sm" variant="primary" loading={busy} onClick={() => void merge()}>Merge</Button>}>
      {names}{n > 3 ? ` and ${n - 3} more` : ''}: evaluated but not yet in the table below. Merging adds them without creating duplicates.
    </Callout>
  );
}

// ---- table -------------------------------------------------------------------

function TableView({ rows, states, change, sort, onSort }: {
  rows: TrackerRow[]; states: StateDef[]; change: Changer; sort: { key: SortKey; dir: 'asc' | 'desc' }; onSort: (k: SortKey) => void;
}) {
  return (
    <Table>
      <thead>
        <tr>
          <SortTh label="#" sortKey="num" sort={sort} onSort={onSort} />
          <SortTh label="Company and role" sortKey="company" sort={sort} onSort={onSort} />
          <SortTh label="Score" sortKey="score" sort={sort} onSort={onSort} />
          <SortTh label="Status" sortKey="status" sort={sort} onSort={onSort} />
          <SortTh label="Date" sortKey="date" sort={sort} onSort={onSort} />
          <Th>Notes</Th>
          <Th />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const href = safeHref(row.url);
          return (
            <tr key={row.num} className="hover:bg-surface-2/50">
              <Td className="tabular text-muted">{row.num}</Td>
              <Td className="max-w-[340px]">
                <Link to={`/applications/${row.num}`} className="block truncate font-semibold hover:text-accent">{row.company}</Link>
                <div className="truncate text-[13px] text-muted">{row.role}{row.via ? ` · via ${row.via}` : ''}{row.location ? ` · ${row.location}` : ''}</div>
              </Td>
              <Td><ScoreBadge score={row.scoreValue} /></Td>
              <Td><StatusPicker row={row} states={states} onChange={change} /></Td>
              <Td className="whitespace-nowrap text-ink-2">{formatDate(row.date)}</Td>
              <Td className="max-w-[300px]"><div className="line-clamp-2 text-[13px] text-ink-2" title={row.notes}>{row.notes || <span className="text-muted">—</span>}</div></Td>
              <Td className="whitespace-nowrap text-right">
                {row.reportNum && <Link to={`/reports/${row.reportNum}`} className="mr-2 text-[13px] font-medium text-accent hover:underline" title="Open the evaluation report">Report</Link>}
                {href && (
                  <a href={href} target="_blank" rel="noopener noreferrer" title={`Open the posting on ${hostOf(href)}`} className="inline-flex size-7 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink">
                    <ArrowUpRight className="size-4" />
                  </a>
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

// ---- board -------------------------------------------------------------------

function BoardCard({ row, states, change }: { row: TrackerRow; states: StateDef[]; change: Changer }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', String(row.num));
        e.dataTransfer.effectAllowed = 'move';
      }}
      className="group rounded-lg border border-line bg-surface p-2.5 shadow-card"
    >
      <div className="flex items-start gap-1">
        <GripVertical className="mt-0.5 size-3.5 shrink-0 cursor-grab text-line-strong" aria-hidden />
        <div className="min-w-0 flex-1">
          <Link to={`/applications/${row.num}`} className="block truncate text-[13.5px] font-semibold hover:text-accent">{row.company}</Link>
          <div className="line-clamp-2 text-[12.5px] leading-snug text-muted">{row.role}</div>
        </div>
        <IconButton label={`Move ${row.company} to another status`} className="-mr-1 -mt-1 size-7" onClick={(e) => setAnchor((a) => (a ? null : e.currentTarget))}>
          <MoreHorizontal className="size-4" />
        </IconButton>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 pl-[18px] text-[12px] text-muted">
        <ScoreBadge score={row.scoreValue} />
        <span>{formatDate(row.date)}</span>
      </div>
      <Menu anchor={anchor} onClose={() => setAnchor(null)} width={220}>
        <div className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Move to</div>
        {orderedStates(states).map((s) => (
          <MenuItem
            key={s.id}
            active={s.label === row.status}
            onClick={() => {
              setAnchor(null);
              if (s.label !== row.status) void change(row, s.label);
            }}
          >
            {s.label === 'SKIP' ? 'Skip' : s.label}
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
}

function BoardView({ rows, all, states, change }: { rows: TrackerRow[]; all: TrackerRow[]; states: StateDef[]; change: Changer }) {
  const [over, setOver] = useState<string | null>(null);
  // Speculative is rare: show its column only when something is in it.
  const columns = orderedStates(states).filter((s) => s.id !== 'speculative' || all.some((r) => r.status === s.label));
  const unknown = rows.filter((r) => !r.statusKnown);
  return (
    <div>
      {unknown.length > 0 && (
        <Callout tone="warn" className="mb-3" title={`${plural(unknown.length, 'application')} with a non-standard status`}>
          {unknown.slice(0, 4).map((r) => `#${r.num} "${r.statusRaw}"`).join(', ')}. They are not on the board. "Clean up status spellings" in Maintenance fixes them.
        </Callout>
      )}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {columns.map((state) => {
          const cards = rows.filter((r) => r.statusKnown && r.status === state.label);
          return (
            <div
              key={state.id}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setOver(state.id);
              }}
              onDragLeave={() => setOver((o) => (o === state.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const row = all.find((r) => String(r.num) === e.dataTransfer.getData('text/plain'));
                if (row && row.status !== state.label) void change(row, state.label);
              }}
              className={cx('flex w-[236px] shrink-0 flex-col rounded-xl border bg-surface-2/60 transition-colors', over === state.id ? 'border-accent bg-accent-soft/50' : 'border-line')}
            >
              <div className="flex items-center justify-between gap-2 px-2.5 py-2" title={state.description}>
                <StatusBadge status={state.label} />
                <span className="tabular text-[12.5px] text-muted">{cards.length}</span>
              </div>
              <div className="flex min-h-[72px] flex-col gap-2 px-2 pb-2">
                {cards.map((row) => <BoardCard key={row.num} row={row} states={states} change={change} />)}
                {cards.length === 0 && <div className="px-1 py-3 text-center text-[12.5px] text-muted">Nothing here</div>}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[12.5px] text-muted">Drag a card to another column, or use its ··· menu, to change the status.</p>
    </div>
  );
}

// ---- page --------------------------------------------------------------------

const SCORE_OPTIONS = [['', 'Any score'], ['4.5', '4.5 and up'], ['4', '4.0 and up'], ['3.5', '3.5 and up'], ['3', '3.0 and up']] as const;

function ApplicationsList() {
  const tracker = useTracker();
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'table'));
  const [query, setQuery] = useState('');
  const [statuses, setStatuses] = useState<string[]>([]);
  const [minScore, setMinScore] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [adding, setAdding] = useState(false);
  const [maintenance, setMaintenance] = useState(false);
  const { sort, onSort } = useSort<SortKey>({ key: 'num', dir: 'desc' }, ['num', 'score', 'date']);
  const [undoBar, showUndo] = useUndoBar();
  const { change } = useStatusChanger(showUndo);

  const setView = (v: View) => {
    localStorage.setItem(VIEW_KEY, v);
    setViewState(v);
  };

  const data = tracker.data;
  const rows = data?.rows ?? [];
  const states = data?.states ?? [];

  // Everything but the status filter, so the chips can show how many each status would give.
  const base = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = minScore ? Number(minScore) : null;
    return rows.filter((r) => {
      if (q && !`${r.company} ${r.role} ${r.notes} ${r.num} ${r.via} ${r.location}`.toLowerCase().includes(q)) return false;
      if (min != null && (r.scoreValue == null || r.scoreValue < min)) return false;
      if (from && r.date < from) return false;
      if (to && r.date > to) return false;
      return true;
    });
  }, [rows, query, minScore, from, to]);

  const filtered = useMemo(() => {
    const list = statuses.length ? base.filter((r) => statuses.includes(r.status)) : base;
    const order = orderedStates(states).map((s) => s.label);
    const dir = sort.dir === 'asc' ? 1 : -1;
    const value = (r: TrackerRow): string | number => {
      switch (sort.key) {
        case 'company': return `${r.company} ${r.role}`.toLowerCase();
        case 'score': return r.scoreValue ?? -1;
        case 'status': return order.indexOf(r.status) < 0 ? 99 : order.indexOf(r.status);
        case 'date': return r.date;
        default: return r.num;
      }
    };
    return [...list].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      return (x < y ? -1 : x > y ? 1 : b.num - a.num) * dir;
    });
  }, [base, statuses, sort, states]);

  const filtering = Boolean(query.trim() || statuses.length || minScore || from || to);
  const clear = () => {
    setQuery('');
    setStatuses([]);
    setMinScore('');
    setFrom('');
    setTo('');
  };
  const lowScoreApplied = filtered.filter((r) => r.status === 'Evaluated' && r.scoreValue != null && r.scoreValue < APPLY_BAR).length;

  return (
    <Page width="wide">
      <PageHeader
        title="Applications"
        description="Every role you have evaluated or applied to, and where it stands."
        actions={
          <>
            {data?.exists && rows.length > 0 && <Segmented value={view} onChange={setView} options={[{ value: 'table', label: 'Table' }, { value: 'board', label: 'Board' }]} />}
            {data?.exists && rows.length > 0 && <Button icon={<Download className="size-4" />} onClick={() => downloadCsv(filtered)} title="Download the applications shown below as a spreadsheet file">Export CSV</Button>}
            <Button icon={<Wrench className="size-4" />} onClick={() => setMaintenance(true)}>Maintenance</Button>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)} disabled={!data}>Add application</Button>
          </>
        }
      />
      {tracker.isLoading && <LoadingBlock label="Loading your applications…" />}
      {tracker.error && <ErrorBlock error={tracker.error} onRetry={() => void tracker.refetch()} />}
      {data && <PendingBanner data={data} />}
      {data && rows.length === 0 && (
        <EmptyState
          icon={<Briefcase />}
          title="No applications yet"
          action={
            <>
              <ModeButton modeId="auto-pipeline" variant="primary">Evaluate a posting</ModeButton>
              <LinkButton to="/inbox" icon={<Inbox className="size-4" />}>Open the inbox</LinkButton>
              <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Add one by hand</Button>
            </>
          }
        >
          Each posting you evaluate appears here with its score and report, and you move it along as you apply, hear back and interview.
          {data.pendingAdditions.length > 0 ? ' Rows are waiting above: merge them to start your table.' : ''}
        </EmptyState>
      )}
      {data && rows.length > 0 && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search company, role or notes" className="w-72" />
            <div className="w-36"><Select value={minScore} onChange={(e) => setMinScore(e.target.value)} aria-label="Minimum score">
              {SCORE_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </Select></div>
            <label className="flex items-center gap-1.5 text-[13px] text-muted">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[150px]" /></label>
            <label className="flex items-center gap-1.5 text-[13px] text-muted">to<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[150px]" /></label>
            {filtering && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
            <span className="ml-auto text-[13px] text-muted">{filtered.length === rows.length ? plural(rows.length, 'application') : `${filtered.length} of ${rows.length}`}</span>
          </div>
          <div className="mb-4 flex flex-wrap gap-1.5">
            <FilterChip active={statuses.length === 0} onClick={() => setStatuses([])} count={base.length}>All</FilterChip>
            {orderedStates(states).map((s) => {
              const count = base.filter((r) => r.status === s.label).length;
              if (count === 0 && !statuses.includes(s.label)) return null;
              return (
                <FilterChip key={s.id} active={statuses.includes(s.label)} count={count} onClick={() => setStatuses((cur) => (cur.includes(s.label) ? cur.filter((x) => x !== s.label) : [...cur, s.label]))}>
                  {s.label === 'SKIP' ? 'Skip' : s.label}
                </FilterChip>
              );
            })}
          </div>
          {lowScoreApplied > 0 && view === 'table' && statuses.includes('Evaluated') && (
            <Callout tone="info" className="mb-3">
              {plural(lowScoreApplied, 'role')} here scored below {APPLY_BAR.toFixed(1)}. career-ops recommends against applying below that unless you have a specific reason.
            </Callout>
          )}
          {filtered.length === 0 ? (
            <EmptyState title="No application matches these filters" action={<Button onClick={clear}>Clear filters</Button>}>Try a different search, status or date range.</EmptyState>
          ) : view === 'table' ? (
            <TableView rows={filtered} states={states} change={change} sort={sort} onSort={onSort} />
          ) : (
            <BoardView rows={filtered} all={rows} states={states} change={change} />
          )}
        </>
      )}
      {adding && data && <AddDialog states={states} onClose={() => setAdding(false)} />}
      {maintenance && <MaintenanceDialog onClose={() => setMaintenance(false)} />}
      {undoBar}
    </Page>
  );
}

export default function ApplicationsPage() {
  return (
    <Routes>
      <Route index element={<ApplicationsList />} />
      <Route path=":num" element={<ApplicationPage />} />
    </Routes>
  );
}
