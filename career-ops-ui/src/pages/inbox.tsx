// Inbox: postings waiting for a decision (data/pipeline.md).
// Adding and skipping go through career-ops' own writers; evaluating is an AI
// workflow the person starts deliberately, one launcher at a time.
import { ArrowUpRight, ChevronDown, ChevronRight, FileText, Inbox as InboxIcon, MoreHorizontal, Plus, SkipForward, Sparkles, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ModeButton, ModeLauncher } from '../components/agent.tsx';
import { ScoreBadge } from '../components/status.tsx';
import { useToast } from '../components/toast.tsx';
import { ToolPanel } from '../components/tool-form.tsx';
import {
  Badge, Button, Callout, Checkbox, cx, Dialog, EmptyState, ErrorBlock, Field, IconButton, Input, LinkButton, LoadingBlock, Page, PageHeader, Segmented, Select, Textarea,
} from '../components/ui.tsx';
import { errorMessage } from '../lib/api.ts';
import { daysUntil, formatDate, plural, safeHref } from '../lib/format.ts';
import { invalidateData } from '../lib/queries.ts';
import { useAddPostings, useCapturePosting, usePipeline, useSkipPosting, type AddUrlsResult, type InboxItem, type PipelineData } from './track/api.ts';
import { FilterChip, Menu, MenuItem, SearchInput, useUndoBar } from './track/widgets.tsx';

type SortKey = 'listed' | 'newest' | 'oldest' | 'company';
type Filter = 'all' | 'pay' | 'remote' | 'new' | 'untracked';

const itemKey = (item: InboxItem) => item.url ?? item.localRef ?? String(item.line);

/** What to hand the evaluation workflow for one inbox entry. */
function evaluatePreset(item: InboxItem): Record<string, string> {
  if (item.url) return { url: item.url };
  // The posting text was saved locally; the workflow reads it from that file.
  return { url: item.localRef ?? '', __text: `This posting has no web address. Its text is saved in your data folder at ${item.localRef?.replace(/^local:/, '')}: read the job description from that file.` };
}

function postedLabel(posted: string): { text: string; fresh: boolean } | null {
  if (!posted) return null;
  const iso = /^\d{4}-\d{2}-\d{2}/.exec(posted)?.[0];
  if (!iso) return { text: posted, fresh: false };
  const days = daysUntil(iso);
  if (days === null) return { text: posted, fresh: false };
  const ago = -days;
  return { text: ago <= 0 ? 'Posted today' : ago === 1 ? 'Posted yesterday' : ago < 31 ? `Posted ${ago} days ago` : `Posted ${formatDate(iso)}`, fresh: ago <= 7 };
}

const TAG_LABEL: Record<string, string> = { trust: 'Source', yrs: 'Experience', note: 'Note', rank: 'AI rank' };

// ---- add postings ------------------------------------------------------------

function AddDialog({ onClose, initial }: { onClose: () => void; initial?: { url?: string } }) {
  const [mode, setMode] = useState<'urls' | 'text'>(initial?.url ? 'text' : 'urls');
  const [urls, setUrls] = useState('');
  const [jd, setJd] = useState({ text: '', url: initial?.url ?? '', company: '', role: '' });
  const [result, setResult] = useState<AddUrlsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const addUrls = useAddPostings();
  const capture = useCapturePosting();
  const toast = useToast();
  const list = useMemo(() => [...new Set(urls.split(/[\s,]+/).map((u) => u.trim()).filter(Boolean))], [urls]);
  const notWeb = list.filter((u) => !/^https?:\/\/\S+\.\S+/i.test(u));

  const submitUrls = async () => {
    setError(null);
    try {
      const res = await addUrls.mutateAsync(list);
      if (res.failed === 0) {
        toast.ok(res.added > 0 ? `${plural(res.added, 'posting')} added to the inbox${res.duplicates ? `, ${res.duplicates} already there` : ''}.` : 'Those postings were already in the inbox.');
        onClose();
      } else setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const submitText = async () => {
    setError(null);
    try {
      const res = await capture.mutateAsync({ text: jd.text, url: jd.url.trim() || undefined, company: jd.company.trim() || undefined, role: jd.role.trim() || undefined });
      toast.ok(res.duplicate ? 'That posting was already in the inbox.' : `${res.company || 'The posting'}${res.role ? ` — ${res.role}` : ''} was saved to the inbox.`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Add postings to the inbox"
      description="Adding only records a posting. Nothing is evaluated and no AI is used until you choose to."
      footer={
        <>
          <Button onClick={onClose}>{result ? 'Close' : 'Cancel'}</Button>
          {mode === 'urls' ? (
            <Button variant="primary" loading={addUrls.isPending} disabled={list.length === 0 || list.length > 50} onClick={() => void submitUrls()}>
              {list.length > 1 ? `Add ${list.length} postings` : 'Add to inbox'}
            </Button>
          ) : (
            <Button variant="primary" loading={capture.isPending} disabled={jd.text.trim().length < 80} onClick={() => void submitText()}>Save to inbox</Button>
          )}
        </>
      }
    >
      <div className="mb-3">
        <Segmented value={mode} onChange={(m) => { setMode(m); setError(null); setResult(null); }} options={[{ value: 'urls', label: 'Web addresses' }, { value: 'text', label: 'Job description text' }]} />
      </div>
      {mode === 'urls' ? (
        <>
          <Field label="Posting addresses" help={list.length > 50 ? undefined : 'One per line. A posting that is already in the inbox is not added twice.'} error={list.length > 50 ? 'Add at most 50 at a time.' : undefined}>
            <Textarea rows={7} value={urls} onChange={(e) => { setUrls(e.target.value); setResult(null); }} placeholder={'https://boards.greenhouse.io/company/jobs/123\nhttps://jobs.lever.co/company/abc'} className="font-mono text-[13px]" autoFocus />
          </Field>
          {notWeb.length > 0 && <p className="mt-1.5 text-[12.5px] text-warn">{plural(notWeb.length, 'line')} {notWeb.length === 1 ? 'does' : 'do'} not look like a web address and will be refused: {notWeb.slice(0, 2).join(', ')}{notWeb.length > 2 ? '…' : ''}</p>}
          {result && (
            <Callout tone={result.added > 0 ? 'warn' : 'danger'} className="mt-3" title={`${result.added} added, ${result.duplicates} already there, ${result.failed} refused`}>
              <ul className="list-disc space-y-0.5 pl-4">
                {result.results.filter((r) => r.error).map((r) => <li key={r.url} className="break-all">{r.error}</li>)}
              </ul>
            </Callout>
          )}
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Job description" required className="sm:col-span-2" help="Paste the whole posting. Useful when the page needs a login or may disappear.">
            <Textarea rows={9} value={jd.text} onChange={(e) => setJd((s) => ({ ...s, text: e.target.value }))} placeholder="Paste the posting text here" autoFocus={Boolean(initial?.url)} />
          </Field>
          <Field label="Posting address (optional)" className="sm:col-span-2"><Input type="url" value={jd.url} onChange={(e) => setJd((s) => ({ ...s, url: e.target.value }))} placeholder="https://…" /></Field>
          <Field label="Company (optional)"><Input value={jd.company} onChange={(e) => setJd((s) => ({ ...s, company: e.target.value }))} maxLength={80} /></Field>
          <Field label="Role (optional)"><Input value={jd.role} onChange={(e) => setJd((s) => ({ ...s, role: e.target.value }))} maxLength={80} /></Field>
          <p className="text-[12.5px] text-muted sm:col-span-2">The text is saved as a file in your jds folder and listed in the inbox.</p>
        </div>
      )}
      {error && <Callout tone="danger" className="mt-3" title="Could not add">{error}</Callout>}
    </Dialog>
  );
}

// ---- one pending row ---------------------------------------------------------

function Row({ item, selected, onSelect, onSkip, busy }: { item: InboxItem; selected: boolean; onSelect: (on: boolean) => void; onSkip: () => void; busy: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const toast = useToast();
  const href = safeHref(item.url);
  const posted = postedLabel(item.posted);
  const toolLink = (id: string, values: Record<string, string>) => `/tools/${id}?${new URLSearchParams(values).toString()}`;
  return (
    <li className={cx('flex items-start gap-3 px-3 py-2.5', selected && 'bg-accent-soft/40')}>
      <div className="pt-0.5"><Checkbox checked={selected} onChange={onSelect} label={<span className="sr-only">Select {item.company || 'this posting'}</span>} /></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[14px] font-semibold">{item.company || <span className="font-normal text-muted">Company not known yet</span>}</span>
          <span className="text-[13.5px] text-ink-2">{item.role || <span className="text-muted">Role not known yet</span>}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
          {item.location && <span>{item.location}</span>}
          {item.comp && <span className="font-medium text-ink-2">{item.comp}</span>}
          {posted && <span className={cx(posted.fresh && 'font-medium text-ok')}>{posted.text}</span>}
          {item.host && <span>{item.host}</span>}
          {item.localRef && <Badge tone="info" title={`The posting text is saved in ${item.localRef.replace(/^local:/, '')}`}><FileText className="size-3" />Saved text</Badge>}
          {item.tags.map((t, i) => <Badge key={i} tone={t.label === 'rank' ? 'violet' : 'neutral'} title={TAG_LABEL[t.label]} className="max-w-[320px] truncate">{TAG_LABEL[t.label] ?? t.label}: {t.value}</Badge>)}
          {item.trackedNum != null && <Link to={`/applications/${item.trackedNum}`}><Badge tone="warn" title="This address is already in your applications">Already tracked #{item.trackedNum}</Badge></Link>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <ModeButton modeId="auto-pipeline" preset={evaluatePreset(item)} size="sm" variant="primary" title={`Evaluate ${item.company || 'this posting'}`}>Evaluate</ModeButton>
        {item.url ? (
          <Button size="sm" variant="ghost" icon={<SkipForward className="size-4" />} loading={busy} onClick={onSkip} title="Take it out of the inbox without evaluating it">Skip</Button>
        ) : (
          <span className="px-2 text-[12px] text-muted" title="Only postings with a web address can be skipped from here">No address</span>
        )}
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer" title="Open the posting in a new tab" aria-label="Open the posting in a new tab" className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink">
            <ArrowUpRight className="size-4" />
          </a>
        )}
        <IconButton label="More actions" onClick={(e) => setAnchor((a) => (a ? null : e.currentTarget))}><MoreHorizontal className="size-4" /></IconButton>
      </div>
      <Menu anchor={anchor} onClose={() => setAnchor(null)} width={264}>
        {item.url && <MenuLink to={toolLink('check-liveness', { urls: item.url })} hint="Checks the employer's job board, no AI">Check if it is still open</MenuLink>}
        {item.company && item.role && <MenuLink to={toolLink('precheck-duplicate', { company: item.company, title: item.role, ...(item.url ? { url: item.url } : {}) })} hint="Looks for the same opening in your applications">Did I already apply here?</MenuLink>}
        {item.company && <MenuLink to={toolLink('company-history', { company: item.company })} hint="Earlier applications and how they responded">My history with {item.company}</MenuLink>}
        {item.localRef && <MenuLink to={`/files?path=${encodeURIComponent(item.localRef.replace(/^local:/, ''))}`} hint="The posting text saved in your data folder">Read the saved text</MenuLink>}
        {item.url && (
          <MenuItem onClick={() => { setAnchor(null); void navigator.clipboard?.writeText(item.url!).then(() => toast.ok('Address copied.'), () => toast.error('Could not copy the address.')); }}>
            Copy the address
          </MenuItem>
        )}
      </Menu>
    </li>
  );
}

function MenuLink({ to, children, hint }: { to: string; children: ReactNode; hint?: string }) {
  return (
    <Link to={to} role="menuitem" className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13.5px] hover:bg-surface-2">
      <span className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{children}</span>
        {hint && <span className="block text-[12px] leading-snug text-muted">{hint}</span>}
      </span>
    </Link>
  );
}

function Fold({ title, count, children, defaultOpen = false }: { title: string; count: number; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="mt-5">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink-2 hover:text-ink">
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        {title}
        <span className="tabular rounded-full bg-surface-2 px-1.5 text-[11.5px] font-normal text-muted">{count}</span>
      </button>
      {open && <div className="mt-2">{children}</div>}
    </section>
  );
}

// ---- page --------------------------------------------------------------------

function InboxBody({ data, onAdd }: { data: PipelineData; onAdd: (initial?: { url?: string }) => void }) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [launch, setLaunch] = useState(false);
  const [skipping, setSkipping] = useState<string | null>(null);
  const skip = useSkipPosting();
  const toast = useToast();
  const [undoBar, showUndo] = useUndoBar();

  const isFresh = (i: InboxItem) => postedLabel(i.posted)?.fresh === true;
  const matches = (i: InboxItem, f: Filter) =>
    f === 'all' || (f === 'pay' && Boolean(i.comp)) || (f === 'remote' && /remote/i.test(`${i.location} ${i.role}`)) || (f === 'new' && isFresh(i)) || (f === 'untracked' && i.trackedNum == null);

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? data.pending.filter((i) => `${i.company} ${i.role} ${i.location} ${i.comp} ${i.host} ${i.tags.map((t) => t.value).join(' ')}`.toLowerCase().includes(q)) : data.pending;
  }, [data.pending, query]);

  const shown = useMemo(() => {
    const list = searched.filter((i) => matches(i, filter));
    if (sortKey === 'listed') return list;
    return [...list].sort((a, b) => {
      if (sortKey === 'company') return (a.company || '~').localeCompare(b.company || '~') || a.line - b.line;
      // Postings with no date sort after dated ones either way.
      if (!a.posted || !b.posted) return a.posted ? -1 : b.posted ? 1 : a.line - b.line;
      return sortKey === 'newest' ? b.posted.localeCompare(a.posted) : a.posted.localeCompare(b.posted);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searched, filter, sortKey]);

  const chosen = data.pending.filter((i) => selected.includes(itemKey(i)));
  const allShownSelected = shown.length > 0 && shown.every((i) => selected.includes(itemKey(i)));

  const doSkip = async (item: InboxItem, undo = false) => {
    if (!item.url) return;
    setSkipping(itemKey(item));
    try {
      await skip.mutateAsync({ url: item.url, undo });
      setSelected((s) => s.filter((k) => k !== itemKey(item)));
      if (undo) toast.ok(`${item.company || 'The posting'} is back in the inbox.`);
      else showUndo(`Skipped ${item.company || 'the posting'}${item.role ? ` — ${item.role}` : ''}.`, () => void doSkip(item, true));
    } catch (err) {
      toast.error(err);
    } finally {
      setSkipping(null);
    }
  };

  const batchNote = `Evaluate only these ${chosen.length} postings from the inbox, in this order:\n${chosen.map((i) => `- ${i.url ?? i.localRef}${i.company ? ` (${i.company}${i.role ? `, ${i.role}` : ''})` : ''}`).join('\n')}`;
  const counts: Record<Filter, number> = { all: searched.length, pay: 0, remote: 0, new: 0, untracked: 0 };
  for (const f of ['pay', 'remote', 'new', 'untracked'] as const) counts[f] = searched.filter((i) => matches(i, f)).length;

  return (
    <>
      {data.errors.length > 0 && (
        <section className="mb-5 rounded-xl border border-warn/30 bg-warn-soft/60">
          <div className="flex items-center gap-2 px-3 pt-2.5 text-[13.5px] font-semibold"><TriangleAlert className="size-4 text-warn" />{plural(data.errors.length, 'posting')} could not be read</div>
          <ul className="divide-y divide-warn/20 px-3 pb-1">
            {data.errors.map((e) => (
              <li key={e.line} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 text-[13px]">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[12.5px]">{e.url ?? 'No address on this line'}</div>
                  <div className="text-ink-2">{e.error}</div>
                </div>
                {e.url && <Button size="sm" onClick={() => onAdd({ url: e.url! })}>Paste the job text instead</Button>}
                {e.url && <ModeButton modeId="auto-pipeline" preset={{ url: e.url }} size="sm">Try again</ModeButton>}
                {safeHref(e.url) && <a href={safeHref(e.url)!} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Open</a>}
              </li>
            ))}
          </ul>
          <p className="px-3 pb-2.5 text-[12.5px] text-muted">These lines stay in the inbox file until an evaluation succeeds. To remove one, edit <Link className="text-accent hover:underline" to={`/files?path=${encodeURIComponent(data.path)}`}>the inbox file</Link>.</p>
        </section>
      )}

      {data.pending.length === 0 ? (
        <EmptyState
          icon={<InboxIcon />}
          title={data.exists ? 'The inbox is empty' : 'No postings yet'}
          action={
            <>
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => onAdd()}>Add postings</Button>
              <LinkButton to="/scan">Scan for new jobs</LinkButton>
            </>
          }
        >
          Postings you add, and matches the scanner finds on company job boards, wait here until you evaluate or skip them.
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search company, role or place" className="w-72" />
            <div className="w-52"><Select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} aria-label="Sort">
              <option value="newest">Newest posted first</option>
              <option value="oldest">Oldest posted first</option>
              <option value="company">Company A–Z</option>
              <option value="listed">Order in the file</option>
            </Select></div>
            <div className="flex flex-wrap gap-1.5">
              <FilterChip active={filter === 'all'} onClick={() => setFilter('all')} count={counts.all}>All</FilterChip>
              {counts.new > 0 && <FilterChip active={filter === 'new'} onClick={() => setFilter('new')} count={counts.new}>Posted this week</FilterChip>}
              {counts.pay > 0 && <FilterChip active={filter === 'pay'} onClick={() => setFilter('pay')} count={counts.pay}>Pay stated</FilterChip>}
              {counts.remote > 0 && <FilterChip active={filter === 'remote'} onClick={() => setFilter('remote')} count={counts.remote}>Remote</FilterChip>}
              {counts.untracked < counts.all && <FilterChip active={filter === 'untracked'} onClick={() => setFilter('untracked')} count={counts.untracked}>Not tracked yet</FilterChip>}
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
            <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-2 px-3 py-2 text-[13px]">
              <Checkbox
                checked={allShownSelected}
                onChange={(on) => setSelected((s) => (on ? [...new Set([...s, ...shown.map(itemKey)])] : s.filter((k) => !shown.some((i) => itemKey(i) === k))))}
                label={chosen.length > 0 ? `${chosen.length} selected` : `${plural(shown.length, 'posting')} waiting`}
              />
              {chosen.length > 0 && (
                <>
                  <Button size="sm" variant="primary" icon={<Sparkles className="size-4" />} onClick={() => setLaunch(true)}>Evaluate selected</Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
                </>
              )}
            </div>
            {shown.length === 0 ? (
              <div className="px-4 py-10 text-center text-[13.5px] text-muted">No posting matches. <button type="button" className="text-accent hover:underline" onClick={() => { setQuery(''); setFilter('all'); }}>Clear the search</button></div>
            ) : (
              <ul className="divide-y divide-line">
                {shown.map((item) => (
                  <Row
                    key={itemKey(item)}
                    item={item}
                    selected={selected.includes(itemKey(item))}
                    onSelect={(on) => setSelected((s) => (on ? [...s, itemKey(item)] : s.filter((k) => k !== itemKey(item))))}
                    onSkip={() => void doSkip(item)}
                    busy={skipping === itemKey(item)}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {data.skipped.length > 0 && (
        <Fold title="Skipped" count={data.skipped.length}>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {data.skipped.map((item) => (
              <li key={itemKey(item)} className="flex items-center gap-3 px-3 py-2 text-[13.5px]">
                <span className="min-w-0 flex-1 truncate"><span className="font-medium">{item.company || item.host}</span> <span className="text-muted">{item.role}</span></span>
                {item.url && <Button size="sm" loading={skipping === itemKey(item)} onClick={() => void doSkip(item, true)}>Put back</Button>}
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {data.processed.length > 0 && (
        <Fold title="Processed" count={data.processedTotal}>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {data.processed.map((p) => (
              <li key={p.line} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13.5px]">
                <span className="min-w-0 flex-1 truncate">
                  {p.company ? <><span className="font-medium">{p.company}</span> <span className="text-muted">{p.role}</span></> : <span className="font-mono text-[12.5px] text-muted">{p.url}</span>}
                </span>
                {p.note && <span className="text-[12.5px] text-muted">{p.note}</span>}
                {p.score && <ScoreBadge score={p.score} />}
                {p.report && <Link to={`/reports/${p.report}`} className="font-medium text-accent hover:underline">Report {p.report}</Link>}
              </li>
            ))}
          </ul>
          {data.processedTotal > data.processed.length && <p className="mt-1.5 text-[12.5px] text-muted">Showing the latest {data.processed.length} of {data.processedTotal}.</p>}
        </Fold>
      )}

      <Dialog open={launch} onClose={() => setLaunch(false)} size="lg" title={`Evaluate ${plural(chosen.length, 'selected posting')}`}>
        {launch && (
          <>
            <Callout tone="warn" className="mb-3" title="One AI run evaluates them one after another">
              Each full evaluation uses a meaningful amount of your Claude plan. The list below is passed to the run as its instructions; you can edit it before starting.
            </Callout>
            <ModeLauncher modeId="pipeline" preset={{ notes: batchNote }} submitLabel={`Evaluate ${chosen.length}`} />
          </>
        )}
      </Dialog>
      {undoBar}
    </>
  );
}

export default function InboxPage() {
  const pipeline = usePipeline();
  const qc = useQueryClient();
  const [adding, setAdding] = useState<{ url?: string } | null>(null);
  const [cleanup, setCleanup] = useState(false);
  const pending = pipeline.data?.pending.length ?? 0;
  return (
    <Page>
      <PageHeader
        title="Inbox"
        description="Job postings waiting for your decision: evaluate the promising ones, skip the rest."
        actions={
          <>
            <Button onClick={() => setCleanup(true)} disabled={!pipeline.data?.exists}>Tidy up</Button>
            <ModeButton modeId="triage" disabled={pending === 0} title="Triage the inbox">Triage</ModeButton>
            <ModeButton modeId="pipeline" disabled={pending === 0} title="Process the inbox">Process the inbox</ModeButton>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding({})}>Add postings</Button>
          </>
        }
      />
      {pipeline.isLoading && <LoadingBlock label="Loading the inbox…" />}
      {pipeline.error && <ErrorBlock error={pipeline.error} onRetry={() => void pipeline.refetch()} />}
      {pipeline.data && <InboxBody data={pipeline.data} onAdd={(initial) => setAdding(initial ?? {})} />}
      {adding && <AddDialog initial={adding} onClose={() => setAdding(null)} />}
      <Dialog open={cleanup} onClose={() => setCleanup(false)} size="lg" title="Tidy up the inbox" description="Postings that were already evaluated can linger in the waiting list. These tools sort that out; preview first.">
        {cleanup && (
          <div className="space-y-2.5">
            <ToolPanel id="reconcile-pipeline" defaultOpen preset={{ dryRun: true }} onDone={() => invalidateData(qc)} />
          </div>
        )}
      </Dialog>
    </Page>
  );
}
