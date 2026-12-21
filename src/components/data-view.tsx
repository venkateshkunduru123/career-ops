// Renders whatever JSON a script returns in a readable way: lists of records
// become tables, records become label/value rows, everything else is shown as-is.
// Purpose-built pages use their own layouts; this is the fallback that makes
// every script's output usable without one.
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cx, ExternalLink } from './ui.tsx';
import { safeHref } from '../lib/format.ts';

function label(key: string): string {
  return key.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function Scalar({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === '') return <span className="text-muted">—</span>;
  if (typeof value === 'boolean') return <span>{value ? 'Yes' : 'No'}</span>;
  if (typeof value === 'number') return <span className="tabular">{Number.isInteger(value) ? value.toLocaleString() : Math.round(value * 100) / 100}</span>;
  const text = String(value);
  const href = /^https?:\/\//.test(text) ? safeHref(text) : null;
  if (href) return <ExternalLink href={href} className="break-all">{text.length > 70 ? `${text.slice(0, 70)}…` : text}</ExternalLink>;
  return <span className="whitespace-pre-wrap break-words">{text}</span>;
}

function isScalar(v: unknown): boolean {
  return v === null || v === undefined || typeof v !== 'object';
}

function RecordTable({ rows }: { rows: Array<Record<string, unknown>> }) {
  const [limit, setLimit] = useState(100);
  const columns: string[] = [];
  for (const row of rows.slice(0, 200)) for (const key of Object.keys(row)) if (!columns.includes(key)) columns.push(key);
  const shown = rows.slice(0, limit);
  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c} className="border-b border-line bg-surface-2 px-2.5 py-1.5 text-left text-[11.5px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap">{label(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => (
              <tr key={i} className="hover:bg-surface-2/60">
                {columns.map((c) => (
                  <td key={c} className="border-b border-line px-2.5 py-1.5 align-top last:border-r-0">
                    {isScalar(row[c]) ? <Scalar value={row[c]} /> : <DataView data={row[c]} depth={3} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <button type="button" className="mt-2 text-[13px] text-accent hover:underline" onClick={() => setLimit((n) => n + 200)}>
          Show more ({rows.length - limit} hidden)
        </button>
      )}
    </div>
  );
}

function Section({ title, count, children, defaultOpen }: { title: string; count?: number; children: React.ReactNode; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-line py-2 last:border-b-0">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-1.5 text-left text-[13.5px] font-semibold">
        {open ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />}
        {title}
        {count !== undefined && <span className="tabular rounded-full bg-surface-2 px-1.5 text-[11.5px] font-normal text-muted">{count}</span>}
      </button>
      {open && <div className="mt-2 pl-5">{children}</div>}
    </div>
  );
}

export function DataView({ data, depth = 0, className }: { data: unknown; depth?: number; className?: string }) {
  if (isScalar(data)) return <Scalar value={data} />;
  if (Array.isArray(data)) {
    if (data.length === 0) return <span className="text-muted">None</span>;
    if (data.every(isPlainObject)) return <RecordTable rows={data as Array<Record<string, unknown>>} />;
    if (data.every(isScalar)) {
      return (
        <ul className={cx('list-disc space-y-0.5 pl-5', className)}>
          {data.slice(0, 300).map((item, i) => (
            <li key={i}><Scalar value={item} /></li>
          ))}
        </ul>
      );
    }
    return (
      <div className="space-y-2">
        {data.slice(0, 100).map((item, i) => (
          <div key={i} className="rounded-lg border border-line p-2"><DataView data={item} depth={depth + 1} /></div>
        ))}
      </div>
    );
  }
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length === 0) return <span className="text-muted">Empty</span>;
  const scalars = entries.filter(([, v]) => isScalar(v));
  const nested = entries.filter(([, v]) => !isScalar(v));
  return (
    <div className={className}>
      {scalars.length > 0 && (
        <dl className={cx('grid gap-x-6 gap-y-1.5 text-[13.5px]', depth === 0 ? 'sm:grid-cols-2' : '')}>
          {scalars.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="shrink-0 text-muted">{label(k)}</dt>
              <dd className="min-w-0 font-medium"><Scalar value={v} /></dd>
            </div>
          ))}
        </dl>
      )}
      {nested.length > 0 && (
        <div className={cx(scalars.length > 0 && 'mt-3')}>
          {nested.map(([k, v]) => (
            <Section key={k} title={label(k)} count={Array.isArray(v) ? v.length : undefined} defaultOpen={depth < 1}>
              <DataView data={v} depth={depth + 1} />
            </Section>
          ))}
        </div>
      )}
    </div>
  );
}
