// Runs: one row of counters per saved scan, with trends drawn by hand in SVG.
import { History } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToolPanel } from '../../components/tool-form.tsx';
import { Badge, Callout, Card, CardHeader, cx, EmptyState, ErrorBlock, LinkButton, LoadingBlock, Stat, Table, Td, Th } from '../../components/ui.tsx';
import { formatDate, formatDateTime } from '../../lib/format.ts';
import { fmt, num, useRuns, type ScanRun } from './shared.ts';

/** Filter reasons drawn as their own band; everything else is "Other filters". */
const BANDS: Array<{ key: string; label: string; fill: string; swatch: string }> = [
  { key: 'filtered_title', label: 'Title', fill: 'fill-accent', swatch: 'bg-accent' },
  { key: 'filtered_location', label: 'Location', fill: 'fill-info', swatch: 'bg-info' },
  { key: 'dupes', label: 'Already seen', fill: 'fill-violet', swatch: 'bg-violet' },
  { key: 'filtered_posting_age', label: 'Too old', fill: 'fill-warn', swatch: 'bg-warn' },
  { key: 'filtered_tier', label: 'Seniority', fill: 'fill-muted', swatch: 'bg-muted' },
  { key: 'other', label: 'Other filters', fill: 'fill-line-strong', swatch: 'bg-line-strong' },
];
const OTHER_KEYS = ['filtered_salary', 'filtered_content', 'filtered_cooldown', 'filtered_blacklist', 'filtered_visa', 'filtered_posted_date', 'filtered_country_eligibility'];

function band(run: ScanRun, key: string): number {
  return key === 'other' ? OTHER_KEYS.reduce((s, k) => s + num(run[k]), 0) : num(run[key]);
}

/** A round number at or above `max`, for the top of an axis. */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}

const W = 960;
const PAD = { left: 52, right: 12, top: 10, bottom: 22 };

type Series = { values: number[][]; fills: string[]; failed: boolean[] };

/** Columns, optionally stacked, one per run. Hovering a column selects that run. */
function Columns({ series, height, labels, hover, onHover, title }: {
  series: Series; height: number; labels: string[]; hover: number | null; onHover: (i: number | null) => void; title: string;
}) {
  const n = series.values.length;
  const totals = series.values.map((v) => v.reduce((s, x) => s + x, 0));
  const top = niceMax(Math.max(...totals, 1));
  const innerW = W - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const step = innerW / Math.max(n, 1);
  const barW = Math.max(3, Math.min(34, step * 0.7));
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const every = Math.max(1, Math.ceil(n / 9));
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="block h-auto w-full" role="img" aria-label={title} onMouseLeave={() => onHover(null)}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(top * f)} y2={y(top * f)} className="stroke-line" strokeWidth={1} />
          <text x={PAD.left - 6} y={y(top * f) + 4} textAnchor="end" className="fill-muted text-[11px] tabular">{fmt(Math.round(top * f))}</text>
        </g>
      ))}
      {series.values.map((stack, i) => {
        const x = PAD.left + step * i + (step - barW) / 2;
        let acc = 0;
        return (
          <g key={i} onMouseEnter={() => onHover(i)} className={cx(hover !== null && hover !== i && 'opacity-45')}>
            <rect x={PAD.left + step * i} y={PAD.top} width={step} height={innerH} className="fill-transparent" />
            {stack.map((v, s) => {
              const y0 = y(acc + v);
              const h = (v / top) * innerH;
              acc += v;
              return h > 0 ? <rect key={s} x={x} y={y0} width={barW} height={Math.max(h, 0.6)} className={series.failed[i] && stack.length === 1 ? 'fill-danger' : series.fills[s]} /> : null;
            })}
            {totals[i] === 0 && <rect x={x} y={y(0) - 1.5} width={barW} height={1.5} className="fill-line-strong" />}
            {i % every === 0 && <text x={PAD.left + step * i + step / 2} y={height - 6} textAnchor="middle" className="fill-muted text-[11px]">{labels[i]}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export default function Runs() {
  const runs = useRuns();
  const [hover, setHover] = useState<number | null>(null);
  const list = runs.data?.runs ?? [];
  const shown = useMemo(() => list.slice(-40), [list]);

  if (runs.isLoading) return <LoadingBlock />;
  if (runs.error) return <ErrorBlock error={runs.error} onRetry={() => void runs.refetch()} />;
  if (!runs.data?.exists || list.length === 0) {
    return (
      <EmptyState icon={<History />} title="No saved runs yet" action={<LinkButton to="/scan" variant="primary">Go to Scan</LinkButton>}>
        Each scan that saves its results adds one line of counters here: how many postings it looked at, how many each filter removed, how many reached your inbox. Previews are not recorded.
      </EmptyState>
    );
  }

  const labels = shown.map((r) => new Date(r.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
  const failed = shown.map((r) => r.status !== 'completed');
  const completed = list.filter((r) => r.status === 'completed');
  const recent = completed.slice(-10);
  const avg = (key: string) => (recent.length ? Math.round(recent.reduce((s, r) => s + num(r[key]), 0) / recent.length) : 0);
  const totalAdded = list.reduce((s, r) => s + num(r.new_added), 0);
  const sel = hover !== null ? shown[hover] : shown[shown.length - 1];
  const hasBoards = list.some((r) => r.boards_failed !== undefined);

  return (
    <div className="space-y-5">
      {runs.data.headerOutdated && (
        <Callout tone="warn" title="This run log was started by an older version of career-ops">
          Its column list is shorter than what scans write today. The numbers on this page are read correctly, but career-ops' own statistics (Insights) leave the newer runs out until the file is brought up to date.
          <div className="mt-2 space-y-2">
            <ToolPanel id="migrate-scan-runs" title="See what would change" />
            <ToolPanel id="migrate-scan-runs-apply" />
          </div>
        </Callout>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Saved runs" value={fmt(list.length)} hint={`${formatDate(list[0].timestamp)} to ${formatDate(list[list.length - 1].timestamp)}`} />
        <Stat label="Postings added, all runs" value={fmt(totalAdded)} tone="ok" />
        <Stat label="Added per run" value={fmt(avg('new_added'))} hint={`average of the last ${recent.length} completed`} />
        <Stat label="Runs that did not finish" value={fmt(list.length - completed.length)} tone={list.length - completed.length ? 'warn' : undefined} />
      </div>

      <Card>
        <CardHeader
          title="What each run looked at, and what reached your inbox"
          description={shown.length < list.length ? `The last ${shown.length} of ${list.length} runs. Point at a column to read that run.` : 'Point at a column to read that run.'}
        />
        <div className="mb-2 flex flex-wrap items-baseline gap-x-5 gap-y-1 rounded-lg bg-surface-2 px-3 py-2 text-[13px]">
          <span className="font-medium">{formatDateTime(sel.timestamp)}</span>
          {sel.status !== 'completed' && <Badge tone="danger">Did not finish</Badge>}
          <span>Looked at <strong className="tabular">{fmt(num(sel.found))}</strong></span>
          <span>Added <strong className="tabular text-ok">{fmt(num(sel.new_added))}</strong></span>
          {BANDS.map((b) => (band(sel, b.key) > 0 ? <span key={b.key} className="text-ink-2">{b.label} <strong className="tabular">{fmt(band(sel, b.key))}</strong></span> : null))}
        </div>
        <div className="text-[12.5px] font-medium text-ink-2">Postings looked at</div>
        <Columns title="Postings looked at per run" height={150} labels={labels} hover={hover} onHover={setHover} series={{ values: shown.map((r) => [num(r.found)]), fills: ['fill-info'], failed }} />
        <div className="mt-3 text-[12.5px] font-medium text-ink-2">New postings added to the inbox</div>
        <Columns title="New postings added per run" height={120} labels={labels} hover={hover} onHover={setHover} series={{ values: shown.map((r) => [num(r.new_added)]), fills: ['fill-ok'], failed: shown.map(() => false) }} />
        <p className="mt-1 text-[12.5px] text-muted">The two charts have their own scales: a scan reads thousands of postings and keeps a handful. A red column is a run that did not finish.</p>
      </Card>

      <Card>
        <CardHeader title="Why postings were left out" description="Each column is one run, split by the filter that removed the posting. A band that suddenly grows usually means a filter setting changed." />
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
          {BANDS.map((b) => <span key={b.key} className="inline-flex items-center gap-1.5"><span className={cx('size-2.5 rounded-sm', b.swatch)} aria-hidden />{b.label}</span>)}
        </div>
        <Columns title="Postings removed per run, by filter" height={190} labels={labels} hover={hover} onHover={setHover} series={{ values: shown.map((r) => BANDS.map((b) => band(r, b.key))), fills: BANDS.map((b) => b.fill), failed }} />
      </Card>

      <Table>
        <thead>
          <tr>
            <Th>When</Th><Th>Result</Th><Th align="right">Cos.</Th><Th align="right">Looked at</Th><Th align="right">Added</Th>
            <Th align="right">Title</Th><Th align="right">Location</Th><Th align="right">Seen</Th><Th align="right">Too old</Th><Th align="right">Level</Th><Th align="right">Other</Th>
            <Th align="right">Errors</Th>{hasBoards && <Th align="right">Boards failed</Th>}
          </tr>
        </thead>
        <tbody>
          {[...list].reverse().slice(0, 100).map((r) => (
            <tr key={r.timestamp} className="tabular hover:bg-surface-2/50">
              <Td className="whitespace-nowrap">{formatDateTime(r.timestamp)}</Td>
              <Td>{r.status === 'completed' ? <Badge tone="ok">Completed</Badge> : <Badge tone="danger">Did not finish</Badge>}</Td>
              <Td align="right">{fmt(num(r.companies))}</Td>
              <Td align="right">{fmt(num(r.found))}</Td>
              <Td align="right" className="font-semibold">{fmt(num(r.new_added))}</Td>
              {BANDS.map((b) => <Td key={b.key} align="right" className="text-ink-2">{fmt(band(r, b.key))}</Td>)}
              <Td align="right" className={num(r.errors) ? 'text-warn' : 'text-muted'}>{fmt(num(r.errors))}</Td>
              {hasBoards && <Td align="right" className={num(r.boards_failed) ? 'text-warn' : 'text-muted'}>{r.boards_failed === undefined ? '—' : fmt(num(r.boards_failed))}</Td>}
            </tr>
          ))}
        </tbody>
      </Table>
      {list.length > 100 && <p className="text-[12.5px] text-muted">Showing the latest 100 of {fmt(list.length)} runs.</p>}
    </div>
  );
}
