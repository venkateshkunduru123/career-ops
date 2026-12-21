// The form engine behind the Profile and Scanner configuration pages.
//
// A page is a list of tabs, a tab a list of sections, a section a list of
// field definitions. Each field names a path in the YAML file. Edits are kept
// as a sparse set of overrides on top of what is on disk, and a save sends one
// small edit per changed field, so untouched lines of the file never move.
import { RotateCcw, Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { FileEditor } from '../../../components/file-editor.tsx';
import { useToast } from '../../../components/toast.tsx';
import {
  Badge, Button, Callout, Card, CardHeader, cx, EmptyState, ErrorBlock, Field, Input, LoadingBlock, Mono, PageHeader, Select, Switch, Tabs, Textarea,
} from '../../../components/ui.tsx';
import { api } from '../../../lib/api.ts';
import { plural, timeAgo } from '../../../lib/format.ts';
import { invalidateData } from '../../../lib/queries.ts';
import {
  configKey, describeIssuePath, getIn, pathKey, sameValue, useConfig, useSaver,
  type ConfigKind, type ConfigPayload, type Issue, type Op, type OrderHints, type PathSeg, type Saver,
} from './api.ts';
import { ChipsInput, Group, KvEditor, MultiPick, RowsEditor, type Choice, type KvRow, type Row, type RowColumn } from './controls.tsx';

// ---- field definitions --------------------------------------------------------

type Base = {
  path: PathSeg[];
  label: string;
  help?: ReactNode;
  placeholder?: string;
  /** Clearing writes an empty value instead of removing the key (the example file ships it empty). */
  keepEmpty?: boolean;
  /** Take the full width of the section. */
  wide?: boolean;
  /** Extra check on the edited value; return a message to block the save. */
  check?: (value: any) => string | null;
  /** A caution shown under the field; does not block the save. */
  caution?: (value: any) => string | null;
};

export type FieldDef =
  | (Base & { kind: 'text'; input?: 'text' | 'email' | 'url' | 'tel'; suggestions?: string[] })
  | (Base & { kind: 'textarea'; rows?: number })
  | (Base & { kind: 'number'; min?: number; max?: number; step?: number; integer?: boolean; fallback?: number | string })
  | (Base & { kind: 'bool'; fallback?: boolean })
  | (Base & { kind: 'enum'; options: Choice[]; fallback?: string; allowOther?: boolean })
  | (Base & { kind: 'choice'; options: Choice[]; fallback?: string })
  | (Base & { kind: 'chips'; searchable?: boolean; stack?: boolean; tone?: 'neutral' | 'ok' | 'danger'; suggestions?: string[] })
  | (Base & { kind: 'multi'; options: Choice[]; ordered?: boolean; firstLabel?: string; scalarWhenSingle?: boolean })
  | (Base & { kind: 'rows'; columns: RowColumn[]; addLabel: string; searchable?: boolean; emptyText?: string })
  | (Base & { kind: 'kv'; keyLabel: string; valueLabel: string; keyPlaceholder?: string; valuePlaceholder?: string; addLabel: string });

export type Section = { title: string; description?: ReactNode; fields: FieldDef[]; intro?: ReactNode };
export type TabDef = {
  id: string;
  label: string;
  sections?: Section[];
  /** A tab that is not a plain form. */
  render?: (ctx: TabContext) => ReactNode;
  /** Shown above the sections. */
  intro?: (ctx: TabContext) => ReactNode;
  /** Top-level keys this tab edits without field definitions (for the "not shown" list). */
  covers?: string[];
};
export type TabContext = { cfg: ConfigPayload; saver: Saver; kind: ConfigKind };

// ---- reading and writing field values ------------------------------------------

function asList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((v) => v !== null && v !== undefined && typeof v !== 'object').map(String);
  if (typeof raw === 'string' && raw !== '') return [raw];
  return [];
}

/** The value a control shows for what is in the file. */
export function readField(def: FieldDef, data: unknown): any {
  const raw = getIn(data, def.path);
  switch (def.kind) {
    case 'number':
      return typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : '';
    case 'bool':
      return typeof raw === 'boolean' ? raw : undefined;
    case 'chips':
    case 'multi':
      return asList(raw);
    case 'rows':
      return Array.isArray(raw) ? raw.map((r, i) => ({ ...(r && typeof r === 'object' ? r : {}), __i: i })) : [];
    case 'kv':
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw).map(([k, v]) => ({ k, v: v === null || v === undefined ? '' : String(v) })) : [];
    default:
      return raw === undefined || raw === null || typeof raw === 'object' ? '' : String(raw);
  }
}

function cellOps(base: PathSeg[], col: RowColumn, before: unknown, after: unknown): Op[] {
  if (col.kind === 'bool') {
    const next = after !== false;
    const prev = before === undefined ? undefined : before !== false;
    if (prev === next) return [];
    // An entry without the key counts as on; only write it when it is switched off or was written before.
    if (before === undefined && next) return [];
    return [{ op: 'set', path: [...base, col.key], value: next }];
  }
  const text = after === undefined || after === null ? '' : String(after).trim();
  const prev = before === undefined || before === null ? '' : String(before);
  if (text === prev.trim()) return [];
  if (text === '') return before === undefined ? [] : [{ op: 'delete', path: [...base, col.key], prune: false }];
  return [{ op: 'set', path: [...base, col.key], value: text }];
}

/** The edits that turn what is in the file into the edited value of one field. */
export function fieldOps(def: FieldDef, data: unknown, value: any): Op[] {
  const raw = getIn(data, def.path);
  const had = raw !== undefined && raw !== null;
  const clear = (): Op[] => (had ? [{ op: 'delete', path: def.path }] : []);
  switch (def.kind) {
    case 'text':
    case 'textarea':
    case 'enum':
    case 'choice': {
      const text = def.kind === 'textarea' ? String(value ?? '').replace(/\s+$/, '') : String(value ?? '').trim();
      if (text === '') {
        if (def.keepEmpty) return raw === '' ? [] : [{ op: 'set', path: def.path, value: '' }];
        return clear();
      }
      return [{ op: 'set', path: def.path, value: text }];
    }
    case 'number':
      return value === '' || value === undefined || Number.isNaN(Number(value)) ? clear() : [{ op: 'set', path: def.path, value: Number(value) }];
    case 'bool':
      return value === undefined ? clear() : [{ op: 'set', path: def.path, value: Boolean(value) }];
    case 'chips':
    case 'multi': {
      const list = value as string[];
      if (list.length === 0) return def.keepEmpty ? [{ op: 'list', path: def.path, value: [] }] : clear();
      if (def.kind === 'multi' && def.scalarWhenSingle && list.length === 1) return [{ op: 'set', path: def.path, value: list[0] }];
      return Array.isArray(raw) ? [{ op: 'list', path: def.path, value: list }] : [{ op: 'set', path: def.path, value: list }];
    }
    case 'rows': {
      const original: any[] = Array.isArray(raw) ? raw : [];
      const rows = (value as Row[]).filter((r) => r.__i !== undefined || def.columns.some((c) => c.kind !== 'bool' && String(r[c.key] ?? '').trim() !== ''));
      const kept = rows.filter((r) => r.__i !== undefined);
      const fresh = rows.filter((r) => r.__i === undefined);
      if (rows.length === 0) return clear();
      const ops: Op[] = [];
      const keptIndexes = new Set(kept.map((r) => r.__i));
      for (let i = original.length - 1; i >= 0; i--) if (!keptIndexes.has(i)) ops.push({ op: 'remove', path: [...def.path, i] });
      kept.forEach((row, position) => {
        const before = original[row.__i!] ?? {};
        for (const col of def.columns) ops.push(...cellOps([...def.path, position], col, before[col.key], row[col.key]));
      });
      for (const row of fresh) {
        const entry: Record<string, unknown> = {};
        for (const col of def.columns) {
          if (col.kind === 'bool') {
            if (row[col.key] !== undefined) entry[col.key] = row[col.key] !== false;
          } else if (String(row[col.key] ?? '').trim() !== '') entry[col.key] = String(row[col.key]).trim();
        }
        ops.push({ op: 'insert', path: def.path, value: entry });
      }
      return ops;
    }
    case 'kv': {
      const before: Record<string, unknown> = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const rows = (value as KvRow[]).filter((r) => r.k.trim() !== '' && r.v !== '' && !Number.isNaN(Number(r.v)));
      const ops: Op[] = [];
      const names = new Set(rows.map((r) => r.k.trim()));
      for (const key of Object.keys(before)) if (!names.has(key)) ops.push({ op: 'delete', path: [...def.path, key] });
      for (const row of rows) {
        if (before[row.k.trim()] !== Number(row.v)) ops.push({ op: 'set', path: [...def.path, row.k.trim()], value: Number(row.v) });
      }
      return ops;
    }
    default:
      return [];
  }
}

/** A message when the edited value cannot be saved. */
export function fieldError(def: FieldDef, value: any): string | null {
  if (def.kind === 'number' && value !== '' && value !== undefined) {
    const n = Number(value);
    if (Number.isNaN(n)) return 'Enter a number.';
    if (def.integer && !Number.isInteger(n)) return 'Enter a whole number.';
    if (def.min !== undefined && n < def.min) return `Must be at least ${def.min}.`;
    if (def.max !== undefined && n > def.max) return `Must be at most ${def.max}.`;
  }
  if (def.kind === 'text' && def.input === 'url' && value && !/^https?:\/\/\S+$/i.test(String(value).trim())) return 'Enter a full web address starting with http:// or https://.';
  if (def.kind === 'rows') {
    for (const row of value as Row[]) {
      const blank = def.columns.every((c) => c.kind === 'bool' || String(row[c.key] ?? '').trim() === '');
      if (blank && row.__i === undefined) continue;
      const missing = def.columns.find((c) => c.required && String(row[c.key] ?? '').trim() === '');
      if (missing) return `Every row needs a ${missing.label.toLowerCase()}.`;
    }
  }
  if (def.kind === 'kv') {
    const names = (value as KvRow[]).map((r) => r.k.trim()).filter(Boolean);
    if (new Set(names).size !== names.length) return 'Each name can appear only once.';
  }
  return def.check ? def.check(value) : null;
}

/** Key order per mapping, taken from the order fields are declared in. */
export function orderHints(tabs: TabDef[]): OrderHints {
  const out: OrderHints = {};
  const note = (parent: string, key: string) => {
    const list = (out[parent] ??= []);
    if (!list.includes(key)) list.push(key);
  };
  for (const tab of tabs) {
    for (const section of tab.sections ?? []) {
      for (const def of section.fields) {
        def.path.forEach((seg, i) => {
          if (typeof seg === 'string') note(def.path.slice(0, i).map((s) => (typeof s === 'number' ? '*' : s)).join('.'), seg);
        });
        if (def.kind === 'rows') for (const col of def.columns) note(`${pathKey(def.path)}.*`, col.key);
      }
    }
  }
  return out;
}

// ---- draft ------------------------------------------------------------------------

export type Draft = {
  value: (def: FieldDef) => any;
  set: (def: FieldDef, value: any) => void;
  dirty: (def: FieldDef) => boolean;
  reset: (defs: FieldDef[]) => void;
};

export function useDraft(data: unknown): Draft {
  const [overrides, setOverrides] = useState<Record<string, any>>({});
  const value = useCallback((def: FieldDef) => (pathKey(def.path) in overrides ? overrides[pathKey(def.path)] : readField(def, data)), [overrides, data]);
  const set = useCallback((def: FieldDef, next: any) => setOverrides((cur) => ({ ...cur, [pathKey(def.path)]: next })), []);
  const dirty = useCallback(
    (def: FieldDef) => {
      const key = pathKey(def.path);
      if (!(key in overrides)) return false;
      return fieldOps(def, data, overrides[key]).length > 0 && !sameValue(overrides[key], readField(def, data));
    },
    [overrides, data],
  );
  const reset = useCallback((defs: FieldDef[]) => {
    setOverrides((cur) => {
      const next = { ...cur };
      for (const def of defs) delete next[pathKey(def.path)];
      return next;
    });
  }, []);
  return useMemo(() => ({ value, set, dirty, reset }), [value, set, dirty, reset]);
}

// ---- one field -----------------------------------------------------------------------

function issueFor(def: FieldDef, issues: Issue[]): Issue | undefined {
  const key = pathKey(def.path);
  return issues.find((i) => i.path !== null && (i.path === key || i.path.startsWith(`${key}.`) || i.path.startsWith(`${key}[`)));
}

function DirtyDot() {
  return <span className="ml-1.5 inline-block size-1.5 rounded-full bg-warn align-middle" title="Changed, not saved yet" />;
}

function FieldView({ def, draft, issues }: { def: FieldDef; draft: Draft; issues: Issue[] }) {
  const value = draft.value(def);
  const dirty = draft.dirty(def);
  const issue = issueFor(def, issues);
  const problem = fieldError(def, value) ?? (issue && !dirty && issue.level === 'error' ? issue.message : null);
  const caution = def.caution?.(value) ?? (issue && !dirty && issue.level !== 'error' ? issue.message : null);
  const label = <>{def.label}{dirty && <DirtyDot />}</>;
  const help = caution ? <><span className="text-warn">{caution}</span>{def.help ? <> {def.help}</> : null}</> : def.help;
  const span = def.wide ?? ['textarea', 'chips', 'rows', 'choice', 'kv'].includes(def.kind) ? 'md:col-span-2' : undefined;
  const listId = `dl-${pathKey(def.path)}`;

  switch (def.kind) {
    case 'text':
      return (
        <Field label={label} help={help} error={problem} className={span}>
          <Input type={def.input === 'url' ? 'text' : def.input ?? 'text'} value={value} placeholder={def.placeholder} list={def.suggestions ? listId : undefined} onChange={(e) => draft.set(def, e.target.value)} />
          {def.suggestions && <datalist id={listId}>{def.suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
        </Field>
      );
    case 'textarea':
      return (
        <Field label={label} help={help} error={problem} className={span}>
          <Textarea rows={def.rows ?? 3} value={value} placeholder={def.placeholder} onChange={(e) => draft.set(def, e.target.value)} />
        </Field>
      );
    case 'number':
      return (
        <Field label={label} help={help} error={problem} className={span}>
          <Input
            type="number"
            value={value}
            min={def.min}
            max={def.max}
            step={def.step ?? (def.integer ? 1 : 'any')}
            placeholder={def.placeholder ?? (def.fallback !== undefined ? `Not set (uses ${def.fallback})` : 'Not set')}
            onChange={(e) => draft.set(def, e.target.value === '' ? '' : Number(e.target.value))}
          />
        </Field>
      );
    case 'enum': {
      const known = def.options.some((o) => o.value === value);
      const fallbackLabel = def.options.find((o) => o.value === def.fallback)?.label ?? def.fallback;
      return (
        <Field label={label} help={help} error={problem} className={span}>
          <Select value={value} onChange={(e) => draft.set(def, e.target.value)}>
            <option value="">{def.fallback !== undefined ? `Not set (uses ${fallbackLabel})` : 'Not set'}</option>
            {def.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            {value !== '' && !known && <option value={value}>{value} (in your file)</option>}
          </Select>
        </Field>
      );
    }
    case 'choice':
      return (
        <Group label={def.label} dirty={dirty} help={help} error={problem} className={span}>
          <div className="grid gap-2 md:grid-cols-3" role="radiogroup" aria-label={def.label}>
            {def.options.map((o) => {
              const on = (value || def.fallback) === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => draft.set(def, o.value)}
                  className={cx('flex flex-col justify-start rounded-xl border px-3 py-2.5 text-left transition-colors', on ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface hover:bg-surface-2')}
                >
                  <div className={cx('text-[13.5px] font-semibold', on && 'text-accent-soft-ink')}>
                    {o.label}
                    {value === '' && def.fallback === o.value && <span className="ml-2 text-[12px] font-normal text-muted">default, not written</span>}
                  </div>
                  {o.description && <div className="mt-0.5 text-[12.5px] leading-snug text-muted">{o.description}</div>}
                </button>
              );
            })}
          </div>
        </Group>
      );
    case 'bool': {
      if (def.fallback === undefined) {
        return (
          <Field label={label} help={help} error={problem} className={span}>
            <Select value={value === undefined ? '' : value ? 'yes' : 'no'} onChange={(e) => draft.set(def, e.target.value === '' ? undefined : e.target.value === 'yes')}>
              <option value="">Not set</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </Field>
        );
      }
      return (
        <div className={cx('self-start', span)}>
          <Switch
            checked={value ?? def.fallback}
            onChange={(next) => draft.set(def, next)}
            label={label}
            description={
              <>
                {help}
                {value === undefined ? (
                  <span className="block text-[12px]">Not set in your file: the default ({def.fallback ? 'on' : 'off'}) applies.</span>
                ) : (
                  <button type="button" className="block text-[12px] text-accent hover:underline" onClick={() => draft.set(def, undefined)}>
                    Remove from the file (use the default: {def.fallback ? 'on' : 'off'})
                  </button>
                )}
                {problem && <span className="block text-danger">{problem}</span>}
              </>
            }
          />
        </div>
      );
    }
    case 'chips':
      return (
        <Group label={def.label} dirty={dirty} help={def.help} error={problem} warning={caution} className={span}>
          <ChipsInput values={value} onChange={(next) => draft.set(def, next)} placeholder={def.placeholder} searchable={def.searchable} stack={def.stack} tone={def.tone} suggestions={def.suggestions} ariaLabel={`Add to ${def.label}`} />
        </Group>
      );
    case 'multi':
      return (
        <Group label={def.label} dirty={dirty} help={def.help} error={problem} warning={caution} className={def.wide ? 'md:col-span-2' : undefined}>
          <MultiPick values={value} onChange={(next) => draft.set(def, next)} options={def.options} ordered={def.ordered} firstLabel={def.firstLabel} />
        </Group>
      );
    case 'rows':
      return (
        <Group label={def.label} dirty={dirty} help={def.help} error={problem} warning={caution} className={span}>
          <RowsEditor rows={value} onChange={(next) => draft.set(def, next)} columns={def.columns} addLabel={def.addLabel} searchable={def.searchable} emptyText={def.emptyText} />
        </Group>
      );
    case 'kv':
      return (
        <Group label={def.label} dirty={dirty} help={def.help} error={problem} warning={caution} className={span}>
          <KvEditor rows={value} onChange={(next) => draft.set(def, next)} keyLabel={def.keyLabel} valueLabel={def.valueLabel} keyPlaceholder={def.keyPlaceholder} valuePlaceholder={def.valuePlaceholder} addLabel={def.addLabel} />
        </Group>
      );
    default:
      return null;
  }
}

// ---- a tab of sections with its save bar ------------------------------------------------

function FormTab({ tab, ctx, draft, hints }: { tab: TabDef; ctx: TabContext; draft: Draft; hints: OrderHints }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { cfg, saver } = ctx;
  const fields = useMemo(() => (tab.sections ?? []).flatMap((s) => s.fields), [tab]);
  const changed = fields.filter((f) => draft.dirty(f));
  const invalid = changed.filter((f) => fieldError(f, draft.value(f)));

  const save = async () => {
    const ops = changed.flatMap((f) => fieldOps(f, cfg.data, draft.value(f)));
    const next = await saver.save(ops, hints);
    if (!next) return;
    draft.reset(fields);
    const errors = next.issues.filter((i) => i.level === 'error').length;
    if (errors) toast.info(`Saved. career-ops reports ${plural(errors, 'problem')} with this file: see the top of the page.`);
    else toast.ok(next.minimal === false ? 'Saved. The file had to be reformatted to apply this change; its comments are kept.' : 'Saved');
    void qc.invalidateQueries({ queryKey: ['tool'] });
  };

  return (
    <div>
      {tab.intro?.(ctx)}
      {(tab.sections ?? []).map((section) => (
        <Card key={section.title} className="mb-4">
          <CardHeader title={section.title} description={section.description} />
          {section.intro}
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
            {section.fields.map((def) => <FieldView key={pathKey(def.path)} def={def} draft={draft} issues={cfg.issues} />)}
          </div>
        </Card>
      ))}
      <div className="sticky bottom-0 z-10 -mx-6 border-t border-line bg-surface/95 px-6 py-3 backdrop-blur">
        {saver.problem && (
          <Callout
            tone={saver.problem.conflict ? 'warn' : 'danger'}
            className="mb-2"
            title={saver.problem.conflict ? 'The file changed on disk' : 'Not saved'}
            actions={
              saver.problem.conflict ? (
                <Button size="sm" onClick={() => { saver.clearProblem(); void qc.invalidateQueries({ queryKey: configKey(ctx.kind) }); }}>Load the new version</Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={saver.clearProblem}>Dismiss</Button>
              )
            }
          >
            {saver.problem.message}
            {saver.problem.conflict && ' Your edits on this page are kept: load the new version, then save again.'}
          </Callout>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {changed.length === 0 ? (
            <span className="text-[13px] text-muted">No unsaved changes on this tab.</span>
          ) : (
            <Badge tone="warn">{plural(changed.length, 'unsaved change')}</Badge>
          )}
          {invalid.length > 0 && <span className="text-[13px] text-danger">Fix {invalid.map((f) => f.label).join(', ')} before saving.</span>}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" icon={<RotateCcw className="size-4" />} disabled={changed.length === 0 || saver.saving} onClick={() => draft.reset(fields)}>Discard</Button>
            <Button variant="primary" icon={<Save className="size-4" />} loading={saver.saving} disabled={changed.length === 0 || invalid.length > 0} onClick={() => void save()}>Save changes</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- what the file holds that no form shows ---------------------------------------------

/** Paths present in the file that no field edits. */
export function uncoveredPaths(data: unknown, tabs: TabDef[]): string[] {
  const exact = new Set<string>();
  for (const tab of tabs) {
    for (const key of tab.covers ?? []) exact.add(key);
    for (const section of tab.sections ?? []) for (const def of section.fields) exact.add(pathKey(def.path));
  }
  const prefixes = [...exact];
  const out: string[] = [];
  const walk = (value: unknown, path: string[]) => {
    const key = path.join('.');
    if (exact.has(key)) return;
    const inside = prefixes.some((p) => p.startsWith(`${key}.`));
    if (inside && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value)) walk(v, [...path, k]);
      return;
    }
    out.push(key);
  };
  if (data && typeof data === 'object' && !Array.isArray(data)) for (const [k, v] of Object.entries(data)) walk(v, [k]);
  return out;
}

function summarize(value: unknown): string {
  if (Array.isArray(value)) return plural(value.length, 'entry', 'entries');
  if (value && typeof value === 'object') return plural(Object.keys(value).length, 'setting');
  const text = String(value);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

function AdvancedTab({ cfg, tabs, fileId, notes }: { cfg: ConfigPayload; tabs: TabDef[]; fileId: string; notes?: Record<string, string> }) {
  const hidden = uncoveredPaths(cfg.data, tabs);
  return (
    <div>
      {!cfg.parseError && <Card className="mb-4">
        <CardHeader
          title="Settings that have no form"
          description="Everything in the file is listed somewhere: either on one of the other tabs, or here. These are edited in the text editor below."
        />
        {hidden.length === 0 ? (
          <div className="text-[13.5px] text-muted">Every setting in your file has a form on one of the other tabs.</div>
        ) : (
          <ul className="divide-y divide-line">
            {hidden.map((key) => (
              <li key={key} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 text-[13.5px]">
                <Mono>{key}</Mono>
                <span className="text-muted">{summarize(getIn(cfg.data, key.split('.')))}</span>
                {notes?.[key.split('.')[0]] && <span className="text-[12.5px] text-muted">· {notes[key.split('.')[0]]}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>}
      <FileEditor path={cfg.path} fileId={fileId} height="calc(100vh - 220px)" />
    </div>
  );
}

// ---- the page shell --------------------------------------------------------------------------

function IssuesPanel({ cfg }: { cfg: ConfigPayload }) {
  const errors = cfg.issues.filter((i) => i.level === 'error');
  const warnings = cfg.issues.filter((i) => i.level !== 'error');
  const [open, setOpen] = useState(false);
  if (cfg.issues.length === 0) return null;
  const list = (items: Issue[]) => (
    <ul className="mt-1 list-disc space-y-0.5 pl-4">
      {items.slice(0, open ? 200 : 4).map((issue, i) => {
        const where = describeIssuePath(issue.path, cfg.data);
        return <li key={i}>{where && <span className="font-medium text-ink">{where}: </span>}{issue.message}</li>;
      })}
      {items.length > 4 && (
        <li className="list-none">
          <button type="button" className="text-accent hover:underline" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${items.length}`}</button>
        </li>
      )}
    </ul>
  );
  return (
    <div className="mb-4 space-y-2">
      {errors.length > 0 && (
        <Callout tone="danger" title={`career-ops found ${plural(errors.length, 'problem')} in this file`}>
          These settings are wrong or ignored until fixed.
          {list(errors)}
        </Callout>
      )}
      {warnings.length > 0 && (
        <Callout tone="warn" title={plural(warnings.length, 'thing')+ ' to check'}>
          {list(warnings)}
        </Callout>
      )}
    </div>
  );
}

export function ConfigPage({ kind, title, description, basePath, tabs, fileId, missing, advancedNotes, actions }: {
  kind: ConfigKind;
  title: string;
  description: ReactNode;
  /** Route of the page, e.g. "/settings/profile"; the tab id follows it. */
  basePath: string;
  tabs: (cfg: ConfigPayload) => TabDef[];
  fileId: string;
  /** What to say when the file does not exist yet. */
  missing: ReactNode;
  advancedNotes?: Record<string, string>;
  actions?: ReactNode;
}) {
  const query = useConfig(kind);
  if (query.isLoading) return <LoadingBlock />;
  if (query.error || !query.data) {
    return (
      <div>
        <PageHeader title={title} description={description} />
        <ErrorBlock error={query.error ?? new Error('No data.')} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  return <LoadedPage cfg={query.data} kind={kind} title={title} description={description} basePath={basePath} tabsFor={tabs} fileId={fileId} missing={missing} advancedNotes={advancedNotes} actions={actions} />;
}

function LoadedPage({ cfg, kind, title, description, basePath, tabsFor, fileId, missing, advancedNotes, actions }: {
  cfg: ConfigPayload; kind: ConfigKind; title: string; description: ReactNode; basePath: string; tabsFor: (cfg: ConfigPayload) => TabDef[];
  fileId: string; missing: ReactNode; advancedNotes?: Record<string, string>; actions?: ReactNode;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const saver = useSaver(kind);
  const draft = useDraft(cfg.data);
  const [creating, setCreating] = useState(false);
  // The option lists inside the tabs depend only on reference data, not on every keystroke.
  const tabs = useMemo(() => tabsFor(cfg), [tabsFor, cfg.extra]); // eslint-disable-line react-hooks/exhaustive-deps
  const hints = useMemo(() => orderHints(tabs), [tabs]);
  const allTabs = [...tabs.map((t) => ({ value: t.id, label: t.label })), { value: 'advanced', label: 'Advanced' }];
  const requested = (params['*'] ?? '').split('/')[0];
  const active = cfg.parseError ? 'advanced' : allTabs.some((t) => t.value === requested) ? requested : allTabs[0].value;
  const anyDirty = tabs.some((t) => (t.sections ?? []).some((s) => s.fields.some((f) => draft.dirty(f))));

  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  const create = async () => {
    setCreating(true);
    try {
      await api.post('/files/create', { id: fileId });
      toast.ok('Created from the example. Replace the sample values with your own.');
      await qc.invalidateQueries({ queryKey: configKey(kind) });
      invalidateData(qc);
    } catch (err) {
      toast.error(err);
    } finally {
      setCreating(false);
    }
  };

  const header = (
    <PageHeader
      title={title}
      description={description}
      actions={
        <>
          {cfg.exists && <span className="text-[12.5px] text-muted"><span className="font-mono">{cfg.path}</span> · saved {timeAgo(cfg.mtime)}</span>}
          {cfg.exists && !cfg.parseError && (cfg.issuesPending ? <Badge>Checking…</Badge> : cfg.issues.some((i) => i.level === 'error') ? <Badge tone="danger">Has problems</Badge> : <Badge tone="ok">Checked by career-ops</Badge>)}
          {actions}
        </>
      }
    />
  );

  if (!cfg.exists) {
    return (
      <div>
        {header}
        <EmptyState title={`${title} is not set up yet`} action={<Button variant="primary" loading={creating} onClick={() => void create()}>Create it from the example</Button>}>
          {missing}
        </EmptyState>
      </div>
    );
  }

  const ctx: TabContext = { cfg, saver, kind };
  const tab = tabs.find((t) => t.id === active);
  return (
    <div>
      {header}
      {cfg.parseError && (
        <Callout tone="danger" className="mb-4" title="The file has a syntax error, so the forms are switched off">
          {cfg.parseError} Fix it in the editor below (History can bring back an earlier version), then the forms come back.
        </Callout>
      )}
      <IssuesPanel cfg={cfg} />
      <Tabs
        className="mb-4"
        value={active}
        onChange={(next) => navigate(`${basePath}/${next}`)}
        tabs={allTabs.map((t) => {
          const def = tabs.find((x) => x.id === t.value);
          const dirty = def ? (def.sections ?? []).some((s) => s.fields.some((f) => draft.dirty(f))) : false;
          return { value: t.value, label: dirty ? <>{t.label}<span className="size-1.5 rounded-full bg-warn" title="Unsaved changes" /></> : t.label };
        })}
      />
      {active === 'advanced' || !tab ? (
        <AdvancedTab cfg={cfg} tabs={tabs} fileId={fileId} notes={advancedNotes} />
      ) : tab.render ? (
        tab.render(ctx)
      ) : (
        <FormTab tab={tab} ctx={ctx} draft={draft} hints={hints} />
      )}
    </div>
  );
}
