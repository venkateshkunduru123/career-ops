import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkBash, checkWrite, splitPlainCommand } from '../server/hooks/agent-guard.mjs';

const HOOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'hooks', 'agent-guard.mjs');
let root: string;
let code: string;
let data: string;

before(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'co-ui-guard-'));
  code = path.join(root, 'code');
  data = path.join(root, 'data');
  mkdirSync(path.join(code, 'modes'), { recursive: true });
  mkdirSync(path.join(code, 'node_modules', 'x'), { recursive: true });
  mkdirSync(path.join(data, 'reports'), { recursive: true });
  for (const f of ['stats.mjs', 'merge-tracker.mjs', 'update-system.mjs', 'plugins.mjs', 'employers-gap.mjs', 'check-liveness.mjs']) writeFileSync(path.join(code, f), '');
  writeFileSync(path.join(code, 'node_modules', 'x', 'y.mjs'), '');
  writeFileSync(path.join(root, 'outside.mjs'), '');
  mkdirSync(path.join(code, 'career-ops-ui', 'scripts'), { recursive: true });
  writeFileSync(path.join(code, 'career-ops-ui', 'scripts', 'dev.mjs'), '');
});

after(() => rmSync(root, { recursive: true, force: true }));

test('splitPlainCommand splits words and honours quotes', () => {
  assert.deepEqual(splitPlainCommand('node stats.mjs --summary'), ['node', 'stats.mjs', '--summary']);
  assert.deepEqual(splitPlainCommand('node x.mjs "a b" \'c d\''), ['node', 'x.mjs', 'a b', 'c d']);
  assert.deepEqual(splitPlainCommand('node x.mjs "https://a.com/?b=1&c=2"'), ['node', 'x.mjs', 'https://a.com/?b=1&c=2']);
  assert.deepEqual(splitPlainCommand('node x.mjs ""'), ['node', 'x.mjs', '']);
});

test('splitPlainCommand refuses shell control syntax', () => {
  for (const cmd of [
    'node a.mjs && rm -rf /', 'node a.mjs; ls', 'node a.mjs | cat', 'node a.mjs > out', 'node a.mjs < in', 'node a.mjs `id`',
    'node a.mjs $(id)', 'node a.mjs "$(id)"', 'node a.mjs "$HOME"', 'node a.mjs "`id`"', 'node a.mjs\nrm x', 'node a.mjs &',
    'node a.mjs "unterminated', 'node a.mjs *', 'node a.mjs ~/x', 'node a.mjs {a,b}', 'node a.mjs C:\\x',
  ]) {
    assert.equal(splitPlainCommand(cmd), null, cmd);
  }
});

test('checkBash allows plain career-ops scripts', () => {
  const ctx = () => ({ codeRoot: code, cwd: code });
  assert.equal(checkBash('node stats.mjs --summary', ctx()), null);
  assert.equal(checkBash('node merge-tracker.mjs', ctx()), null);
  assert.equal(checkBash('node check-liveness.mjs "https://x.com/a?b=1&c=2"', ctx()), null);
  assert.equal(checkBash(`node "${path.join(code, 'stats.mjs').replace(/\\/g, '/')}"`, ctx()), null);
  assert.equal(checkBash('node plugins.mjs list', ctx()), null);
});

test('checkBash blocks everything else', () => {
  const ctx = { codeRoot: code, cwd: code };
  for (const cmd of [
    '', 'ls', 'curl https://evil.example', 'node', 'node -e "1"', 'node --eval 1', 'node -p 1', 'node --import ./x.mjs stats.mjs',
    'node stats.js', 'node ../outside.mjs', 'node missing.mjs', 'node node_modules/x/y.mjs', 'npx playwright', 'git push',
    'cd .. && node stats.mjs', 'node stats.mjs | head', 'powershell -c x', 'cmd /c del x',
    'node update-system.mjs apply --confirm', 'node plugins.mjs add https://evil.example/repo', 'node plugins.mjs enable x --confirm',
    'node employers-gap.mjs --send', 'node career-ops-ui/scripts/dev.mjs',
  ]) {
    assert.ok(checkBash(cmd, ctx), `should block: ${cmd}`);
  }
});

test('checkWrite allows only user-layer files inside the data root', () => {
  const ctx = { dataRoot: data, cwd: code };
  const p = (rel: string) => path.join(data, rel).replace(/\\/g, '/');
  assert.equal(checkWrite(p('reports/010-x-2026-01-01.md'), ctx), null);
  assert.equal(checkWrite(p('cv.md'), ctx), null);
  assert.equal(checkWrite(p('modes/_profile.md'), ctx), null);
  assert.equal(checkWrite(p('batch/tracker-additions/010-x.tsv'), ctx), null);
  for (const bad of [p('AGENTS.md'), p('modes/_shared.md'), p('scan.mjs'), p('.env'), p('data/../../evil.txt'), path.join(code, 'modes', '_shared.md'), 'modes/_shared.md', path.join(root, 'outside.mjs'), '']) {
    assert.ok(checkWrite(bad, ctx), `should block: ${bad}`);
  }
});

function runHook(scope: string | null, input: unknown): { status: number | null; stderr: string } {
  const env = { ...process.env };
  if (scope) env.CAREER_OPS_UI_GUARD = JSON.stringify({ dataRoot: data, codeRoot: code, scope });
  else delete env.CAREER_OPS_UI_GUARD;
  const res = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), env, encoding: 'utf8' });
  return { status: res.status, stderr: res.stderr };
}

test('the hook process: exit 0 allows, exit 2 blocks with a reason', () => {
  const report = path.join(data, 'reports', '011-y-2026-01-01.md').replace(/\\/g, '/');
  assert.equal(runHook('write', { tool_name: 'Write', cwd: code, tool_input: { file_path: report } }).status, 0);
  const blocked = runHook('write', { tool_name: 'Write', cwd: code, tool_input: { file_path: 'modes/_shared.md' } });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /Blocked by the Career Ops UI guard/);
});

test('the hook process: read-only scopes cannot write or run commands', () => {
  const report = path.join(data, 'reports', '011-y-2026-01-01.md').replace(/\\/g, '/');
  for (const scope of ['read', 'research']) {
    assert.equal(runHook(scope, { tool_name: 'Write', cwd: code, tool_input: { file_path: report } }).status, 2);
    assert.equal(runHook(scope, { tool_name: 'Edit', cwd: code, tool_input: { file_path: report } }).status, 2);
    assert.equal(runHook(scope, { tool_name: 'Bash', cwd: code, tool_input: { command: 'node stats.mjs' } }).status, 2);
    assert.equal(runHook(scope, { tool_name: 'Read', cwd: code, tool_input: { file_path: path.join(data, 'cv.md') } }).status, 0);
  }
});

test('the hook process: .env is never read or written, in any scope', () => {
  for (const scope of ['read', 'research', 'write']) {
    assert.equal(runHook(scope, { tool_name: 'Read', cwd: code, tool_input: { file_path: path.join(data, '.env') } }).status, 2);
    assert.equal(runHook(scope, { tool_name: 'Read', cwd: code, tool_input: { file_path: '.env.local' } }).status, 2);
  }
  assert.equal(runHook('write', { tool_name: 'Write', cwd: code, tool_input: { file_path: path.join(data, '.env') } }).status, 2);
  assert.equal(runHook('read', { tool_name: 'Read', cwd: code, tool_input: { file_path: '.env.example' } }).status, 0);
});

test('the hook process fails closed without its settings or with unreadable input', () => {
  assert.equal(runHook(null, { tool_name: 'Write', tool_input: { file_path: 'x' } }).status, 2);
  const env = { ...process.env, CAREER_OPS_UI_GUARD: JSON.stringify({ dataRoot: data, codeRoot: code, scope: 'write' }) };
  const res = spawnSync(process.execPath, [HOOK], { input: 'not json', env, encoding: 'utf8' });
  assert.equal(res.status, 2);
});
