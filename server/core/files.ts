// Reading and writing user files safely.
//
// Every write is: conflict check (the file must still be what the editor
// loaded) -> backup of the previous version into this app's own state folder
// -> atomic replace. Nothing is ever overwritten without a recoverable copy.
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { ensureStateDir } from '../config.ts';
import { HttpError } from './paths.ts';

export const MAX_TEXT_BYTES = 5 * 1024 * 1024;
const KEEP_BACKUPS = 25;

export type FileSnapshot = {
  exists: boolean;
  content: string;
  /** SHA-256 of the bytes on disk; '' when the file does not exist. */
  hash: string;
  size: number;
  mtime: string | null;
  /** True when the file is too large to load into an editor. */
  truncated: boolean;
};

export function hashText(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex');
}

export function readSnapshot(abs: string, maxBytes = MAX_TEXT_BYTES): FileSnapshot {
  let stat;
  try {
    stat = statSync(abs);
  } catch {
    return { exists: false, content: '', hash: '', size: 0, mtime: null, truncated: false };
  }
  if (!stat.isFile()) throw new HttpError(400, 'not_a_file', 'That path is a folder.');
  if (stat.size > maxBytes) {
    return { exists: true, content: '', hash: '', size: stat.size, mtime: stat.mtime.toISOString(), truncated: true };
  }
  const buf = readFileSync(abs);
  // Strip a UTF-8 BOM for the editor; hash the real bytes so the conflict
  // check still compares against what is on disk.
  const text = buf.toString('utf8').replace(/^\uFEFF/, '');
  return { exists: true, content: text, hash: hashText(buf), size: stat.size, mtime: stat.mtime.toISOString(), truncated: false };
}

function backupDir(rel: string): string {
  return path.join(ensureStateDir('backups'), ...rel.split('/'));
}

function stamp(d = new Date()): string {
  return d.toISOString().replace(/[:.]/g, '-');
}

/** Copy the current version of a file into the backup store. Returns the backup id, or null if there was nothing to back up. */
export function backupFile(rel: string, abs: string): string | null {
  if (!existsSync(abs)) return null;
  const dir = backupDir(rel);
  mkdirSync(dir, { recursive: true });
  const id = `${stamp()}.bak`;
  copyFileSync(abs, path.join(dir, id));
  const all = readdirSync(dir).filter((f) => f.endsWith('.bak')).sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) {
    rmSync(path.join(dir, old), { force: true });
  }
  return id;
}

export type BackupEntry = { id: string; savedAt: string; size: number };

export function listBackups(rel: string): BackupEntry[] {
  const dir = backupDir(rel);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.bak'))
    .sort()
    .reverse()
    .map((id) => {
      const st = statSync(path.join(dir, id));
      return { id, savedAt: st.mtime.toISOString(), size: st.size };
    });
}

export function readBackup(rel: string, id: string): string {
  if (!/^[0-9TZ-]+\.bak$/.test(id)) throw new HttpError(400, 'bad_backup', 'Invalid backup id.');
  const file = path.join(backupDir(rel), id);
  if (!existsSync(file)) throw new HttpError(404, 'no_backup', 'Backup not found.');
  return readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

export type WriteResult = { hash: string; mtime: string; size: number; backupId: string | null; created: boolean };

/**
 * Write text to a user file.
 * @param baseHash hash the editor loaded ('' when it loaded "no file"). Pass
 *   undefined only for writes that are not edits of a loaded version.
 */
export function writeTextFile(rel: string, abs: string, content: string, baseHash?: string, opts: { backup?: boolean } = {}): WriteResult {
  if (typeof content !== 'string') throw new HttpError(400, 'bad_content', 'Content must be text.');
  if (Buffer.byteLength(content, 'utf8') > MAX_TEXT_BYTES) throw new HttpError(413, 'too_large', 'File is too large to save from the editor.');
  const current = readSnapshot(abs);
  if (baseHash !== undefined && current.hash !== baseHash) {
    throw new HttpError(
      409,
      'conflict',
      current.exists
        ? 'This file changed on disk after you opened it (a scan or another tool may have written it). Reload it and re-apply your change.'
        : 'This file was removed after you opened it. Reload before saving.',
    );
  }
  const backupId = opts.backup === false ? null : backupFile(rel, abs);
  mkdirSync(path.dirname(abs), { recursive: true });
  // Preserve the line-ending style already in the file: several career-ops
  // files are read line by line and a silent CRLF/LF flip shows as a full diff.
  let out = content.replace(/\r\n/g, '\n');
  if (current.exists && /\r\n/.test(current.content)) out = out.replace(/\n/g, '\r\n');
  const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${process.pid}.${Date.now()}.ui-tmp`);
  try {
    writeFileSync(tmp, out, 'utf8');
    renameSync(tmp, abs);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
  const st = statSync(abs);
  return { hash: hashText(readFileSync(abs)), mtime: st.mtime.toISOString(), size: st.size, backupId, created: !current.exists };
}

/** Delete a user file after backing it up. */
export function deleteUserFile(rel: string, abs: string): { backupId: string | null } {
  if (!existsSync(abs)) throw new HttpError(404, 'not_found', 'File not found.');
  if (!statSync(abs).isFile()) throw new HttpError(400, 'not_a_file', 'Only files can be deleted here.');
  const backupId = backupFile(rel, abs);
  rmSync(abs);
  return { backupId };
}

export type DirEntry = { name: string; rel: string; kind: 'file' | 'dir'; size: number; mtime: string };

export function listDir(rel: string, abs: string): DirEntry[] {
  if (!existsSync(abs)) return [];
  const out: DirEntry[] = [];
  for (const name of readdirSync(abs)) {
    if (name.endsWith('.ui-tmp')) continue;
    let st;
    try {
      st = statSync(path.join(abs, name));
    } catch {
      continue;
    }
    out.push({
      name,
      rel: `${rel}/${name}`,
      kind: st.isDirectory() ? 'dir' : 'file',
      size: st.isDirectory() ? 0 : st.size,
      mtime: st.mtime.toISOString(),
    });
  }
  return out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1));
}
