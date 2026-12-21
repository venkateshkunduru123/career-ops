// Shared pieces of the Insights tabs: one way to run a report script, show
// when it was computed, refresh it, and fall back gracefully when it has
// nothing to say yet.
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { ToolRunResult } from '../../../shared/types.ts';
import { DataView } from '../../components/data-view.tsx';
import { Badge, Callout, Card, CardHeader, cx, ErrorBlock, IconButton, Skeleton, type Tone } from '../../components/ui.tsx';
import { formatTime } from '../../lib/format.ts';
import { useToolResult, useTools, type ToolValues } from '../../lib/queries.ts';

export type Insight<T> = {
  state: 'loading' | 'missing' | 'error' | 'ready';
  data: T | undefined;
  result: (ToolRunResult & { data: T | undefined }) | undefined;
  error: unknown;
  refetch: () => void;
  refreshing: boolean;
  computedAt: number;
};

/**
 * Run a read-only report script from the catalogue. `missing` means the tool
 * is not in the catalogue of this build (another area still adds it), which a
 * page shows as "not available yet" instead of an error.
 */
export function useInsight<T = any>(id: string, values: ToolValues = {}, opts: { enabled?: boolean } = {}): Insight<T> {
  const tools = useTools();
  const known = tools.data?.some((t) => t.id === id && t.available) ?? false;
  const wanted = opts.enabled ?? true;
  const query = useToolResult<T>(id, values, { enabled: wanted && known, staleTime: 60_000 });
  let state: Insight<T>['state'] = 'ready';
  if (tools.isLoading || (known && wanted && query.isLoading)) state = 'loading';
  else if (tools.error) state = 'error';
  else if (!known) state = 'missing';
  else if (query.error) state = 'error';
  return {
    state,
    data: query.data?.data,
    result: query.data,
    error: tools.error ?? query.error,
    refetch: () => void (tools.error ? tools.refetch() : query.refetch()),
    refreshing: query.isFetching,
    computedAt: query.dataUpdatedAt,
  };
}

/** Refresh every variant of one report (all parameter combinations). */
export function useRefreshTool() {
  const qc = useQueryClient();
  return (id?: string) => void qc.invalidateQueries({ queryKey: id ? ['tool', id] : ['tool'] });
}

/** "Computed 10:42:05 · Refresh · Open as a tool". */
export function Provenance({ insight, toolId, query }: { insight: Insight<any>; toolId: string; query?: string }) {
  const refresh = useRefreshTool();
  return (
    <div className="flex items-center gap-1 text-[12px] text-muted">
      {insight.computedAt > 0 && <span className="tabular whitespace-nowrap">Computed {formatTime(new Date(insight.computedAt).toISOString())}</span>}
      <IconButton label="Refresh: run this report again" className="size-7" disabled={insight.refreshing} onClick={() => refresh(toolId)}>
        <RefreshCw className={cx('size-3.5', insight.refreshing && 'animate-spin')} />
      </IconButton>
      <Link to={`/tools/${toolId}${query ?? ''}`} className="whitespace-nowrap text-accent hover:underline">Open as a tool</Link>
    </div>
  );
}

/**
 * A card around one report. Handles loading, a failed request, a report that
 * is not in the catalogue yet, and a script that printed no result. `children`
 * only ever sees real data.
 */
export function InsightCard<T>({ insight, toolId, title, description, children, noData, extra, toolQuery, padded = true }: {
  insight: Insight<T>;
  toolId: string;
  title: ReactNode;
  description?: ReactNode;
  children: (data: T) => ReactNode;
  /** Shown when the script ran but produced no result (for example: no tracker yet). */
  noData?: (message: string) => ReactNode;
  extra?: ReactNode;
  toolQuery?: string;
  padded?: boolean;
}) {
  let body: ReactNode;
  if (insight.state === 'loading') {
    body = (
      <div className="space-y-2 py-1" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    );
  } else if (insight.state === 'missing') {
    body = <Callout tone="info" title="Not available yet">This report is not part of this version of the app or of your career-ops folder. Updating career-ops usually adds it.</Callout>;
  } else if (insight.state === 'error') {
    body = <ErrorBlock error={insight.error} onRetry={insight.refetch} />;
  } else if (insight.data === undefined || insight.data === null) {
    const message = (insight.result?.stderr || insight.result?.stdout || '').trim().split('\n').filter(Boolean).slice(-2).join(' ');
    body = noData ? noData(message) : (
      <Callout tone="warn" title="This report had nothing to show">{message || 'The script finished without a result.'}</Callout>
    );
  } else {
    body = children(insight.data);
  }
  return (
    <Card padded={padded}>
      <CardHeader
        className={padded ? undefined : 'px-4 pt-4'}
        title={title}
        description={description}
        actions={<>{extra}<Provenance insight={insight} toolId={toolId} query={toolQuery} /></>}
      />
      {body}
    </Card>
  );
}

// ---- small display helpers -----------------------------------------------------

export function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** "72%" or an em dash; never NaN. */
export function pct(value: unknown, digits = 0): string {
  const n = num(value);
  return n === null ? '—' : `${n.toFixed(digits).replace(/\.0+$/, '')}%`;
}

export function count(value: unknown): string {
  const n = num(value);
  return n === null ? '—' : n.toLocaleString();
}

export function money(value: unknown, currency = 'USD'): string {
  const n = num(value);
  if (n === null) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString()} ${currency}`;
  }
}

export function days(value: unknown): string {
  const n = num(value);
  if (n === null) return '—';
  const r = Math.round(n * 10) / 10;
  return `${r} day${r === 1 ? '' : 's'}`;
}

export function isEmptyList(value: unknown): boolean {
  return !Array.isArray(value) || value.length === 0;
}

/** A link to one application by its number in the tracker. */
export function AppLink({ num: n, children }: { num: number | string; children?: ReactNode }) {
  return <Link to={`/applications/${n}`} className="text-accent hover:underline">{children ?? `#${n}`}</Link>;
}

/** Fields a purpose-built layout did not use, shown with the generic viewer. */
export function Leftovers({ title = 'More detail', data }: { title?: string; data: Record<string, unknown> }) {
  const entries = Object.entries(data).filter(([, v]) => {
    if (v === null || v === undefined || v === '') return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') return Object.keys(v as object).length > 0;
    return true;
  });
  if (entries.length === 0) return null;
  return (
    <details className="mt-3 text-[13px]">
      <summary className="text-muted hover:text-ink">{title}</summary>
      <div className="mt-2 rounded-lg border border-line p-3"><DataView data={Object.fromEntries(entries)} /></div>
    </details>
  );
}

export function SmallSample({ children }: { children: ReactNode }) {
  return <Callout tone="warn" title="Too few applications to read much into this">{children}</Callout>;
}

export function Chip({ children, tone = 'neutral', title }: { children: ReactNode; tone?: Tone; title?: string }) {
  return <Badge tone={tone} title={title} className="font-normal">{children}</Badge>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 mt-4 text-[12px] font-semibold uppercase tracking-wider text-muted first:mt-0">{children}</h3>;
}
