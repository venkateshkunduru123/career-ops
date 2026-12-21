// Root resolution and path safety.
//
// Two roots matter:
//   code root — the career-ops checkout. This app only READS it and runs its scripts.
//   data root — where the user layer lives. Usually the same folder, but
//               career-ops lets it be moved (CAREER_OPS_ROOT, marker file).
import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSettings } from '../config.ts';
import { isUserLayerDir, isUserLayerPath, normalizeRel } from '../../shared/user-layer.mjs';

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function codeRoot(): string {
  return loadSettings().codeRoot;
}

/** True when the configured code root looks like a career-ops checkout. */
export function codeRootProblem(): string | null {
  const root = codeRoot();
  if (!existsSync(root)) return `Folder not found: ${root}`;
  for (const marker of ['doctor.mjs', 'path-resolver.mjs', 'modes']) {
    if (!existsSync(path.join(root, marker))) return `Not a career-ops checkout (missing ${marker}): ${root}`;
  }
  return null;
}

let dataRootCache: { key: string; value: string } | null = null;

/**
 * The data root. An explicit override wins; otherwise career-ops' own
 * path-resolver decides, so the marker file and plugin-install rules apply
 * exactly as they do for the CLI.
 */
export async function dataRoot(): Promise<string> {
  const settings = loadSettings();
  if (settings.dataRootOverride) return settings.dataRootOverride;
  const key = settings.codeRoot;
  if (dataRootCache?.key === key) return dataRootCache.value;
  let value = settings.codeRoot;
  try {
    const mod = await import(pathToFileURL(path.join(settings.codeRoot, 'path-resolver.mjs')).href);
    const resolved = (mod.getDataRoot ?? mod.getCareerOpsRoot)?.();
    if (typeof resolved === 'string' && resolved) value = path.resolve(resolved);
  } catch {
    // Fall back to the checkout itself, which is career-ops' own default.
  }
  dataRootCache = { key, value };
  return value;
}

export function resetRootCache(): void {
  dataRootCache = null;
}

/** Environment every child process gets so scripts agree with us on the data root. */
export async function childEnv(extra: Record<string, string> = {}): Promise<NodeJS.ProcessEnv> {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  const override = loadSettings().dataRootOverride;
  if (override) {
    env.CAREER_OPS_ROOT = override;
    delete env.CAREER_OPS_DATA_DIR;
  }
  // Scripts that print colour codes would pollute JSON and log output.
  env.NO_COLOR = '1';
  env.FORCE_COLOR = '0';
  return env;
}

function inside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Follow symlinks on the deepest existing ancestor, so a link inside the data
 * root cannot be used to read or write outside it.
 */
function realContained(root: string, target: string): boolean {
  let realRoot: string;
  try {
    realRoot = realpathSync(root);
  } catch {
    return false;
  }
  let probe = target;
  for (;;) {
    if (existsSync(probe)) {
      try {
        const real = realpathSync(probe);
        const rest = path.relative(probe, target);
        return inside(realRoot, path.resolve(real, rest));
      } catch {
        return false;
      }
    }
    const parent = path.dirname(probe);
    if (parent === probe) return false;
    probe = parent;
  }
}

export type ResolvedPath = { rel: string; abs: string };

/** Resolve a data-root-relative path that must be a user-layer file. */
export async function resolveUserFile(input: unknown): Promise<ResolvedPath> {
  const rel = normalizeRel(input as string);
  if (!rel) throw new HttpError(400, 'bad_path', 'Invalid path.');
  if (!isUserLayerPath(rel)) {
    throw new HttpError(403, 'not_user_layer', `"${rel}" is not a user file. This app only changes your own files, never career-ops system files.`);
  }
  const root = await dataRoot();
  const abs = path.resolve(root, rel);
  if (!inside(root, abs) || !realContained(root, abs)) {
    throw new HttpError(403, 'outside_root', 'Path leaves the data folder.');
  }
  return { rel, abs };
}

/** Resolve a data-root-relative directory inside the user layer ('' is not allowed). */
export async function resolveUserDir(input: unknown): Promise<ResolvedPath> {
  const rel = normalizeRel(input as string);
  if (!rel) throw new HttpError(400, 'bad_path', 'Invalid path.');
  if (!isUserLayerDir(rel)) throw new HttpError(403, 'not_user_layer', `"${rel}" is not a user folder.`);
  const root = await dataRoot();
  const abs = path.resolve(root, rel);
  if (!inside(root, abs) || !realContained(root, abs)) {
    throw new HttpError(403, 'outside_root', 'Path leaves the data folder.');
  }
  return { rel, abs };
}

/** Directories of the checkout that may be read (never written) for reference. */
const CODE_READ_DIRS = ['modes', 'templates', 'examples', 'docs', 'config', 'plugins', 'plugins-registry', 'interview-prep', 'batch'];
const CODE_READ_FILES = [
  'README.md', 'AGENTS.md', 'ARCHITECTURE.md', 'DATA_CONTRACT.md', 'CHANGELOG.md', 'MANIFESTO.md', 'LEGAL_DISCLAIMER.md',
  '.env.example', 'voice-dna.template.md', 'package.json', 'VERSION', 'tracker-aliases.json',
];

/** Resolve a code-root-relative path for READ-ONLY reference (templates, mode docs, examples). */
export function resolveCodeFile(input: unknown): ResolvedPath {
  const rel = normalizeRel(input as string);
  if (!rel) throw new HttpError(400, 'bad_path', 'Invalid path.');
  const l = rel.toLowerCase();
  const ok =
    CODE_READ_FILES.some((f) => f.toLowerCase() === l) ||
    CODE_READ_DIRS.some((d) => l === d || l.startsWith(d + '/'));
  if (!ok) throw new HttpError(403, 'not_readable', `"${rel}" is not a readable reference file.`);
  // config/ holds both templates and the user's own files; only the examples are reference material.
  if (l.startsWith('config/') && !/\.example\./.test(l)) {
    throw new HttpError(403, 'not_readable', 'Only the example files in config/ are reference material.');
  }
  const root = codeRoot();
  const abs = path.resolve(root, rel);
  if (!inside(root, abs) || !realContained(root, abs)) throw new HttpError(403, 'outside_root', 'Path leaves the checkout.');
  return { rel, abs };
}

export function isFile(abs: string): boolean {
  try {
    return statSync(abs).isFile();
  } catch {
    return false;
  }
}

export function isDir(abs: string): boolean {
  try {
    return statSync(abs).isDirectory();
  } catch {
    return false;
  }
}
