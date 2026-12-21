// AI modes and conversations.
import type { FastifyInstance } from 'fastify';
import { HttpError, codeRootProblem } from '../core/paths.ts';
import {
  SCOPE_INFO, deleteSession, getSession, listSessions, renameSession, sendMessage, startSession, stopSession, toolsForScope,
} from '../core/agent.ts';
import { getJob, readEvents } from '../core/jobs.ts';
import { availableModes } from '../core/registry/modes.ts';
import { invalidateDoctor } from './system.ts';
import type { AgentScope } from '../../shared/types.ts';

function ready(): void {
  const problem = codeRootProblem();
  if (problem) throw new HttpError(409, 'no_checkout', problem);
}

function scopeOf(value: unknown): AgentScope | undefined {
  return value === 'read' || value === 'research' || value === 'write' ? value : undefined;
}

export default async function agentRoutes(app: FastifyInstance): Promise<void> {
  app.get('/modes', async () => {
    ready();
    const scopes = Object.fromEntries(
      (Object.keys(SCOPE_INFO) as AgentScope[]).map((s) => [s, { ...SCOPE_INFO[s], tools: toolsForScope(s).allowed }]),
    );
    return { modes: availableModes(), scopes };
  });

  app.get('/agent/sessions', async () => listSessions());

  app.post('/agent/sessions', async (req) => {
    ready();
    const body = (req.body ?? {}) as any;
    const inputs: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.inputs ?? {})) if (typeof v === 'string') inputs[k] = v;
    const started = await startSession({
      modeId: typeof body.modeId === 'string' && body.modeId ? body.modeId : null,
      inputs,
      text: typeof body.text === 'string' ? body.text : '',
      scope: scopeOf(body.scope),
      title: typeof body.title === 'string' ? body.title : undefined,
    });
    invalidateDoctor();
    return started;
  });

  app.get('/agent/sessions/:id', async (req) => {
    const session = getSession((req.params as any).id);
    if (!session) throw new HttpError(404, 'no_session', 'Conversation not found.');
    const turns = session.turns.map((jobId) => ({ job: getJob(jobId), events: readEvents(jobId) })).filter((t) => t.job);
    return { session, turns };
  });

  app.post('/agent/sessions/:id/messages', async (req) => {
    ready();
    const body = (req.body ?? {}) as any;
    const sent = sendMessage((req.params as any).id, String(body.text ?? ''));
    invalidateDoctor();
    return sent;
  });

  app.post('/agent/sessions/:id/stop', async (req) => ({ stopped: stopSession((req.params as any).id) }));

  app.patch('/agent/sessions/:id', async (req) => renameSession((req.params as any).id, String(((req.body ?? {}) as any).title ?? '')));

  app.delete('/agent/sessions/:id', async (req) => {
    if (!deleteSession((req.params as any).id)) throw new HttpError(404, 'no_session', 'Conversation not found.');
    return { deleted: true };
  });
}
