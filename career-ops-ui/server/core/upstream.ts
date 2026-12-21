// Loading career-ops' own library modules.
//
// career-ops ships the parsers for its file formats (tracker rows, pipeline
// entries, story bank, machine summary, …). Reusing them keeps this app in
// step with the formats instead of re-implementing them. Only LIBRARY modules
// may be imported this way: importing a script (scan.mjs, doctor.mjs, …)
// would run it.
import { statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { HttpError, codeRoot } from './paths.ts';

/** Library modules that are safe to import (no side effects at load time). */
const ALLOWED = new Set([
  'tracker-parse.mjs',
  'path-resolver.mjs',
  'url-key.mjs',
  'jd-capture.mjs',
  'lib/pipeline-md.mjs',
  'lib/pipeline-sections.mjs',
  'lib/machine-summary.mjs',
  'lib/machine-summary-section.mjs',
  'lib/story-bank.mjs',
  'lib/scan-history-columns.mjs',
  'lib/yaml-document.mjs',
  'lib/output-names.mjs',
  'lib/outcome-types.mjs',
  'lib/cv-markdown.mjs',
  'lib/cv-section-aliases.mjs',
  'lib/career-profile.mjs',
  'lib/tracker-addition.mjs',
]);

const cache = new Map<string, { mtime: number; mod: any }>();

/**
 * Import a career-ops library module by its code-root-relative path.
 * Throws a 502 with a clear message when the module is missing or fails to
 * load, so callers can fall back or report it.
 */
export async function upstream<T = any>(rel: string): Promise<T> {
  if (!ALLOWED.has(rel)) throw new HttpError(500, 'upstream_not_allowed', `Refusing to import ${rel}: add it to the allow-list in server/core/upstream.ts only if it is a side-effect-free library.`);
  const abs = path.join(codeRoot(), rel);
  let mtime: number;
  try {
    mtime = statSync(abs).mtimeMs;
  } catch {
    throw new HttpError(502, 'upstream_missing', `career-ops does not have ${rel}. Is the checkout up to date?`);
  }
  const hit = cache.get(abs);
  if (hit && hit.mtime === mtime) return hit.mod as T;
  try {
    // The mtime query makes Node load the new version after a career-ops update.
    const mod = await import(`${pathToFileURL(abs).href}?v=${Math.floor(mtime)}`);
    cache.set(abs, { mtime, mod });
    return mod as T;
  } catch (err) {
    throw new HttpError(502, 'upstream_failed', `Could not load career-ops ${rel}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Like upstream(), but returns null instead of throwing. */
export async function upstreamOrNull<T = any>(rel: string): Promise<T | null> {
  try {
    return await upstream<T>(rel);
  } catch {
    return null;
  }
}
