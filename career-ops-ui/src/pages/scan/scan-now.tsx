// The Scan tab: start a scan, watch it, read what it found.
import { useQueryClient } from '@tanstack/react-query';
import { Globe2, Inbox, Radar } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { JobEvent, JobRecord } from '../../../shared/types.ts';
import { ModeButton } from '../../components/agent.tsx';
import { JobPanel } from '../../components/job-log.tsx';
import { JobStatusBadge } from '../../components/status.tsx';
import { useToast } from '../../components/toast.tsx';
import {
  Badge, Button, Callout, Card, CardHeader, ConfirmDialog, ErrorBlock, Field, Input, LinkButton, LoadingBlock, Row, Stat, Switch,
} from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import { formatBytes, formatDateTime, timeAgo } from '../../lib/format.ts';
import { execTool, invalidateData, startTool, useJobs } from '../../lib/queries.ts';
import { fmt, jobStdout, num, parseScanSummary, useOverview, type Overview, type ScanSummary } from './shared.ts';

function SummaryCard({ summary, job }: { summary: ScanSummary | null; job: JobRecord }) {
  if (!summary) {
    if (job.status === 'cancelled') return <Callout tone="info" title="Scan stopped">You stopped it before it finished. Anything it had not saved yet was dropped.</Callout>;
    return (
      <Callout tone="danger" title="The scan did not finish">
        It ended before reaching its summary{job.exitCode !== null ? ` (exit code ${job.exitCode})` : ''}. The log below says why; the most common causes are no internet connection or a mistake in the scanner configuration.
      </Callout>
    );
  }
  const filters = summary.counters.filter((c) => /^(Filtered|Duplicates|Blacklisted|Expired|No apply|Invalid)/.test(c.label) && c.value > 0).sort((a, b) => b.value - a.value);
  const filteredTotal = filters.reduce((s, c) => s + c.value, 0);
  const scale = Math.max(1, ...filters.map((c) => c.value));
  const added = summary.added ?? summary.offers.length;
  const companies = summary.counters.find((c) => c.label === 'Companies scanned')?.value;
  return (
    <Card>
      <CardHeader
        title={summary.dryRun ? 'Preview finished: nothing was saved' : 'Scan finished'}
        description={summary.dryRun ? 'These are the postings a real scan would add. Turn off "Preview without saving" and scan again to put them in your inbox.' : added > 0 ? 'The new postings are in your inbox, waiting to be evaluated.' : 'No new postings this time. That is normal when you scan often.'}
        actions={!summary.dryRun && added > 0 ? <LinkButton to="/inbox" variant="primary" icon={<Inbox className="size-4" />}>Open inbox</LinkButton> : undefined}
      />
      {job.status === 'failed' && <Callout tone="warn" className="mb-3">The scan reported a problem when it ended{job.exitCode === 2 ? ': none of the boards it tried could be read' : ''}. Check the notes below and the log.</Callout>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={summary.dryRun ? 'Would be added' : 'New postings added'} value={fmt(added)} tone={added > 0 ? 'ok' : undefined} />
        <Stat label="Postings looked at" value={summary.found !== null ? fmt(summary.found) : '—'} hint={companies !== undefined ? `from ${fmt(companies)} ${companies === 1 ? 'company' : 'companies'}` : undefined} />
        <Stat label="Filtered out or already seen" value={fmt(filteredTotal)} />
        <Stat label="Notes from the scanner" value={summary.notices.length} tone={summary.notices.length ? 'warn' : undefined} />
      </div>
      {filters.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-[13px] font-medium text-ink-2">Why postings were left out</div>
          <div className="space-y-1.5">
            {filters.map((c) => (
              <div key={c.label} className="grid grid-cols-[210px_1fr_64px] items-center gap-3 text-[13px]">
                <div className="truncate text-ink-2" title={c.note}>{c.label.replace(/^Filtered by /, '').replace(/^./, (ch) => ch.toUpperCase())}</div>
                <div className="h-2.5 rounded-full bg-surface-2"><div className="h-2.5 rounded-full bg-accent" style={{ width: `${Math.max(1.5, (c.value / scale) * 100)}%` }} /></div>
                <div className="tabular text-right font-medium">{fmt(c.value)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {summary.offers.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-[13px] font-medium text-ink-2">{summary.dryRun ? 'Would be added' : 'Added'} ({summary.offers.length})</div>
          <ul className="max-h-64 divide-y divide-line overflow-auto rounded-lg border border-line text-[13.5px]">
            {summary.offers.map((o, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-2 px-3 py-1.5">
                <span className="font-medium">{o.title}</span>
                <span className="text-ink-2">{o.company}</span>
                {o.location && o.location !== 'N/A' && <span className="text-[12.5px] text-muted">{o.location}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {summary.notices.length > 0 && (
        <Callout tone="warn" className="mt-4" title="The scanner noted" actions={<LinkButton size="sm" to="/scan/health">Companies health</LinkButton>}>
          <ul className="list-disc space-y-0.5 pl-4">{summary.notices.slice(0, 8).map((n, i) => <li key={i}>{n}</li>)}</ul>
          {summary.notices.length > 8 && <div className="mt-1 text-muted">…and {summary.notices.length - 8} more in the log.</div>}
        </Callout>
      )}
    </Card>
  );
}

function MapCard({ map }: { map: Overview['map'] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [ask, setAsk] = useState<'yes' | 'no' | null>(null);
  const [saving, setSaving] = useState(false);
  const pinned = map.setting !== 'ask';
  const on = map.setting === 'on' || (map.setting === 'ask' && map.consent === 'yes');
  const undecided = map.setting === 'ask' && map.consent === null;

  const answer = async () => {
    if (!ask) return;
    setSaving(true);
    try {
      const res = await execTool('scan-map-consent', { answer: ask });
      if (!res.ok) throw new Error(res.stderr.trim() || 'The answer could not be saved.');
      toast.ok(ask === 'yes' ? 'The career-ops Map is on. The next scan searches it too.' : 'The career-ops Map is off.');
      invalidateData(qc);
      setAsk(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={<span className="flex items-center gap-2"><Globe2 className="size-4 text-muted" />career-ops Map {undecided ? <Badge tone="warn">Not decided</Badge> : on ? <Badge tone="ok">On</Badge> : <Badge>Off</Badge>}</span>}
        description="An optional extra source: a public catalogue of postings read from employers' job boards, run by the career-ops project."
      />
      <p className="text-[13.5px] text-ink-2">
        When it is on, each scan sends <strong>your search filters</strong> (the title keywords and places from your scanner configuration) to career-ops.org and adds matching postings from companies you do not track yet. Your CV, your profile and your applications are never sent. Every scan that sends something prints exactly what it sent in its log.
      </p>
      {undecided && <p className="mt-2 text-[13.5px] text-ink-2">You have not answered yet, so scans search only the companies you track.</p>}
      {pinned && <Callout tone="info" className="mt-3">Your scanner configuration says <strong>index: {map.setting}</strong>, which decides this. Change or remove that line there to choose here.</Callout>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!pinned && !on && <Button onClick={() => setAsk('yes')}>Turn on…</Button>}
        {!pinned && (on || undecided) && <Button onClick={() => setAsk('no')}>{undecided ? 'Keep it off' : 'Turn off'}</Button>}
        <Link to="/tools/scan-map-preview" className="text-[13px] text-accent hover:underline">See exactly what a scan would send</Link>
      </div>
      <ConfirmDialog open={ask !== null} onClose={() => setAsk(null)} onConfirm={() => void answer()} loading={saving} title={ask === 'yes' ? 'Search the career-ops Map too?' : 'Keep scans to the companies you track?'} confirmLabel={ask === 'yes' ? 'Yes, turn it on' : 'Yes, keep it off'}>
        {ask === 'yes'
          ? 'From the next scan on, your search filters (title keywords and places) are sent to career-ops.org on every scan. Never your CV. You can turn this off again here at any time. Nothing is sent right now.'
          : 'Scans will not contact the career-ops Map. Your answer is saved so you are not asked again; you can turn it on here later.'}
      </ConfirmDialog>
    </Card>
  );
}

export function ScanNow() {
  const qc = useQueryClient();
  const overview = useOverview(5000);
  const jobs = useJobs({ kind: 'tool', refetchMs: 8000 });
  const [company, setCompany] = useState('');
  const [dry, setDry] = useState(false);
  const [postedAfter, setPostedAfter] = useState('');
  const [verify, setVerify] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [finished, setFinished] = useState<{ job: JobRecord; summary: ScanSummary | null } | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const running = overview.data?.running ?? null;
  // A scan started elsewhere (a schedule, another tab) is shown here too.
  useEffect(() => {
    if (running && running.id !== jobId) {
      setJobId(running.id);
      setFinished(null);
    }
  }, [running, jobId]);

  // A run that ended before its log panel connected never announces itself,
  // so its result is read from the stored log instead.
  const checkedAt = overview.dataUpdatedAt;
  useEffect(() => {
    if (!jobId || finished || running || !overview.data) return;
    let stale = false;
    void api.get<{ job: JobRecord; events: JobEvent[] }>(`/jobs/${jobId}`).then((res) => {
      if (!stale && res.job.endedAt) setFinished({ job: res.job, summary: parseScanSummary(jobStdout(res.events)) });
    }).catch(() => {});
    return () => {
      stale = true;
    };
    // Re-checked after every refresh of the overview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, finished, running, checkedAt]);

  const names = useMemo(() => (overview.data?.portals.companies ?? []).filter((c) => c.enabled).map((c) => c.name), [overview.data]);
  const typed = company.trim();
  const known = !typed || names.some((n) => n.toLowerCase().includes(typed.toLowerCase()));
  const lastJob = (jobs.data ?? []).find((j) => j.meta?.toolId === 'scan' && j.endedAt);

  if (overview.isLoading) return <LoadingBlock />;
  if (overview.error || !overview.data) return <ErrorBlock error={overview.error} onRetry={() => void overview.refetch()} />;
  const data = overview.data;
  const busy = Boolean(running) || starting;
  const last = data.lastRun;

  const start = async () => {
    setStarting(true);
    setError(null);
    setFinished(null);
    try {
      const job = await startTool('scan', { company: typed, dryRun: dry, postedAfter, verify, quiet: true }, typed ? `Scan: ${typed}${dry ? ' (preview)' : ''}` : dry ? 'Scan (preview)' : 'Scan');
      setJobId(job.id);
      // Wait for the server's own view, so the button stays off while it runs.
      await overview.refetch();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const onDone = (job: JobRecord, events: JobEvent[]) => {
    setFinished({ job, summary: parseScanSummary(jobStdout(events)) });
    void qc.invalidateQueries({ queryKey: ['scan'] });
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-5">
        <Card>
          <CardHeader
            title={<span className="flex items-center gap-2"><Radar className="size-4 text-accent" />Scan now</span>}
            description={`Checks ${data.portals.enabledCount ? `the ${fmt(data.portals.enabledCount)} enabled company boards` : 'every enabled company board'} in your scanner configuration for new postings that match your filters. It uses no AI and costs nothing.`}
            actions={<Link to="/tools/scan" className="text-[13px] text-accent hover:underline">All options</Link>}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Only one company (optional)" help={known ? 'Leave empty to scan every enabled company.' : 'No enabled company in your configuration matches this. The scan will find nothing to do.'} error={known ? undefined : 'No enabled company in your configuration matches this name.'}>
              <Input value={company} onChange={(e) => setCompany(e.target.value)} list="scan-company-names" placeholder="Start typing a company name" autoComplete="off" />
              <datalist id="scan-company-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
            </Field>
            <Field label="Only postings published since (optional)" help="Skips postings the employer published before this day.">
              <Input type="date" value={postedAfter} onChange={(e) => setPostedAfter(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
            </Field>
            <Switch checked={dry} onChange={setDry} label="Preview without saving" description="Shows what a scan would add. Your inbox and the scan history are not touched." />
            <Switch checked={verify} onChange={setVerify} label="Verify postings are still open" description="Checks each new posting before adding it. Slower, and may open a hidden browser." />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={<Radar className="size-4" />} loading={starting} disabled={busy || !data.portals.exists || Boolean(data.portals.error)} onClick={() => void start()}>
              {dry ? 'Preview scan' : 'Scan now'}
            </Button>
            <span className="text-[12.5px] text-muted">
              {dry ? 'Nothing will be saved.' : 'Adds new postings to your inbox and records everything it saw in the scan history.'}
            </span>
          </div>
          {running && <Callout tone="info" className="mt-3" title="A scan is running right now">Started {timeAgo(running.startedAt ?? running.createdAt)} as "{running.title}". Its progress is below. A second scan cannot start until it ends.</Callout>}
          {error && <Callout tone="danger" className="mt-3" title="Could not start the scan">{error}</Callout>}
        </Card>

        {finished && <SummaryCard summary={finished.summary} job={finished.job} />}

        {jobId && (
          <Card>
            <CardHeader title={finished ? 'Log of this scan' : 'Scan in progress'} description={finished ? undefined : 'You can leave this page: the scan keeps running, and its log stays under Activity.'} />
            <JobPanel key={jobId} jobId={jobId} onDone={onDone} logHeight={finished ? 'max-h-[300px]' : 'max-h-[440px]'} />
          </Card>
        )}

        {!jobId && data.runCount === 0 && !data.files.history.exists && data.portals.exists && (
          <Callout tone="info" title="No scan has run yet">Press "Scan now" for your first scan. Try "Preview without saving" first if you want to see what it would bring.</Callout>
        )}
      </div>

      <div className="space-y-5">
        <Card>
          <CardHeader title="Last scan" actions={last ? <LinkButton size="sm" variant="ghost" to="/scan/runs">All runs</LinkButton> : undefined} />
          {last ? (
            <div>
              <Row label="When">{formatDateTime(last.timestamp)} <span className="text-muted">({timeAgo(last.timestamp)})</span></Row>
              <Row label="Result">{last.status === 'completed' ? <Badge tone="ok">Completed</Badge> : <Badge tone="danger">Did not finish</Badge>}</Row>
              <Row label="New postings"><span className="tabular font-semibold">{fmt(num(last.new_added))}</span></Row>
              <Row label="Postings looked at"><span className="tabular">{fmt(num(last.found))}</span> from {fmt(num(last.companies))} companies</Row>
              <Row label="Boards with errors"><span className="tabular">{fmt(num(last.errors))}</span></Row>
            </div>
          ) : (
            <p className="text-[13.5px] text-muted">No saved scan yet. Previews are not recorded here.</p>
          )}
          {lastJob && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[13px]">
              <span className="text-muted">Most recent run in this app:</span>
              <JobStatusBadge status={lastJob.status} />
              <Link className="text-accent hover:underline" to={`/activity/${lastJob.id}`}>{lastJob.title}, {timeAgo(lastJob.endedAt)}</Link>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="What the scanner knows" />
          <Row label="Companies">{fmt(data.portals.enabledCount)} enabled of {fmt(data.portals.companies.length)} <Link className="ml-1 text-accent hover:underline" to="/settings/portals">Edit</Link></Row>
          <Row label="Scan history">{data.files.history.exists ? <>{formatBytes(data.files.history.size)} <Link className="ml-1 text-accent hover:underline" to="/scan/results">Browse</Link></> : <span className="text-muted">Empty</span>}</Row>
          <Row label="Saved runs">{fmt(data.runCount)}</Row>
        </Card>

        <MapCard map={data.map} />

        <Card>
          <CardHeader title="Scan with AI" description="Goes further than the plain scan: runs your saved web searches and reads career pages that have no job-board feed. Uses your Claude plan." />
          <ModeButton modeId="scan">Scan with web search</ModeButton>
        </Card>
      </div>
    </div>
  );
}
