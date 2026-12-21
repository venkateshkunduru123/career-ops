// Form controls the configuration editors need on top of the kit: lists of
// values, ordered multiple choice, small tables of rows and key/value maps.
import { ArrowDown, ArrowUp, Plus, Search, Trash2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, Checkbox, cx, IconButton, Input, Select } from '../../../components/ui.tsx';

/** Label + help for a control that is more than one input (a <label> would hijack its clicks). */
export function Group({ label, help, error, warning, children, className, dirty }: {
  label: ReactNode; help?: ReactNode; error?: ReactNode; warning?: ReactNode; children: ReactNode; className?: string; dirty?: boolean;
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center gap-1.5 text-[13px] font-medium text-ink-2">
        {label}
        {dirty && <span className="size-1.5 rounded-full bg-warn" title="Changed, not saved yet" />}
      </div>
      {children}
      {error && <div className="mt-1 text-[12.5px] text-danger">{error}</div>}
      {!error && warning && <div className="mt-1 text-[12.5px] text-warn">{warning}</div>}
      {help && <div className="mt-1 text-[12.5px] leading-snug text-muted">{help}</div>}
    </div>
  );
}

function splitEntries(text: string): string[] {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/** An editable list of short text values. */
export function ChipsInput({ values, onChange, placeholder, searchable, stack, tone = 'neutral', suggestions, ariaLabel }: {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  /** Show a filter box once the list is long. */
  searchable?: boolean;
  /** One value per line, with move up/down: for phrases and ordered lists. */
  stack?: boolean;
  tone?: 'neutral' | 'ok' | 'danger';
  suggestions?: string[];
  ariaLabel?: string;
}) {
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('');
  const [note, setNote] = useState('');

  const add = (raw: string) => {
    const incoming = splitEntries(raw);
    if (incoming.length === 0) return;
    const have = new Set(values);
    const fresh = incoming.filter((v) => !have.has(v) && have.add(v));
    setNote(fresh.length < incoming.length ? (incoming.length === 1 ? 'Already in the list.' : `${incoming.length - fresh.length} already in the list.`) : '');
    if (fresh.length) onChange([...values, ...fresh]);
    setText('');
  };
  const removeAt = (i: number) => onChange(values.filter((_v, idx) => idx !== i));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= values.length) return;
    const next = [...values];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const showFilter = searchable && values.length > 12;
  const needle = filter.trim().toLowerCase();
  const shown = values.map((v, i) => ({ v, i })).filter(({ v }) => !needle || v.toLowerCase().includes(needle));
  const unused = (suggestions ?? []).filter((s) => !values.includes(s));
  const chipTone = tone === 'ok' ? 'bg-ok-soft text-ok' : tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-ink';

  return (
    <div>
      {showFilter && (
        <div className="relative mb-2 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" aria-hidden />
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Filter ${values.length} entries`} className="pl-8" aria-label="Filter the list" />
        </div>
      )}
      {values.length === 0 ? (
        <div className="mb-2 text-[13px] text-muted">Nothing in this list yet.</div>
      ) : stack ? (
        <ul className="mb-2 divide-y divide-line rounded-lg border border-line bg-surface">
          {shown.map(({ v, i }) => (
            <li key={`${i}:${v}`} className="flex items-center gap-1 px-2.5 py-1">
              <span className="min-w-0 flex-1 break-words text-[13.5px]">{v}</span>
              <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-3.5" /></IconButton>
              <IconButton label="Move down" disabled={i === values.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-3.5" /></IconButton>
              <IconButton label={`Remove ${v}`} onClick={() => removeAt(i)}><X className="size-3.5" /></IconButton>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {shown.map(({ v, i }) => (
            <span key={`${i}:${v}`} className={cx('inline-flex max-w-full items-center gap-1 rounded-md py-0.5 pl-2 pr-1 text-[13px]', chipTone)}>
              <span className="break-all font-medium">{v.replace(/ $/, '␣')}</span>
              <button type="button" aria-label={`Remove ${v}`} title="Remove" onClick={() => removeAt(i)} className="rounded p-0.5 opacity-60 hover:bg-surface-3 hover:opacity-100">
                <X className="size-3" />
              </button>
            </span>
          ))}
          {needle && shown.length === 0 && <span className="text-[13px] text-muted">No entry contains "{filter}".</span>}
        </div>
      )}
      <div className="flex max-w-xl gap-2">
        <Input
          value={text}
          aria-label={ariaLabel ?? 'Add an entry'}
          placeholder={placeholder ?? 'Type and press Enter'}
          onChange={(e) => { setText(e.target.value); setNote(''); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(text);
            }
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            if (/\n/.test(pasted)) {
              e.preventDefault();
              add(pasted);
            }
          }}
        />
        <Button icon={<Plus className="size-4" />} disabled={!text.trim()} onClick={() => add(text)}>Add</Button>
      </div>
      {note && <div className="mt-1 text-[12.5px] text-muted">{note}</div>}
      {unused.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
          Suggestions:
          {unused.slice(0, 12).map((s) => (
            <button key={s} type="button" onClick={() => onChange([...values, s])} className="rounded-md border border-dashed border-line-strong px-1.5 py-0.5 text-ink-2 hover:border-accent hover:text-accent">
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export type Choice = { value: string; label: string; description?: string };

/** Pick several of a fixed set. With `ordered`, the picked ones can be put in order. */
export function MultiPick({ values, onChange, options, ordered, firstLabel }: {
  values: string[]; onChange: (next: string[]) => void; options: Choice[]; ordered?: boolean; firstLabel?: string;
}) {
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  if (!ordered) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = values.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              title={o.description}
              onClick={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
              className={cx('rounded-lg border px-2.5 py-1 text-[13px] font-medium transition-colors', on ? 'border-accent bg-accent-soft text-accent-soft-ink' : 'border-line-strong bg-surface text-ink-2 hover:bg-surface-2')}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= values.length) return;
    const next = [...values];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const rest = options.filter((o) => !values.includes(o.value));
  return (
    <div>
      {values.length > 0 && (
        <ol className="mb-2 max-w-md divide-y divide-line rounded-lg border border-line bg-surface">
          {values.map((v, i) => (
            <li key={v} className="flex items-center gap-1 px-2.5 py-1">
              <span className="tabular w-5 text-[12.5px] text-muted">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate text-[13.5px]">
                {labelOf(v)}
                {i === 0 && firstLabel && <span className="ml-2 text-[12px] text-muted">{firstLabel}</span>}
              </span>
              <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-3.5" /></IconButton>
              <IconButton label="Move down" disabled={i === values.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-3.5" /></IconButton>
              <IconButton label={`Remove ${labelOf(v)}`} onClick={() => onChange(values.filter((x) => x !== v))}><X className="size-3.5" /></IconButton>
            </li>
          ))}
        </ol>
      )}
      {rest.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {rest.map((o) => (
            <button key={o.value} type="button" onClick={() => onChange([...values, o.value])} className="rounded-md border border-dashed border-line-strong px-2 py-0.5 text-[13px] text-ink-2 hover:border-accent hover:text-accent">
              + {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export type RowColumn = {
  key: string;
  label: string;
  kind?: 'text' | 'enum' | 'bool';
  options?: Choice[];
  placeholder?: string;
  required?: boolean;
  /** CSS grid track, e.g. "1fr" or "140px". */
  width?: string;
};

/** A row being edited. `__i` is its position in the saved file; new rows have none. */
export type Row = { __i?: number; [key: string]: any };

export function RowsEditor({ rows, onChange, columns, addLabel, searchable, emptyText }: {
  rows: Row[]; onChange: (next: Row[]) => void; columns: RowColumn[]; addLabel: string; searchable?: boolean; emptyText?: string;
}) {
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLowerCase();
  const template = `${columns.map((c) => c.width ?? '1fr').join(' ')} 32px`;
  const update = (i: number, key: string, value: unknown) => onChange(rows.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)));
  const shown = rows
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => !needle || columns.some((c) => String(row[c.key] ?? '').toLowerCase().includes(needle)));
  return (
    <div>
      {searchable && rows.length > 8 && (
        <div className="relative mb-2 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" aria-hidden />
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Filter ${rows.length} rows`} className="pl-8" aria-label="Filter rows" />
        </div>
      )}
      {rows.length === 0 ? (
        <div className="mb-2 text-[13px] text-muted">{emptyText ?? 'No rows yet.'}</div>
      ) : (
        <div className="mb-2 overflow-x-auto">
          <div className="min-w-[560px]">
            <div className="grid gap-2 px-0.5 pb-1 text-[12px] font-semibold uppercase tracking-wide text-muted" style={{ gridTemplateColumns: template }}>
              {columns.map((c) => <div key={c.key}>{c.label}{c.required && <span className="text-danger"> *</span>}</div>)}
              <div />
            </div>
            <div className="space-y-1.5">
              {shown.map(({ row, i }) => (
                <div key={row.__i !== undefined ? `o${row.__i}` : `n${i}`} className="grid items-center gap-2" style={{ gridTemplateColumns: template }}>
                  {columns.map((c) => {
                    const value = row[c.key];
                    if (c.kind === 'bool') {
                      return <div key={c.key}><Checkbox checked={value !== false} onChange={(v) => update(i, c.key, v)} label={<span className="sr-only">{c.label}</span>} /></div>;
                    }
                    if (c.kind === 'enum') {
                      return (
                        <Select key={c.key} value={typeof value === 'string' ? value : ''} aria-label={c.label} onChange={(e) => update(i, c.key, e.target.value)}>
                          <option value="">Not set</option>
                          {(c.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </Select>
                      );
                    }
                    const missing = c.required && !String(value ?? '').trim();
                    return (
                      <Input
                        key={c.key}
                        value={value === undefined || value === null ? '' : String(value)}
                        aria-label={c.label}
                        placeholder={c.placeholder}
                        className={missing ? 'border-danger' : undefined}
                        onChange={(e) => update(i, c.key, e.target.value)}
                      />
                    );
                  })}
                  <IconButton label="Remove this row" onClick={() => onChange(rows.filter((_r, idx) => idx !== i))}><Trash2 className="size-4" /></IconButton>
                </div>
              ))}
              {needle && shown.length === 0 && <div className="text-[13px] text-muted">No row contains "{filter}".</div>}
            </div>
          </div>
        </div>
      )}
      <Button size="sm" icon={<Plus className="size-4" />} onClick={() => { setFilter(''); onChange([...rows, {}]); }}>{addLabel}</Button>
    </div>
  );
}

export type KvRow = { k: string; v: string };

/** A small map of name -> number (for example one salary floor per currency). */
export function KvEditor({ rows, onChange, keyLabel, valueLabel, keyPlaceholder, valuePlaceholder, addLabel }: {
  rows: KvRow[]; onChange: (next: KvRow[]) => void; keyLabel: string; valueLabel: string; keyPlaceholder?: string; valuePlaceholder?: string; addLabel: string;
}) {
  const update = (i: number, patch: Partial<KvRow>) => onChange(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  return (
    <div>
      {rows.length > 0 && (
        <div className="mb-2 max-w-md space-y-1.5">
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-[110px_1fr_32px] items-center gap-2">
              <Input value={row.k} aria-label={keyLabel} placeholder={keyPlaceholder} onChange={(e) => update(i, { k: e.target.value.toUpperCase() })} />
              <Input value={row.v} type="number" aria-label={valueLabel} placeholder={valuePlaceholder} onChange={(e) => update(i, { v: e.target.value })} />
              <IconButton label="Remove" onClick={() => onChange(rows.filter((_r, idx) => idx !== i))}><Trash2 className="size-4" /></IconButton>
            </div>
          ))}
        </div>
      )}
      <Button size="sm" icon={<Plus className="size-4" />} onClick={() => onChange([...rows, { k: '', v: '' }])}>{addLabel}</Button>
    </div>
  );
}
