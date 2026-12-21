// Career Ops UI server.
//
// Local-only: binds to 127.0.0.1, refuses requests whose Host or Origin is
// not this machine, and requires a custom header on every change so no other
// website open in the browser can drive it.
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { HOST, PORT, UI_ROOT, loadSettings } from './config.ts';
import { HttpError, codeRootProblem } from './core/paths.ts';
import { flushJobs } from './core/jobs.ts';
import systemRoutes from './routes/system.ts';
import fileRoutes from './routes/files.ts';
import envRoutes from './routes/env.ts';
import toolRoutes from './routes/tools.ts';
import jobRoutes from './routes/jobs.ts';
import agentRoutes from './routes/agent.ts';
import trackerRoutes from './routes/tracker.ts';
import pipelineRoutes from './routes/pipeline.ts';
import reportRoutes from './routes/reports.ts';
import scanRoutes from './routes/scan.ts';
import configRoutes from './routes/config.ts';
import documentRoutes from './routes/documents.ts';
import interviewRoutes from './routes/interview.ts';
import networkRoutes from './routes/network.ts';
import insightRoutes from './routes/insights.ts';

const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function hostnameOf(hostHeader: string | undefined): string {
  if (!hostHeader) return '';
  const h = hostHeader.trim().toLowerCase();
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1);
  return h.split(':')[0];
}

function guard(req: FastifyRequest): void {
  // DNS rebinding: a hostile page can point its own domain at 127.0.0.1, but
  // it cannot make the browser send "localhost" as the Host.
  if (!LOCAL_HOSTNAMES.has(hostnameOf(req.headers.host))) {
    throw new HttpError(403, 'bad_host', 'This app only answers on localhost.');
  }
  const origin = req.headers.origin;
  if (origin) {
    let ok = false;
    try {
      ok = LOCAL_HOSTNAMES.has(new URL(origin).hostname.toLowerCase());
    } catch {
      ok = false;
    }
    if (!ok) throw new HttpError(403, 'bad_origin', 'Cross-site request refused.');
  }
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') {
    throw new HttpError(403, 'cross_site', 'Cross-site request refused.');
  }
  // A custom header cannot be added by a plain cross-site form or image tag,
  // so every change must carry it.
  if (req.url.startsWith('/api/') && req.method !== 'GET' && req.method !== 'HEAD') {
    if (req.headers['x-career-ops-ui'] !== '1') throw new HttpError(403, 'missing_header', 'Request refused.');
  }
}

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 40 * 1024 * 1024 });

  app.addHook('onRequest', async (req) => {
    guard(req);
  });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Frame-Options', 'SAMEORIGIN');
  });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof HttpError) {
      reply.code(err.status).send({ error: { code: err.code, message: err.message } });
      return;
    }
    if (err?.validation || err?.statusCode === 400) {
      reply.code(400).send({ error: { code: 'bad_request', message: err.message } });
      return;
    }
    if (err?.statusCode === 413) {
      reply.code(413).send({ error: { code: 'too_large', message: 'That is too large to send.' } });
      return;
    }
    console.error(err);
    reply.code(500).send({ error: { code: 'internal', message: err?.message || 'Something went wrong on the server.' } });
  });

  await app.register(async (api) => {
    await api.register(systemRoutes);
    await api.register(fileRoutes);
    await api.register(envRoutes);
    await api.register(toolRoutes);
    await api.register(jobRoutes);
    await api.register(agentRoutes);
    await api.register(trackerRoutes);
    await api.register(pipelineRoutes);
    await api.register(reportRoutes);
    await api.register(scanRoutes);
    await api.register(configRoutes);
    await api.register(documentRoutes);
    await api.register(interviewRoutes);
    await api.register(networkRoutes);
    await api.register(insightRoutes);
  }, { prefix: '/api' });

  const dist = path.join(UI_ROOT, 'dist');
  if (existsSync(path.join(dist, 'index.html'))) {
    await app.register(fastifyStatic, { root: dist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        reply.code(404).send({ error: { code: 'not_found', message: 'No such endpoint.' } });
        return;
      }
      // Single-page app: every other path is a client-side route.
      reply.type('text/html').sendFile('index.html');
    });
  } else {
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        reply.code(404).send({ error: { code: 'not_found', message: 'No such endpoint.' } });
        return;
      }
      reply.type('text/plain').send('Career Ops UI server is running. In development open the Vite address (http://127.0.0.1:4311). For a production build run: npm run build');
    });
  }
  return app;
}

async function main(): Promise<void> {
  const app = await buildServer();
  await app.listen({ host: HOST, port: PORT });
  const settings = loadSettings();
  const problem = codeRootProblem();
  console.log(`Career Ops UI  http://${HOST}:${PORT}`);
  console.log(`career-ops     ${settings.codeRoot}${problem ? `  (problem: ${problem})` : ''}`);
  if (settings.dataRootOverride) console.log(`data root      ${settings.dataRootOverride}`);
  const stop = () => {
    flushJobs();
    app.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
if (invoked.endsWith(path.join('server', 'index.ts').toLowerCase())) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
