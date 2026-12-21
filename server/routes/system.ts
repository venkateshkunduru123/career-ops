// System status, setup check and UI settings.
import type { FastifyInstance } from 'fastify';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { STATE_DIR, UI_ROOT, loadSettings, saveSettings, settingsLocks } from '../config.ts';
import { HttpError, codeRoot, codeRootProblem, dataRoot, isDir, resetRootCache } from '../core/paths.ts';
import { cliVersion, resolveCli } from '../core/agent.ts';
import { execTool } from '../core/tools.ts';
import type { DoctorReport, SystemStatus } from '../../shared/types.ts';

function readVersion(root: string): string | null {
  for (const file of ['VERSION', 'package.json']) {
    const abs = path.join(root, file);
    if (!existsSync(abs)) continue;
    try {
      const text = readFileSync(abs, 'utf8').trim();
      if (file === 'VERSION') return text.split('\n')[0].split('#')[0].trim();
      return JSON.parse(text).version ?? null;
    } catch {
      /* try the next source */
    }
  }
  return null;
}

let doctorCache: { at: number; value: DoctorReport } | null = null;

export async function doctor(fresh = false): Promise<DoctorReport> {
  if (!fresh && doctorCache && Date.now() - doctorCache.at < 15_000) return doctorCache.value;
  const res = await execTool('doctor');
  const json = res.json as DoctorReport | undefined;
  if (!json || typeof json !== 'object') {
    throw new HttpError(502, 'doctor_failed', `The career-ops setup check did not return a result. ${res.stderr.trim().split('\n')[0] ?? ''}`.trim());
  }
  const value: DoctorReport = {
    ...json,
    missing: json.missing ?? [],
    unpersonalized: json.unpersonalized ?? [],
    warnings: json.warnings ?? [],
  };
  doctorCache = { at: Date.now(), value };
  return value;
}

export function invalidateDoctor(): void {
  doctorCache = null;
}

export default async function systemRoutes(app: FastifyInstance): Promise<void> {
  app.get('/system/status', async (): Promise<SystemStatus> => {
    const settings = loadSettings();
    const problem = codeRootProblem();
    const data = await dataRoot();
    const cli = resolveCli();
    const uiPkg = JSON.parse(readFileSync(path.join(UI_ROOT, 'package.json'), 'utf8'));
    return {
      ui: { version: uiPkg.version, stateDir: STATE_DIR },
      codeRoot: settings.codeRoot,
      codeRootProblem: problem,
      dataRoot: data,
      sameRoot: path.resolve(data) === path.resolve(settings.codeRoot),
      careerOpsVersion: problem ? null : readVersion(settings.codeRoot),
      agent: { bin: settings.agent.bin, resolved: cli?.resolved ?? null, version: cli ? await cliVersion() : null, model: settings.agent.model },
      locks: settingsLocks(),
      sandbox: path.relative(UI_ROOT, path.resolve(data)).startsWith('.sandbox'),
    };
  });

  app.get('/system/doctor', async (req) => {
    if (codeRootProblem()) throw new HttpError(409, 'no_checkout', codeRootProblem()!);
    const fresh = (req.query as any)?.fresh === '1';
    return doctor(fresh);
  });

  app.get('/settings', async () => ({ settings: loadSettings(), locks: settingsLocks() }));

  app.put('/settings', async (req) => {
    const body = (req.body ?? {}) as any;
    const locks = settingsLocks();
    const patch: any = {};
    if (typeof body.codeRoot === 'string') {
      if (locks.codeRoot) throw new HttpError(409, 'locked', 'The career-ops folder is set by an environment variable for this run.');
      const next = path.resolve(body.codeRoot.trim());
      if (!isDir(next)) throw new HttpError(400, 'bad_folder', `Folder not found: ${next}`);
      for (const marker of ['doctor.mjs', 'path-resolver.mjs', 'modes']) {
        if (!existsSync(path.join(next, marker))) throw new HttpError(400, 'not_career_ops', `That folder is not a career-ops checkout (missing ${marker}).`);
      }
      patch.codeRoot = next;
    }
    if (body.dataRootOverride !== undefined) {
      if (locks.dataRoot) throw new HttpError(409, 'locked', 'The data folder is set by an environment variable for this run.');
      if (body.dataRootOverride === null || body.dataRootOverride === '') patch.dataRootOverride = null;
      else {
        const next = path.resolve(String(body.dataRootOverride).trim());
        if (!isDir(next)) throw new HttpError(400, 'bad_folder', `Folder not found: ${next}`);
        patch.dataRootOverride = next;
      }
    }
    if (body.agent && typeof body.agent === 'object') {
      patch.agent = {};
      if (typeof body.agent.bin === 'string' && body.agent.bin.trim()) patch.agent.bin = body.agent.bin.trim();
      if (body.agent.model !== undefined) patch.agent.model = body.agent.model ? String(body.agent.model).trim() : null;
      if (body.agent.maxParallel !== undefined) patch.agent.maxParallel = Number(body.agent.maxParallel);
      if (body.agent.timeoutMinutes !== undefined) patch.agent.timeoutMinutes = Number(body.agent.timeoutMinutes);
    }
    const settings = saveSettings(patch);
    resetRootCache();
    invalidateDoctor();
    void codeRoot;
    return { settings, locks };
  });
}
