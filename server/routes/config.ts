// Configuration editors: the profile, the scanner configuration and plugins.
//
// Form saves arrive as small edit lists and are applied to the YAML document
// in place (server/core/config-yaml.ts), so comments, key order and quoting in
// these hand-maintained files survive. career-ops' own validators run after
// every read and write and their findings travel with the response.
import type { FastifyInstance } from 'fastify';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyOps, parseOps, readYaml, type ConfigOp } from '../core/config-yaml.ts';
import { backupFile, readSnapshot, writeTextFile } from '../core/files.ts';
import { HttpError, codeRoot, codeRootProblem, dataRoot, isDir, isFile, resolveUserFile } from '../core/paths.ts';
import { execTool } from '../core/tools.ts';
import { invalidateDoctor } from './system.ts';

type Kind = 'profile' | 'portals';
type Issue = { level: 'error' | 'warn' | 'info'; path: string | null; message: string };

const FILES: Record<Kind, { rel: string; tool: string; label: string }> = {
  profile: { rel: 'config/profile.yml', tool: 'validate-profile', label: 'profile' },
  portals: { rel: 'portals.yml', tool: 'validate-portals', label: 'scanner configuration' },
};
const PLUGINS_REL = 'config/plugins.yml';

function kindOf(raw: unknown): Kind {
  if (raw === 'profile' || raw === 'portals') return raw;
  throw new HttpError(404, 'no_config', 'Unknown configuration file.');
}

// ---- validators ---------------------------------------------------------------

const issueCache = new Map<string, { hash: string; issues: Issue[] }>();

async function validatorIssues(kind: Kind, hash: string): Promise<Issue[]> {
  const hit = issueCache.get(kind);
  if (hit && hit.hash === hash) return hit.issues;
  if (codeRootProblem()) return [];
  const issues: Issue[] = [];
  try {
    const res = await execTool(FILES[kind].tool, {}, { timeoutMs: 30_000 });
    if (kind === 'profile') {
      const findings = (res.json as any)?.findings;
      if (Array.isArray(findings)) {
        for (const f of findings) {
          const level = f?.level === 'error' ? 'error' : f?.level === 'info' ? 'info' : 'warn';
          // The script prefixes some messages with the file's full path; the page already says which file this is.
          const message = String(f?.message ?? '').replace(/^.*?profile\.yml: /, '');
          issues.push({ level, path: typeof f?.key === 'string' ? f.key : null, message });
        }
      } else if (!res.ok) {
        issues.push({ level: 'warn', path: null, message: `The profile check could not run: ${firstLine(res.stderr || res.stdout)}` });
      }
    } else {
      for (const line of res.stdout.split(/\r?\n/)) {
        const m = /^(warning|error): (.*)$/.exec(line.trim());
        if (!m) continue;
        const cut = m[2].indexOf(': ');
        issues.push({
          level: m[1] === 'error' ? 'error' : 'warn',
          path: cut > 0 ? m[2].slice(0, cut) : null,
          message: cut > 0 ? m[2].slice(cut + 2) : m[2],
        });
      }
      const failed = /validate-portals failed: (.*)/.exec(`${res.stderr}\n${res.stdout}`);
      if (failed) issues.push({ level: 'error', path: null, message: failed[1].trim() });
      else if (!res.ok && issues.every((i) => i.level !== 'error')) {
        issues.push({ level: 'warn', path: null, message: `The scanner configuration check could not run: ${firstLine(res.stderr || res.stdout)}` });
      }
    }
  } catch (err) {
    issues.push({ level: 'warn', path: null, message: `The check could not run: ${err instanceof Error ? err.message : String(err)}` });
  }
  issueCache.set(kind, { hash, issues });
  return issues;
}

/** JSON with sorted keys, to compare two documents whatever their key order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v);
}

function firstLine(text: string): string {
  return text.trim().split(/\r?\n/)[0] ?? '';
}

// ---- reference lists from the checkout ----------------------------------------

const MARKET_NAMES: Record<string, string> = {
  de: 'German (DACH)', fr: 'French (FR/BE/CH/LU)', ar: 'Arabic (Middle East)', ja: 'Japanese (Japan)', tr: 'Turkish (Turkey)',
  hi: 'Hindi (India)', es: 'Spanish (ES/LatAm)', pt: 'Portuguese (BR/PT)', it: 'Italian (Italy)', nl: 'Dutch (NL/BE)',
  pl: 'Polish (Poland)', da: 'Danish (Denmark)', ru: 'Russian', ua: 'Ukrainian (Ukraine)', zh: 'Chinese, Simplified',
  'zh-TW': 'Chinese, Traditional', ko: 'Korean (South Korea)', id: 'Indonesian (Indonesia)', sg: 'Singapore (English)', vi: 'Vietnamese (Vietnam)',
};

function safeList(dir: string): string[] {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

function templateNames(dir: string, prefix: string): string[] {
  const out: string[] = [];
  for (const file of safeList(dir)) {
    if (file.startsWith(`${prefix}.`) && file.endsWith('.html') && file !== `${prefix}.html`) out.push(file.slice(prefix.length + 1, -5));
  }
  return out;
}

async function profileExtra(): Promise<Record<string, unknown>> {
  const root = codeRoot();
  const modes = path.join(root, 'modes');
  const markets = [{ dir: 'modes', label: 'Default (global, English)' }];
  for (const name of safeList(modes)) {
    if (isDir(path.join(modes, name)) && isFile(path.join(modes, name, '_shared.md'))) {
      markets.push({ dir: `modes/${name}`, label: MARKET_NAMES[name] ?? name });
    }
  }
  const data = await dataRoot();
  const own = templateNames(path.join(data, 'data', 'templates'), 'cv-template');
  const builtIn = templateNames(path.join(root, 'templates'), 'cv-template');
  return {
    markets,
    cvTemplates: [...new Set([...builtIn, ...own])],
    ownCvTemplates: own,
    coverTemplates: templateNames(path.join(root, 'templates'), 'cover-letter-template'),
  };
}

function portalsExtra(): Record<string, unknown> {
  const providers = safeList(path.join(codeRoot(), 'providers'))
    .filter((f) => f.endsWith('.mjs') && !f.startsWith('_'))
    .map((f) => f.slice(0, -4));
  return { providers };
}

// ---- payload ------------------------------------------------------------------

/**
 * @param deferIssues answer without waiting for a validator run that is not
 *   cached yet (the scanner check takes about a second); the browser then
 *   re-reads the file to get the findings.
 */
async function payload(kind: Kind, deferIssues = false): Promise<Record<string, unknown>> {
  const { rel, abs } = await resolveUserFile(FILES[kind].rel);
  const snap = readSnapshot(abs);
  if (snap.truncated) throw new HttpError(413, 'too_large', `${rel} is too large to edit here.`);
  const parsed = snap.exists ? readYaml(snap.content) : { data: null, error: null };
  const data = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : {};
  const notMapping = snap.exists && !parsed.error && parsed.data !== null && data !== parsed.data;
  const checkable = snap.exists && !parsed.error;
  const issuesPending = checkable && deferIssues && issueCache.get(kind)?.hash !== snap.hash;
  const issues = checkable && !issuesPending ? await validatorIssues(kind, snap.hash) : [];
  return {
    kind,
    path: rel,
    exists: snap.exists,
    hash: snap.hash,
    size: snap.size,
    mtime: snap.mtime,
    data,
    parseError: parsed.error ?? (notMapping ? 'The file does not hold a list of settings.' : null),
    issues,
    issuesPending,
    extra: kind === 'profile' ? await profileExtra() : portalsExtra(),
  };
}

async function patchFile(rel: string, body: any, guard?: (ops: ConfigOp[]) => void): Promise<{ minimal: boolean; changed: boolean }> {
  if (typeof body?.baseHash !== 'string') throw new HttpError(400, 'no_base', 'The save did not say which version of the file it was made from. Reload the page.');
  const { ops, order } = parseOps(body.ops, body.order);
  guard?.(ops);
  const file = await resolveUserFile(rel);
  const snap = readSnapshot(file.abs);
  if (!snap.exists) throw new HttpError(404, 'missing', `${file.rel} does not exist yet. Create it first.`);
  if (snap.truncated) throw new HttpError(413, 'too_large', `${file.rel} is too large to edit here.`);
  if (snap.hash !== body.baseHash) {
    throw new HttpError(409, 'conflict', 'This file changed on disk after you opened it (a scan or another tool may have written it). Reload it and re-apply your change.');
  }
  const result = applyOps(snap.content, ops, order);
  if (result.changed) {
    writeTextFile(file.rel, file.abs, result.text, body.baseHash);
    invalidateDoctor();
  }
  return { minimal: result.minimal, changed: result.changed };
}

// ---- plugins ------------------------------------------------------------------

/** career-ops' plugin engine modules. Read before use: none of them has import-time side effects. */
const ENGINE_MODULES = new Set(['plugins/_engine.mjs', 'plugins/_registry.mjs', 'plugins/_lock.mjs']);
const moduleCache = new Map<string, { mtime: number; mod: any }>();

async function engineModule(rel: string): Promise<any> {
  if (!ENGINE_MODULES.has(rel)) throw new HttpError(500, 'not_allowed', `Refusing to import ${rel}.`);
  const abs = path.join(codeRoot(), rel);
  let mtime: number;
  try {
    mtime = statSync(abs).mtimeMs;
  } catch {
    throw new HttpError(502, 'upstream_missing', `career-ops does not have ${rel}. Is the checkout up to date?`);
  }
  const hit = moduleCache.get(abs);
  if (hit && hit.mtime === mtime) return hit.mod;
  try {
    const mod = await import(`${pathToFileURL(abs).href}?v=${Math.floor(mtime)}`);
    moduleCache.set(abs, { mtime, mod });
    return mod;
  } catch (err) {
    throw new HttpError(502, 'upstream_failed', `Could not load career-ops ${rel}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Names of the variables that have a value in .env. Values never leave this function. */
async function envNamesSet(): Promise<Set<string>> {
  const set = new Set<string>();
  const { abs } = await resolveUserFile('.env');
  if (!existsSync(abs)) return set;
  for (const line of readFileSync(abs, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const value = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (value) set.add(m[1]);
  }
  return set;
}

/** Optional settings the example file documents as commented lines under each plugin. */
function documentedSettings(): Record<string, Array<{ key: string; example: string; help: string }>> {
  const out: Record<string, Array<{ key: string; example: string; help: string }>> = {};
  const file = path.join(codeRoot(), 'config', 'plugins.example.yml');
  if (!existsSync(file)) return out;
  let current: string | null = null;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const head = /^ {2}([a-z0-9][a-z0-9-]*):\s*$/.exec(line);
    if (head) {
      current = head[1];
      continue;
    }
    const opt = /^ {4}# ([a-z_][a-z0-9_]*):\s*(.*?)(?:\s+#\s*(.*))?$/.exec(line);
    if (opt && current) {
      (out[current] ??= []).push({ key: opt[1], example: opt[2].trim().replace(/^(['"])(.*)\1$/, '$2'), help: opt[3] ?? '' });
    }
  }
  return out;
}

async function pluginsPayload(): Promise<Record<string, unknown>> {
  if (codeRootProblem()) throw new HttpError(409, 'no_checkout', codeRootProblem()!);
  const engine = await engineModule('plugins/_engine.mjs');
  const registryMod = await engineModule('plugins/_registry.mjs');
  const lockMod = await engineModule('plugins/_lock.mjs');
  const root = codeRoot();
  const data = await dataRoot();
  const file = await resolveUserFile(PLUGINS_REL);
  const snap = readSnapshot(file.abs);
  const parsed = snap.exists ? readYaml(snap.content) : { data: null, error: null };
  const cfg: any = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : {};
  const entries: Record<string, any> = cfg.plugins && typeof cfg.plugins === 'object' && !Array.isArray(cfg.plugins) ? cfg.plugins : {};
  const envSet = await envNamesSet();
  const hasEnv = (name: string) => envSet.has(name) || Boolean(process.env[name]);
  const lock = lockMod.readLock(data, root);
  const registry: any[] = registryMod.loadRegistry(root).plugins ?? [];
  const manifests: any[] = engine.discoverPlugins(engine.pluginRoots(root, data), engine.resolveSuccessorIds(root, data));
  const documented = documentedSettings();
  const installed = manifests.map((m) => {
    const entry = entries[m.id] && typeof entries[m.id] === 'object' ? entries[m.id] : {};
    const { enabled: _enabled, ...settings } = entry as Record<string, unknown>;
    const configured = (entry as any).enabled === true;
    const missingEnv = (m.requiredEnv as string[]).filter((name) => !hasEnv(name));
    const lockEntry = lock?.plugins?.[m.id];
    const successor = registryMod.successorFor(root, m.id);
    return {
      id: m.id,
      name: m.name ?? m.id,
      version: m.version ?? null,
      description: m.description,
      hooks: m.hooks,
      requiredEnv: (m.requiredEnv as string[]).map((name) => ({ name, set: hasEnv(name) })),
      optionalEnv: ((m.optionalEnv ?? []) as string[]).map((name) => ({ name, set: hasEnv(name) })),
      allowedHosts: m.allowedHosts ?? [],
      allowsLocalhost: m.allowsLocalhost === true,
      homepage: m.homepage ?? null,
      source: registryMod.classifySource(m, root, lockEntry) as string,
      configured,
      active: configured && missingEnv.length === 0,
      missingEnv,
      consented: Boolean(lockEntry),
      settings,
      documentedSettings: documented[m.id] ?? [],
      hasSkill: Boolean(m.skill),
      successor: successor && engine.pluginSource(m, root) === 'bundled' ? String(successor.name) : null,
    };
  });
  const installedIds = new Set(manifests.filter((m) => engine.pluginSource(m, root) !== 'bundled').map((m) => m.id));
  return {
    file: { path: file.rel, exists: snap.exists, hash: snap.hash, parseError: parsed.error },
    installed,
    registry: registry
      .filter((e) => e && typeof e.id === 'string')
      .map((e) => ({
        id: e.id,
        name: String(e.name ?? e.id),
        description: String(e.description ?? ''),
        repo: typeof e.repo === 'string' ? e.repo : null,
        author: typeof e.author === 'string' ? e.author : null,
        hooks: Array.isArray(e.hooks) ? e.hooks : [],
        requiredEnv: Array.isArray(e.requiredEnv) ? e.requiredEnv : [],
        allowedHosts: Array.isArray(e.allowedHosts) ? e.allowedHosts : [],
        version: typeof e.version === 'string' ? e.version : null,
        license: typeof e.license === 'string' ? e.license : null,
        replacesBundled: e.supersedesBundled === true,
        installed: installedIds.has(e.id),
      })),
  };
}

async function requirePlugin(id: unknown): Promise<{ engine: any; manifest: any }> {
  const engine = await engineModule('plugins/_engine.mjs');
  if (typeof id !== 'string' || !engine.ID_RE.test(id)) throw new HttpError(400, 'bad_plugin', 'Invalid plugin name.');
  const root = codeRoot();
  const data = await dataRoot();
  const manifest = engine.discoverPlugins(engine.pluginRoots(root, data), engine.resolveSuccessorIds(root, data)).find((m: any) => m.id === id);
  if (!manifest) throw new HttpError(404, 'no_plugin', `No installed plugin is called "${id}".`);
  return { engine, manifest };
}

export default async function configRoutes(app: FastifyInstance): Promise<void> {
  // ---- plugins (registered before the generic :kind routes) ----
  app.get('/config/plugins', async () => pluginsPayload());

  app.get('/config/plugins/:id/skill', async (req) => {
    const { engine, manifest } = await requirePlugin((req.params as any).id);
    const skill = engine.loadSkill(manifest, codeRoot());
    if (!skill) throw new HttpError(404, 'no_skill', 'This plugin ships no how-to.');
    // The leading metadata block (name, description, licence) is for agent tools, not for reading.
    const body = String(skill.body).replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
    return { id: manifest.id, body, flags: skill.flags ?? [], source: skill.source };
  });

  // Switching a plugin on goes through career-ops' own command: it records the
  // consent and pins the plugin's files in plugins.lock. That command rewrites
  // config/plugins.yml without its comments, so the comments are put back
  // afterwards when the result holds exactly the same settings.
  app.post('/config/plugins/:id/enable', async (req) => {
    const { manifest } = await requirePlugin((req.params as any).id);
    if ((req.body as any)?.confirm !== true) throw new HttpError(400, 'confirm', 'Switching a plugin on needs your confirmation.');
    const file = await resolveUserFile(PLUGINS_REL);
    const before = readSnapshot(file.abs);
    if (before.exists && readYaml(before.content).error) {
      throw new HttpError(422, 'invalid_syntax', `${file.rel} has a syntax error. Fix it in the file editor first; nothing was changed.`);
    }
    backupFile(file.rel, file.abs);
    const res = await execTool('plugins-enable', { id: manifest.id }, { timeoutMs: 60_000 });
    if (!res.ok) throw new HttpError(502, 'enable_failed', `career-ops could not switch ${manifest.id} on: ${firstLine(res.stderr || res.stdout) || 'no reason given'}`);
    const after = readSnapshot(file.abs);
    let keptComments = false;
    if (before.exists && before.content.trim() && after.exists) {
      try {
        const restored = applyOps(before.content, [{ op: 'set', path: ['plugins', manifest.id, 'enabled'], value: true }]);
        if (canonical(restored.data) === canonical(readYaml(after.content).data)) {
          writeTextFile(file.rel, file.abs, restored.text, after.hash, { backup: false });
          keptComments = true;
        }
      } catch {
        // career-ops' version of the file stays; it is correct, only plainer.
      }
    }
    invalidateDoctor();
    return { ...(await pluginsPayload()), message: firstLine(res.stdout.replace(/^\s+/, '')), keptComments };
  });

  // career-ops has no "disable" command: off is "enabled: false" in config/plugins.yml.
  app.post('/config/plugins/:id/disable', async (req) => {
    const { manifest } = await requirePlugin((req.params as any).id);
    const file = await resolveUserFile(PLUGINS_REL);
    const snap = readSnapshot(file.abs);
    if (snap.exists) {
      const cfg: any = readYaml(snap.content).data;
      if (cfg?.plugins?.[manifest.id] !== undefined) {
        await patchFile(PLUGINS_REL, { baseHash: snap.hash, ops: [{ op: 'set', path: ['plugins', manifest.id, 'enabled'], value: false }] });
      }
    }
    return pluginsPayload();
  });

  // Non-secret plugin settings. "enabled" is never set here: see enable above.
  app.patch('/config/plugins', async (req) => {
    const body = (req.body ?? {}) as any;
    await patchFile(PLUGINS_REL, body, (ops) => {
      for (const op of ops) {
        if (op.op !== 'set' && op.op !== 'delete' && op.op !== 'list') throw new HttpError(400, 'bad_op', 'Only plugin settings can be changed here.');
        const [top, id, key] = op.path;
        if (top !== 'plugins' || typeof id !== 'string' || typeof key !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
          throw new HttpError(400, 'bad_op', 'Only plugin settings can be changed here.');
        }
        if (key === 'enabled') throw new HttpError(400, 'bad_op', 'Use the switch to turn a plugin on or off.');
        if (/(key|token|secret|password)/i.test(key)) {
          throw new HttpError(400, 'secret_setting', 'Keys and tokens belong on the Secrets & environment page, not in this file.');
        }
      }
    });
    return pluginsPayload();
  });

  // ---- profile and scanner configuration ----
  app.get('/config/:kind', async (req) => payload(kindOf((req.params as any).kind)));

  app.patch('/config/:kind', async (req) => {
    const kind = kindOf((req.params as any).kind);
    const result = await patchFile(FILES[kind].rel, req.body ?? {});
    return { ...(await payload(kind, kind === 'portals')), minimal: result.minimal, changed: result.changed };
  });
}
