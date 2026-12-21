// Job list, logs and the live event stream.
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../core/paths.ts';
import { cancelJob, getJob, listJobs, readEvents, subscribe } from '../core/jobs.ts';
import type { JobEvent, JobKind, JobRecord } from '../../shared/types.ts';

export default async function jobRoutes(app: FastifyInstance): Promise<void> {
  app.get('/jobs', async (req) => {
    const q = req.query as any;
    const kind = q?.kind === 'tool' || q?.kind === 'agent' ? (q.kind as JobKind) : undefined;
    const limit = Math.min(300, Math.max(1, Number(q?.limit) || 100));
    return listJobs({ kind, limit });
  });

  app.get('/jobs/:id', async (req) => {
    const job = getJob((req.params as any).id);
    if (!job) throw new HttpError(404, 'no_job', 'Run not found.');
    return { job, events: readEvents(job.id) };
  });

  app.post('/jobs/:id/cancel', async (req) => {
    const id = (req.params as any).id;
    if (!getJob(id)) throw new HttpError(404, 'no_job', 'Run not found.');
    return { cancelled: cancelJob(id) };
  });

  // Server-sent events: stored events after `after`, then live ones, then `end`.
  app.get('/jobs/:id/events', async (req, reply) => {
    const id = (req.params as any).id;
    const job = getJob(id);
    if (!job) throw new HttpError(404, 'no_job', 'Run not found.');
    const after = Number((req.query as any)?.after) || 0;
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = (name: string, data: unknown) => {
      res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    let lastSeq = after;
    const push = (event: JobEvent) => {
      // Stored events have increasing seq; a live one that the replay already
      // covered is skipped. Transient events (seq -1) always pass.
      if (event.seq !== -1) {
        if (event.seq <= lastSeq) return;
        lastSeq = event.seq;
      }
      send('event', event);
    };
    // Subscribe first, buffering, so nothing emitted during the replay is lost.
    const buffered: JobEvent[] = [];
    let replaying = true;
    let ended: JobRecord | null = null;
    const finish = (done: JobRecord) => {
      send('end', done);
      clearInterval(heartbeat);
      res.end();
    };
    const off = subscribe(
      id,
      (event) => (replaying ? buffered.push(event) : push(event)),
      (done) => {
        if (replaying) ended = done;
        else finish(done);
      },
    );
    const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 15_000);
    req.raw.on('close', () => {
      clearInterval(heartbeat);
      off();
    });
    for (const event of readEvents(id, after)) push(event);
    replaying = false;
    for (const event of buffered) push(event);
    if (ended) finish(ended);
  });
}
