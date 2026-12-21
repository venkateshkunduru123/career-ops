// The .env file: secrets and switches.
//
// Values of secret-looking keys never leave the server. The browser sees only
// that a key is set, and can replace or remove it. Edits change single lines,
// so comments and ordering in the file survive.
import type { FastifyInstance } from 'fastify';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readSnapshot, writeTextFile } from '../core/files.ts';
import { HttpError, codeRoot, resolveUserFile } from '../core/paths.ts';

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SECRET_RE = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH)/i;

type EnvEntry = { key: string; set: boolean; secret: boolean; value: string | null; preview: string | null };

function parseLine(line: string): { key: string; value: string; commented: boolean } | null {
  const m = /^\s*(#\s*)?(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
  if (!m) return null;
  let value = m[3].trim();
  if ((value.startsWith('"') && value.endsWith('"') && value.length >= 2) || (value.startsWith("'") && value.endsWith("'") && value.length >= 2)) {
    value = value.slice(1, -1);
  } else {
    value = value.replace(/\s+#.*$/, '');
  }
  return { key: m[2], value, commented: Boolean(m[1]) };
}

function isPlaceholder(value: string): boolean {
  return !value || /^(your_|sk-or-v1-paste|paste[-_]|changeme|xxx)/i.test(value) || /_here$/i.test(value);
}

function entries(text: string): EnvEntry[] {
  const out = new Map<string, EnvEntry>();
  for (const line of text.split(/\r?\n/)) {
    const parsed = parseLine(line);
    if (!parsed || parsed.commented) continue;
    const secret = SECRET_RE.test(parsed.key);
    const set = !isPlaceholder(parsed.value);
    out.set(parsed.key, {
      key: parsed.key,
      set,
      secret,
      value: secret ? null : parsed.value,
      preview: secret && set ? `••••${parsed.value.slice(-4)}` : null,
    });
  }
  return [...out.values()];
}

/** Documented keys from .env.example, with the comment block above each. */
function documented(): Array<{ key: string; help: string; example: string; section: string }> {
  const file = path.join(codeRoot(), '.env.example');
  if (!existsSync(file)) return [];
  const out: Array<{ key: string; help: string; example: string; section: string }> = [];
  let comments: string[] = [];
  let section = 'General';
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^#\s*[─-]{2,}\s*(.+?)\s*[─-]{2,}\s*$/.exec(line);
    if (heading) {
      section = heading[1].trim();
      comments = [];
      continue;
    }
    const parsed = parseLine(raw);
    if (parsed && /^[A-Z][A-Z0-9_]*$/.test(parsed.key)) {
      if (!out.some((d) => d.key === parsed.key)) {
        out.push({ key: parsed.key, help: comments.join(' ').trim(), example: SECRET_RE.test(parsed.key) ? '' : parsed.value, section });
      }
      comments = [];
      continue;
    }
    if (line.startsWith('#')) comments.push(line.replace(/^#\s?/, ''));
    else if (!line) comments = [];
  }
  return out;
}

function quote(value: string): string {
  if (/^[A-Za-z0-9_./:@%+=,-]*$/.test(value)) return value;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export default async function envRoutes(app: FastifyInstance): Promise<void> {
  app.get('/env', async () => {
    const { abs } = await resolveUserFile('.env');
    const snap = readSnapshot(abs);
    return { exists: snap.exists, hash: snap.hash, entries: entries(snap.content), documented: documented() };
  });

  app.put('/env', async (req) => {
    const body = (req.body ?? {}) as any;
    const set = (body.set ?? {}) as Record<string, unknown>;
    const unset = Array.isArray(body.unset) ? (body.unset as unknown[]).map(String) : [];
    for (const key of [...Object.keys(set), ...unset]) {
      if (!KEY_RE.test(key)) throw new HttpError(400, 'bad_key', `"${key}" is not a valid variable name.`);
    }
    for (const [key, value] of Object.entries(set)) {
      if (typeof value !== 'string' || /[\r\n\0]/.test(value)) throw new HttpError(400, 'bad_value', `${key}: the value must be a single line.`);
    }
    const { rel, abs } = await resolveUserFile('.env');
    const snap = readSnapshot(abs);
    const lines = snap.exists ? snap.content.split(/\r?\n/) : [];
    const pending = new Map(Object.entries(set) as Array<[string, string]>);
    const out: string[] = [];
    for (const line of lines) {
      const parsed = parseLine(line);
      if (!parsed || parsed.commented) {
        out.push(line);
        continue;
      }
      if (unset.includes(parsed.key)) continue;
      if (pending.has(parsed.key)) {
        out.push(`${parsed.key}=${quote(pending.get(parsed.key)!)}`);
        pending.delete(parsed.key);
        continue;
      }
      out.push(line);
    }
    if (pending.size) {
      if (out.length && out[out.length - 1].trim() !== '') out.push('');
      for (const [key, value] of pending) out.push(`${key}=${quote(value)}`);
    }
    let text = out.join('\n');
    if (!text.endsWith('\n')) text += '\n';
    // No backup copy: a second plaintext copy of the secrets would outlive a key the person removes.
    const result = writeTextFile(rel, abs, text, typeof body.baseHash === 'string' ? body.baseHash : undefined, { backup: false });
    return { hash: result.hash, entries: entries(text) };
  });
}
