// Running career-ops scripts from the catalogue.
import type { FastifyInstance } from 'fastify';
import { HttpError, codeRootProblem } from '../core/paths.ts';
import { availableTools, getTool } from '../core/registry/tools.ts';
import { execTool, startToolJob } from '../core/tools.ts';
import { invalidateDoctor } from './system.ts';

function ready(): void {
  const problem = codeRootProblem();
  if (problem) throw new HttpError(409, 'no_checkout', problem);
}

export default async function toolRoutes(app: FastifyInstance): Promise<void> {
  app.get('/tools', async () => {
    ready();
    return availableTools();
  });

  // Run and wait: for quick scripts whose result a page renders.
  app.post('/tools/exec', async (req) => {
    ready();
    const body = (req.body ?? {}) as any;
    const tool = getTool(String(body.id ?? ''));
    if (!tool) throw new HttpError(404, 'no_tool', 'Unknown tool.');
    const result = await execTool(tool.id, body.values ?? {}, { timeoutMs: tool.long ? 10 * 60_000 : 120_000 });
    if (tool.writes) invalidateDoctor();
    return result;
  });

  // Run in the background with a live log.
  app.post('/tools/start', async (req) => {
    ready();
    const body = (req.body ?? {}) as any;
    const tool = getTool(String(body.id ?? ''));
    if (!tool) throw new HttpError(404, 'no_tool', 'Unknown tool.');
    const job = startToolJob(tool.id, body.values ?? {}, typeof body.title === 'string' ? body.title : undefined);
    if (tool.writes) invalidateDoctor();
    return job;
  });
}
