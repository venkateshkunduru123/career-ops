// HTTP-level checks of the rules the server must enforce no matter what the
// browser sends. Uses a temporary data root; never the real career-ops data.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'co-ui-http-'));
const data = path.join(tmp, 'data');
mkdirSync(path.join(data, 'config'), { recursive: true });
mkdirSync(path.join(data, 'modes'), { recursive: true });
mkdirSync(path.join(data, 'data'), { recursive: true });
writeFileSync(path.join(data, 'cv.md'), '# CV\n');
writeFileSync(path.join(data, 'data', 'applications.md'), '# Applications Tracker\n');
writeFileSync(path.join(data, '.env'), '# keys\nGEMINI_API_KEY=supersecretvalue1234\nCAREER_OPS_CLI=claude\n');
process.env.CAREER_OPS_ROOT = data;
process.env.CAREER_OPS_UI_STATE = path.join(tmp, 'state');

const { buildServer } = await import('../server/index.ts');
let app: Awaited<ReturnType<typeof buildServer>>;
const LOCAL = { host: '127.0.0.1:4310' };
const WRITE = { ...LOCAL, 'x-career-ops-ui': '1', 'content-type': 'application/json' };

before(async () => {
  app = await buildServer();
});
after(async () => {
  await app.close();
  rmSync(tmp, { recursive: true, force: true });
});

const put = (url: string, body: unknown, headers: Record<string, string> = WRITE) => app.inject({ method: 'PUT', url, headers, payload: JSON.stringify(body) });
const get = (url: string, headers: Record<string, string> = LOCAL) => app.inject({ method: 'GET', url, headers });

test('requests for another host name are refused (DNS rebinding)', async () => {
  const res = await get('/api/files', { host: 'evil.example.com' });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().error.code, 'bad_host');
  assert.equal((await get('/api/files', { host: 'localhost:4310' })).statusCode, 200);
});

test('requests from another site are refused', async () => {
  assert.equal((await get('/api/files', { ...LOCAL, origin: 'https://evil.example.com' })).statusCode, 403);
  assert.equal((await get('/api/files', { ...LOCAL, 'sec-fetch-site': 'cross-site' })).statusCode, 403);
  assert.equal((await get('/api/files', { ...LOCAL, origin: 'http://127.0.0.1:4311', 'sec-fetch-site': 'same-origin' })).statusCode, 200);
});

test('a change without the app header is refused', async () => {
  const res = await put('/api/files/write', { path: 'cv.md', content: 'x' }, { ...LOCAL, 'content-type': 'application/json' });
  assert.equal(res.statusCode, 403);
  assert.equal(readFileSync(path.join(data, 'cv.md'), 'utf8'), '# CV\n');
});

test('only user-layer files can be written', async () => {
  for (const p of ['AGENTS.md', 'modes/_shared.md', 'scan.mjs', 'config/profile.example.yml', '../outside.md', 'data/../../x.md', 'C:/Windows/x.md', '/etc/passwd']) {
    const res = await put('/api/files/write', { path: p, content: 'x', baseHash: '' });
    assert.ok(res.statusCode === 403 || res.statusCode === 400, `${p} -> ${res.statusCode}`);
  }
  assert.equal(existsSync(path.join(data, 'AGENTS.md')), false);
  assert.equal(existsSync(path.join(tmp, 'outside.md')), false);
});

test('a user file saves, and a stale save is a conflict', async () => {
  const read = (await get('/api/files/read?path=cv.md')).json();
  const ok = await put('/api/files/write', { path: 'cv.md', content: '# CV\n\nNew line\n', baseHash: read.hash });
  assert.equal(ok.statusCode, 200);
  const stale = await put('/api/files/write', { path: 'cv.md', content: 'older edit', baseHash: read.hash });
  assert.equal(stale.statusCode, 409);
  assert.equal(readFileSync(path.join(data, 'cv.md'), 'utf8'), '# CV\n\nNew line\n');
  const backups = (await get('/api/files/backups?path=cv.md')).json();
  assert.equal(backups.length, 1);
});

test('script-maintained files are read-only unless explicitly unlocked', async () => {
  const res = await put('/api/files/write', { path: 'data/applications.md', content: 'x' });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().error.code, 'managed');
  const del = await app.inject({ method: 'DELETE', url: '/api/files?path=data/applications.md', headers: { ...LOCAL, 'x-career-ops-ui': '1' } });
  assert.equal(del.statusCode, 409);
});

test('broken YAML and JSON are caught at save time', async () => {
  const yaml = await put('/api/files/write', { path: 'config/privacy.yml', content: 'a: [1, 2\nb: : x', baseHash: '' });
  assert.equal(yaml.statusCode, 422);
  const json = await put('/api/files/write', { path: 'config/cv-facts.json', content: '{ "a": ', baseHash: '' });
  assert.equal(json.statusCode, 422);
  assert.equal(existsSync(path.join(data, 'config', 'privacy.yml')), false);
  const forced = await put('/api/files/write', { path: 'config/privacy.yml', content: 'a: [1, 2\nb: : x', baseHash: '', force: true });
  assert.equal(forced.statusCode, 200);
});

test('.env is unreachable through the file API and its secrets are masked', async () => {
  assert.equal((await get('/api/files/read?path=.env')).statusCode, 403);
  assert.equal((await get('/api/fs/raw?path=.env')).statusCode, 403);
  assert.equal((await put('/api/files/write', { path: '.env', content: 'X=1' })).statusCode, 403);
  const env = await get('/api/env');
  assert.equal(env.statusCode, 200);
  assert.equal(env.body.includes('supersecretvalue1234'), false);
  const key = env.json().entries.find((e: any) => e.key === 'GEMINI_API_KEY');
  assert.deepEqual({ set: key.set, secret: key.secret, value: key.value }, { set: true, secret: true, value: null });
  assert.equal(env.json().entries.find((e: any) => e.key === 'CAREER_OPS_CLI').value, 'claude');
});

test('.env edits change single lines and keep comments', async () => {
  const before = (await get('/api/env')).json();
  const res = await put('/api/env', { set: { APIFY_TOKEN: 'tok with space' }, unset: ['CAREER_OPS_CLI'], baseHash: before.hash });
  assert.equal(res.statusCode, 200);
  assert.equal(readFileSync(path.join(data, '.env'), 'utf8'), '# keys\nGEMINI_API_KEY=supersecretvalue1234\n\nAPIFY_TOKEN="tok with space"\n');
  assert.equal((await put('/api/env', { set: { 'BAD KEY': 'x' } })).statusCode, 400);
  assert.equal((await put('/api/env', { set: { OK_KEY: 'line1\nINJECTED=1' } })).statusCode, 400);
});

test('raw files are served sandboxed so generated HTML cannot script the app', async () => {
  mkdirSync(path.join(data, 'output'), { recursive: true });
  writeFileSync(path.join(data, 'output', 'cv.html'), '<script>fetch("/api/files")</script>');
  const res = await get('/api/fs/raw?path=output/cv.html');
  assert.equal(res.statusCode, 200);
  assert.match(String(res.headers['content-security-policy']), /sandbox/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});

test('uploads are limited to the folders and file types meant for them', async () => {
  const post = (body: unknown) => app.inject({ method: 'POST', url: '/api/fs/upload', headers: WRITE, payload: JSON.stringify(body) });
  const b64 = Buffer.from('hello').toString('base64');
  assert.equal((await post({ dir: 'documents', name: 'cv.pdf', base64: b64 })).statusCode, 200);
  assert.equal((await post({ dir: 'modes', name: 'x.md', base64: b64 })).statusCode, 403);
  // Path separators are stripped from the name; what is left starts with a dot and is refused.
  assert.equal((await post({ dir: 'documents', name: '../../x.md', base64: b64 })).statusCode, 400);
  assert.equal(existsSync(path.join(tmp, 'x.md')), false);
  assert.equal((await post({ dir: 'documents', name: 'run.exe', base64: b64 })).statusCode, 400);
  assert.equal((await post({ dir: 'data', name: 'applications.md', base64: b64 })).statusCode, 409);
});

test('only catalogued tools can be run', async () => {
  const res = await app.inject({ method: 'POST', url: '/api/tools/exec', headers: WRITE, payload: JSON.stringify({ id: '../../evil' }) });
  assert.ok(res.statusCode === 404 || res.statusCode === 409);
});
