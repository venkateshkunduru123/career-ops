// One application: its status, report, saved posting, documents, history and
// notes, with the AI workflows that act on it.
import { ArrowUpRight, FileText, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ModeButton } from '../../components/agent.tsx';
import { DataView } from '../../components/data-view.tsx';
import { FileViewer } from '../../components/file-viewer.tsx';
import { ScoreBadge, StatusBadge } from '../../components/status.tsx';
import { useToast } from '../../components/toast.tsx';
import {
  Badge, Button, Callout, Card, CardHeader, cx, EmptyState, ErrorBlock, ExternalLink, IconButton, Input, LinkButton, LoadingBlock, Page, PageHeader, Tabs,
} from '../../components/ui.tsx';
import { formatBytes, formatDate, hostOf, safeHref, timeAgo } from '../../lib/format.ts';
import { useToolResult } from '../../lib/queries.ts';
import { APPLY_BAR, noteEntries, useApplication, useSetStatus, type ApplicationDetail, type TrackerRow } from './api.ts';
import { ReportTab } from './report-view.tsx';
import { StatusPicker, useStatusChanger, useUndoBar } from './widgets.tsx';

type Tab = 'report' | 'jd' | 'documents' | 'history' | 'notes';

function Actions({ row }: { row: TrackerRow }) {
  const report = row.reportNum ?? '';
  const base: Record<string, string> = {};
  if (report) base.report = report;
  if (row.url) base.url = row.url;
  const who = { company: row.company, role: row.role, ...(report ? { report } : {}) };
  return (
    <Card className="mb-4">
      <div className="mb-2 text-[13px] font-semibold">Work on this application</div>
      <div className="flex flex-wrap gap-2">
        <ModeButton modeId="pdf" preset={base} size="sm">Tailored CV</ModeButton>
        <ModeButton modeId="cover" preset={base} size="sm">Cover letter</ModeButton>
        <ModeButton modeId="apply" preset={base} size="sm">Application help</ModeButton>
        <ModeButton modeId="email" preset={base} size="sm">Application email</ModeButton>
        <ModeButton modeId="contacto" preset={who} size="sm">Outreach</ModeButton>
        <ModeButton modeId="deep" preset={{ company: row.company, role: row.role }} size="sm">Company research</ModeButton>
        <ModeButton modeId="interview-prep" preset={who} size="sm">Interview prep</ModeButton>
        <ModeButton modeId="outcome" preset={{ which: String(row.num) }} size="sm">Record outcome</ModeButton>
      </div>
      <p className="mt-2 text-[12.5px] text-muted">
        Each opens a form first. They run on your Claude Code CLI and only ever draft: nothing is submitted or sent for you.
        {!report && ' This application has no evaluation report, so the document workflows will ask for the posting instead.'}
      </p>
    </Card>
  );
}

function Documents({ detail }: { detail: ApplicationDetail }) {
  const [open, setOpen] = useState<string | null>(detail.documents[0]?.path ?? null);
  const row = detail.row;
  if (detail.documents.length === 0) {
    return (
      <EmptyState
        icon={<FileText />}
        title="No documents for this application yet"
        action={row.reportNum ? <ModeButton modeId="pdf" preset={{ report: row.reportNum, ...(row.url ? { url: row.url } : {}) }} variant="primary">Create a tailored CV</ModeButton> : undefined}
      >
        A tailored CV or cover letter made for report {row.reportNum ?? '—'} shows up here. A PDF made elsewhere can be linked with "Attach a PDF to an application" on the <Link className="text-accent hover:underline" to={`/tools/attach-pdf?num=${row.num}`}>Tools page</Link>.
      </EmptyState>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="space-y-1.5">
        {detail.documents.map((doc) => (
          <button
            key={doc.path}
            type="button"
            onClick={() => setOpen(doc.path)}
            className={cx('block w-full rounded-lg border px-3 py-2 text-left transition-colors', open === doc.path ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surface-2')}
          >
            <div className="flex items-center gap-2">
              <Badge tone={doc.kind === 'CV' ? 'accent' : doc.kind === 'Cover letter' ? 'violet' : 'neutral'}>{doc.kind}</Badge>
              <span className="text-[12px] text-muted">{timeAgo(doc.mtime)} · {formatBytes(doc.size)}</span>
            </div>
            <div className="mt-1 break-all font-mono text-[12px] text-ink-2">{doc.name}</div>
          </button>
        ))}
      </div>
      <div className="min-w-0">{open && <FileViewer key={open} path={open} height="calc(100vh - 300px)" />}</div>
    </div>
  );
}

function History({ detail }: { detail: ApplicationDetail }) {
  const company = useToolResult('company-history', { company: detail.row.company }, { staleTime: 60_000 });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Status changes" description="Recorded each time the status of this application changed." />
        {detail.history.length === 0 ? (
          <p className="text-[13px] text-muted">
            No change has been recorded yet. This application was added on {formatDate(detail.row.date)} and is {detail.row.status === 'SKIP' ? 'Skip' : detail.row.status}.
          </p>
        ) : (
          <ol className="space-y-2.5">
            {[...detail.history].reverse().map((e, i) => (
              <li key={i} className={cx('flex items-start gap-3 text-[13.5px]', e.retracted && 'opacity-55')}>
                <span className="w-24 shrink-0 text-muted">{formatDate(e.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {e.from ? <StatusBadge status={e.from} /> : <span className="text-muted">Added</span>}
                    <span className="text-muted">→</span>
                    {e.to && <StatusBadge status={e.to} />}
                    {e.retracted && <Badge tone="warn">Undone</Badge>}
                  </span>
                  {e.note && <span className="mt-0.5 block text-[12.5px] text-muted">{e.note}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <Card>
        <CardHeader title={`Your history with ${detail.row.company}`} description="From your own records: earlier applications, how they responded, reposted roles." />
        {company.isLoading && <LoadingBlock label="Looking through your records…" />}
        {company.error && <ErrorBlock error={company.error} onRetry={() => void company.refetch()} />}
        {company.data && (company.data.data !== undefined ? <DataView data={company.data.data} /> : <p className="text-[13px] text-muted">{company.data.stderr.trim() || 'Nothing on record for this company yet.'}</p>)}
      </Card>
    </div>
  );
}

function Notes({ row }: { row: TrackerRow }) {
  const setStatus = useSetStatus();
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ old: string; text: string } | null>(null);
  const entries = noteEntries(row.notes);
  const add = async () => {
    const note = draft.trim();
    if (!note) return;
    try {
      await setStatus.mutateAsync({ row, note });
      setDraft('');
      toast.ok('Note added.');
    } catch (err) {
      toast.error(err);
    }
  };
  const replace = async () => {
    if (!editing || !editing.text.trim() || editing.text.trim() === editing.old) return setEditing(null);
    try {
      await setStatus.mutateAsync({ row, note: editing.text.trim(), replaceNote: editing.old });
      setEditing(null);
      toast.ok('Note changed.');
    } catch (err) {
      toast.error(err);
    }
  };
  return (
    <Card className="max-w-3xl">
      <CardHeader title="Notes" description="Short facts kept with this application: who you spoke to, the requisition id, a closing date." />
      {entries.length === 0 && <p className="mb-3 text-[13px] text-muted">No notes yet.</p>}
      <ul className="mb-3 divide-y divide-line">
        {entries.map((entry, i) => (
          <li key={`${i}-${entry}`} className="flex items-start gap-2 py-2 text-[13.5px]">
            {editing?.old === entry ? (
              <>
                <Input autoFocus value={editing.text} maxLength={500} onChange={(e) => setEditing({ old: entry, text: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void replace()} className="flex-1" />
                <Button size="sm" variant="primary" loading={setStatus.isPending} onClick={() => void replace()}>Save</Button>
                <Button size="sm" onClick={() => setEditing(null)}>Cancel</Button>
              </>
            ) : (
              <>
                <span className="min-w-0 flex-1 break-words">{entry}</span>
                <IconButton label="Change this note" className="size-7" onClick={() => setEditing({ old: entry, text: entry })}><Pencil className="size-3.5" /></IconButton>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Input value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} placeholder="Add a note, e.g. closes 2027-01-15" className="flex-1" />
        <Button variant="primary" icon={<Plus className="size-4" />} loading={setStatus.isPending && !editing} disabled={!draft.trim()} onClick={() => void add()}>Add note</Button>
      </div>
      <p className="mt-2 text-[12.5px] text-muted">
        Tip: a note like "closes 2027-01-15" puts this application in the closing-soon reminders. Notes are added and changed through career-ops (set-status), which has no way to delete one.
      </p>
    </Card>
  );
}

export default function ApplicationPage() {
  const { num } = useParams();
  const detail = useApplication(num);
  const [params, setParams] = useSearchParams();
  const [undoBar, showUndo] = useUndoBar();
  const { change } = useStatusChanger(showUndo);
  const back = { to: '/applications', label: 'Applications' };

  if (!num || !/^\d+$/.test(num)) {
    return <Page width="narrow"><Callout tone="danger" title="Not an application">"{num}" is not an application number. <Link className="text-accent hover:underline" to="/applications">See all applications</Link>.</Callout></Page>;
  }
  if (detail.isLoading) return <Page><LoadingBlock label="Loading the application…" /></Page>;
  if (detail.error || !detail.data) {
    return (
      <Page width="narrow">
        <PageHeader title={`Application #${num}`} back={back} />
        <ErrorBlock error={detail.error ?? 'Not found'} onRetry={() => void detail.refetch()} />
      </Page>
    );
  }
  const { row, states, documents, history } = detail.data;
  const hasReport = Boolean(row.reportNum && row.reportPath);
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = requested && ['report', 'jd', 'documents', 'history', 'notes'].includes(requested) ? requested : hasReport ? 'report' : 'notes';
  const href = safeHref(row.url);
  const low = row.scoreValue != null && row.scoreValue < APPLY_BAR && ['Evaluated', 'Applied'].includes(row.status);

  return (
    <Page width="wide">
      <PageHeader
        back={back}
        title={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">{row.company}<ScoreBadge score={row.scoreValue} /></span>}
        description={row.role}
        actions={href ? <a href={href} target="_blank" rel="noopener noreferrer"><Button icon={<ArrowUpRight className="size-4" />}>Open the posting</Button></a> : undefined}
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13.5px]">
        <span className="flex items-center gap-1.5"><span className="text-muted">Status</span><StatusPicker row={row} states={states} onChange={change} /></span>
        <span><span className="text-muted">Application</span> #{row.num}</span>
        <span><span className="text-muted">Added</span> {formatDate(row.date)}</span>
        {row.reportNum && <span><span className="text-muted">Report</span> <Link className="text-accent hover:underline" to={`/reports/${row.reportNum}`}>{row.reportNum}</Link></span>}
        {row.via && <span><span className="text-muted">Via</span> {row.via}</span>}
        {row.location && <span><span className="text-muted">Location</span> {row.location}</span>}
        {row.reqId && <span><span className="text-muted">Requisition</span> {row.reqId}</span>}
        {href && <ExternalLink href={href} className="truncate">{hostOf(href)}</ExternalLink>}
        <span title="Whether a tailored CV exists for this application"><span className="text-muted">Tailored CV</span> {row.pdf ? 'ready' : 'not yet'}</span>
      </div>
      {!row.statusKnown && (
        <Callout tone="warn" className="mb-4" title="Non-standard status">
          The table says "{row.statusRaw}", which is not one of career-ops' statuses. Pick a status above to fix it.
        </Callout>
      )}
      {low && (
        <Callout tone="warn" className="mb-4" title={`Scored ${row.scoreValue!.toFixed(1)} out of 5`}>
          career-ops recommends against applying below {APPLY_BAR.toFixed(1)} unless you have a specific reason: fewer, better-matched applications do more for you than many weak ones.
        </Callout>
      )}
      <Actions row={row} />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={(next) => setParams(next === (hasReport ? 'report' : 'notes') ? {} : { tab: next }, { replace: true })}
        tabs={[
          { value: 'report', label: 'Report' },
          { value: 'jd', label: 'Job description' },
          { value: 'documents', label: 'Documents', count: documents.length },
          { value: 'history', label: 'History', count: history.length || undefined },
          { value: 'notes', label: 'Notes', count: noteEntries(row.notes).length },
        ]}
      />
      {(tab === 'report' || tab === 'jd') && (hasReport ? (
        <ReportTab num={row.reportNum!} part={tab} />
      ) : (
        <EmptyState
          title={row.reportNum ? `Report ${row.reportNum} is missing` : 'No evaluation for this application'}
          action={<>
            <ModeButton modeId="oferta" preset={row.url ? { url: row.url } : undefined} variant="primary">Evaluate this role</ModeButton>
            {row.reportNum && <LinkButton to="/applications">Back to applications</LinkButton>}
          </>}
        >
          {row.reportNum
            ? 'The table links a report file that is no longer in your reports folder. "Repair broken report links" in Maintenance clears the link.'
            : 'It was added by hand, so there is no score, report or saved job description. An evaluation creates them.'}
        </EmptyState>
      ))}
      {tab === 'documents' && <Documents detail={detail.data} />}
      {tab === 'history' && <History detail={detail.data} />}
      {tab === 'notes' && <Notes row={row} />}
      {undoBar}
    </Page>
  );
}
