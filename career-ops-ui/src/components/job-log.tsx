// Live output of a background script run.
import { Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { JobEvent, JobRecord } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatDuration } from '../lib/format.ts';
import { invalidateData, keys, useJob } from '../lib/queries.ts';
import { useJobStream } from '../lib/use-job-stream.ts';
import { DataView } from './data-view.tsx';
import { JobStatusBadge } from './status.tsx';
import { Button, Callout, cx, LoadingBlock, Segmented } from './ui.tsx';

function parseJson(text: string): unknown {
  const t = text.trim();
  if (!t) return undefined;
  try {
    return JSON.parse(t);
  } catch {
    /* fall through */
  }
  for (const at of [t.indexOf('{'), t.indexOf('[')].filter((i) => i >= 0).sort((a, b) => a - b)) {
    try {
      return JSON.parse(t.slice(at));
    } catch {
      /* next */
    }
  }
  return undefined;
}

/** The plain text a script printed, in order. */
export function eventsToText(events: JobEvent[], stream: 'stdout' | 'all' = 'all'): string {
  const out: string[] = [];
  for (const e of events) {
    if (e.type === 'stdout' || (stream === 'all' && e.type === 'stderr')) out.push(...(e.data?.lines ?? []));
    else if (stream === 'all' && e.type === 'error') out.push(`Error: ${e.data?.message ?? ''}`);
  }
  return out.join('\n');
}

export function LogLines({ events, className, follow }: { events: JobEvent[]; className?: string; follow?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && follow && pinned.current) el.scrollTop = el.scrollHeight;
  }, [events, follow]);
  return (
    <div
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget;
        // Keep following only while the reader is at the bottom.
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
      className={cx('overflow-auto rounded-lg border border-line bg-surface-2 p-3 font-mono text-[12.5px] leading-relaxed', className)}
    >
      {events.length === 0 && <div className="text-muted">Waiting for output…</div>}
      {events.map((e) => {
        if (e.type === 'status') return <div key={e.seq} className="text-muted">$ {e.data?.message}</div>;
        if (e.type === 'error') return <div key={e.seq} className="text-danger">{e.data?.message}</div>;
        if (e.type === 'stdout' || e.type === 'stderr') {
          return (
            <div key={e.seq} className={cx('whitespace-pre-wrap break-words', e.type === 'stderr' && 'text-warn')}>
              {(e.data?.lines ?? []).join('\n') || '\u00a0'}
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

/**
 * Follow a tool job: live log while it runs, then its result. Calls onDone
 * once when the job ends.
 */
export function JobPanel({ jobId, onDone, logHeight = 'max-h-[420px]', resultFirst = true }: {
  jobId: string; onDone?: (job: JobRecord, events: JobEvent[]) => void; logHeight?: string; resultFirst?: boolean;
}) {
  const qc = useQueryClient();
  const loaded = useJob(jobId);
  if (loaded.isLoading) return <LoadingBlock label="Opening run…" />;
  if (loaded.error || !loaded.data) return <Callout tone="danger" title="Run not found">It may have been cleared from the history.</Callout>;
  return <JobPanelInner key={jobId} initial={loaded.data} onDone={onDone} logHeight={logHeight} resultFirst={resultFirst} onEnded={() => {
    void qc.invalidateQueries({ queryKey: keys.jobs });
    void qc.invalidateQueries({ queryKey: keys.job(jobId) });
    invalidateData(qc);
  }} />;
}

function JobPanelInner({ initial, onDone, onEnded, logHeight, resultFirst }: {
  initial: { job: JobRecord; events: JobEvent[] }; onDone?: (job: JobRecord, events: JobEvent[]) => void; onEnded: () => void; logHeight: string; resultFirst: boolean;
}) {
  const stream = useJobStream(initial.job.id, initial);
  const job = stream.job ?? initial.job;
  const [view, setView] = useState<'result' | 'log'>('log');
  const [stopping, setStopping] = useState(false);
  const notified = useRef(Boolean(initial.job.endedAt));
  const wantsJson = job.meta?.output === 'json';
  const result = useMemo(() => (wantsJson && !stream.live ? parseJson(eventsToText(stream.events, 'stdout')) : undefined), [wantsJson, stream.live, stream.events]);

  useEffect(() => {
    if (!stream.live && stream.job?.endedAt && !notified.current) {
      notified.current = true;
      onEnded();
      onDone?.(stream.job, stream.events);
    }
  }, [stream.live, stream.job, stream.events, onDone, onEnded]);

  useEffect(() => {
    if (!stream.live && result !== undefined && resultFirst) setView('result');
  }, [stream.live, result, resultFirst]);

  const duration = job.startedAt && job.endedAt ? new Date(job.endedAt).getTime() - new Date(job.startedAt).getTime() : null;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <JobStatusBadge status={stream.live ? (job.status === 'queued' ? 'queued' : 'running') : job.status} />
        <span className="text-[13px] text-muted">
          {stream.live ? 'Running…' : job.summary ?? ''}
          {duration !== null && !job.summary?.includes('Finished') ? ` · ${formatDuration(duration)}` : ''}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {result !== undefined && (
            <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'result', label: 'Result' }, { value: 'log', label: 'Log' }]} />
          )}
          {stream.live && (
            <Button
              size="sm"
              variant="secondary"
              loading={stopping}
              icon={<Square className="size-3.5" />}
              onClick={async () => {
                setStopping(true);
                try {
                  await api.post(`/jobs/${job.id}/cancel`);
                } finally {
                  setStopping(false);
                }
              }}
            >
              Stop
            </Button>
          )}
        </div>
      </div>
      {stream.error && <Callout tone="warn" className="mb-2">{stream.error}</Callout>}
      {view === 'result' && result !== undefined ? (
        <div className="rounded-lg border border-line bg-surface p-3"><DataView data={result} /></div>
      ) : (
        <LogLines events={stream.events} follow={stream.live} className={logHeight} />
      )}
    </div>
  );
}
