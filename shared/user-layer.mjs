// The career-ops user layer, as one list.
//
// career-ops splits its files into a system layer (replaced by updates) and a
// user layer (the person's own CV, config, tracker and work product). This UI
// may write ONLY user-layer files. The same list is used by the HTTP file API
// (server/core/paths.ts) and by the guard hook that fences AI agent writes
// (server/hooks/agent-guard.mjs), so the two can never disagree.
//
// Source: career-ops DATA_CONTRACT.md, "User Layer".
// Plain .mjs on purpose: the hook runs as a bare `node` process.

/** Exact data-root-relative files the UI may create or overwrite. */
export const USER_FILES = [
  'cv.md',
  'article-digest.md',
  'voice-dna.md',
  'portals.yml',
  '.env',
  'config/profile.yml',
  'config/cv-facts.json',
  'config/plugins.yml',
  'config/privacy.yml',
  'config/benchmarks.yml',
  'config/local-paths.txt',
  'config/system-overlay.txt',
  'modes/_profile.md',
  'modes/_custom.md',
  'modes/_brief.md',
];

/** Data-root-relative directories whose whole contents are user-owned. */
export const USER_DIRS = [
  'data',
  'reports',
  'output',
  'jds',
  'interview-prep',
  'documents',
  'writing-samples',
  'batch/tracker-additions',
];

/** Files inside user directories that the system still owns (scaffolds, docs). */
const SYSTEM_SCAFFOLDS = [
  /(^|\/)\.gitkeep$/,
  /^writing-samples\/README\.md$/i,
  /^documents\/README\.md$/i,
  /^interview-prep\/sessions\/README\.md$/i,
];

/**
 * Normalize a relative path to forward slashes and reject anything that could
 * leave the data root. Returns null when the path is not acceptable.
 */
export function normalizeRel(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim().replace(/\\/g, '/');
  if (!raw || raw.includes('\0')) return null;
  if (raw.startsWith('/') || /^[A-Za-z]:/.test(raw)) return null;
  const parts = [];
  for (const part of raw.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') return null;
    // Windows strips trailing dots and spaces, so "cv.md." would alias "cv.md".
    if (/[. ]$/.test(part)) return null;
    // NTFS alternate data streams ("cv.md:hidden") and reserved characters.
    if (/[<>:"|?*]/.test(part)) return null;
    parts.push(part);
  }
  if (parts.length === 0) return null;
  return parts.join('/');
}

function lower(rel) {
  // NTFS and the default macOS filesystem are case-insensitive, so the
  // comparison has to be too: "CV.md" names the same file as "cv.md".
  return rel.toLowerCase();
}

/** True when `rel` (already normalized) names a user-layer file. */
export function isUserLayerPath(rel) {
  if (!rel) return false;
  const l = lower(rel);
  if (SYSTEM_SCAFFOLDS.some((re) => re.test(l))) return false;
  if (USER_FILES.some((f) => lower(f) === l)) return true;
  return USER_DIRS.some((dir) => l.startsWith(lower(dir) + '/'));
}

/** True when `rel` is a user directory itself or sits inside one. */
export function isUserLayerDir(rel) {
  if (!rel) return false;
  const l = lower(rel);
  return USER_DIRS.some((dir) => l === lower(dir) || l.startsWith(lower(dir) + '/'));
}

/**
 * Files other career-ops scripts own and rewrite under their own locks. The UI
 * shows them, and changes them only through the script that owns them, unless
 * the person explicitly unlocks raw editing.
 */
export const MANAGED_FILES = {
  'data/applications.md': 'Changed through set-status.mjs and merge-tracker.mjs, which lock and validate the table.',
  'data/status-log.tsv': 'Append-only ledger written by set-status.mjs.',
  'data/scan-history.tsv': 'Append-only scanner history written by scan.mjs.',
  'data/scan-runs.tsv': 'Appended by scan.mjs on every run.',
  'data/portal-health.tsv': 'Appended by scan.mjs.',
  'data/pdf-index.tsv': 'Written by generate-pdf.mjs and attach-pdf.mjs.',
  'data/salary-observations.tsv': 'Append-only compensation log.',
  'data/assessments.tsv': 'Append-only log written by assessment-log.mjs.',
  'data/liveness-checks.tsv': 'Rewritten by check-liveness.mjs.',
  'data/applications.db': 'Derived SQLite index rebuilt by tracker.mjs sync.',
};

export function managedReason(rel) {
  if (!rel) return null;
  const l = lower(rel);
  for (const [file, reason] of Object.entries(MANAGED_FILES)) {
    if (lower(file) === l) return reason;
  }
  return null;
}
