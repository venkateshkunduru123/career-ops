// Follow one job live: stored events first, then new ones as they happen.
import { useEffect, useRef, useState } from 'react';
import type { JobEvent, JobRecord } from '../../shared/types.ts';

export type JobStream = {
  events: JobEvent[];
  /** Text the agent is still writing (not yet a finished block). */
  partial: string;
  job: JobRecord | null;
  /** True until the job has ended and the stream closed. */
  live: boolean;
  error: string | null;
};

/**
 * @param jobId the job to follow, or null for nothing
 * @param initial events already loaded (the stream then starts after them)
 */
export function useJobStream(jobId: string | null, initial?: { job: JobRecord | null; events: JobEvent[] }): JobStream {
  const [events, setEvents] = useState<JobEvent[]>(initial?.events ?? []);
  const [partial, setPartial] = useState('');
  const [job, setJob] = useState<JobRecord | null>(initial?.job ?? null);
  const [live, setLive] = useState(Boolean(jobId) && !initial?.job?.endedAt);
  const [error, setError] = useState<string | null>(null);
  const lastSeq = useRef(0);

  useEffect(() => {
    const seed = initial?.events ?? [];
    setEvents(seed);
    setPartial('');
    setJob(initial?.job ?? null);
    setError(null);
    lastSeq.current = seed.length ? seed[seed.length - 1].seq : 0;
    if (!jobId || initial?.job?.endedAt) {
      setLive(false);
      return;
    }
    setLive(true);
    let closed = false;
    let source: EventSource | null = null;
    let retry: number | undefined;
    let attempts = 0;

    const open = () => {
      source = new EventSource(`/api/jobs/${jobId}/events?after=${lastSeq.current}`);
      source.addEventListener('event', (msg) => {
        attempts = 0;
        const event = JSON.parse((msg as MessageEvent).data) as JobEvent;
        if (event.type === 'delta') {
          setPartial((p) => p + (event.data?.text ?? ''));
          return;
        }
        if (event.seq <= lastSeq.current) return;
        lastSeq.current = event.seq;
        // A finished block replaces whatever was streaming.
        if (event.type === 'text' || event.type === 'tool' || event.type === 'result' || event.type === 'error') setPartial('');
        setEvents((list) => [...list, event]);
      });
      source.addEventListener('end', (msg) => {
        setJob(JSON.parse((msg as MessageEvent).data) as JobRecord);
        setPartial('');
        setLive(false);
        closed = true;
        source?.close();
      });
      source.onerror = () => {
        source?.close();
        if (closed) return;
        // The connection dropped (server restart, sleep). Resume after the
        // last event we have, a few times, then give up visibly.
        attempts += 1;
        if (attempts > 6) {
          setError('Lost the connection to this run. Reload to see its final state.');
          setLive(false);
          return;
        }
        retry = window.setTimeout(open, 800 * attempts);
      };
    };
    open();
    return () => {
      closed = true;
      source?.close();
      if (retry) window.clearTimeout(retry);
    };
    // `initial` is a seed read once per job, not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  return { events, partial, job, live, error };
}
