// Form saves must change only the lines for the fields that changed: the
// user's config files are long, commented YAML and must not be reformatted.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { applyOps, parseOps } from '../server/core/config-yaml.ts';

const SRC = `# Profile
# This header comment must survive every edit.

candidate:
  full_name: "Alex Chen"   # your name
  email: alex@example.com
  # phone: "+1 555 0100"

target_roles:
  primary:
    - Senior Backend Engineer   # first choice
    - Staff Platform Engineer

# ── Compensation ──
compensation:
  target_range: "$150K-$180K"
  currency: USD

spend_tier: standard   # economy | standard | premium
unknown_future_key:
  keep: me
`;

function edit(ops: unknown[], order: Record<string, string[]> = {}) {
  const parsed = parseOps(ops, order);
  return applyOps(SRC, parsed.ops, parsed.order);
}

/** Lines of `after` that are not in `before`, and the reverse. */
function changedLines(before: string, after: string) {
  const a = before.split('\n');
  const b = after.split('\n');
  return { added: b.filter((l) => !a.includes(l)), removed: a.filter((l) => !b.includes(l)) };
}

test('changing one value changes one line and keeps every comment', () => {
  const res = edit([{ op: 'set', path: ['spend_tier'], value: 'premium' }]);
  const diff = changedLines(SRC, res.text);
  assert.equal(diff.added.length, 1);
  assert.equal(diff.removed.length, 1);
  assert.match(diff.added[0], /^spend_tier: premium/);
  assert.equal(parse(res.text).spend_tier, 'premium');
  for (const comment of ['# This header comment must survive every edit.', '# your name', '# phone: "+1 555 0100"', '# ── Compensation ──', '# first choice']) {
    assert.ok(res.text.includes(comment), `lost comment: ${comment}`);
  }
});

test('untouched values, key order and unknown keys are preserved exactly', () => {
  const res = edit([{ op: 'set', path: ['candidate', 'email'], value: 'new@example.com' }]);
  const data = parse(res.text);
  assert.equal(data.candidate.full_name, 'Alex Chen');
  assert.equal(data.candidate.email, 'new@example.com');
  assert.deepEqual(data.unknown_future_key, { keep: 'me' });
  assert.deepEqual(Object.keys(data), ['candidate', 'target_roles', 'compensation', 'spend_tier', 'unknown_future_key']);
  assert.ok(res.text.includes('full_name: "Alex Chen"   # your name'), 'quoting and trailing comment kept');
  assert.ok(res.text.includes('target_range: "$150K-$180K"'));
});

test('adding and deleting keys touches only those keys', () => {
  const added = edit([{ op: 'set', path: ['candidate', 'title'], value: 'Senior Engineer' }]);
  assert.equal(parse(added.text).candidate.title, 'Senior Engineer');
  assert.equal(changedLines(SRC, added.text).removed.length, 0);

  const removed = edit([{ op: 'delete', path: ['compensation', 'currency'] }]);
  const data = parse(removed.text);
  assert.equal('currency' in data.compensation, false);
  assert.equal(data.compensation.target_range, '$150K-$180K');
  assert.deepEqual(changedLines(SRC, removed.text).added, []);
});

test('list edits keep the other items and their comments', () => {
  const res = edit([{ op: 'list', path: ['target_roles', 'primary'], value: ['Senior Backend Engineer', 'Staff Platform Engineer', 'AI Engineer'] }]);
  assert.deepEqual(parse(res.text).target_roles.primary, ['Senior Backend Engineer', 'Staff Platform Engineer', 'AI Engineer']);
  assert.ok(res.text.includes('- Senior Backend Engineer   # first choice'));
});

test('values that need quoting are written safely', () => {
  for (const value of ['yes', 'null', '123', 'a: b', '# not a comment', "it's", 'line1\nline2', '', '@handle', '- dash']) {
    const res = edit([{ op: 'set', path: ['candidate', 'full_name'], value }]);
    assert.equal(parse(res.text).candidate.full_name, value, JSON.stringify(value));
  }
});

test('malformed operations are refused before anything is written', () => {
  for (const ops of [
    'nope',
    [{ op: 'explode', path: ['a'] }],
    [{ op: 'set', path: 'candidate.full_name', value: 'x' }],
    [{ op: 'set', path: [], value: 'x' }],
    [{ op: 'set', path: ['__proto__', 'polluted'], value: 'x' }],
    [{ op: 'set', path: ['a'], value: 'x'.repeat(2_000_000) }],
  ]) {
    assert.throws(() => parseOps(ops as any, {}), undefined, JSON.stringify(ops).slice(0, 80));
  }
});
