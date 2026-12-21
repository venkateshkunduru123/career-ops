import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

// The state directory is read at import time, so it is set before the module loads.
const state = mkdtempSync(path.join(os.tmpdir(), 'co-ui-state-'));
process.env.CAREER_OPS_UI_STATE = state;
const files = await import('../server/core/files.ts');

let dir: string;
before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'co-ui-files-'));
});
after(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(state, { recursive: true, force: true });
});

test('a new file is created only when the editor expected "no file"', () => {
  const abs = path.join(dir, 'new.md');
  const res = files.writeTextFile('data/new.md', abs, '# hi\n', '');
  assert.equal(res.created, true);
  assert.equal(res.backupId, null);
  assert.equal(readFileSync(abs, 'utf8'), '# hi\n');
  assert.throws(() => files.writeTextFile('data/new.md', abs, 'clobber', ''), /changed on disk/);
});

test('a save over a version the editor did not load is refused, and keeps the file', () => {
  const abs = path.join(dir, 'conflict.md');
  writeFileSync(abs, 'one');
  const loaded = files.readSnapshot(abs);
  writeFileSync(abs, 'two (written by a scan meanwhile)');
  assert.throws(() => files.writeTextFile('data/conflict.md', abs, 'mine', loaded.hash), (err: any) => err.code === 'conflict' && err.status === 409);
  assert.equal(readFileSync(abs, 'utf8'), 'two (written by a scan meanwhile)');
});

test('every overwrite keeps the previous version, restorable from history', () => {
  const abs = path.join(dir, 'history.md');
  const rel = 'data/history.md';
  files.writeTextFile(rel, abs, 'v1', '');
  const v1 = files.readSnapshot(abs);
  const res = files.writeTextFile(rel, abs, 'v2', v1.hash);
  assert.ok(res.backupId);
  const backups = files.listBackups(rel);
  assert.equal(backups.length, 1);
  assert.equal(files.readBackup(rel, backups[0].id), 'v1');
  assert.throws(() => files.readBackup(rel, '../../etc/passwd'), /Invalid backup id/);
});

test('line endings of an existing file are preserved', () => {
  const abs = path.join(dir, 'crlf.md');
  writeFileSync(abs, 'a\r\nb\r\n');
  const loaded = files.readSnapshot(abs);
  files.writeTextFile('data/crlf.md', abs, 'a\nb\nc\n', loaded.hash);
  assert.equal(readFileSync(abs, 'utf8'), 'a\r\nb\r\nc\r\n');
  const lf = path.join(dir, 'lf.md');
  writeFileSync(lf, 'a\nb\n');
  files.writeTextFile('data/lf.md', lf, 'a\r\nb\r\nc\r\n', files.readSnapshot(lf).hash);
  assert.equal(readFileSync(lf, 'utf8'), 'a\nb\nc\n');
});

test('a byte-order mark is hidden from the editor but does not break the conflict check', () => {
  const abs = path.join(dir, 'bom.md');
  writeFileSync(abs, '\uFEFFhello');
  const loaded = files.readSnapshot(abs);
  assert.equal(loaded.content, 'hello');
  files.writeTextFile('data/bom.md', abs, 'hello world', loaded.hash);
  assert.equal(readFileSync(abs, 'utf8'), 'hello world');
});

test('a file too large for the editor is reported, not loaded', () => {
  const abs = path.join(dir, 'big.tsv');
  writeFileSync(abs, 'x'.repeat(2000));
  const snap = files.readSnapshot(abs, 1000);
  assert.equal(snap.truncated, true);
  assert.equal(snap.content, '');
  assert.equal(snap.size, 2000);
});

test('deleting keeps a copy; a missing file is a clear error', () => {
  const abs = path.join(dir, 'gone.md');
  writeFileSync(abs, 'bye');
  const res = files.deleteUserFile('data/gone.md', abs);
  assert.ok(res.backupId);
  assert.equal(files.readBackup('data/gone.md', res.backupId!), 'bye');
  assert.throws(() => files.deleteUserFile('data/gone.md', abs), /not found/i);
});
