import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import type { ToolDef } from '../shared/types.ts';
import { buildArgs } from '../server/core/tools.ts';
import { parseJsonOutput } from '../server/core/run-script.ts';

const tool = (params: ToolDef['params'], extra: Partial<ToolDef> = {}): ToolDef => ({
  id: 't', script: 't.mjs', title: 'T', group: 'setup', description: '', output: 'text', writes: false, params, ...extra,
});

test('flags, strings, numbers and enums become arguments in declared order', () => {
  const t = tool(
    [
      { name: 'dry', label: 'Dry', kind: 'flag', flag: '--dry-run' },
      { name: 'company', label: 'Company', kind: 'string', flag: '--company' },
      { name: 'n', label: 'N', kind: 'number', flag: '--limit', join: 'equals' },
      { name: 'mode', label: 'Mode', kind: 'enum', flag: '--mode', options: ['a', 'b'] },
      { name: 'who', label: 'Who', kind: 'positional' },
    ],
    { baseArgs: ['sub'], tailArgs: ['--json'] },
  );
  const built = buildArgs(t, { dry: true, company: 'Acme & Sons; rm -rf /', n: 5, mode: 'b', who: 'row 12' });
  // One array element per value: shell metacharacters stay inert text.
  assert.deepEqual(built.argv, ['sub', '--dry-run', '--company', 'Acme & Sons; rm -rf /', '--limit=5', '--mode', 'b', 'row 12', '--json']);
});

test('empty optional values are omitted; false flags are omitted', () => {
  const t = tool([
    { name: 'dry', label: 'Dry', kind: 'flag', flag: '--dry-run' },
    { name: 'company', label: 'Company', kind: 'string', flag: '--company' },
  ]);
  assert.deepEqual(buildArgs(t, { dry: false, company: '   ' }).argv, []);
  assert.deepEqual(buildArgs(t, {}).argv, []);
});

test('required values, bad numbers and unknown enum values are refused', () => {
  assert.throws(() => buildArgs(tool([{ name: 'x', label: 'X', kind: 'string', flag: '--x', required: true }]), {}), /required/);
  assert.throws(() => buildArgs(tool([{ name: 'n', label: 'N', kind: 'number', flag: '--n' }]), { n: '5; ls' }), /number/);
  assert.throws(() => buildArgs(tool([{ name: 'm', label: 'M', kind: 'enum', flag: '--m', options: ['a'] }]), { m: 'z' }), /allowed/);
});

test('a bare argument cannot smuggle in an option', () => {
  const t = tool([{ name: 'who', label: 'Who', kind: 'positional' }]);
  assert.throws(() => buildArgs(t, { who: '--force' }), /cannot start with/);
  assert.throws(() => buildArgs(t, { who: '-x' }), /cannot start with/);
  assert.deepEqual(buildArgs(t, { who: '-5' }).argv, ['-5']);
  const list = tool([{ name: 'urls', label: 'URLs', kind: 'list' }]);
  assert.deepEqual(buildArgs(list, { urls: 'https://a.example/1\n\n https://b.example/2 ' }).argv, ['https://a.example/1', 'https://b.example/2']);
  assert.throws(() => buildArgs(list, { urls: 'https://a.example\n--apply' }), /cannot start with/);
});

test('text goes to a temp file and stdin is passed through', () => {
  const t = tool([
    { name: 'jd', label: 'JD', kind: 'text', flag: '--text-file' },
    { name: 'body', label: 'Body', kind: 'stdin' },
  ]);
  const built = buildArgs(t, { jd: 'Line one\r\nLine two', body: '{"a":1}' });
  try {
    assert.equal(built.argv[0], '--text-file');
    assert.equal(readFileSync(built.argv[1], 'utf8'), 'Line one\nLine two');
    assert.equal(built.stdin, '{"a":1}');
    assert.deepEqual(built.tempFiles, [built.argv[1]]);
  } finally {
    for (const f of built.tempFiles) rmSync(f, { force: true });
  }
  assert.equal(existsSync(built.argv[1]), false);
});

test('parseJsonOutput tolerates notice lines before the document', () => {
  assert.deepEqual(parseJsonOutput('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJsonOutput('Notice: something\n{"a":[1,2]}\n'), { a: [1, 2] });
  assert.deepEqual(parseJsonOutput('warming up\n[1,2,3]'), [1, 2, 3]);
  assert.equal(parseJsonOutput('plain text'), undefined);
  assert.equal(parseJsonOutput(''), undefined);
});
