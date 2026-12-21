// Reading, editing, creating and browsing user files.
import type { FastifyInstance } from 'fastify';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'yaml';
import {
  backupFile, deleteUserFile, listBackups, listDir, readBackup, readSnapshot, writeTextFile,
} from '../core/files.ts';
import { HttpError, dataRoot, isDir, isFile, resolveCodeFile, resolveUserDir, resolveUserFile } from '../core/paths.ts';
import { FILES, formatForPath, getFileDef } from '../core/registry/files.ts';
import { USER_DIRS, managedReason, normalizeRel } from '../../shared/user-layer.mjs';
import { invalidateDoctor } from './system.ts';
import type { FileContent, FileState } from '../../shared/types.ts';

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.yml': 'text/plain; charset=utf-8', '.yaml': 'text/plain; charset=utf-8', '.tsv': 'text/plain; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8', '.tex': 'text/plain; charset=utf-8', '.ics': 'text/calendar; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.vcf': 'text/vcard; charset=utf-8',
};

const UPLOAD_DIRS = ['documents', 'writing-samples', 'data', 'jds', 'data/offers', 'data/templates'];
const UPLOAD_EXT = /\.(pdf|docx?|md|txt|csv|tsv|json|ya?ml|html?|png|jpe?g|tex|ics|zip)$/i;

/** Secrets are edited through /api/env, which never sends values to the browser. */
function refuseEnv(rel: string): void {
  if (rel.toLowerCase() === '.env') throw new HttpError(403, 'use_env_page', 'Secrets are edited on the Environment page, which keeps their values masked.');
}

/** Syntax check so a broken config file is caught at save time, not at the next scan. */
export function validateText(rel: string, content: string): { ok: boolean; message?: string; line?: number } {
  const format = formatForPath(rel);
  if (format === 'yaml') {
    const doc = parseDocument(content, { prettyErrors: true });
    if (doc.errors.length) {
      const first = doc.errors[0];
      return { ok: false, message: first.message.split('\n')[0], line: first.linePos?.[0]?.line };
    }
  } else if (format === 'json' && !rel.toLowerCase().endsWith('.jsonl')) {
    if (!content.trim()) return { ok: true };
    try {
      JSON.parse(content);
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Invalid JSON.' };
    }
  }
  return { ok: true };
}

export default async function fileRoutes(app: FastifyInstance): Promise<void> {
  // Named files with their state.
  app.get('/files', async (): Promise<FileState[]> => {
    const root = await dataRoot();
    return FILES.map((def) => {
      const abs = path.join(root, def.path);
      let size = 0;
      let mtime: string | null = null;
      let exists = false;
      try {
        const st = statSync(abs);
        exists = st.isFile();
        size = st.size;
        mtime = st.mtime.toISOString();
      } catch {
        exists = false;
      }
      return { ...def, exists, size, mtime, managed: managedReason(def.path) };
    });
  });

  app.get('/files/read', async (req): Promise<FileContent> => {
    const { rel, abs } = await resolveUserFile((req.query as any)?.path);
    refuseEnv(rel);
    const snap = readSnapshot(abs);
    return { path: rel, ...snap, managed: managedReason(rel), format: formatForPath(rel) };
  });

  app.put('/files/write', async (req) => {
    const body = (req.body ?? {}) as any;
    const { rel, abs } = await resolveUserFile(body.path);
    refuseEnv(rel);
    if (managedReason(rel) && body.unlockManaged !== true) {
      throw new HttpError(409, 'managed', `${rel} is maintained by career-ops scripts. ${managedReason(rel)}`);
    }
    if (typeof body.content !== 'string') throw new HttpError(400, 'bad_content', 'Content must be text.');
    if (body.force !== true) {
      const check = validateText(rel, body.content);
      if (!check.ok) {
        throw new HttpError(422, 'invalid_syntax', `${formatForPath(rel).toUpperCase()} syntax error${check.line ? ` on line ${check.line}` : ''}: ${check.message}`);
      }
    }
    const result = writeTextFile(rel, abs, body.content, typeof body.baseHash === 'string' ? body.baseHash : undefined);
    invalidateDoctor();
    return { path: rel, ...result };
  });

  // Create a named file from its template (never overwrites).
  app.post('/files/create', async (req) => {
    const body = (req.body ?? {}) as any;
    const def = getFileDef(String(body.id ?? ''));
    if (!def) throw new HttpError(404, 'no_file', 'Unknown file.');
    const { rel, abs } = await resolveUserFile(def.path);
    refuseEnv(rel);
    if (existsSync(abs)) throw new HttpError(409, 'exists', `${rel} already exists.`);
    let content = '';
    if (def.template && body.blank !== true) {
      const tpl = resolveCodeFile(def.template);
      if (isFile(tpl.abs)) content = readFileSync(tpl.abs, 'utf8');
    }
    const result = writeTextFile(rel, abs, content, '');
    invalidateDoctor();
    return { path: rel, ...result };
  });

  app.delete('/files', async (req) => {
    const { rel, abs } = await resolveUserFile((req.query as any)?.path);
    refuseEnv(rel);
    if (managedReason(rel)) throw new HttpError(409, 'managed', `${rel} is maintained by career-ops scripts and cannot be deleted here.`);
    const result = deleteUserFile(rel, abs);
    invalidateDoctor();
    return { path: rel, ...result };
  });

  // Version history kept by this app.
  app.get('/files/backups', async (req) => {
    const { rel } = await resolveUserFile((req.query as any)?.path);
    refuseEnv(rel);
    return listBackups(rel);
  });

  app.get('/files/backup', async (req) => {
    const q = req.query as any;
    const { rel } = await resolveUserFile(q?.path);
    refuseEnv(rel);
    return { path: rel, id: String(q?.id), content: readBackup(rel, String(q?.id)) };
  });

  app.post('/files/restore', async (req) => {
    const body = (req.body ?? {}) as any;
    const { rel, abs } = await resolveUserFile(body.path);
    refuseEnv(rel);
    const content = readBackup(rel, String(body.id));
    const result = writeTextFile(rel, abs, content);
    invalidateDoctor();
    return { path: rel, ...result };
  });

  // Folder browsing inside the user layer.
  app.get('/fs/roots', async () => {
    const root = await dataRoot();
    return USER_DIRS.map((dir: string) => {
      const abs = path.join(root, dir);
      return { dir, exists: isDir(abs), count: isDir(abs) ? listDir(dir, abs).filter((e) => e.name !== '.gitkeep').length : 0 };
    });
  });

  app.get('/fs/list', async (req) => {
    const { rel, abs } = await resolveUserDir((req.query as any)?.dir);
    return { dir: rel, exists: isDir(abs), entries: listDir(rel, abs).filter((e) => e.name !== '.gitkeep') };
  });

  // Raw bytes, for PDFs, images and downloads. Never interpreted as a page of
  // this app: the sandbox policy stops generated HTML from running scripts
  // with access to the API.
  app.get('/fs/raw', async (req, reply) => {
    const q = req.query as any;
    const { rel, abs } = await resolveUserFile(q?.path);
    refuseEnv(rel);
    if (!isFile(abs)) throw new HttpError(404, 'not_found', 'File not found.');
    const ext = path.extname(abs).toLowerCase();
    reply.header('Content-Type', MIME[ext] ?? 'application/octet-stream');
    reply.header('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data: 'self'; font-src data: 'self'");
    reply.header('Cache-Control', 'no-store');
    const name = path.basename(abs).replace(/[^\w.\- ]/g, '_');
    reply.header('Content-Disposition', `${q?.download === '1' ? 'attachment' : 'inline'}; filename="${name}"`);
    return reply.send(createReadStream(abs));
  });

  // Upload into the folders where the person supplies their own material.
  app.post('/fs/upload', async (req) => {
    const body = (req.body ?? {}) as any;
    const dirRel = normalizeRel(String(body.dir ?? ''));
    if (!dirRel || !UPLOAD_DIRS.includes(dirRel)) throw new HttpError(403, 'bad_upload_dir', 'Files can be uploaded to documents, writing-samples, jds or data.');
    const name = String(body.name ?? '').replace(/[\\/]/g, '').trim();
    if (!name || name.startsWith('.') || !UPLOAD_EXT.test(name)) throw new HttpError(400, 'bad_name', 'That file type cannot be uploaded here.');
    const { rel, abs } = await resolveUserFile(`${dirRel}/${name}`);
    if (managedReason(rel)) throw new HttpError(409, 'managed', `${rel} is maintained by career-ops scripts.`);
    if (typeof body.base64 !== 'string') throw new HttpError(400, 'bad_content', 'Missing file content.');
    const bytes = Buffer.from(body.base64, 'base64');
    if (bytes.length > 25 * 1024 * 1024) throw new HttpError(413, 'too_large', 'Files up to 25 MB can be uploaded.');
    if (existsSync(abs) && body.overwrite !== true) throw new HttpError(409, 'exists', `${rel} already exists.`);
    backupFile(rel, abs);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, bytes);
    return { path: rel, size: bytes.length };
  });

  // Read-only reference material from the checkout: templates, examples, mode docs.
  app.get('/ref/read', async (req) => {
    const { rel, abs } = resolveCodeFile((req.query as any)?.path);
    if (!isFile(abs)) throw new HttpError(404, 'not_found', `${rel} is not in this career-ops checkout.`);
    const snap = readSnapshot(abs);
    return { path: rel, content: snap.content, size: snap.size, truncated: snap.truncated, format: formatForPath(rel) };
  });

  app.get('/ref/list', async (req) => {
    const { rel, abs } = resolveCodeFile((req.query as any)?.dir);
    return { dir: rel, entries: isDir(abs) ? listDir(rel, abs) : [] };
  });
}
