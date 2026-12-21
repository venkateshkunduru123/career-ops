// UI settings: where the career-ops checkout lives, which agent CLI to use.
//
// Everything this app stores about itself lives in STATE_DIR (default
// `<ui root>/.state`, gitignored), never inside the career-ops checkout.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const UI_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STATE_DIR = path.resolve(process.env.CAREER_OPS_UI_STATE || path.join(UI_ROOT, '.state'));
export const PORT = Number(process.env.CAREER_OPS_UI_PORT || 4310);
export const HOST = '127.0.0.1';

export type UiSettings = {
  /** Absolute path of the career-ops checkout (the code root). */
  codeRoot: string;
  /** Absolute data root, or null to let career-ops resolve it itself. */
  dataRootOverride: string | null;
  agent: {
    /** Executable name or absolute path of the agent CLI. */
    bin: string;
    /** Model alias or id passed as --model; null uses the CLI default. */
    model: string | null;
    /** How many agent runs may be active at once. */
    maxParallel: number;
    /** Hard stop for one agent turn, in minutes. */
    timeoutMinutes: number;
  };
};

const SETTINGS_FILE = path.join(STATE_DIR, 'settings.json');

function defaults(): UiSettings {
  return {
    // This app lives in the career-ops-ui/ folder of the checkout it drives.
    codeRoot: path.resolve(UI_ROOT, '..'),
    dataRootOverride: null,
    agent: { bin: 'claude', model: null, maxParallel: 2, timeoutMinutes: 30 },
  };
}

export function ensureStateDir(sub?: string): string {
  const dir = sub ? path.join(STATE_DIR, sub) : STATE_DIR;
  mkdirSync(dir, { recursive: true });
  return dir;
}

let cached: UiSettings | null = null;

export function loadSettings(): UiSettings {
  if (cached) return cached;
  const base = defaults();
  let stored: Partial<UiSettings> = {};
  if (existsSync(SETTINGS_FILE)) {
    try {
      stored = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8'));
    } catch {
      // A corrupt settings file must not stop the app from starting; the
      // Settings page shows the defaults and the next save rewrites it.
      stored = {};
    }
  }
  const merged: UiSettings = {
    codeRoot: typeof stored.codeRoot === 'string' && stored.codeRoot ? stored.codeRoot : base.codeRoot,
    dataRootOverride:
      typeof stored.dataRootOverride === 'string' && stored.dataRootOverride ? stored.dataRootOverride : null,
    agent: { ...base.agent, ...(stored.agent ?? {}) },
  };
  // Environment wins over the saved file, so a sandbox run can never be
  // redirected at real data by a stale settings.json.
  if (process.env.CAREER_OPS_CODE_ROOT) merged.codeRoot = process.env.CAREER_OPS_CODE_ROOT;
  const envData = process.env.CAREER_OPS_ROOT || process.env.CAREER_OPS_DATA_DIR;
  if (envData) merged.dataRootOverride = envData;
  merged.codeRoot = path.resolve(merged.codeRoot);
  if (merged.dataRootOverride) merged.dataRootOverride = path.resolve(merged.codeRoot, merged.dataRootOverride);
  merged.agent.maxParallel = clamp(Number(merged.agent.maxParallel) || 2, 1, 8);
  merged.agent.timeoutMinutes = clamp(Number(merged.agent.timeoutMinutes) || 30, 1, 240);
  cached = merged;
  return merged;
}

export function saveSettings(patch: Partial<UiSettings>): UiSettings {
  const current = loadSettings();
  const next: UiSettings = {
    codeRoot: patch.codeRoot ?? current.codeRoot,
    dataRootOverride: patch.dataRootOverride === undefined ? current.dataRootOverride : patch.dataRootOverride,
    agent: { ...current.agent, ...(patch.agent ?? {}) },
  };
  ensureStateDir();
  const tmp = `${SETTINGS_FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8');
  renameSync(tmp, SETTINGS_FILE);
  cached = null;
  return loadSettings();
}

/** Which settings are pinned by environment variables and cannot be changed in the UI. */
export function settingsLocks(): { codeRoot: boolean; dataRoot: boolean } {
  return {
    codeRoot: Boolean(process.env.CAREER_OPS_CODE_ROOT),
    dataRoot: Boolean(process.env.CAREER_OPS_ROOT || process.env.CAREER_OPS_DATA_DIR),
  };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.round(n)));
}
