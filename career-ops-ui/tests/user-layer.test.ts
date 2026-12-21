import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isUserLayerDir, isUserLayerPath, managedReason, normalizeRel } from '../shared/user-layer.mjs';

test('normalizeRel accepts plain relative paths and normalizes separators', () => {
  assert.equal(normalizeRel('cv.md'), 'cv.md');
  assert.equal(normalizeRel('config\\profile.yml'), 'config/profile.yml');
  assert.equal(normalizeRel('./data//pipeline.md'), 'data/pipeline.md');
});

test('normalizeRel rejects anything that could leave the data root', () => {
  for (const bad of ['', '   ', '../cv.md', 'data/../../x', '/etc/passwd', 'C:/Windows/x', 'C:\\x', 'data/..', 'a\0b', null, undefined, 42]) {
    assert.equal(normalizeRel(bad as any), null, `should reject ${String(bad)}`);
  }
});

test('normalizeRel rejects Windows aliases of a file name', () => {
  // Trailing dots/spaces and alternate data streams name the same file on NTFS.
  assert.equal(normalizeRel('cv.md.'), null);
  // Surrounding whitespace is trimmed (the result is the plain name); a space
  // that ends an inner folder name is an alias and is refused.
  assert.equal(normalizeRel('cv.md '), 'cv.md');
  assert.equal(normalizeRel('data /x.md'), null);
  assert.equal(normalizeRel('data./x.md'), null);
  assert.equal(normalizeRel('data/x.md:stream'), null);
  assert.equal(normalizeRel('data/a|b.md'), null);
});

test('user-layer files and folders are recognized, case-insensitively', () => {
  for (const ok of ['cv.md', 'CV.md', 'config/profile.yml', 'modes/_profile.md', 'modes/_custom.md', 'portals.yml', '.env', 'data/applications.md', 'reports/001-acme-2026-01-01.md', 'output/x.pdf', 'interview-prep/story-bank.md', 'batch/tracker-additions/001-acme.tsv', 'DATA/pipeline.md']) {
    assert.equal(isUserLayerPath(ok), true, ok);
  }
});

test('system files are never user-layer', () => {
  for (const bad of ['AGENTS.md', 'CLAUDE.md', 'modes/_shared.md', 'modes/oferta.md', 'scan.mjs', 'templates/cv-template.html', 'config/profile.example.yml', 'batch/batch-prompt.md', 'batch/batch-runner.sh', 'package.json', 'web/server.mjs', 'data', 'reports']) {
    assert.equal(isUserLayerPath(bad), false, bad);
  }
});

test('system scaffolds inside user folders are protected', () => {
  for (const bad of ['data/.gitkeep', 'reports/.gitkeep', 'writing-samples/README.md', 'documents/README.md', 'interview-prep/sessions/README.md']) {
    assert.equal(isUserLayerPath(bad), false, bad);
  }
  assert.equal(isUserLayerPath('interview-prep/sessions/acme-swe-screen-2026-01-01.md'), true);
});

test('isUserLayerDir', () => {
  assert.equal(isUserLayerDir('data'), true);
  assert.equal(isUserLayerDir('data/offers'), true);
  assert.equal(isUserLayerDir('batch/tracker-additions'), true);
  assert.equal(isUserLayerDir('batch'), false);
  assert.equal(isUserLayerDir('modes'), false);
  assert.equal(isUserLayerDir('config'), false);
});

test('managed files carry a reason', () => {
  assert.ok(managedReason('data/applications.md'));
  assert.ok(managedReason('DATA/Applications.md'));
  assert.equal(managedReason('data/pipeline.md'), null);
  assert.equal(managedReason('cv.md'), null);
});
