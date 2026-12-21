// The Companies tab of the scanner configuration: tracked companies and job
// boards as searchable tables. Every action is saved at once as a small edit
// of portals.yml, so the 4,000-odd other lines of that file never move.
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ModeButton } from '../../../components/agent.tsx';
import { useToast } from '../../../components/toast.tsx';
import {
  Badge, Button, Callout, ConfirmDialog, Dialog, EmptyState, ExternalLink, Field, IconButton, Input, Segmented, Select, Switch, Table, Td, Textarea, Th,
} from '../../../components/ui.tsx';
import { hostOf, plural, safeHref } from '../../../lib/format.ts';
import { configKey, sameValue, type Op, type OrderHints } from './api.ts';
import { ChipsInput, Group } from './controls.tsx';
import type { TabContext } from './form.tsx';

type ListKey = 'tracked_companies' | 'job_boards';
type Entry = Record<string, any>;

const ENTRY_ORDER = ['name', 'careers_url', 'api', 'provider', 'scan_method', 'scan_query', 'keywords', 'notes', 'enabled'];
const TEXT_KEYS = ['name', 'careers_url', 'api', 'provider', 'scan_method', 'scan_query', 'notes'] as const;
const KNOWN = new Set<string>([...ENTRY_ORDER]);
const PAGE = 100;

const HOST_HINTS: Array<[RegExp, string]> = [
  [/greenhouse\.io/, 'greenhouse'], [/ashbyhq\.com/, 'ashby'], [/lever\.co/, 'lever'], [/myworkdayjobs\.com/, 'workday'],
  [/smartrecruiters\.com/, 'smartrecruiters'], [/workable\.com/, 'workable'], [/personio\./, 'personio'], [/recruitee\.com/, 'recruitee'],
  [/teamtailor\.com/, 'teamtailor'], [/bamboohr\.com/, 'bamboohr'], [/icims\.com/, 'icims'], [/breezy\.hr/, 'breezy'], [/jobvite\.com/, 'jobvite'],
  [/comeet\.com/, 'comeet'], [/rippling\.com/, 'rippling'], [/gem\.com/, 'gem'],
];

/** How the scanner will read an entry: the provider it names, or the one its links suggest. */
function sourceOf(entry: Entry): { label: string; explicit: boolean } {
  if (typeof entry.provider === 'string' && entry.provider) return { label: entry.provider, explicit: true };
  if (entry.parser && typeof entry.parser === 'object') return { label: 'local parser', explicit: true };
  for (const url of [entry.api, entry.careers_url]) {
    if (typeof url !== 'string') continue;
    for (const [re, name] of HOST_HINTS) if (re.test(url)) return { label: name, explicit: false };
  }
  if (typeof entry.scan_method === 'string' && entry.scan_method) return { label: entry.scan_method, explicit: true };
  return { label: 'own careers site', explicit: false };
}

const isOn = (entry: Entry) => entry.enabled !== false;

type FormState = { name: string; careers_url: string; api: string; provider: string; scan_method: string; scan_query: string; notes: string; enabled: boolean; keywords: string[] };

function toForm(entry: Entry | null): FormState {
  const text = (key: string) => (entry && typeof entry[key] === 'string' ? entry[key] : '');
  return {
    name: text('name'), careers_url: text('careers_url'), api: text('api'), provider: text('provider'), scan_method: text('scan_method'),
    scan_query: text('scan_query'), notes: text('notes'), enabled: entry ? isOn(entry) : true,
    keywords: entry && Array.isArray(entry.keywords) ? entry.keywords.map(String) : [],
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function EntryDialog({ open, onClose, entry, noun, urlRequired, providers, takenNames, onSave, saving }: {
  open: boolean; onClose: () => void; entry: Entry | null; noun: string; urlRequired: boolean; providers: string[]; takenNames: Set<string>;
  onSave: (form: FormState) => void; saving: boolean;
}) {
  const [form, setForm] = useState<FormState>(() => toForm(entry));
  useEffect(() => {
    if (open) setForm(toForm(entry));
  }, [open, entry]);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const name = form.name.trim();
  const url = form.careers_url.trim();
  const nameError = !name ? 'A name is required.' : null;
  const urlError = !url ? (urlRequired ? 'The careers page address is required.' : null) : !isHttpUrl(url) ? 'Enter a full address starting with http:// or https://.' : null;
  const apiError = form.api.trim() && !isHttpUrl(form.api.trim()) ? 'Enter a full address starting with http:// or https://.' : null;
  const duplicate = name && takenNames.has(name.toLowerCase()) && (!entry || String(entry.name ?? '').trim().toLowerCase() !== name.toLowerCase());
  const extras = entry ? Object.keys(entry).filter((k) => !KNOWN.has(k)) : [];
  const touched = entry !== null || name !== '' || url !== '';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={entry ? `Edit ${entry.name ?? `this ${noun}`}` : `Add a ${noun}`}
      description={entry ? 'Only the fields you change are rewritten in the file.' : `Adds one entry at the end of the list in portals.yml.`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} disabled={Boolean(nameError || urlError || apiError)} onClick={() => onSave(form)}>{entry ? 'Save' : `Add ${noun}`}</Button>
        </>
      }
    >
      <div className="grid gap-x-5 gap-y-3 md:grid-cols-2">
        <Field label="Name" required error={touched ? nameError : null} help={duplicate ? <span className="text-warn">Another entry already has this name. The scanner reports by name, so two would be confused.</span> : undefined}>
          <Input value={form.name} onChange={(e) => set('name', e.target.value)} autoFocus placeholder="Acme" />
        </Field>
        <div className="self-end pb-1">
          <Switch checked={form.enabled} onChange={(v) => set('enabled', v)} label="Scan this entry" description="Off keeps it in the list without scanning it." />
        </div>
        <Field label="Careers page" required={urlRequired} className="md:col-span-2" error={touched ? urlError : null} help="Prefer the company's own careers address; use the hiring-platform address only when there is no branded page.">
          <Input value={form.careers_url} onChange={(e) => set('careers_url', e.target.value)} placeholder="https://jobs.lever.co/acme" />
        </Field>
        <Field label="Job feed address (optional)" className="md:col-span-2" error={apiError} help="A structured feed of the same board, when one exists. It is faster than reading the page.">
          <Input value={form.api} onChange={(e) => set('api', e.target.value)} placeholder="https://boards-api.greenhouse.io/v1/boards/acme/jobs" />
        </Field>
        <Field label="Reader (provider)" help="Empty: worked out from the address. Name one only when the board sits on a branded address.">
          <Input value={form.provider} onChange={(e) => set('provider', e.target.value.trim())} list="config-providers" placeholder="Automatic" />
          <datalist id="config-providers">{providers.map((p) => <option key={p} value={p} />)}</datalist>
        </Field>
        <Field label="Scan method" help="For the AI-driven scan. Empty means the default: open the page in a browser.">
          <Select value={form.scan_method} onChange={(e) => set('scan_method', e.target.value)}>
            <option value="">Default (browser)</option>
            <option value="playwright">Browser (playwright)</option>
            <option value="websearch">Web search (websearch)</option>
            <option value="local_parser">Your own parser script (local_parser)</option>
            {form.scan_method && !['playwright', 'websearch', 'local_parser'].includes(form.scan_method) && <option value={form.scan_method}>{form.scan_method} (in your file)</option>}
          </Select>
        </Field>
        <Field label="Search text (for the web search method)" className="md:col-span-2">
          <Input value={form.scan_query} onChange={(e) => set('scan_query', e.target.value)} placeholder='site:acme.com/careers "engineer"' />
        </Field>
        <Group label="Keywords" className="md:col-span-2" help="Optional extra words to look for at this entry.">
          <ChipsInput values={form.keywords} onChange={(v) => set('keywords', v)} placeholder="Type a keyword and press Enter" />
        </Group>
        <Field label="Notes" className="md:col-span-2">
          <Textarea rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
      {extras.length > 0 && (
        <Callout tone="info" className="mt-3">
          This entry also has {extras.map((k) => <code key={k} className="mx-0.5 font-mono text-[12.5px]">{k}</code>)}. {extras.length === 1 ? 'It is' : 'They are'} kept exactly as written; change {extras.length === 1 ? 'it' : 'them'} on the Advanced tab.
        </Callout>
      )}
    </Dialog>
  );
}

const EntryRow = memo(function EntryRow({ entry, index, on, busy, onToggle, onEdit, onRemove }: {
  entry: Entry; index: number; on: boolean; busy: boolean; onToggle: (index: number, next: boolean) => void; onEdit: (index: number) => void; onRemove: (index: number) => void;
}) {
  const href = safeHref(typeof entry.careers_url === 'string' ? entry.careers_url : null);
  const source = sourceOf(entry);
  const name = typeof entry.name === 'string' && entry.name ? entry.name : '(no name)';
  return (
    <tr className={on ? undefined : 'text-muted'}>
      <Td className="w-12">
        <Switch checked={on} disabled={busy} onChange={(next) => onToggle(index, next)} label={<span className="sr-only">Scan {name}</span>} />
      </Td>
      <Td>
        <div className="font-medium">{name}</div>
        {typeof entry.notes === 'string' && entry.notes && <div className="mt-0.5 max-w-xl text-[12.5px] leading-snug text-muted">{entry.notes}</div>}
      </Td>
      <Td className="w-[290px]">
        {href ? <ExternalLink href={href} className="break-all">{hostOf(href)}</ExternalLink> : <span className="text-muted">{typeof entry.careers_url === 'string' && entry.careers_url ? entry.careers_url : '—'}</span>}
      </Td>
      <Td><Badge tone={source.explicit ? 'accent' : 'neutral'} title={source.explicit ? 'Named in the entry' : 'Worked out from the address'}>{source.label}</Badge></Td>
      <Td align="right" className="whitespace-nowrap">
        <IconButton label={`Edit ${name}`} onClick={() => onEdit(index)}><Pencil className="size-4" /></IconButton>
        <IconButton label={`Remove ${name}`} onClick={() => onRemove(index)}><Trash2 className="size-4" /></IconButton>
      </Td>
    </tr>
  );
});

function EntriesTable({ ctx, listKey, noun, nounPlural }: { ctx: TabContext; listKey: ListKey; noun: string; nounPlural: string }) {
  const toast = useToast();
  const { cfg, saver } = ctx;
  const raw = cfg.data[listKey];
  const entries: Entry[] = useMemo(() => (Array.isArray(raw) ? raw.map((e) => (e && typeof e === 'object' ? e : {})) : []), [raw]);
  const [search, setSearch] = useState('');
  const [state, setState] = useState<'all' | 'on' | 'off'>('all');
  const [source, setSource] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [bulk, setBulk] = useState<boolean | null>(null);
  const [optimistic, setOptimistic] = useState<Record<number, boolean>>({});
  const needle = useDeferredValue(search).trim().toLowerCase();
  const order: OrderHints = { [`${listKey}.*`]: ENTRY_ORDER };

  useEffect(() => setOptimistic({}), [cfg.hash]);
  useEffect(() => setLimit(PAGE), [needle, state, source, listKey]);

  const sources = useMemo(() => {
    const count = new Map<string, number>();
    for (const e of entries) count.set(sourceOf(e).label, (count.get(sourceOf(e).label) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const filtered = useMemo(
    () =>
      entries
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => {
          if (state === 'on' && !isOn(entry)) return false;
          if (state === 'off' && isOn(entry)) return false;
          if (source && sourceOf(entry).label !== source) return false;
          if (!needle) return true;
          return [entry.name, entry.careers_url, entry.notes, entry.provider].some((v) => typeof v === 'string' && v.toLowerCase().includes(needle));
        }),
    [entries, state, source, needle],
  );
  const onCount = entries.filter(isOn).length;
  const takenNames = useMemo(() => new Set(entries.map((e) => String(e.name ?? '').trim().toLowerCase()).filter(Boolean)), [entries]);

  const saveOps = saver.save;
  const toggle = useCallback(
    (index: number, next: boolean) => {
      setOptimistic((o) => ({ ...o, [index]: next }));
      void saveOps([{ op: 'set', path: [listKey, index, 'enabled'], value: next }]).then((res) => {
        if (!res) setOptimistic({});
      });
    },
    [saveOps, listKey],
  );

  const saveEntry = async (form: FormState) => {
    const ops: Op[] = [];
    if (editing === 'new') {
      const value: Entry = {};
      for (const key of TEXT_KEYS) if (form[key].trim()) value[key] = form[key].trim();
      if (form.keywords.length) value.keywords = form.keywords;
      value.enabled = form.enabled;
      const ordered: Entry = {};
      for (const key of ENTRY_ORDER) if (key in value) ordered[key] = value[key];
      ops.push({ op: 'insert', path: [listKey], value: ordered });
    } else if (typeof editing === 'number') {
      const before = entries[editing];
      for (const key of TEXT_KEYS) {
        const next = form[key].trim();
        const prev = typeof before[key] === 'string' ? before[key] : '';
        if (next === prev.trim()) continue;
        if (next === '') {
          if (before[key] !== undefined) ops.push({ op: 'delete', path: [listKey, editing, key], prune: false });
        } else ops.push({ op: 'set', path: [listKey, editing, key], value: next });
      }
      if (isOn(before) !== form.enabled) ops.push({ op: 'set', path: [listKey, editing, 'enabled'], value: form.enabled });
      const prevKeywords = Array.isArray(before.keywords) ? before.keywords.map(String) : [];
      if (!sameValue(prevKeywords, form.keywords)) {
        if (form.keywords.length === 0) ops.push({ op: 'delete', path: [listKey, editing, 'keywords'], prune: false });
        else ops.push(Array.isArray(before.keywords) ? { op: 'list', path: [listKey, editing, 'keywords'], value: form.keywords } : { op: 'set', path: [listKey, editing, 'keywords'], value: form.keywords });
      }
    }
    if (ops.length === 0) {
      setEditing(null);
      return;
    }
    const res = await saver.save(ops, order);
    if (res) {
      toast.ok(editing === 'new' ? `${form.name.trim()} added` : 'Saved');
      setEditing(null);
    }
  };

  const remove = async () => {
    if (removing === null) return;
    const name = entries[removing]?.name ?? `this ${noun}`;
    const res = await saver.save([{ op: 'remove', path: [listKey, removing] }]);
    if (res) {
      toast.ok(`${name} removed. Earlier versions of the file are in History on the Advanced tab.`);
      setRemoving(null);
    }
  };

  const bulkTargets = bulk === null ? [] : filtered.filter(({ entry }) => isOn(entry) !== bulk);
  const runBulk = async () => {
    if (bulk === null) return;
    const res = await saver.save(bulkTargets.map(({ index }) => ({ op: 'set', path: [listKey, index, 'enabled'], value: bulk }) as Op));
    if (res) {
      toast.ok(`${plural(bulkTargets.length, noun, nounPlural)} switched ${bulk ? 'on' : 'off'}`);
      setBulk(null);
    }
  };

  if (raw !== undefined && raw !== null && !Array.isArray(raw)) {
    return <Callout tone="danger" title={`${listKey} is not a list in your file`}>Fix it on the Advanced tab; the table comes back once it is a list of entries.</Callout>;
  }

  const filtering = Boolean(needle) || state !== 'all' || source !== '';
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${entries.length} ${nounPlural}`} className="pl-8" aria-label={`Search ${nounPlural}`} />
        </div>
        <Segmented size="sm" value={state} onChange={setState} options={[{ value: 'all', label: `All ${entries.length}` }, { value: 'on', label: `On ${onCount}` }, { value: 'off', label: `Off ${entries.length - onCount}` }]} />
        <Select value={source} onChange={(e) => setSource(e.target.value)} className="!w-52" aria-label="Filter by reader">
          <option value="">Every reader</option>
          {sources.map(([label, n]) => <option key={label} value={label}>{label} ({n})</option>)}
        </Select>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={filtered.every(({ entry }) => isOn(entry))} onClick={() => setBulk(true)}>Switch on {filtering ? `these ${filtered.length}` : 'all'}</Button>
          <Button size="sm" disabled={filtered.every(({ entry }) => !isOn(entry))} onClick={() => setBulk(false)}>Switch off {filtering ? `these ${filtered.length}` : 'all'}</Button>
          <Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Add a {noun}</Button>
        </div>
      </div>
      {saver.problem && (
        <Callout tone={saver.problem.conflict ? 'warn' : 'danger'} className="mb-3" title={saver.problem.conflict ? 'The file changed on disk' : 'Not saved'} actions={<ReloadButton ctx={ctx} />}>
          {saver.problem.message}
        </Callout>
      )}
      {entries.length === 0 ? (
        <EmptyState title={`No ${nounPlural} yet`} action={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Add a {noun}</Button>}>
          {listKey === 'tracked_companies'
            ? 'Add the companies whose careers pages the scanner should check. The AI helper above can turn a list of company names into entries.'
            : 'Job boards return postings from many employers in one read.'}
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState title="Nothing matches">Change the search or the filters to see entries again.</EmptyState>
      ) : (
        <>
          <Table>
            <thead>
              <tr><Th>Scan</Th><Th>Name</Th><Th>Careers page</Th><Th>Read with</Th><Th /></tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map(({ entry, index }) => (
                <EntryRow key={index} entry={entry} index={index} on={optimistic[index] ?? isOn(entry)} busy={false} onToggle={toggle} onEdit={setEditing} onRemove={setRemoving} />
              ))}
            </tbody>
          </Table>
          <div className="mt-2 flex items-center gap-3 text-[13px] text-muted">
            Showing {Math.min(limit, filtered.length)} of {filtered.length}{filtering ? ` (filtered from ${entries.length})` : ''}.
            {filtered.length > limit && <Button size="sm" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, filtered.length - limit)} more</Button>}
            {filtered.length > limit && <Button size="sm" variant="ghost" onClick={() => setLimit(filtered.length)}>Show all</Button>}
          </div>
        </>
      )}

      <EntryDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        entry={typeof editing === 'number' ? entries[editing] ?? null : null}
        noun={noun}
        urlRequired={listKey === 'tracked_companies'}
        providers={(cfg.extra.providers ?? []) as string[]}
        takenNames={takenNames}
        onSave={(form) => void saveEntry(form)}
        saving={saver.saving}
      />
      <ConfirmDialog open={removing !== null} onClose={() => setRemoving(null)} onConfirm={() => void remove()} danger confirmLabel="Remove" loading={saver.saving} title={`Remove ${removing !== null ? entries[removing]?.name ?? `this ${noun}` : ''}?`}>
        Its entry is deleted from portals.yml, together with the comment line directly above it. Nothing else in the file changes. To keep it without scanning it, switch it off instead.
      </ConfirmDialog>
      <ConfirmDialog open={bulk !== null} onClose={() => setBulk(null)} onConfirm={() => void runBulk()} confirmLabel={`Switch ${bulk ? 'on' : 'off'} ${bulkTargets.length}`} loading={saver.saving} title={`Switch ${bulk ? 'on' : 'off'} ${plural(bulkTargets.length, noun, nounPlural)}?`}>
        {filtering ? `This changes the ${plural(bulkTargets.length, noun, nounPlural)} matching your search and filters that are currently ${bulk ? 'off' : 'on'}.` : `This changes every ${noun} that is currently ${bulk ? 'off' : 'on'}.`}{' '}
        Each one gets its "enabled" line set in portals.yml; nothing is removed.
        {bulk && bulkTargets.length > 40 && ' Scanning many more boards makes every scan longer.'}
      </ConfirmDialog>
    </div>
  );
}

function ReloadButton({ ctx }: { ctx: TabContext }) {
  const qc = useQueryClient();
  return <Button size="sm" onClick={() => { ctx.saver.clearProblem(); void qc.invalidateQueries({ queryKey: configKey(ctx.kind) }); }}>Reload</Button>;
}

export function CompaniesTab({ ctx }: { ctx: TabContext }) {
  const [list, setList] = useState<ListKey>('tracked_companies');
  const count = (key: ListKey) => (Array.isArray(ctx.cfg.data[key]) ? ctx.cfg.data[key].length : 0);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented
          value={list}
          onChange={setList}
          options={[
            { value: 'tracked_companies', label: `Companies (${count('tracked_companies')})`, title: 'One entry per employer' },
            { value: 'job_boards', label: `Job boards (${count('job_boards')})`, title: 'Boards that list many employers' },
          ]}
        />
        <p className="min-w-0 flex-1 text-[13px] text-muted">
          {list === 'tracked_companies'
            ? 'Careers pages the scanner checks directly. Changes are saved as you make them.'
            : 'Boards that return postings from many employers in one read. Changes are saved as you make them.'}
        </p>
        <ModeButton modeId="discover" size="sm">Find boards for company names (AI)</ModeButton>
      </div>
      <EntriesTable key={list} ctx={ctx} listKey={list} noun={list === 'tracked_companies' ? 'company' : 'job board'} nounPlural={list === 'tracked_companies' ? 'companies' : 'job boards'} />
    </div>
  );
}
