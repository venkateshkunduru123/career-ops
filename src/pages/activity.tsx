// Activity: everything that ran, with its log.
import { Bot, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Link, Route, Routes, useParams } from 'react-router';
import { JobPanel } from '../components/job-log.tsx';
import { JobStatusBadge } from '../components/status.tsx';
import { Callout, Card, EmptyState, ErrorBlock, LinkButton, LoadingBlock, Mono, Page, PageHeader, Segmented, Table, Td, Th } from '../components/ui.tsx';
import { formatDateTime, formatDuration } from '../lib/format.ts';
import { useJob, useJobs } from '../lib/queries.ts';

function List() {
  const [kind, setKind] = useState<'all' | 'tool' | 'agent'>('all');
  const jobs = useJobs({ kind: kind === 'all' ? undefined : kind });
  return (
    <Page>
      <PageHeader
        title="Activity"
        description="Every script run and AI run started from this app, newest first. Logs are kept so you can see exactly what happened."
        actions={<Segmented value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'tool', label: 'Tools' }, { value: 'agent', label: 'AI runs' }]} />}
      />
      {jobs.isLoading && <LoadingBlock />}
      {jobs.error && <ErrorBlock error={jobs.error} onRetry={() => void jobs.refetch()} />}
      {jobs.data?.length === 0 && <EmptyState title="Nothing has run yet">Start a scan, run a tool, or ask the assistant. It will show up here.</EmptyState>}
      {jobs.data && jobs.data.length > 0 && (
        <Table>
          <thead>
            <tr><Th>Run</Th><Th>Status</Th><Th>Started</Th><Th align="right">Took</Th><Th>Outcome</Th></tr>
          </thead>
          <tbody>
            {jobs.data.map((job) => {
              const took = job.startedAt && job.endedAt ? new Date(job.endedAt).getTime() - new Date(job.startedAt).getTime() : null;
              const to = job.kind === 'agent' && job.meta?.sessionId ? `/assistant/${job.meta.sessionId}` : `/activity/${job.id}`;
              return (
                <tr key={job.id} className="hover:bg-surface-2/60">
                  <Td>
                    <Link to={to} className="flex items-center gap-2 font-medium hover:text-accent">
                      {job.kind === 'agent' ? <Bot className="size-4 shrink-0 text-muted" /> : <Wrench className="size-4 shrink-0 text-muted" />}
                      <span className="line-clamp-1">{job.title}</span>
                    </Link>
                  </Td>
                  <Td><JobStatusBadge status={job.status} /></Td>
                  <Td className="whitespace-nowrap text-muted">{formatDateTime(job.startedAt ?? job.createdAt)}</Td>
                  <Td align="right" className="tabular whitespace-nowrap text-muted">{took !== null ? formatDuration(took) : '—'}</Td>
                  <Td className="max-w-[360px] text-muted"><span className="line-clamp-1">{job.summary ?? ''}</span></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Page>
  );
}

function Detail() {
  const { id = '' } = useParams();
  const loaded = useJob(id);
  if (loaded.isLoading) return <LoadingBlock />;
  if (loaded.error || !loaded.data) {
    return <Page width="narrow"><Callout tone="danger" title="Run not found">It may have been cleared from the history. <Link className="text-accent hover:underline" to="/activity">Back to Activity</Link>.</Callout></Page>;
  }
  const job = loaded.data.job;
  return (
    <Page>
      <PageHeader
        title={job.title}
        back={{ to: '/activity', label: 'Activity' }}
        description={`Started ${formatDateTime(job.startedAt ?? job.createdAt)}`}
        actions={job.kind === 'agent' && job.meta?.sessionId ? <LinkButton to={`/assistant/${job.meta.sessionId}`} variant="primary">Open conversation</LinkButton> : job.meta?.toolId ? <LinkButton to={`/tools/${job.meta.toolId}`}>Run again</LinkButton> : undefined}
      />
      {job.kind === 'tool' && (
        <p className="mb-3 text-[13px] text-muted">
          Command: <Mono>node {job.meta?.script} {(job.meta?.argv ?? []).join(' ')}</Mono>
        </p>
      )}
      <Card>
        {job.kind === 'tool' ? <JobPanel jobId={job.id} logHeight="max-h-[65vh]" /> : <Callout tone="info">This is one turn of an AI conversation. Open the conversation to read it.</Callout>}
      </Card>
    </Page>
  );
}

export default function ActivityPage() {
  return (
    <Routes>
      <Route index element={<List />} />
      <Route path=":id" element={<Detail />} />
    </Routes>
  );
}
